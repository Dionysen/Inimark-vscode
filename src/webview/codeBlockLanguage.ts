import type { Editor } from '@tiptap/core';
import type { Node as PMNode } from '@tiptap/pm/model';

export interface CodeBlockLanguageController {
  destroy(): void;
}

export interface CodeBlockInfo {
  /** Document position of the code block node. */
  pos: number;
  language: string;
  node: PMNode;
}

const WRAP_CLASS = 'code-lang-input';
const FIELD_CLASS = 'code-lang-field';
const LIST_CLASS = 'code-lang-suggestions';
const ITEM_CLASS = 'code-lang-suggestion';
const ITEM_ACTIVE = 'is-active';

const VIEWPORT_GAP = 4;
const MAX_SUGGESTIONS = 8;

/**
 * Curated list used for autocomplete. Includes the languages registered with
 * `lowlight`'s `common` set plus the short aliases people usually type in a
 * fence (`js`, `ts`, `py`, …). Aliases are stored as-is — lowlight resolves
 * them, so highlighting still works.
 */
export const COMMON_LANGUAGES: readonly string[] = [
  'typescript',
  'javascript',
  'python',
  'bash',
  'shell',
  'json',
  'html',
  'css',
  'markdown',
  'sql',
  'go',
  'rust',
  'java',
  'c',
  'cpp',
  'csharp',
  'php',
  'ruby',
  'swift',
  'kotlin',
  'yaml',
  'xml',
  'toml',
  'dockerfile',
  'plaintext',
  'diff',
  'graphql',
  'lua',
  'r',
  'perl',
  'scss',
  'less',
  'ini',
  'makefile',
  'objectivec',
  'vbnet',
  'wasm',
  'arduino',
  // short aliases people type in fences
  'ts',
  'js',
  'jsx',
  'tsx',
  'py',
  'sh',
  'zsh',
  'md',
  'yml',
  'c++',
  'cs',
  'text',
  'txt',
  'plain',
];

/**
 * Short fence ids that should also surface their canonical language in the
 * autocomplete list. `javascript` does not contain the substring `js`, so a
 * plain prefix filter would miss it when the user types `js`.
 */
export const LANGUAGE_ALIASES: Readonly<Record<string, string>> = {
  js: 'javascript',
  jsx: 'javascript',
  ts: 'typescript',
  tsx: 'typescript',
  py: 'python',
  sh: 'bash',
  zsh: 'bash',
  md: 'markdown',
  yml: 'yaml',
  'c++': 'cpp',
  cs: 'csharp',
  txt: 'plaintext',
  text: 'plaintext',
  plain: 'plaintext',
};

/** Return the code block containing the caret, or `null` when outside one. */
export function currentCodeBlockInfo(editor: Editor): CodeBlockInfo | null {
  const selection = editor.state?.selection;
  if (!selection?.$from) return null;

  const { $from } = selection;
  for (let depth = $from.depth; depth > 0; depth--) {
    const node = $from.node(depth);
    if (node.type.name === 'codeBlock') {
      return {
        pos: $from.before(depth),
        language: typeof node.attrs.language === 'string' ? node.attrs.language : '',
        node,
      };
    }
  }
  return null;
}

/** Case-insensitive filter; prefix matches rank above substring matches. */
export function filterLanguages(query: string, limit = MAX_SUGGESTIONS): string[] {
  const q = query.trim().toLowerCase();
  const seen = new Set<string>();
  const prefix: string[] = [];
  const rest: string[] = [];

  const push = (lang: string, into: string[]): void => {
    const key = lang.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    into.push(lang);
  };

  if (!q) {
    for (const lang of COMMON_LANGUAGES) {
      push(lang, prefix);
      if (prefix.length >= limit) break;
    }
    return prefix.slice(0, limit);
  }

  // Alias hits first so `js` ranks `js` / `javascript` above `json`.
  for (const [alias, canonical] of Object.entries(LANGUAGE_ALIASES)) {
    if (alias.startsWith(q) || alias === q) {
      push(alias, prefix);
      push(canonical, prefix);
    }
  }

  for (const lang of COMMON_LANGUAGES) {
    const key = lang.toLowerCase();
    if (key.startsWith(q)) push(lang, prefix);
    else if (key.includes(q)) push(lang, rest);
  }

  return prefix.concat(rest).slice(0, limit);
}

/** Normalise a typed language id: trim + lowercase, empty → `null`. */
export function normalizeLanguage(value: string): string | null {
  const trimmed = value.trim().toLowerCase();
  return trimmed.length > 0 ? trimmed : null;
}

/** Write `language` onto the code block at `pos`. */
export function setCodeBlockLanguage(editor: Editor, pos: number, language: string | null): boolean {
  const node = editor.state.doc.nodeAt(pos);
  if (!node || node.type.name !== 'codeBlock') return false;

  const next = language ?? null;
  if ((node.attrs.language ?? null) === next) return true;

  const tr = editor.state.tr.setNodeMarkup(pos, undefined, {
    ...node.attrs,
    language: next,
  });
  editor.view.dispatch(tr);
  return true;
}

/**
 * Floating language field pinned to the bottom-right of the focused code block.
 * Appears only while the caret sits inside a code block (or while the field
 * itself holds focus). Typing opens an autocomplete list of common languages.
 */
export function installCodeBlockLanguageInput(editor: Editor): CodeBlockLanguageController {
  let wrap: HTMLDivElement | null = null;
  let field: HTMLInputElement | null = null;
  let list: HTMLUListElement | null = null;
  let activePos: number | null = null;
  let inputFocused = false;
  let activeIndex = -1;
  let suggestions: string[] = [];

  function ensure(): { wrap: HTMLDivElement; field: HTMLInputElement; list: HTMLUListElement } {
    if (wrap && field && list) return { wrap, field, list };

    const root = document.createElement('div');
    root.className = WRAP_CLASS;
    root.hidden = true;

    const input = document.createElement('input');
    input.type = 'text';
    input.className = FIELD_CLASS;
    input.placeholder = 'language';
    input.setAttribute('aria-label', '代码块语言');
    input.setAttribute('autocomplete', 'off');
    input.setAttribute('spellcheck', 'false');
    input.setAttribute('role', 'combobox');
    input.setAttribute('aria-autocomplete', 'list');
    input.setAttribute('aria-expanded', 'false');

    const ul = document.createElement('ul');
    ul.className = LIST_CLASS;
    ul.setAttribute('role', 'listbox');
    ul.hidden = true;

    root.append(input, ul);
    document.body.append(root);

    input.addEventListener('focus', () => {
      inputFocused = true;
      showSuggestions(input.value);
    });

    input.addEventListener('blur', () => {
      // Delay so a mousedown on a suggestion can run first.
      window.setTimeout(() => {
        if (document.activeElement === input) return;
        inputFocused = false;
        commitField();
        hideSuggestions();
        refresh();
      }, 0);
    });

    input.addEventListener('input', () => {
      showSuggestions(input.value);
    });

    input.addEventListener('keydown', (e) => {
      const suggestionList = list;
      if (!suggestionList) return;

      if (e.key === 'ArrowDown') {
        if (suggestionList.hidden || suggestions.length === 0) showSuggestions(input.value);
        if (suggestions.length === 0) return;
        e.preventDefault();
        e.stopPropagation();
        setActiveIndex(activeIndex < suggestions.length - 1 ? activeIndex + 1 : 0);
        return;
      }
      if (e.key === 'ArrowUp') {
        if (suggestionList.hidden || suggestions.length === 0) return;
        e.preventDefault();
        e.stopPropagation();
        setActiveIndex(activeIndex > 0 ? activeIndex - 1 : suggestions.length - 1);
        return;
      }
      if (e.key === 'Enter' || e.key === 'Tab') {
        if (!suggestionList.hidden && activeIndex >= 0 && suggestions[activeIndex]) {
          e.preventDefault();
          e.stopPropagation();
          applyLanguage(suggestions[activeIndex]);
          return;
        }
        if (e.key === 'Enter') {
          e.preventDefault();
          e.stopPropagation();
          commitField();
          hideSuggestions();
          editor.view.focus();
        }
        return;
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        if (!suggestionList.hidden) {
          hideSuggestions();
          return;
        }
        // Revert to the stored language and return focus to the editor.
        const info = activePos != null ? readAt(activePos) : null;
        input.value = info?.language ?? '';
        hideSuggestions();
        editor.view.focus();
      }
    });

    // Keep ProseMirror from interpreting the click as a new selection.
    root.addEventListener('mousedown', (e) => {
      if (e.target === input) return;
      e.preventDefault();
    });

    wrap = root;
    field = input;
    list = ul;
    return { wrap: root, field: input, list: ul };
  }

  function readAt(pos: number): CodeBlockInfo | null {
    const node = editor.state.doc.nodeAt(pos);
    if (!node || node.type.name !== 'codeBlock') return null;
    return {
      pos,
      language: typeof node.attrs.language === 'string' ? node.attrs.language : '',
      node,
    };
  }

  function codeBlockDom(pos: number): HTMLElement | null {
    try {
      const dom = editor.view.nodeDOM(pos);
      if (!(dom instanceof HTMLElement)) return null;
      if (dom.tagName === 'PRE') return dom;
      return (dom.querySelector('pre') as HTMLElement | null) ?? dom;
    } catch {
      return null;
    }
  }

  function hideSuggestions(): void {
    if (!list || !field) return;
    list.hidden = true;
    list.replaceChildren();
    suggestions = [];
    activeIndex = -1;
    field.setAttribute('aria-expanded', 'false');
  }

  function setActiveIndex(index: number): void {
    activeIndex = index;
    if (!list) return;
    const items = list.querySelectorAll(`.${ITEM_CLASS}`);
    items.forEach((el, i) => {
      el.classList.toggle(ITEM_ACTIVE, i === index);
      if (i === index) el.setAttribute('aria-selected', 'true');
      else el.removeAttribute('aria-selected');
    });
    const active = items[index] as HTMLElement | undefined;
    active?.scrollIntoView({ block: 'nearest' });
  }

  function showSuggestions(query: string): void {
    const { list: ul, field: input } = ensure();
    suggestions = filterLanguages(query);
    ul.replaceChildren();

    if (suggestions.length === 0) {
      hideSuggestions();
      return;
    }

    suggestions.forEach((lang, i) => {
      const li = document.createElement('li');
      li.className = ITEM_CLASS;
      li.setAttribute('role', 'option');
      li.textContent = lang;
      li.addEventListener('mousedown', (e) => {
        e.preventDefault();
        e.stopPropagation();
        applyLanguage(lang);
      });
      li.addEventListener('mouseenter', () => setActiveIndex(i));
      ul.append(li);
    });

    ul.hidden = false;
    input.setAttribute('aria-expanded', 'true');
    setActiveIndex(0);
    positionList();
  }

  function applyLanguage(raw: string): void {
    if (activePos == null) return;
    const language = normalizeLanguage(raw);
    setCodeBlockLanguage(editor, activePos, language);
    if (field) field.value = language ?? '';
    hideSuggestions();
    editor.view.focus();
  }

  function commitField(): void {
    if (activePos == null || !field) return;
    const language = normalizeLanguage(field.value);
    setCodeBlockLanguage(editor, activePos, language);
    field.value = language ?? '';
  }

  function positionList(): void {
    if (!wrap || !list || list.hidden) return;
    // Suggestions open upward from the field so they stay over the code block.
    const wrapRect = wrap.getBoundingClientRect();
    list.style.left = '0px';
    list.style.right = 'auto';
    list.style.bottom = `${wrapRect.height + 2}px`;
    list.style.top = 'auto';

    // After layout, keep the list inside the viewport.
    const listRect = list.getBoundingClientRect();
    if (listRect.top < VIEWPORT_GAP) {
      list.style.bottom = 'auto';
      list.style.top = `${wrapRect.height + 2}px`;
    }
    if (listRect.right > window.innerWidth - VIEWPORT_GAP) {
      list.style.left = 'auto';
      list.style.right = '0px';
    }
  }

  function position(): void {
    if (activePos == null) return;
    const dom = codeBlockDom(activePos);
    if (!dom) {
      hide();
      return;
    }

    const rect = dom.getBoundingClientRect();
    if (rect.width === 0 && rect.height === 0) {
      hide();
      return;
    }

    const { wrap: root } = ensure();
    root.hidden = false;

    // Measure after unhiding so we can pin to the bottom-right corner.
    const size = root.getBoundingClientRect();
    let left = rect.right - size.width - 8;
    let top = rect.bottom - size.height - 8;

    if (left < VIEWPORT_GAP) left = Math.max(VIEWPORT_GAP, rect.left + 8);
    if (top < VIEWPORT_GAP) top = Math.max(VIEWPORT_GAP, rect.top + 8);
    if (left + size.width > window.innerWidth - VIEWPORT_GAP) {
      left = Math.max(VIEWPORT_GAP, window.innerWidth - size.width - VIEWPORT_GAP);
    }
    if (top + size.height > window.innerHeight - VIEWPORT_GAP) {
      top = Math.max(VIEWPORT_GAP, window.innerHeight - size.height - VIEWPORT_GAP);
    }

    root.style.left = `${left}px`;
    root.style.top = `${top}px`;
    positionList();
  }

  function hide(): void {
    hideSuggestions();
    if (wrap) wrap.hidden = true;
    activePos = null;
  }

  function show(info: CodeBlockInfo): void {
    const { field: input } = ensure();
    const languageChanged = activePos !== info.pos || input.value !== info.language;
    activePos = info.pos;
    if (!inputFocused && languageChanged) {
      input.value = info.language;
    }
    position();
  }

  function refresh(): void {
    if (!editor.isEditable) {
      hide();
      return;
    }

    if (inputFocused && activePos != null) {
      // Keep the field on the same block while the user is editing the language.
      if (!readAt(activePos)) {
        hide();
        return;
      }
      position();
      return;
    }

    const info = currentCodeBlockInfo(editor);
    if (!info) {
      hide();
      return;
    }
    show(info);
  }

  let frame: number | null = null;
  const onTransaction = (): void => {
    if (frame != null) return;
    frame = requestAnimationFrame(() => {
      frame = null;
      refresh();
    });
  };

  const onViewportChange = (): void => {
    if (activePos == null) return;
    position();
  };

  editor.on('transaction', onTransaction);
  editor.on('selectionUpdate', onTransaction);
  document.addEventListener('scroll', onViewportChange, true);
  window.addEventListener('resize', onViewportChange);

  refresh();
  requestAnimationFrame(() => refresh());

  return {
    destroy() {
      editor.off('transaction', onTransaction);
      editor.off('selectionUpdate', onTransaction);
      document.removeEventListener('scroll', onViewportChange, true);
      window.removeEventListener('resize', onViewportChange);
      if (frame != null) cancelAnimationFrame(frame);
      wrap?.remove();
      wrap = null;
      field = null;
      list = null;
    },
  };
}

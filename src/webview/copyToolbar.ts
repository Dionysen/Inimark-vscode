import type { Editor } from '@tiptap/core';
import { DOMSerializer } from '@tiptap/pm/model';

const TOAST_CLASS = 'editor-copy-toast';

interface SelectionRange {
  from: number;
  to: number;
}

/** Serialize a ProseMirror slice to raw markdown (no trailing newline). */
export function serializeSliceToRawMarkdown(
  editor: Editor,
  from: number,
  to: number,
): string | null {
  if (from >= to) return null;
  const { state } = editor;
  const slice = state.doc.slice(from, to);
  const doc = editor.schema.topNodeType.create(null, slice.content);
  const raw = editor.storage.markdown.serializer.serialize(doc);
  return raw.endsWith('\n') ? raw.slice(0, -1) : raw;
}

function copyTextFallback(text: string): boolean {
  if (typeof document === 'undefined') return false;
  const ta = document.createElement('textarea');
  ta.value = text;
  ta.setAttribute('readonly', '');
  ta.style.position = 'fixed';
  ta.style.top = '-1000px';
  ta.style.opacity = '0';
  document.body.appendChild(ta);
  ta.select();
  let ok = false;
  try {
    ok = document.execCommand('copy');
  } catch {
    ok = false;
  }
  ta.remove();
  return ok;
}

/** Transient bottom-centre confirmation. */
export function showCopyToast(message: string): void {
  if (typeof document === 'undefined') return;
  const existing = document.querySelector(`.${TOAST_CLASS}`);
  if (existing) existing.remove();
  const el = document.createElement('div');
  el.className = TOAST_CLASS;
  el.textContent = message;
  document.body.appendChild(el);
  window.setTimeout(() => el.remove(), 1400);
}

/**
 * Derive a range from the browser's own selection. Right-click can land in the
 * window between the DOM selection changing and ProseMirror applying it, in
 * which case `editor.state.selection` still looks collapsed.
 */
function selectionFromDom(editor: Editor): SelectionRange | null {
  if (typeof window === 'undefined' || typeof window.getSelection !== 'function') return null;
  const view = editor.view as unknown as { posAtDOM?: (node: Node, offset: number) => number };
  if (typeof view?.posAtDOM !== 'function') return null;

  const sel = window.getSelection();
  if (!sel || sel.rangeCount === 0 || sel.isCollapsed) return null;

  const range = sel.getRangeAt(0);
  try {
    const a = view.posAtDOM(range.startContainer, range.startOffset);
    const b = view.posAtDOM(range.endContainer, range.endOffset);
    if (typeof a !== 'number' || typeof b !== 'number') return null;
    const from = Math.min(a, b);
    const to = Math.max(a, b);
    return to > from ? { from, to } : null;
  } catch {
    return null;
  }
}

/**
 * The range a user just selected. Context menus move focus out of the webview
 * and right-clicking can collapse the editor selection, so the range is
 * remembered briefly and used only as a short-lived fallback.
 */
interface RememberedRange {
  range: SelectionRange;
  at: number;
}

const REMEMBER_MS = 3000;
const remembered = new WeakMap<object, RememberedRange>();

function remember(editor: Editor, range: SelectionRange): void {
  remembered.set(editor, { range, at: Date.now() });
}

/** The range the user currently has selected, ignoring any history. */
export function liveSelectionRange(editor: Editor): SelectionRange | null {
  const { from, to } = editor.state.selection;
  if (to > from) {
    remember(editor, { from, to });
    return { from, to };
  }

  const domRange = selectionFromDom(editor);
  if (domRange) {
    remember(editor, domRange);
    return domRange;
  }
  return null;
}

/**
 * Current copyable range. Falls back to the recently remembered range, because
 * opening the context menu can collapse the editor selection before the user
 * picks a copy action.
 */
export function resolveCopyRange(editor: Editor): SelectionRange | null {
  const live = liveSelectionRange(editor);
  if (live) return live;

  const prev = remembered.get(editor);
  if (prev && Date.now() - prev.at <= REMEMBER_MS) return prev.range;
  return null;
}

/**
 * Decide whether a right-click landed on (or at the edge of) a selected range.
 *
 * ProseMirror is authoritative while it still has a live selection. If the
 * click has already collapsed it, the remembered range is used and the click
 * position is verified with `posAtCoords`, so right-clicking a plain caret
 * never shows the copy menu.
 */
export function rangeUnderPointer(editor: Editor, x: number, y: number): boolean {
  if (liveSelectionRange(editor)) return true;

  const rememberedRange = resolveCopyRange(editor);
  if (!rememberedRange) return false;

  const view = editor.view as unknown as {
    posAtCoords?: (coords: { left: number; top: number }) => { pos: number } | null;
  };
  if (typeof view?.posAtCoords !== 'function') return true;

  try {
    const hit = view.posAtCoords({ left: x, top: y });
    if (!hit) return false;
    return hit.pos >= rememberedRange.from && hit.pos <= rememberedRange.to;
  } catch {
    return true;
  }
}

/** Resolve the range and push it into the editor so copying has a target. */
function syncCopyRange(editor: Editor): SelectionRange | null {
  const range = resolveCopyRange(editor);
  if (!range) return null;

  const { from, to } = editor.state.selection;
  if (from === range.from && to === range.to) return range;

  const commands = editor.commands as unknown as {
    setTextSelection?: (selection: SelectionRange) => boolean;
  };
  if (typeof commands?.setTextSelection === 'function') {
    try {
      commands.setTextSelection(range);
    } catch {
      // keep the DOM range; serialization below still uses `range`
    }
  }
  return range;
}


/** Copy the current selection as raw markdown text. */
export async function copyRawMarkdown(editor: Editor): Promise<boolean> {
  const range = syncCopyRange(editor);
  if (!range) return false;

  const text = serializeSliceToRawMarkdown(editor, range.from, range.to);
  if (text === null) return false;

  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // fall through to the legacy path
  }
  return copyTextFallback(text);
}

/**
 * Raw copy triggered from the host (context menu entry or the Ctrl+Shift+C
 * keybinding that VS Code intercepts before the webview sees it).
 */
export function copySelectionAsRawMarkdown(editor: Editor): void {
  void copyRawMarkdown(editor).then((ok) => {
    showCopyToast(ok ? '已复制 Raw Markdown' : '没有可复制的内容');
  });
}

function sliceToHtml(editor: Editor, from: number, to: number): string {
  const slice = editor.state.doc.slice(from, to);
  const serializer = DOMSerializer.fromSchema(editor.schema);
  const fragment = serializer.serializeFragment(slice.content);
  const container = document.createElement('div');
  container.appendChild(fragment);
  return container.innerHTML;
}

/**
 * Copy the current selection with its formatting (HTML + plain text).
 * Tries the native copy command first so the rendered styling survives, then
 * falls back to an explicit async clipboard write.
 */
export async function copyFormattedSelection(editor: Editor): Promise<boolean> {
  const range = syncCopyRange(editor);
  if (!range) return false;

  try {
    editor.view.focus();
    if (document.execCommand('copy')) return true;
  } catch {
    // fall through
  }

  const html = sliceToHtml(editor, range.from, range.to);
  const plain = editor.state.doc.textBetween(range.from, range.to, '\n', '\n');

  try {
    const ClipboardItemCtor = (globalThis as { ClipboardItem?: typeof ClipboardItem }).ClipboardItem;
    if (ClipboardItemCtor && navigator.clipboard?.write) {
      await navigator.clipboard.write([
        new ClipboardItemCtor({
          'text/html': new Blob([html], { type: 'text/html' }),
          'text/plain': new Blob([plain], { type: 'text/plain' }),
        }),
      ]);
      return true;
    }
  } catch {
    // fall through
  }

  return copyTextFallback(plain);
}

/** Formatted copy triggered from the host (keybinding or menu). */
export function copySelectionWithFormatting(editor: Editor): void {
  void copyFormattedSelection(editor).then((ok) => {
    showCopyToast(ok ? '已复制（带格式）' : '没有可复制的内容');
  });
}

/* ------------------------------------------------------------------------- *
 * Clipboard context menu
 *
 * VS Code's `webview/context` contributions cannot be relied on here: the host
 * only shows that menu when a `when` clause matches the `data-vscode-context`
 * payload, and `preventDefaultContextMenuItems` then hides the built-in entries.
 * When the clause misses, the user gets an empty (invisible) menu. Rendering the
 * menu inside the webview keeps it deterministic and independent of host state.
 * ------------------------------------------------------------------------- */

const MENU_CLASS = 'editor-copy-menu';

interface CopyMenuItem {
  label: string;
  hint: string;
  run: () => void;
}

/** Close any open copy menu. Safe to call when none is open. */
export function hideCopyMenu(): void {
  document.querySelector(`.${MENU_CLASS}`)?.remove();
}

/** `Cmd` on macOS, `Ctrl` elsewhere. */
const modKeyLabel = (): string =>
  typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform ?? '') ? '⌘' : 'Ctrl+';

function showCopyMenu(x: number, y: number, items: CopyMenuItem[]): void {
  hideCopyMenu();

  const menu = document.createElement('div');
  menu.className = MENU_CLASS;
  menu.setAttribute('role', 'menu');

  for (const item of items) {
    const entry = document.createElement('button');
    entry.type = 'button';
    entry.className = 'editor-copy-menu-item';
    entry.setAttribute('role', 'menuitem');
    entry.textContent = item.label;

    const hint = document.createElement('span');
    hint.className = 'editor-copy-menu-hint';
    hint.textContent = item.hint;
    entry.appendChild(hint);

    // Keep focus in the editor: mousedown outside ProseMirror would otherwise
    // blur the surface and collapse the selection before click fires.
    entry.addEventListener('mousedown', (e) => {
      e.preventDefault();
      e.stopPropagation();
    });
    entry.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      hideCopyMenu();
      item.run();
    });

    menu.appendChild(entry);
  }

  document.body.appendChild(menu);

  // Keep the menu inside the viewport.
  const rect = menu.getBoundingClientRect();
  const left = Math.max(4, Math.min(x, window.innerWidth - rect.width - 8));
  const top = Math.max(4, Math.min(y, window.innerHeight - rect.height - 8));
  menu.style.left = `${left}px`;
  menu.style.top = `${top}px`;
  // Deliberately no focus(): moving focus off ProseMirror would blur the
  // editable surface and can drop the selection the copy action needs.
}

/**
 * Installs the copy affordances for the WYSIWYG editor:
 *   - Ctrl/Cmd+C       -> default rich copy (ProseMirror handles it)
 *   - Ctrl/Cmd+Shift+C -> copy the selection as raw markdown
 *   - right-click      -> in-webview menu with both copy actions
 *
 * The right-click menu only appears over the ProseMirror surface and only while
 * a selection is available, so the editor keeps its normal menu everywhere else.
 *
 * Returns a cleanup function.
 */
export function installEditorCopyControls(editor: Editor, editorRoot: HTMLElement): () => void {
  // Resolve the ProseMirror element lazily: the editor can rebuild its DOM.
  const pmElement = (): HTMLElement =>
    (editor.view?.dom as HTMLElement | undefined) ?? editorRoot;

  /**
   * The copy menu is only valid for a right-click directly inside the editable
   * surface. The comment panel and search box share the outer wrapper and own
   * their own native menu (paste into a textarea, etc.).
   */
  const onEditableSurface = (target: EventTarget | null): boolean => {
    const node = target as Node | null;
    if (!node || !pmElement().contains(node)) return false;
    const el = node instanceof Element ? node : node.parentElement;
    if (!el) return true;
    return el.closest('input, textarea, select') === null;
  };

  const onContextMenu = (e: MouseEvent): void => {
    if (!onEditableSurface(e.target)) {
      hideCopyMenu();
      return;
    }
    // A collapsed selection (or none at all) leaves the host menu untouched, so
    // paste and the built-in cut/copy keep working from a plain caret.
    if (!rangeUnderPointer(editor, e.clientX, e.clientY)) {
      hideCopyMenu();
      return;
    }

    // Suppress the host menu: the outer webview frame skips its own handling
    // once the event is default-prevented. Propagation is left alone so
    // ProseMirror still flushes the DOM selection into its state.
    e.preventDefault();

    showCopyMenu(e.clientX, e.clientY, [
      {
        label: '复制（带格式）',
        hint: `${modKeyLabel()}C`,
        run: () => copySelectionWithFormatting(editor),
      },
      {
        label: '复制 Raw（Markdown）',
        hint: `${modKeyLabel()}Shift+C`,
        run: () => copySelectionAsRawMarkdown(editor),
      },
    ]);
  };

  const onKeyDown = (e: KeyboardEvent): void => {
    if (e.key === 'Escape') {
      hideCopyMenu();
      return;
    }

    const mod = e.metaKey || e.ctrlKey;
    if (!mod || e.altKey) return;
    if (e.key.toLowerCase() !== 'c' || !e.shiftKey) return;

    // Text fields inside the editor wrapper (comment panel, search box) keep
    // their own clipboard behaviour.
    if (!onEditableSurface(e.target)) return;
    if (resolveCopyRange(editor) === null) return;

    e.preventDefault();
    e.stopPropagation();
    copySelectionAsRawMarkdown(editor);
  };

  const onMouseDown = (e: MouseEvent): void => {
    const menu = document.querySelector(`.${MENU_CLASS}`);
    if (!menu) return;
    if (e.target instanceof Node && menu.contains(e.target)) return;
    hideCopyMenu();
  };

  const onViewportChange = (): void => hideCopyMenu();

  document.addEventListener('contextmenu', onContextMenu, true);
  document.addEventListener('keydown', onKeyDown, true);
  document.addEventListener('mousedown', onMouseDown, true);
  document.addEventListener('scroll', onViewportChange, true);
  window.addEventListener('resize', onViewportChange);
  window.addEventListener('blur', onViewportChange);

  return () => {
    document.removeEventListener('contextmenu', onContextMenu, true);
    document.removeEventListener('keydown', onKeyDown, true);
    document.removeEventListener('mousedown', onMouseDown, true);
    document.removeEventListener('scroll', onViewportChange, true);
    window.removeEventListener('resize', onViewportChange);
    window.removeEventListener('blur', onViewportChange);
    hideCopyMenu();
    const toast = document.querySelector(`.${TOAST_CLASS}`);
    if (toast) toast.remove();
  };
}

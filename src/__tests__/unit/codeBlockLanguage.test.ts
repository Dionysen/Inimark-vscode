// @vitest-environment happy-dom

import { Editor } from '@tiptap/core';
import StarterKit from '@tiptap/starter-kit';
import CodeBlockLowlight from '@tiptap/extension-code-block-lowlight';
import { common, createLowlight } from 'lowlight';
import {
  COMMON_LANGUAGES,
  currentCodeBlockInfo,
  filterLanguages,
  installCodeBlockLanguageInput,
  normalizeLanguage,
  setCodeBlockLanguage,
} from '../../webview/codeBlockLanguage';

const lowlight = createLowlight(common);

const CODE_HTML = `
<pre><code class="language-typescript">const x = 1;</code></pre>
<p>after</p>
`;

let editor: Editor;
let controller: { destroy(): void };

function makeEditor(content = CODE_HTML): Editor {
  const el = document.createElement('div');
  document.body.appendChild(el);
  return new Editor({
    element: el,
    extensions: [
      StarterKit.configure({ codeBlock: false }),
      CodeBlockLowlight.configure({ lowlight }),
    ],
    content,
  });
}

function caretInCodeBlock(ed: Editor = editor): void {
  let pos = -1;
  ed.state.doc.descendants((node, p) => {
    if (pos >= 0) return false;
    if (node.type.name === 'codeBlock') {
      pos = p;
      return false;
    }
    return true;
  });
  ed.commands.setTextSelection(pos + 2);
}

function caretOutside(): void {
  editor.commands.setTextSelection(editor.state.doc.content.size - 1);
}

const wrap = (): HTMLDivElement | null => document.querySelector('.code-lang-input');
const field = (): HTMLInputElement | null => document.querySelector('.code-lang-field');
const list = (): HTMLUListElement | null => document.querySelector('.code-lang-suggestions');

async function nextFrame(): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, 32));
}

beforeAll(() => {
  const rect = (): DOMRect =>
    ({
      x: 40,
      y: 60,
      top: 60,
      left: 40,
      right: 360,
      bottom: 220,
      width: 320,
      height: 160,
      toJSON: () => ({}),
    }) as DOMRect;
  Element.prototype.getBoundingClientRect = rect;
});

beforeEach(() => {
  editor = makeEditor();
  caretInCodeBlock();
  controller = installCodeBlockLanguageInput(editor);
});

afterEach(() => {
  controller.destroy();
  editor.destroy();
  document.body.innerHTML = '';
});

describe('filterLanguages / normalizeLanguage', () => {
  it('ranks prefix matches first', () => {
    expect(filterLanguages('type')[0]).toBe('typescript');
  });

  it('includes short aliases and their canonical names', () => {
    const hits = filterLanguages('js');
    expect(hits).toContain('js');
    expect(hits).toContain('javascript');
    // Alias + canonical should rank ahead of other prefix hits like `json`.
    expect(hits.indexOf('js')).toBeLessThan(hits.indexOf('json'));
    expect(hits.indexOf('javascript')).toBeLessThan(hits.indexOf('json'));
  });

  it('returns popular languages when the query is empty', () => {
    const empty = filterLanguages('');
    expect(empty.length).toBeGreaterThan(0);
    expect(COMMON_LANGUAGES).toContain(empty[0]);
  });

  it('normalises language ids', () => {
    expect(normalizeLanguage('  TypeScript ')).toBe('typescript');
    expect(normalizeLanguage('   ')).toBeNull();
  });
});

describe('currentCodeBlockInfo / setCodeBlockLanguage', () => {
  it('reports the language of the focused code block', () => {
    const info = currentCodeBlockInfo(editor);
    expect(info).not.toBeNull();
    expect(info!.language).toBe('typescript');
  });

  it('returns null outside a code block', () => {
    caretOutside();
    expect(currentCodeBlockInfo(editor)).toBeNull();
  });

  it('updates the language attribute', () => {
    const info = currentCodeBlockInfo(editor)!;
    expect(setCodeBlockLanguage(editor, info.pos, 'python')).toBe(true);
    expect(currentCodeBlockInfo(editor)!.language).toBe('python');
  });

  it('clears the language when set to null', () => {
    const info = currentCodeBlockInfo(editor)!;
    setCodeBlockLanguage(editor, info.pos, null);
    expect(currentCodeBlockInfo(editor)!.language).toBe('');
  });
});

describe('installCodeBlockLanguageInput', () => {
  it('shows the language field while the caret is inside a code block', async () => {
    await nextFrame();
    expect(wrap()?.hidden).toBe(false);
    expect(field()?.value).toBe('typescript');
  });

  it('hides the field when the caret leaves the code block', async () => {
    await nextFrame();
    caretOutside();
    await nextFrame();
    expect(wrap()?.hidden).toBe(true);
  });

  it('opens autocomplete suggestions on focus', async () => {
    await nextFrame();
    const input = field()!;
    input.focus();
    input.dispatchEvent(new Event('focus'));
    expect(list()?.hidden).toBe(false);
    expect(list()!.querySelectorAll('.code-lang-suggestion').length).toBeGreaterThan(0);
  });

  it('filters suggestions as the user types', async () => {
    await nextFrame();
    const input = field()!;
    input.focus();
    input.dispatchEvent(new Event('focus'));
    input.value = 'py';
    input.dispatchEvent(new Event('input'));
    const labels = Array.from(list()!.querySelectorAll('.code-lang-suggestion')).map(
      (el) => el.textContent,
    );
    expect(labels).toContain('py');
    expect(labels).toContain('python');
    expect(labels.indexOf('py')).toBeLessThan(labels.indexOf('python'));
  });

  it('applies a suggestion on mousedown', async () => {
    await nextFrame();
    const input = field()!;
    input.focus();
    input.dispatchEvent(new Event('focus'));
    input.value = 'rust';
    input.dispatchEvent(new Event('input'));

    const option = Array.from(list()!.querySelectorAll('.code-lang-suggestion')).find(
      (el) => el.textContent === 'rust',
    ) as HTMLElement;
    option.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }));

    expect(currentCodeBlockInfo(editor)!.language).toBe('rust');
    expect(field()!.value).toBe('rust');
  });

  it('commits the typed value on Enter', async () => {
    await nextFrame();
    const input = field()!;
    input.focus();
    input.dispatchEvent(new Event('focus'));
    // Close the list so Enter commits the raw value instead of a suggestion.
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    input.value = 'Go';
    input.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }),
    );
    expect(currentCodeBlockInfo(editor)!.language).toBe('go');
  });

  it('hides in a read-only editor', async () => {
    editor.setEditable(false);
    await nextFrame();
    expect(wrap()?.hidden).toBe(true);
  });

  it('removes the DOM on destroy', async () => {
    await nextFrame();
    controller.destroy();
    expect(wrap()).toBeNull();
  });
});

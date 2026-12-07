// @vitest-environment happy-dom

import {
  serializeSliceToRawMarkdown,
  copyRawMarkdown,
  copyFormattedSelection,
  copySelectionAsRawMarkdown,
  copySelectionWithFormatting,
  resolveCopyRange,
  liveSelectionRange,
  copySelectionAsHtmlSource,
} from '../../webview/copyToolbar';

interface MockOptions {
  from?: number;
  to?: number;
  serialized?: string;
}

function makeMockEditor({ from = 0, to = 5, serialized = '**bold**' }: MockOptions = {}) {
  const root = document.getElementById('editor')!;
  const pm = document.createElement('div');
  pm.className = 'ProseMirror';
  pm.setAttribute('contenteditable', 'true');
  root.appendChild(pm);

  const selection = { from, to, empty: from >= to };
  const editor = {
    state: {
      selection,
      doc: {
        slice: vi.fn(() => ({ content: 'mock-content' })),
        textBetween: vi.fn(() => 'hello world'),
      },
    },
    schema: { topNodeType: { create: vi.fn((_t: unknown, content: unknown) => ({ content })) } },
    storage: { markdown: { serializer: { serialize: vi.fn(() => serialized) } } },
    chain: () => ({ focus: () => ({ insertContent: () => ({ run: vi.fn() }) }) }),
    commands: { setTextSelection: vi.fn(() => true) },
    view: {
      dom: pm,
      focus: vi.fn(),
      posAtCoords: vi.fn(() => ({ pos: Math.floor((from + to) / 2) })),
      state: { selection },
    },
  };

  return { editor: editor as unknown as import('@tiptap/core').Editor, pm };
}

function rightClick(target: HTMLElement): MouseEvent {
  const ev = new MouseEvent('contextmenu', {
    bubbles: true,
    cancelable: true,
    clientX: 10,
    clientY: 20,
  });
  target.dispatchEvent(ev);
  return ev;
}

beforeEach(() => {
  document.body.innerHTML = '<div id="editor"></div>';
  Object.defineProperty(navigator, 'clipboard', {
    value: { writeText: vi.fn(() => Promise.resolve()) },
    writable: true,
    configurable: true,
  });
  document.execCommand = vi.fn(() => true);
  window.getSelection()?.removeAllRanges();
});

afterEach(() => {
  document.body.innerHTML = '';
  vi.restoreAllMocks();
});

describe('serializeSliceToRawMarkdown', () => {
  it('serializes a non-empty range', () => {
    const { editor } = makeMockEditor({ from: 0, to: 5 });
    expect(serializeSliceToRawMarkdown(editor, 0, 5)).toBe('**bold**');
  });

  it('returns null for an empty range', () => {
    const { editor } = makeMockEditor({ from: 3, to: 3 });
    expect(serializeSliceToRawMarkdown(editor, 3, 3)).toBeNull();
  });

  it('strips a single trailing newline', () => {
    const { editor } = makeMockEditor({ serialized: 'hello\n' });
    expect(serializeSliceToRawMarkdown(editor, 0, 5)).toBe('hello');
  });
});

describe('copyRawMarkdown', () => {
  it('writes raw markdown to the clipboard', async () => {
    const { editor } = makeMockEditor({ from: 0, to: 5 });
    await expect(copyRawMarkdown(editor)).resolves.toBe(true);
    expect(navigator.clipboard.writeText).toHaveBeenCalledWith('**bold**');
  });

  it('returns false when the selection is empty', async () => {
    const { editor } = makeMockEditor({ from: 2, to: 2 });
    await expect(copyRawMarkdown(editor)).resolves.toBe(false);
    expect(navigator.clipboard.writeText).not.toHaveBeenCalled();
  });
});

describe('copyFormattedSelection', () => {
  it('uses the native copy command for a non-empty selection', async () => {
    const { editor } = makeMockEditor({ from: 0, to: 5 });
    await expect(copyFormattedSelection(editor)).resolves.toBe(true);
    expect(document.execCommand).toHaveBeenCalledWith('copy');
  });

  it('is a no-op for a collapsed selection', async () => {
    const { editor } = makeMockEditor({ from: 4, to: 4 });
    await expect(copyFormattedSelection(editor)).resolves.toBe(false);
    expect(document.execCommand).not.toHaveBeenCalled();
  });
});

describe('host-triggered copies', () => {
  it('copySelectionAsRawMarkdown copies and confirms', async () => {
    const { editor } = makeMockEditor({ from: 0, to: 5 });
    copySelectionAsRawMarkdown(editor);

    await vi.waitFor(() => {
      expect(document.querySelector('.editor-copy-toast')).not.toBeNull();
    });
    expect(navigator.clipboard.writeText).toHaveBeenCalledWith('**bold**');
    expect(document.querySelector('.editor-copy-toast')?.textContent).toContain('已复制');
  });

  it('copySelectionAsRawMarkdown reports an empty selection', async () => {
    const { editor } = makeMockEditor({ from: 2, to: 2 });
    copySelectionAsRawMarkdown(editor);

    await vi.waitFor(() => {
      expect(document.querySelector('.editor-copy-toast')?.textContent).toContain('没有可复制的内容');
    });
  });

  it('copySelectionWithFormatting delegates to the native copy', async () => {
    const { editor } = makeMockEditor({ from: 0, to: 5 });
    copySelectionWithFormatting(editor);

    await vi.waitFor(() => {
      expect(document.execCommand).toHaveBeenCalledWith('copy');
    });
  });
});

describe('resolveCopyRange', () => {
  it('prefers the ProseMirror selection when it is non-empty', () => {
    const { editor } = makeMockEditor({ from: 2, to: 9 });
    expect(resolveCopyRange(editor)).toEqual({ from: 2, to: 9 });
  });

  it('falls back to the DOM selection when ProseMirror still looks collapsed', () => {
    const { editor } = makeMockEditor({ from: 4, to: 4 });
    (editor.view as unknown as { posAtDOM: (n: Node, o: number) => number }).posAtDOM = (_n, o) =>
      o === 0 ? 1 : 6;

    const p = document.createElement('p');
    p.textContent = 'hello';
    document.getElementById('editor')!.appendChild(p);

    const range = document.createRange();
    range.setStart(p.firstChild!, 0);
    range.setEnd(p.firstChild!, 5);
    const sel = window.getSelection()!;
    sel.removeAllRanges();
    sel.addRange(range);

    expect(resolveCopyRange(editor)).toEqual({ from: 1, to: 6 });
  });

  it('returns null when nothing is selected anywhere', () => {
    const { editor } = makeMockEditor({ from: 4, to: 4 });
    expect(resolveCopyRange(editor)).toBeNull();
  });
});


describe('copySelectionAsHtmlSource', () => {
  it('reports an empty selection instead of copying HTML', async () => {
    const { editor } = makeMockEditor({ from: 3, to: 3 });
    copySelectionAsHtmlSource(editor);

    await vi.waitFor(() => {
      expect(document.querySelector('.editor-copy-toast')?.textContent).toContain('没有可复制的内容');
    });
    expect(document.execCommand).not.toHaveBeenCalled();
  });
});

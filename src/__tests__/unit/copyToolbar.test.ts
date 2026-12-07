// @vitest-environment happy-dom

import {
  serializeSliceToRawMarkdown,
  copyRawMarkdown,
  copyFormattedSelection,
  copySelectionAsRawMarkdown,
  copySelectionWithFormatting,
  resolveCopyRange,
  liveSelectionRange,
  rangeUnderPointer,
  installEditorCopyControls,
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

describe('installEditorCopyControls', () => {
  it('opens the copy menu on right-click over a selection', () => {
    const { editor, pm } = makeMockEditor({ from: 0, to: 5 });
    const dispose = installEditorCopyControls(editor, document.getElementById('editor')!);

    const ev = rightClick(pm);

    expect(ev.defaultPrevented).toBe(true);
    expect(document.querySelector('.editor-copy-menu')).not.toBeNull();

    dispose();
  });

  it('offers exactly the two copy entries', () => {
    const { editor, pm } = makeMockEditor({ from: 0, to: 5 });
    const dispose = installEditorCopyControls(editor, document.getElementById('editor')!);

    rightClick(pm);

    const labels = Array.from(
      document.querySelectorAll('.editor-copy-menu-item'),
    ).map((el) => el.firstChild?.textContent ?? '');
    expect(labels).toEqual(['复制（带格式）', '复制 Raw（Markdown）']);

    dispose();
  });

  it('leaves the host menu alone when the selection is collapsed', () => {
    const { editor, pm } = makeMockEditor({ from: 3, to: 3 });
    const dispose = installEditorCopyControls(editor, document.getElementById('editor')!);

    const ev = rightClick(pm);

    expect(ev.defaultPrevented).toBe(false);
    expect(document.querySelector('.editor-copy-menu')).toBeNull();

    dispose();
  });

  it('ignores right-clicks on inputs inside the editor wrapper', () => {
    const { editor } = makeMockEditor({ from: 0, to: 5 });
    const dispose = installEditorCopyControls(editor, document.getElementById('editor')!);

    const pm = document.querySelector('.ProseMirror') as HTMLElement;
    const box = document.createElement('textarea');
    pm.appendChild(box);

    const ev = rightClick(box);

    expect(ev.defaultPrevented).toBe(false);
    expect(document.querySelector('.editor-copy-menu')).toBeNull();

    dispose();
  });

  it('ignores right-clicks outside the editor', () => {
    const { editor } = makeMockEditor({ from: 0, to: 5 });
    const dispose = installEditorCopyControls(editor, document.getElementById('editor')!);

    const outside = document.createElement('div');
    document.body.appendChild(outside);

    const ev = rightClick(outside);

    expect(ev.defaultPrevented).toBe(false);
    expect(document.querySelector('.editor-copy-menu')).toBeNull();

    dispose();
  });

  it('copies raw markdown when the raw entry is chosen', async () => {
    const { editor, pm } = makeMockEditor({ from: 0, to: 5 });
    const dispose = installEditorCopyControls(editor, document.getElementById('editor')!);

    rightClick(pm);
    const entries = document.querySelectorAll<HTMLElement>('.editor-copy-menu-item');
    entries[1].dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));

    await vi.waitFor(() => {
      expect(navigator.clipboard.writeText).toHaveBeenCalledWith('**bold**');
    });
    expect(document.querySelector('.editor-copy-menu')).toBeNull();

    dispose();
  });

  it('copies with formatting when the formatted entry is chosen', async () => {
    const { editor, pm } = makeMockEditor({ from: 0, to: 5 });
    const dispose = installEditorCopyControls(editor, document.getElementById('editor')!);

    rightClick(pm);
    const entries = document.querySelectorAll<HTMLElement>('.editor-copy-menu-item');
    entries[0].dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));

    await vi.waitFor(() => {
      expect(document.execCommand).toHaveBeenCalledWith('copy');
    });

    dispose();
  });

  it('closes the menu on Escape', () => {
    const { editor, pm } = makeMockEditor({ from: 0, to: 5 });
    const dispose = installEditorCopyControls(editor, document.getElementById('editor')!);

    rightClick(pm);
    expect(document.querySelector('.editor-copy-menu')).not.toBeNull();

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));

    expect(document.querySelector('.editor-copy-menu')).toBeNull();

    dispose();
  });

  it('closes the menu on a mousedown elsewhere', () => {
    const { editor, pm } = makeMockEditor({ from: 0, to: 5 });
    const dispose = installEditorCopyControls(editor, document.getElementById('editor')!);

    rightClick(pm);
    document.body.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));

    expect(document.querySelector('.editor-copy-menu')).toBeNull();

    dispose();
  });

  it('Ctrl+Shift+C copies the selection as raw markdown', async () => {
    const { editor, pm } = makeMockEditor({ from: 0, to: 5 });
    const dispose = installEditorCopyControls(editor, document.getElementById('editor')!);

    const ev = new KeyboardEvent('keydown', {
      key: 'c',
      ctrlKey: true,
      shiftKey: true,
      bubbles: true,
      cancelable: true,
    });
    pm.dispatchEvent(ev);

    await vi.waitFor(() => {
      expect(navigator.clipboard.writeText).toHaveBeenCalledWith('**bold**');
    });
    expect(ev.defaultPrevented).toBe(true);

    dispose();
  });

  it('plain Ctrl+C is left alone so rich copy still works', () => {
    const { editor, pm } = makeMockEditor({ from: 0, to: 5 });
    const dispose = installEditorCopyControls(editor, document.getElementById('editor')!);

    const ev = new KeyboardEvent('keydown', {
      key: 'c',
      ctrlKey: true,
      bubbles: true,
      cancelable: true,
    });
    pm.dispatchEvent(ev);

    expect(ev.defaultPrevented).toBe(false);
    expect(navigator.clipboard.writeText).not.toHaveBeenCalled();

    dispose();
  });

  it('Ctrl+Shift+C is ignored when focus is outside the editor', () => {
    const { editor } = makeMockEditor({ from: 0, to: 5 });
    const dispose = installEditorCopyControls(editor, document.getElementById('editor')!);

    const input = document.createElement('input');
    document.body.appendChild(input);
    input.focus();

    const ev = new KeyboardEvent('keydown', {
      key: 'c',
      ctrlKey: true,
      shiftKey: true,
      bubbles: true,
      cancelable: true,
    });
    input.dispatchEvent(ev);

    expect(ev.defaultPrevented).toBe(false);
    expect(navigator.clipboard.writeText).not.toHaveBeenCalled();

    dispose();
  });

  it('cleanup removes the menu and listeners', () => {
    const { editor, pm } = makeMockEditor({ from: 0, to: 5 });
    const dispose = installEditorCopyControls(editor, document.getElementById('editor')!);

    rightClick(pm);
    expect(document.querySelector('.editor-copy-menu')).not.toBeNull();

    dispose();
    expect(document.querySelector('.editor-copy-menu')).toBeNull();

    // After cleanup a right-click no longer opens the menu.
    rightClick(pm);
    expect(document.querySelector('.editor-copy-menu')).toBeNull();
  });
});

describe('liveSelectionRange vs resolveCopyRange', () => {
  it('liveSelectionRange ignores a remembered range', () => {
    const { editor } = makeMockEditor({ from: 0, to: 5 });
    expect(liveSelectionRange(editor)).toEqual({ from: 0, to: 5 });
  });

  it('resolveCopyRange falls back to the remembered range once the selection collapses', () => {
    const { editor } = makeMockEditor({ from: 0, to: 5 });
    // Prime the cache with a real selection.
    expect(liveSelectionRange(editor)).toEqual({ from: 0, to: 5 });

    // Simulate the right-click collapsing ProseMirror's selection.
    (editor.state.selection as { from: number; to: number; empty: boolean }).to = 0;
    (editor.state.selection as { empty: boolean }).empty = true;

    expect(liveSelectionRange(editor)).toBeNull();
    expect(resolveCopyRange(editor)).toEqual({ from: 0, to: 5 });
  });
});

describe('rangeUnderPointer', () => {
  it('is true while a live selection exists', () => {
    const { editor } = makeMockEditor({ from: 0, to: 5 });
    expect(rangeUnderPointer(editor, 10, 20)).toBe(true);
  });

  it('is false without any selection', () => {
    const { editor } = makeMockEditor({ from: 2, to: 2 });
    expect(rangeUnderPointer(editor, 10, 20)).toBe(false);
  });

  it('rejects a click outside the remembered range', () => {
    const { editor } = makeMockEditor({ from: 0, to: 5 });
    liveSelectionRange(editor);
    (editor.state.selection as { to: number; empty: boolean }).to = 0;
    (editor.state.selection as { empty: boolean }).empty = true;

    const view = editor.view as unknown as { posAtCoords: () => { pos: number } };
    view.posAtCoords = () => ({ pos: 42 });
    expect(rangeUnderPointer(editor, 10, 20)).toBe(false);
  });
});

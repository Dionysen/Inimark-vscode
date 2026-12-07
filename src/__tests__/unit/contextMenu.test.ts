// @vitest-environment happy-dom

import { installEditorContextMenu, hideEditorContextMenu } from '../../webview/contextMenu';

interface MockOptions {
  from?: number;
  to?: number;
}

function makeMockEditor({ from = 0, to = 5 }: MockOptions = {}) {
  const root = document.getElementById('editor')!;
  const pm = document.createElement('div');
  pm.className = 'ProseMirror';
  pm.setAttribute('contenteditable', 'true');
  root.appendChild(pm);

  const selection = { from, to, empty: from >= to };
  const run = vi.fn(() => true);
  const chainObj = {
    focus: () => chainObj,
    undo: () => chainObj,
    redo: () => chainObj,
    deleteSelection: () => chainObj,
    selectAll: () => chainObj,
    toggleBold: () => chainObj,
    toggleItalic: () => chainObj,
    toggleStrike: () => chainObj,
    toggleCode: () => chainObj,
    toggleBlockquote: () => chainObj,
    toggleBulletList: () => chainObj,
    toggleOrderedList: () => chainObj,
    toggleTaskList: () => chainObj,
    toggleHeading: () => chainObj,
    setParagraph: () => chainObj,
    setCodeBlock: () => chainObj,
    setHorizontalRule: () => chainObj,
    insertTable: () => chainObj,
    insertContent: () => chainObj,
    run,
  };

  const editor = {
    state: {
      selection,
      doc: {
        slice: vi.fn(() => ({ content: 'mock' })),
        textBetween: vi.fn(() => 'hello world'),
      },
    },
    schema: { topNodeType: { create: vi.fn((_t: unknown, content: unknown) => ({ content })) } },
    storage: { markdown: { serializer: { serialize: vi.fn(() => '**bold**') } } },
    chain: () => chainObj,
    commands: { setTextSelection: vi.fn(() => true) },
    getAttributes: vi.fn(() => ({})),
    view: {
      dom: pm,
      focus: vi.fn(),
      posAtCoords: vi.fn(() => ({ pos: Math.floor((from + to) / 2) })),
      state: { selection },
      coordsAtPos: vi.fn(() => ({ left: 0, right: 10, top: 0, bottom: 12 })),
    },
  };

  return { editor: editor as unknown as import('@tiptap/core').Editor, pm, run, chainObj };
}

function rightClick(target: HTMLElement, x = 40, y = 60): MouseEvent {
  const ev = new MouseEvent('contextmenu', {
    bubbles: true,
    cancelable: true,
    clientX: x,
    clientY: y,
  });
  target.dispatchEvent(ev);
  return ev;
}

function menu(): HTMLElement | null {
  return document.querySelector('.editor-ctx-menu');
}

function flyout(): HTMLElement | null {
  return document.querySelector('.editor-ctx-flyout');
}

beforeEach(() => {
  document.body.innerHTML = '<div id="editor"></div>';
  Object.defineProperty(navigator, 'clipboard', {
    value: { writeText: vi.fn(() => Promise.resolve()), readText: vi.fn(() => Promise.resolve('')) },
    writable: true,
    configurable: true,
  });
  document.execCommand = vi.fn(() => true);
  window.getSelection()?.removeAllRanges();
});

afterEach(() => {
  hideEditorContextMenu();
  document.body.innerHTML = '';
  vi.restoreAllMocks();
});

describe('installEditorContextMenu', () => {
  it('opens on right-click inside the editor and suppresses the host menu', () => {
    const { editor, pm } = makeMockEditor();
    const ctrl = installEditorContextMenu(editor, document.getElementById('editor')!);

    const ev = rightClick(pm);

    expect(ev.defaultPrevented).toBe(true);
    expect(menu()).not.toBeNull();
    expect(menu()!.hidden).toBe(false);

    ctrl.destroy();
  });

  it('renders the icon grid rows with labelled buttons', () => {
    const { editor, pm } = makeMockEditor();
    const ctrl = installEditorContextMenu(editor, document.getElementById('editor')!);

    rightClick(pm);

    const rows = menu()!.querySelectorAll('.editor-ctx-icon-row');
    expect(rows.length).toBeGreaterThanOrEqual(3);
    const labels = Array.from(menu()!.querySelectorAll('.editor-ctx-icon-btn')).map((b) =>
      b.getAttribute('aria-label'),
    );
    expect(labels).toContain('粗体');
    expect(labels).toContain('复制（带格式）');
    expect(labels).toContain('查找');

    ctrl.destroy();
  });

  it('offers Heading, Insert, Callout and Copy-as submenus', () => {
    const { editor, pm } = makeMockEditor();
    const ctrl = installEditorContextMenu(editor, document.getElementById('editor')!);

    rightClick(pm);
    const rows = Array.from(menu()!.querySelectorAll('.editor-ctx-row')).map(
      (row) => row.textContent ?? '',
    );
    expect(rows.some((text) => text.includes('标题'))).toBe(true);
    expect(rows.some((text) => text.includes('插入'))).toBe(true);
    expect(rows.some((text) => text.includes('提示框'))).toBe(true);
    expect(rows.some((text) => text.includes('复制为'))).toBe(true);

    ctrl.destroy();
  });

  it('opens the heading flyout on hover with H1-H6 and paragraph', () => {
    const { editor, pm } = makeMockEditor();
    const ctrl = installEditorContextMenu(editor, document.getElementById('editor')!);

    rightClick(pm);
    const headingRow = Array.from(menu()!.querySelectorAll('.editor-ctx-row')).find((row) =>
      row.textContent?.includes('标题'),
    ) as HTMLElement;
    headingRow.dispatchEvent(new MouseEvent('mouseenter', { bubbles: true }));

    expect(flyout()).not.toBeNull();
    expect(flyout()!.hidden).toBe(false);
    const items = Array.from(flyout()!.querySelectorAll('.editor-ctx-item')).map(
      (b) => b.textContent ?? '',
    );
    expect(items.some((t) => t.includes('标题 1'))).toBe(true);
    expect(items.some((t) => t.includes('正文'))).toBe(true);

    ctrl.destroy();
  });

  it('runs the heading command from the flyout and closes the menu', () => {
    const { editor, pm } = makeMockEditor();
    const ctrl = installEditorContextMenu(editor, document.getElementById('editor')!);

    rightClick(pm);
    const headingRow = Array.from(menu()!.querySelectorAll('.editor-ctx-row')).find((row) =>
      row.textContent?.includes('标题'),
    ) as HTMLElement;
    headingRow.dispatchEvent(new MouseEvent('mouseenter', { bubbles: true }));

    const h2 = Array.from(flyout()!.querySelectorAll('.editor-ctx-item')).find((b) =>
      b.textContent?.includes('标题 2'),
    ) as HTMLElement;
    h2.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }));

    expect(menu()!.hidden).toBe(true);

    ctrl.destroy();
  });

  it('runs undo and redo from the icon grid with distinct glyphs', () => {
    const { editor, pm, chainObj } = makeMockEditor();
    const undo = vi.fn(() => chainObj);
    const redo = vi.fn(() => chainObj);
    chainObj.undo = undo;
    chainObj.redo = redo;

    const ctrl = installEditorContextMenu(editor, document.getElementById('editor')!);
    rightClick(pm);

    const undoBtn = menu()!.querySelector('button[aria-label="撤销"]') as HTMLElement;
    const redoBtn = menu()!.querySelector('button[aria-label="重做"]') as HTMLElement;

    // The two glyphs are mirror images, never the same innerHTML.
    expect(undoBtn.innerHTML).not.toBe(redoBtn.innerHTML);

    undoBtn.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }));
    expect(undo).toHaveBeenCalledTimes(1);
    expect(redo).not.toHaveBeenCalled();

    // Choosing an entry closes the menu, so reopen before the redo click.
    rightClick(pm);
    (menu()!.querySelector('button[aria-label="重做"]') as HTMLElement).dispatchEvent(
      new MouseEvent('mousedown', { bubbles: true, cancelable: true }),
    );
    expect(redo).toHaveBeenCalledTimes(1);
    expect(undo).toHaveBeenCalledTimes(1);

    ctrl.destroy();
  });

  it('runs bold from the icon grid', () => {
    const { editor, pm, chainObj } = makeMockEditor();
    const toggleBold = vi.fn(() => chainObj);
    chainObj.toggleBold = toggleBold;

    const ctrl = installEditorContextMenu(editor, document.getElementById('editor')!);
    rightClick(pm);

    const bold = menu()!.querySelector('button[aria-label="粗体"]') as HTMLElement;
    bold.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }));

    expect(toggleBold).toHaveBeenCalled();
    expect(menu()!.hidden).toBe(true);

    ctrl.destroy();
  });

  it('disables selection-dependent actions without a selection', () => {
    const { editor, pm } = makeMockEditor({ from: 3, to: 3 });
    const ctrl = installEditorContextMenu(editor, document.getElementById('editor')!);

    rightClick(pm);

    const copy = menu()!.querySelector('button[aria-label="复制（带格式）"]') as HTMLButtonElement;
    expect(copy.disabled).toBe(true);

    ctrl.destroy();
  });

  it('offers the three copy formats in the Copy-as flyout', () => {
    const { editor, pm } = makeMockEditor();
    const ctrl = installEditorContextMenu(editor, document.getElementById('editor')!);

    rightClick(pm);
    const copyRow = Array.from(menu()!.querySelectorAll('.editor-ctx-row')).find((row) =>
      row.textContent?.includes('复制为'),
    ) as HTMLElement;
    copyRow.dispatchEvent(new MouseEvent('mouseenter', { bubbles: true }));

    const text = flyout()!.textContent ?? '';
    expect(text).toContain('复制（带格式）');
    expect(text).toContain('复制 Raw（Markdown）');
    expect(text).toContain('复制 HTML 源码');
    expect(text).toContain('粘贴为纯文本');

    ctrl.destroy();
  });

  it('offers a Table submenu with row and column actions', () => {
    const { editor, pm } = makeMockEditor();
    const ctrl = installEditorContextMenu(editor, document.getElementById('editor')!);

    rightClick(pm);
    const tableRow = Array.from(menu()!.querySelectorAll('.editor-ctx-row')).find((row) =>
      row.textContent?.includes('表格'),
    ) as HTMLElement;
    tableRow.dispatchEvent(new MouseEvent('mouseenter', { bubbles: true }));

    const labels = Array.from(flyout()!.querySelectorAll('.editor-ctx-item-label')).map(
      (el) => el.textContent ?? '',
    );
    expect(labels).toContain('在下方插入行');
    expect(labels).toContain('在上方插入行');
    expect(labels).toContain('删除行');
    expect(labels).toContain('在右侧插入列');
    expect(labels).toContain('在左侧插入列');
    expect(labels).toContain('删除列');
    expect(labels).toContain('删除表格');

    ctrl.destroy();
  });

  it('disables the table row actions when the caret is outside a table', () => {
    const { editor, pm } = makeMockEditor();
    const ctrl = installEditorContextMenu(editor, document.getElementById('editor')!);

    rightClick(pm);
    const tableRow = Array.from(menu()!.querySelectorAll('.editor-ctx-row')).find((row) =>
      row.textContent?.includes('表格'),
    ) as HTMLElement;
    tableRow.dispatchEvent(new MouseEvent('mouseenter', { bubbles: true }));

    const buttons = Array.from(flyout()!.querySelectorAll('.editor-ctx-item')) as HTMLButtonElement[];
    const rowAction = buttons.find((b) => b.textContent?.includes('在下方插入行'))!;
    expect(rowAction.disabled).toBe(true);

    ctrl.destroy();
  });

  it('copies raw markdown from the Copy-as flyout', async () => {
    const { editor, pm } = makeMockEditor();
    const ctrl = installEditorContextMenu(editor, document.getElementById('editor')!);

    rightClick(pm);
    const copyRow = Array.from(menu()!.querySelectorAll('.editor-ctx-row')).find((row) =>
      row.textContent?.includes('复制为'),
    ) as HTMLElement;
    copyRow.dispatchEvent(new MouseEvent('mouseenter', { bubbles: true }));

    const raw = Array.from(flyout()!.querySelectorAll('.editor-ctx-item')).find((b) =>
      b.textContent?.includes('复制 Raw'),
    ) as HTMLElement;
    raw.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }));

    await vi.waitFor(() => {
      expect(navigator.clipboard.writeText).toHaveBeenCalledWith('**bold**');
    });

    ctrl.destroy();
  });

  it('inserts a NOTE callout from the Callout flyout', () => {
    const { editor, pm, chainObj } = makeMockEditor();
    const insertContent = vi.fn(() => chainObj);
    chainObj.insertContent = insertContent;

    const ctrl = installEditorContextMenu(editor, document.getElementById('editor')!);
    rightClick(pm);

    const calloutRow = Array.from(menu()!.querySelectorAll('.editor-ctx-row')).find((row) =>
      row.textContent?.includes('提示框'),
    ) as HTMLElement;
    calloutRow.dispatchEvent(new MouseEvent('mouseenter', { bubbles: true }));

    const note = Array.from(flyout()!.querySelectorAll('.editor-ctx-item')).find((b) =>
      b.textContent?.includes('NOTE'),
    ) as HTMLElement;
    note.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }));

    expect(insertContent).toHaveBeenCalled();
    const payload = insertContent.mock.calls[0][0] as { type: string; content: unknown[] };
    expect(payload.type).toBe('blockquote');
    expect(JSON.stringify(payload)).toContain('[!NOTE]');

    ctrl.destroy();
  });

  it('keeps the selection alive through the right-press', () => {
    const { editor, pm } = makeMockEditor();
    const ctrl = installEditorContextMenu(editor, document.getElementById('editor')!);

    const down = new MouseEvent("mousedown", {
      button: 2,
      bubbles: true,
      cancelable: true,
      clientX: 20,
      clientY: 20,
    });
    pm.dispatchEvent(down);

    expect(down.defaultPrevented).toBe(true);

    ctrl.destroy();
  });

  it('lets a right-press place the caret when nothing is selected', () => {
    const { editor, pm } = makeMockEditor({ from: 4, to: 4 });
    const ctrl = installEditorContextMenu(editor, document.getElementById('editor')!);

    const down = new MouseEvent("mousedown", {
      button: 2,
      bubbles: true,
      cancelable: true,
      clientX: 20,
      clientY: 20,
    });
    pm.dispatchEvent(down);

    expect(down.defaultPrevented).toBe(false);

    ctrl.destroy();
  });

  it('closes on Escape', () => {
    const { editor, pm } = makeMockEditor();
    const ctrl = installEditorContextMenu(editor, document.getElementById('editor')!);

    rightClick(pm);
    expect(menu()!.hidden).toBe(false);

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(menu()!.hidden).toBe(true);

    ctrl.destroy();
  });

  it('closes on a mousedown outside the menu', () => {
    const { editor, pm } = makeMockEditor();
    const ctrl = installEditorContextMenu(editor, document.getElementById('editor')!);

    rightClick(pm);
    document.body.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));

    expect(menu()!.hidden).toBe(true);

    ctrl.destroy();
  });

  it('ignores right-clicks outside the editor', () => {
    const { editor } = makeMockEditor();
    const ctrl = installEditorContextMenu(editor, document.getElementById('editor')!);

    const outside = document.createElement('div');
    document.body.appendChild(outside);

    const ev = rightClick(outside);
    expect(ev.defaultPrevented).toBe(false);
    // The menu is created lazily, so never opening it leaves no element at all.
    expect(menu()).toBeNull();

    ctrl.destroy();
  });

  it('does not open for right-clicks in a text field inside the editor', () => {
    const { editor } = makeMockEditor();
    const ctrl = installEditorContextMenu(editor, document.getElementById('editor')!);

    const pm = document.querySelector('.ProseMirror') as HTMLElement;
    const box = document.createElement('textarea');
    pm.appendChild(box);

    const ev = rightClick(box);
    expect(ev.defaultPrevented).toBe(false);
    expect(menu()).toBeNull();

    ctrl.destroy();
  });

  it('Ctrl+Shift+C copies raw markdown', async () => {
    const { editor, pm } = makeMockEditor();
    const ctrl = installEditorContextMenu(editor, document.getElementById('editor')!);

    const ev = new KeyboardEvent('keydown', {
      key: 'c',
      ctrlKey: true,
      shiftKey: true,
      bubbles: true,
      cancelable: true,
    });
    pm.dispatchEvent(ev);

    expect(ev.defaultPrevented).toBe(true);
    await vi.waitFor(() => {
      expect(navigator.clipboard.writeText).toHaveBeenCalledWith('**bold**');
    });

    ctrl.destroy();
  });

  it('leaves plain Ctrl+C to ProseMirror', () => {
    const { editor, pm } = makeMockEditor();
    const ctrl = installEditorContextMenu(editor, document.getElementById('editor')!);

    const ev = new KeyboardEvent('keydown', {
      key: 'c',
      ctrlKey: true,
      bubbles: true,
      cancelable: true,
    });
    pm.dispatchEvent(ev);

    expect(ev.defaultPrevented).toBe(false);
    expect(navigator.clipboard.writeText).not.toHaveBeenCalled();

    ctrl.destroy();
  });

  it('destroy removes the menu and all listeners', () => {
    const { editor, pm } = makeMockEditor();
    const ctrl = installEditorContextMenu(editor, document.getElementById('editor')!);

    rightClick(pm);
    expect(menu()).not.toBeNull();

    ctrl.destroy();
    expect(menu()).toBeNull();

    rightClick(pm);
    expect(menu()).toBeNull();
  });
});

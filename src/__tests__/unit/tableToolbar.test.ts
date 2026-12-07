// @vitest-environment happy-dom

import { Editor } from '@tiptap/core';
import StarterKit from '@tiptap/starter-kit';
import Table from '@tiptap/extension-table';
import TableRow from '@tiptap/extension-table-row';
import TableCell from '@tiptap/extension-table-cell';
import TableHeader from '@tiptap/extension-table-header';
import { TableMap } from '@tiptap/pm/tables';
import { installTableToolbar } from '../../webview/tableToolbar';
import { TableShortcutsExtension, currentTableInfo } from '../../webview/tableShortcuts';

const TABLE_HTML = `
<table>
  <tbody>
    <tr><th>A</th><th>B</th></tr>
    <tr><td>1</td><td>2</td></tr>
    <tr><td>3</td><td>4</td></tr>
  </tbody>
</table>
<p>after</p>`;

let editor: Editor;
let controller: { destroy(): void };

function makeEditor(content = TABLE_HTML): Editor {
  const el = document.createElement('div');
  document.body.appendChild(el);
  return new Editor({
    element: el,
    extensions: [
      StarterKit.configure({ codeBlock: false, code: false }),
      Table.configure({ resizable: false }),
      TableRow,
      TableCell,
      TableHeader,
      TableShortcutsExtension,
    ],
    content,
  });
}

function caretAt(ed: Editor, row: number, col: number): void {
  let tablePos = -1;
  ed.state.doc.descendants((node, pos) => {
    if (tablePos >= 0) return false;
    if (node.type.name === 'table') {
      tablePos = pos;
      return false;
    }
    return true;
  });
  const table = ed.state.doc.nodeAt(tablePos)!;
  const map = TableMap.get(table);
  const pos = tablePos + 1 + map.positionAt(row, col, table) + 2;
  ed.commands.setTextSelection(Math.min(pos, ed.state.doc.content.size));
}

const handle = (): HTMLButtonElement | null =>
  document.querySelector('.table-toolbar-handle');
const panel = (): HTMLDivElement | null => document.querySelector('.table-toolbar-panel');

function clickHandle(): void {
  handle()!.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }));
}

function labels(): string[] {
  return Array.from(panel()!.querySelectorAll('.editor-ctx-item-label')).map(
    (el) => el.textContent ?? '',
  );
}

function item(label: string): HTMLButtonElement {
  const found = Array.from(panel()!.querySelectorAll('.editor-ctx-item')).find((el) =>
    el.textContent?.includes(label),
  );
  if (!found) throw new Error(`no menu item ${label}`);
  return found as HTMLButtonElement;
}

function clickItem(label: string): void {
  item(label).dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }));
}

// happy-dom performs no layout, so every rect is 0x0. The toolbar treats a
// zero-sized table as "not rendered" (raw markdown mode hides the surface), so
// give the elements a believable box.
beforeAll(() => {
  const rect = (): DOMRect =>
    ({
      x: 40,
      y: 60,
      top: 60,
      left: 40,
      right: 360,
      bottom: 180,
      width: 320,
      height: 120,
      toJSON: () => ({}),
    }) as DOMRect;
  Element.prototype.getBoundingClientRect = rect;
});

beforeEach(() => {
  editor = makeEditor();
  caretAt(editor, 1, 1);
  controller = installTableToolbar(editor);
});

afterEach(() => {
  controller.destroy();
  editor.destroy();
  document.body.innerHTML = '';
});

/** Refreshes are batched into a frame, so let one pass before asserting. */
async function nextFrame(): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, 32));
}

it('shows the handle only while the caret is inside a table', async () => {
  expect(handle()!.hidden).toBe(false);

  editor.commands.setTextSelection(editor.state.doc.content.size - 1);
  await nextFrame();
  expect(handle()!.hidden).toBe(true);
});

it('shows the handle when hovering a table the caret is not in', async () => {
  // Move the caret out of the table first.
  editor.commands.setTextSelection(editor.state.doc.content.size - 1);
  await nextFrame();
  expect(handle()!.hidden).toBe(true);

  const cell = editor.view.dom.querySelector("td")!;
  cell.dispatchEvent(new MouseEvent("mousemove", { bubbles: true }));
  await nextFrame();
  expect(handle()!.hidden).toBe(false);
});

it('moves the caret into the hovered table before opening the panel', async () => {
  editor.commands.setTextSelection(editor.state.doc.content.size - 1);
  await nextFrame();

  const cell = editor.view.dom.querySelector("td")!;
  cell.dispatchEvent(new MouseEvent("mousemove", { bubbles: true }));
  await nextFrame();

  clickHandle();
  expect(currentTableInfo(editor)).not.toBeNull();
  expect(panel()!.hidden).toBe(false);
});

it('opens a panel with the table commands', () => {
  // The panel is built lazily, so nothing exists before the first open.
  expect(panel()).toBeNull();
  clickHandle();
  expect(panel()!.hidden).toBe(false);
  const all = labels();
  expect(all).toContain('在上方插入行');
  expect(all).toContain('在下方插入行');
  expect(all).toContain('删除行');
  expect(all).toContain('在左侧插入列');
  expect(all).toContain('在右侧插入列');
  expect(all).toContain('删除列');
  expect(all).toContain('合并 / 拆分单元格');
  expect(all).toContain('切换首行表头');
  expect(all).toContain('删除表格');
});

it('reports the current size in the panel title', () => {
  clickHandle();
  expect(panel()!.querySelector('.table-toolbar-title')!.textContent).toBe('表格 3 × 2');
});

it('inserts a row from the panel and keeps it open', () => {
  clickHandle();
  clickItem('在下方插入行');
  expect(currentTableInfo(editor)!.rows).toBe(4);
  expect(panel()!.hidden).toBe(false);
  expect(panel()!.querySelector('.table-toolbar-title')!.textContent).toBe('表格 4 × 2');
});

it('deletes a row from the panel', () => {
  clickHandle();
  clickItem('删除行');
  expect(currentTableInfo(editor)!.rows).toBe(2);
});

it('grows the table with the size steppers', () => {
  clickHandle();
  const steps = Array.from(panel()!.querySelectorAll('.table-toolbar-step')) as HTMLButtonElement[];
  // rows -1, rows +1, cols -1, cols +1
  expect(steps).toHaveLength(4);
  steps[1].dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }));
  expect(currentTableInfo(editor)!.rows).toBe(4);
});

it('disables the minus button at one row', () => {
  const single = makeEditor(
    '<table><tbody><tr><th>A</th></tr></tbody></table><p>x</p>',
  );
  controller.destroy();
  editor.destroy();
  editor = single;
  caretAt(editor, 0, 0);
  controller = installTableToolbar(editor);

  clickHandle();
  const steps = Array.from(panel()!.querySelectorAll('.table-toolbar-step')) as HTMLButtonElement[];
  expect(steps[0].disabled).toBe(true);
});

it('removes the table from the panel', () => {
  clickHandle();
  clickItem('删除表格');
  expect(editor.state.doc.firstChild!.type.name).toBe('paragraph');
});

it('closes on Escape', () => {
  clickHandle();
  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
  expect(panel()!.hidden).toBe(true);
});

it('closes on a mousedown outside the panel', () => {
  clickHandle();
  document.body.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }));
  expect(panel()!.hidden).toBe(true);
});

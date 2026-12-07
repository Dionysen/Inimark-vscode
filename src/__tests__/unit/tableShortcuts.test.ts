// @vitest-environment happy-dom

import { Editor } from '@tiptap/core';
import StarterKit from '@tiptap/starter-kit';
import Table from '@tiptap/extension-table';
import TableRow from '@tiptap/extension-table-row';
import TableCell from '@tiptap/extension-table-cell';
import TableHeader from '@tiptap/extension-table-header';
import {
  TableShortcutsExtension,
  isInsideTable,
  addRowBelow,
  deleteSelectedRows,
  deleteSelectedColumns,
  currentTableInfo,
  insertRow,
  insertColumn,
  setTableSize,
} from '../../webview/tableShortcuts';
import { CellSelection, TableMap } from '@tiptap/pm/tables';

let editor: Editor;

const TABLE_HTML = `
<table>
  <tbody>
    <tr><th>A</th><th>B</th></tr>
    <tr><td>1</td><td>2</td></tr>
    <tr><td>3</td><td>4</td></tr>
  </tbody>
</table>
<p>after</p>`;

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

/** Put the caret into the first cell of the table's body row. */
function caretInFirstCell(ed: Editor): void {
  let target = -1;
  ed.state.doc.descendants((node, pos) => {
    if (target >= 0) return false;
    if (node.type.name === 'tableCell') {
      target = pos + 2;
      return false;
    }
    return true;
  });
  if (target < 0) throw new Error('no table cell in document');
  ed.commands.setTextSelection(target);
}

function tableNode(ed: Editor) {
  return ed.state.doc.firstChild!;
}

function key(name: string, init: KeyboardEventInit): boolean {
  const ev = new KeyboardEvent('keydown', {
    key: name,
    bubbles: true,
    cancelable: true,
    ...init,
  });
  editor.view.dom.dispatchEvent(ev);
  return ev.defaultPrevented;
}

beforeEach(() => {
  editor = makeEditor();
  caretInFirstCell(editor);
});

afterEach(() => {
  editor.destroy();
  document.body.innerHTML = '';
});

describe('table shortcut helpers', () => {
  it('reports whether the caret is inside a table', () => {
    expect(isInsideTable(editor)).toBe(true);

    const outside = editor.state.doc.childCount - 1;
    const p = editor.state.doc.child(outside);
    let pos = 0;
    for (let i = 0; i < outside; i++) pos += editor.state.doc.child(i).nodeSize;
    editor.commands.setTextSelection(pos + 1 + p.nodeSize - 1);
    expect(isInsideTable(editor)).toBe(false);
  });

  it('adds a row through the exported helper', () => {
    const before = tableNode(editor).childCount;
    expect(addRowBelow(editor)).toBe(true);
    expect(tableNode(editor).childCount).toBe(before + 1);
  });

  it('deletes the whole table when the last row would go away', () => {
    const single = makeEditor(
      '<table><tbody><tr><th>A</th></tr><tr><td>1</td></tr></tbody></table><p>x</p>',
    );
    expect(single.state.doc.firstChild!.childCount).toBe(2);
    expect(deleteSelectedRows(single)).toBe(true);
    expect(single.state.doc.firstChild!.childCount).toBe(1);
    expect(deleteSelectedRows(single)).toBe(true);
    // The table is gone, replaced by whatever followed it.
    expect(single.state.doc.firstChild!.type.name).toBe('paragraph');
    single.destroy();
  });

  it('does nothing outside a table', () => {
    const ed = makeEditor('<p>plain text</p>');
    expect(addRowBelow(ed)).toBe(false);
    expect(deleteSelectedRows(ed)).toBe(false);
    ed.destroy();
  });
});

/** Select the whole table as a cell selection. */
function selectWholeTable(ed: Editor): void {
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
  const start = tablePos + 1;
  const anchorCell = start + map.map[0];
  const lastCell = start + map.map[map.map.length - 1];
  ed.view.dispatch(ed.state.tr.setSelection(new CellSelection(ed.state.doc.resolve(anchorCell), ed.state.doc.resolve(lastCell))),
  );
}

describe('deleting with a whole-table selection', () => {
  it('removes the table when every row is selected', () => {
    selectWholeTable(editor);
    expect(deleteSelectedRows(editor)).toBe(true);
    expect(editor.state.doc.firstChild!.type.name).toBe('paragraph');
  });

  it('removes the table when every column is selected', () => {
    selectWholeTable(editor);
    expect(deleteSelectedColumns(editor)).toBe(true);
    expect(editor.state.doc.firstChild!.type.name).toBe('paragraph');
  });

  it('deletes only the selected row when the selection is narrower', () => {
    const before = tableNode(editor).childCount;
    expect(deleteSelectedRows(editor)).toBe(true);
    expect(tableNode(editor).childCount).toBe(before - 1);
  });
});

/** Put the caret inside the cell at table-map coordinates. */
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

/** 0-based table-map coordinates of the caret. */
function caretCell(ed: Editor): { row: number; col: number } {
  const info = currentTableInfo(ed)!;
  return { row: info.row, col: info.col };
}

describe('caret placement after insert', () => {
  it('lands in the row inserted below', () => {
    caretAt(editor, 1, 1);
    expect(insertRow(editor, 'after')).toBe(true);
    expect(caretCell(editor)).toEqual({ row: 2, col: 1 });
  });

  it('lands in the row inserted above', () => {
    caretAt(editor, 1, 0);
    expect(insertRow(editor, 'before')).toBe(true);
    expect(caretCell(editor)).toEqual({ row: 1, col: 0 });
  });

  it('lands in the column inserted to the right', () => {
    caretAt(editor, 1, 0);
    expect(insertColumn(editor, 'after')).toBe(true);
    expect(caretCell(editor)).toEqual({ row: 1, col: 1 });
  });

  it('lands in the column inserted to the left', () => {
    caretAt(editor, 1, 1);
    expect(insertColumn(editor, 'before')).toBe(true);
    expect(caretCell(editor)).toEqual({ row: 1, col: 1 });
  });
});

describe('setTableSize', () => {
  it('grows to an exact size', () => {
    caretAt(editor, 1, 1);
    expect(setTableSize(editor, 5, 4)).toBe(true);
    const info = currentTableInfo(editor)!;
    expect(info.rows).toBe(5);
    expect(info.cols).toBe(4);
  });

  it('shrinks back down', () => {
    caretAt(editor, 1, 1);
    expect(setTableSize(editor, 2, 1)).toBe(true);
    const info = currentTableInfo(editor)!;
    expect(info.rows).toBe(2);
    expect(info.cols).toBe(1);
  });

  it('keeps the cell text while resizing', () => {
    caretAt(editor, 1, 0);
    expect(setTableSize(editor, 4, 3)).toBe(true);
    expect(editor.state.doc.textBetween(0, editor.state.doc.content.size, ' ')).toContain('1');
  });

  it('refuses to shrink below one row and one column', () => {
    caretAt(editor, 1, 1);
    expect(setTableSize(editor, 0, 0)).toBe(true);
    const info = currentTableInfo(editor)!;
    expect(info.rows).toBe(1);
    expect(info.cols).toBe(1);
  });
});

  it('Ctrl+Enter leaves the caret in the new row', () => {
    caretAt(editor, 1, 1);
    expect(key('Enter', { ctrlKey: true })).toBe(true);
    expect(caretCell(editor)).toEqual({ row: 2, col: 1 });
  });

  it('Ctrl+Alt+Enter leaves the caret in the new column', () => {
    caretAt(editor, 1, 0);
    expect(key('Enter', { ctrlKey: true, altKey: true })).toBe(true);
    // The row stays put; only the column moves into the newly inserted one.
    expect(caretCell(editor)).toEqual({ row: 1, col: 1 });
  });

describe('table keyboard shortcuts', () => {
  it('Ctrl+Enter inserts a row below', () => {
    const before = tableNode(editor).childCount;
    expect(key('Enter', { ctrlKey: true })).toBe(true);
    expect(tableNode(editor).childCount).toBe(before + 1);
  });

  it('Ctrl+Shift+Enter inserts a row above', () => {
    const before = tableNode(editor).childCount;
    expect(key('Enter', { ctrlKey: true, shiftKey: true })).toBe(true);
    expect(tableNode(editor).childCount).toBe(before + 1);
    // The inserted row sits above the body row the caret was in (row index 1).
    expect(tableNode(editor).child(1).firstChild!.textContent).toBe('');
  });

  it('Ctrl+Backspace deletes the current row', () => {
    const before = tableNode(editor).childCount;
    expect(key('Backspace', { ctrlKey: true })).toBe(true);
    expect(tableNode(editor).childCount).toBe(before - 1);
  });

  it('Ctrl+Alt+Enter adds a column to the right', () => {
    const before = tableNode(editor).child(0).childCount;
    expect(key('Enter', { ctrlKey: true, altKey: true })).toBe(true);
    expect(tableNode(editor).child(0).childCount).toBe(before + 1);
  });

  it('Ctrl+Alt+Backspace deletes the current column', () => {
    const before = tableNode(editor).child(0).childCount;
    expect(key('Backspace', { ctrlKey: true, altKey: true })).toBe(true);
    expect(tableNode(editor).child(0).childCount).toBe(before - 1);
  });

  it('leaves Ctrl+Enter alone outside a table', () => {
    const ed = makeEditor('<p>plain text</p>');
    editor.destroy();
    editor = ed;
    const ev = new KeyboardEvent('keydown', {
      key: 'Enter',
      ctrlKey: true,
      bubbles: true,
      cancelable: true,
    });
    ed.view.dom.dispatchEvent(ev);
    // StarterKit's HardBreak still owns Mod-Enter outside a table.
    expect(ev.defaultPrevented).toBe(true);
    expect(ed.state.doc.firstChild!.type.name).toBe('paragraph');
  });

  it('does not turn a plain Enter into a new table row', () => {
    const before = tableNode(editor).childCount;
    key('Enter', {});
    // ProseMirror splits the block inside the cell; the row count must not move.
    expect(tableNode(editor).childCount).toBe(before);
  });
});

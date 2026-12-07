import { Extension } from '@tiptap/core';
import type { Editor } from '@tiptap/core';
import type { Node as PMNode } from '@tiptap/pm/model';
import { TextSelection } from '@tiptap/pm/state';
import type { Transaction } from '@tiptap/pm/state';
import {
  TableMap,
  addColumn,
  addRow,
  findTable,
  isInTable,
  selectedRect,
  tableNodeTypes,
} from '@tiptap/pm/tables';

/**
 * Keymap for the table commands, modelled on Typora:
 *
 * | Shortcut                    | Action              |
 * | --------------------------- | ------------------- |
 * | `Mod-Enter`                 | insert row below    |
 * | `Mod-Shift-Enter`           | insert row above    |
 * | `Mod-Backspace`             | delete row          |
 * | `Mod-Alt-Enter`             | insert column right |
 * | `Mod-Alt-Shift-Enter`       | insert column left  |
 * | `Mod-Alt-Backspace`         | delete column       |
 *
 * Values are `prosemirror-keymap` strings, so `Mod` is Cmd on macOS and Ctrl
 * everywhere else. `Mod` + Backspace also deletes a word in a plain text cell;
 * change the entry below if that matters more than the row shortcut.
 */
export const TABLE_SHORTCUT_KEYS = {
  addRowAfter: 'Mod-Enter',
  addRowBefore: 'Mod-Shift-Enter',
  deleteRow: 'Mod-Backspace',
  deleteRowAlt: 'Mod-Shift-Backspace',
  addColumnAfter: 'Mod-Alt-Enter',
  addColumnBefore: 'Mod-Alt-Shift-Enter',
  deleteColumn: 'Mod-Alt-Backspace',
} as const;

interface TableShape {
  rows: number;
  cols: number;
}

/** Position, size and caret location of the table holding the selection. */
export interface TableInfo {
  /** Doc position of the `table` node itself (the position before it). */
  tablePos: number;
  rows: number;
  cols: number;
  /** Selected row range, `top` inclusive. */
  row: number;
  /** Selected column range, `left` inclusive. */
  col: number;
}

/** Row/column count of the table holding the selection, or `null` outside one. */
function tableShape(editor: Editor): TableShape | null {
  // `$from` is missing on stub editors and on a selection that has not been
  // resolved yet; treat both as "not in a table" rather than throwing.
  const selection = editor.state?.selection;
  if (!selection?.$from) return null;
  if (!isInTable(editor.state)) return null;
  const found = findTable(selection.$from);
  if (!found) return null;
  const map = TableMap.get(found.node);
  return { rows: map.height, cols: map.width };
}

/** True when the caret or cell selection sits inside a table. */
export function isInsideTable(editor: Editor): boolean {
  return tableShape(editor) !== null;
}

/**
 * Selected rectangle of the current table, or `null` outside one. `selectedRect`
 * throws for a selection it cannot resolve, so it stays behind a guard.
 */
function selectionRect(editor: Editor): ReturnType<typeof selectedRect> | null {
  if (!tableShape(editor)) return null;
  try {
    return selectedRect(editor.state);
  } catch {
    return null;
  }
}

/** The table node at `tablePos`, or `null` when nothing table-shaped is there. */
function tableAt(editor: Editor, tablePos: number) {
  const node = editor.state.doc.nodeAt(tablePos);
  if (!node || node.type.spec.tableRole !== 'table') return null;
  return node;
}

/**
 * Move the caret into one cell of the transaction. `tablePos` is the position of
 * the `table` node, `row` / `col` are table-map coordinates and get clamped.
 */
/** Doc position of the caret slot inside the cell at `row` / `col`. */
function contentPosOfCell(table: PMNode, tablePos: number, row: number, col: number): number {
  const map = TableMap.get(table);
  const r = Math.min(Math.max(row, 0), map.height - 1);
  const c = Math.min(Math.max(col, 0), map.width - 1);
  return tablePos + 1 + map.positionAt(r, c, table) + 1;
}

function caretInto(tr: Transaction, tablePos: number, row: number, col: number): boolean {
  const table = tr.doc.nodeAt(tablePos);
  if (!table || table.type.spec.tableRole !== 'table') return false;
  const pos = Math.min(contentPosOfCell(table, tablePos, row, col), tr.doc.content.size);
  tr.setSelection(TextSelection.near(tr.doc.resolve(pos), 1)).scrollIntoView();
  return true;
}

/** Table size and caret location, or `null` when the selection is outside one. */
export function currentTableInfo(editor: Editor): TableInfo | null {
  const rect = selectionRect(editor);
  if (!rect) return null;
  return {
    tablePos: rect.tableStart - 1,
    rows: rect.map.height,
    cols: rect.map.width,
    row: rect.top,
    col: rect.left,
  };
}

/**
 * Put the caret back into `tablePos` before a command runs from UI that is not
 * the editor itself (the table toolbar). No-op when it is already there.
 */
export function focusTable(editor: Editor, tablePos: number): boolean {
  const table = tableAt(editor, tablePos);
  if (!table) return false;
  const { state } = editor;
  const found = findTable(state.selection.$from);
  if (found && found.pos === tablePos) return true;
  const pos = Math.min(contentPosOfCell(table, tablePos, 0, 0), state.doc.content.size);
  const selection = TextSelection.near(state.doc.resolve(pos), 1);
  editor.view.dispatch(state.tr.setSelection(selection));
  return true;
}

/**
 * Insert a row and leave the caret inside it, so the user can start typing right
 * away instead of hunting for the new cell.
 */
export function insertRow(editor: Editor, where: 'before' | 'after'): boolean {
  const rect = selectionRect(editor);
  if (!rect) return false;
  const tablePos = rect.tableStart - 1;
  const index = where === 'after' ? rect.bottom : rect.top;
  const tr = editor.state.tr;
  addRow(tr, rect, index);
  caretInto(tr, tablePos, index, rect.left);
  editor.view.dispatch(tr);
  editor.view.focus();
  return true;
}

/** Same as [[insertRow]], for columns. */
export function insertColumn(editor: Editor, where: 'before' | 'after'): boolean {
  const rect = selectionRect(editor);
  if (!rect) return false;
  const tablePos = rect.tableStart - 1;
  const index = where === 'after' ? rect.right : rect.left;
  const tr = editor.state.tr;
  addColumn(tr, rect, index);
  caretInto(tr, tablePos, rect.top, index);
  editor.view.dispatch(tr);
  editor.view.focus();
  return true;
}

export function addRowBelow(editor: Editor): boolean {
  return insertRow(editor, 'after');
}

export function addRowAbove(editor: Editor): boolean {
  return insertRow(editor, 'before');
}

export function addColumnRight(editor: Editor): boolean {
  return insertColumn(editor, 'after');
}

export function addColumnLeft(editor: Editor): boolean {
  return insertColumn(editor, 'before');
}

/**
 * Delete the selected rows. Two cases fall back to removing the whole table:
 * the last remaining row (the schema needs one) and a selection covering every
 * row — `deleteRow` refuses that one silently, so we act first.
 */
export function deleteSelectedRows(editor: Editor): boolean {
  const rect = selectionRect(editor);
  if (!rect) return false;
  const wholeTable = rect.top === 0 && rect.bottom === rect.map.height;
  if (rect.map.height <= 1 || wholeTable) {
    return editor.chain().focus().deleteTable().run();
  }
  return editor.chain().focus().deleteRow().run();
}

/** Same two fallbacks as [[deleteSelectedRows]], for columns. */
export function deleteSelectedColumns(editor: Editor): boolean {
  const rect = selectionRect(editor);
  if (!rect) return false;
  const wholeTable = rect.left === 0 && rect.right === rect.map.width;
  if (rect.map.width <= 1 || wholeTable) {
    return editor.chain().focus().deleteTable().run();
  }
  return editor.chain().focus().deleteColumn().run();
}

export function mergeOrSplitCells(editor: Editor): boolean {
  if (!isInsideTable(editor)) return false;
  return editor.chain().focus().mergeOrSplit().run();
}

export function toggleHeaderRow(editor: Editor): boolean {
  if (!isInsideTable(editor)) return false;
  return editor.chain().focus().toggleHeaderRow().run();
}

export function removeTable(editor: Editor): boolean {
  if (!isInsideTable(editor)) return false;
  return editor.chain().focus().deleteTable().run();
}

/**
 * Grow or shrink the table containing the selection to exactly `rows` x `cols`.
 *
 * The table node is rebuilt in a single transaction instead of running a chain
 * of `addRow` / `addColumn`: those reuse the table map captured before the
 * transaction and mis-map positions once several of them apply in sequence.
 * Existing cell content is carried over; merged cells are flattened, which is
 * the least surprising outcome for an explicit size change.
 */
export function setTableSize(editor: Editor, rows: number, cols: number): boolean {
  const rect = selectionRect(editor);
  if (!rect) return false;

  const targetRows = Math.max(1, Math.floor(rows));
  const targetCols = Math.max(1, Math.floor(cols));
  if (targetRows === rect.map.height && targetCols === rect.map.width) return true;

  const tablePos = rect.tableStart - 1;
  const { table, map } = rect;
  const types = tableNodeTypes(table.type.schema);

  const firstCell =
    table.childCount > 0 && table.child(0).childCount > 0 ? table.child(0).child(0) : null;
  const headerRow = firstCell !== null && firstCell.type === types.header_cell;

  const nextRows: PMNode[] = [];
  for (let r = 0; r < targetRows; r++) {
    const cells: PMNode[] = [];
    for (let c = 0; c < targetCols; c++) {
      let source: PMNode | null = null;

      if (r < map.height && c < map.width) {
        const offset = map.map[r * map.width + c];
        // A merged cell spans several slots; take its content from the slot it
        // actually starts at, and only once.
        const origin = map.findCell(offset);
        if (origin.top === r && origin.left === c) {
          source = table.nodeAt(offset);
        }
      }

      const type = headerRow && r === 0 ? types.header_cell : types.cell;
      const cell = source ? type.createAndFill(null, source.content) : type.createAndFill();
      if (cell) cells.push(cell);
    }
    nextRows.push(types.row.create(null, cells));
  }

  const tr = editor.state.tr;
  tr.replaceWith(tablePos, tablePos + table.nodeSize, types.table.create(table.attrs, nextRows));
  caretInto(
    tr,
    tablePos,
    Math.min(rect.top, targetRows - 1),
    Math.min(rect.left, targetCols - 1),
  );
  editor.view.dispatch(tr);
  editor.view.focus();
  return true;
}

/**
 * Table editing shortcuts. Registered with a high priority so its `Mod-Enter`
 * beats HardBreak's, and its `Mod-Backspace` beats the table extension's
 * "delete the table when every cell is selected" handler.
 */
export const TableShortcutsExtension = Extension.create({
  name: 'tableShortcuts',
  priority: 1000,

  addKeyboardShortcuts() {
    const editor = this.editor;
    return {
      [TABLE_SHORTCUT_KEYS.addRowAfter]: () => addRowBelow(editor),
      [TABLE_SHORTCUT_KEYS.addRowBefore]: () => addRowAbove(editor),
      [TABLE_SHORTCUT_KEYS.deleteRow]: () => deleteSelectedRows(editor),
      [TABLE_SHORTCUT_KEYS.deleteRowAlt]: () => deleteSelectedRows(editor),
      [TABLE_SHORTCUT_KEYS.addColumnAfter]: () => addColumnRight(editor),
      [TABLE_SHORTCUT_KEYS.addColumnBefore]: () => addColumnLeft(editor),
      [TABLE_SHORTCUT_KEYS.deleteColumn]: () => deleteSelectedColumns(editor),
    };
  },
});

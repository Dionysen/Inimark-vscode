import type { Editor } from '@tiptap/core';
import {
  currentTableInfo,
  deleteSelectedColumns,
  deleteSelectedRows,
  focusTable,
  insertColumn,
  insertRow,
  mergeOrSplitCells,
  removeTable,
  setTableSize,
  toggleHeaderRow,
  type TableInfo,
} from './tableShortcuts';

export interface TableToolbarController {
  destroy(): void;
}

const HANDLE_CLASS = 'table-toolbar-handle';
const PANEL_CLASS = 'table-toolbar-panel';

const HANDLE_GAP = 4;
const VIEWPORT_GAP = 4;

function svg(paths: string, size = 14): string {
  return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths}</svg>`;
}

const ICONS = {
  handle: svg(
    '<circle cx="9" cy="6" r="1" fill="currentColor"/><circle cx="15" cy="6" r="1" fill="currentColor"/><circle cx="9" cy="12" r="1" fill="currentColor"/><circle cx="15" cy="12" r="1" fill="currentColor"/><circle cx="9" cy="18" r="1" fill="currentColor"/><circle cx="15" cy="18" r="1" fill="currentColor"/>',
  ),
  rowAbove: svg(
    '<rect x="3" y="9" width="18" height="11" rx="2"/><line x1="3" y1="14" x2="21" y2="14"/><line x1="12" y1="2" x2="12" y2="6"/><line x1="10" y1="4" x2="14" y2="4"/>',
  ),
  rowBelow: svg(
    '<rect x="3" y="4" width="18" height="11" rx="2"/><line x1="3" y1="9" x2="21" y2="9"/><line x1="12" y1="18" x2="12" y2="22"/><line x1="10" y1="20" x2="14" y2="20"/>',
  ),
  rowDelete: svg(
    '<rect x="3" y="6" width="18" height="12" rx="2"/><line x1="3" y1="12" x2="21" y2="12"/><line x1="8" y1="3" x2="16" y2="3"/>',
  ),
  colLeft: svg(
    '<rect x="9" y="3" width="12" height="18" rx="2"/><line x1="15" y1="3" x2="15" y2="21"/><line x1="2" y1="12" x2="6" y2="12"/><line x1="4" y1="10" x2="4" y2="14"/>',
  ),
  colRight: svg(
    '<rect x="3" y="3" width="12" height="18" rx="2"/><line x1="9" y1="3" x2="9" y2="21"/><line x1="18" y1="12" x2="22" y2="12"/><line x1="20" y1="10" x2="20" y2="14"/>',
  ),
  colDelete: svg(
    '<rect x="6" y="3" width="12" height="18" rx="2"/><line x1="12" y1="3" x2="12" y2="21"/><line x1="8" y1="20" x2="16" y2="4"/>',
  ),
  merge: svg(
    '<rect x="3" y="4" width="18" height="16" rx="2"/><line x1="12" y1="4" x2="12" y2="10"/><line x1="12" y1="14" x2="12" y2="20"/>',
  ),
  header: svg(
    '<rect x="3" y="4" width="18" height="16" rx="2"/><rect x="3" y="4" width="18" height="4" rx="2" fill="currentColor" stroke="none"/>',
  ),
  trash: svg(
    '<path d="M3 6h18M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/>',
  ),
  minus: svg('<line x1="5" y1="12" x2="19" y2="12"/>', 12),
  plus: svg('<line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/>', 12),
};

function isMac(): boolean {
  if (typeof navigator === 'undefined') return false;
  return /Mac|iPhone|iPad/.test(navigator.platform ?? '');
}

/** `⌘` on macOS, `Ctrl+` elsewhere. */
function mod(): string {
  return isMac() ? '⌘' : 'Ctrl+';
}

/** `⌥` on macOS, `Alt+` elsewhere. */
function alt(): string {
  return isMac() ? '⌥' : 'Alt+';
}

/**
 * Table handle modelled on Typora: a grip pinned to the table's top-left corner
 * that opens a panel with every table command.
 *
 * The handle is shown while the caret sits inside a table (so it follows the
 * table you are editing) and while the pointer hovers one (so a table can be
 * acted on without clicking into it first). A click then puts the caret into
 * that table before the panel appears, which keeps every command meaningful.
 */
export function installTableToolbar(editor: Editor): TableToolbarController {
  let handle: HTMLButtonElement | null = null;
  let panel: HTMLDivElement | null = null;
  let open = false;

  /** Table the panel is currently acting on. */
  let activeTablePos: number | null = null;
  /** Table under the pointer, when it differs from the caret's table. */
  let hoverTablePos: number | null = null;
  /** What the panel was last built for, so it can be rebuilt when stale. */
  let rendered = { tablePos: -1, rows: 0, cols: 0 };

  function ensureHandle(): HTMLButtonElement {
    if (handle) return handle;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = HANDLE_CLASS;
    btn.innerHTML = ICONS.handle;
    btn.title = '表格操作';
    btn.setAttribute('aria-label', '表格操作');
    btn.setAttribute('aria-expanded', 'false');
    btn.hidden = true;
    btn.addEventListener('mousedown', (e) => {
      // Keep the ProseMirror selection alive while the panel is used.
      e.preventDefault();
      e.stopPropagation();
      toggle();
    });
    document.body.append(btn);
    handle = btn;
    return btn;
  }

  function ensurePanel(): HTMLDivElement {
    if (panel) return panel;
    const el = document.createElement('div');
    el.className = PANEL_CLASS;
    el.setAttribute('role', 'menu');
    el.hidden = true;
    el.addEventListener('mousedown', (e) => e.stopPropagation());
    document.body.append(el);
    panel = el;
    return el;
  }

  function clamp(el: HTMLElement, x: number, y: number): void {
    const rect = el.getBoundingClientRect();
    let left = x;
    let top = y;
    if (left + rect.width > window.innerWidth - VIEWPORT_GAP) {
      left = Math.max(VIEWPORT_GAP, window.innerWidth - rect.width - VIEWPORT_GAP);
    }
    if (left < VIEWPORT_GAP) left = VIEWPORT_GAP;
    if (top + rect.height > window.innerHeight - VIEWPORT_GAP) top = y - rect.height;
    if (top < VIEWPORT_GAP) top = VIEWPORT_GAP;
    el.style.left = `${left}px`;
    el.style.top = `${top}px`;
  }

  /** The DOM element wrapping the table at `tablePos`, if rendered. */
  function tableDom(tablePos: number): HTMLElement | null {
    try {
      const dom = editor.view.nodeDOM(tablePos);
      if (!(dom instanceof HTMLElement)) return null;
      if (dom.tagName === 'TABLE') return dom;
      return (dom.querySelector('table') as HTMLElement | null) ?? dom;
    } catch {
      return null;
    }
  }

  /** Doc position of the table containing `el`, or `null` when there is none. */
  function tablePosFromDom(el: Element): number | null {
    const tableEl = el.closest('table');
    if (!tableEl) return null;
    if (!(editor.view.dom as HTMLElement).contains(tableEl)) return null;
    try {
      const $pos = editor.state.doc.resolve(editor.view.posAtDOM(tableEl, 0));
      for (let d = $pos.depth; d >= 0; d--) {
        if ($pos.node(d).type.spec.tableRole === 'table') {
          return d === 0 ? 0 : $pos.before(d);
        }
      }
    } catch {
      return null;
    }
    return null;
  }

  /** Size of the table at `tablePos`, with `0 / 0` as the assumed caret cell. */
  function infoForTable(tablePos: number): TableInfo | null {
    const table = editor.state.doc.nodeAt(tablePos);
    if (!table || table.type.spec.tableRole !== 'table') return null;
    let rows = table.childCount;
    let cols = 0;
    const firstRow = table.firstChild;
    if (firstRow) {
      for (let i = 0; i < firstRow.childCount; i++) {
        const span = firstRow.child(i).attrs.colspan;
        cols += typeof span === 'number' && span > 0 ? span : 1;
      }
    }
    return { tablePos, rows, cols, row: 0, col: 0 };
  }

  /** The table the handle should currently sit on. */
  function targetInfo(): TableInfo | null {
    const caret = currentTableInfo(editor);
    if (hoverTablePos !== null && (!caret || caret.tablePos !== hoverTablePos)) {
      return infoForTable(hoverTablePos) ?? caret;
    }
    return caret;
  }

  function itemButton(opts: {
    label: string;
    icon?: string;
    hint?: string;
    danger?: boolean;
    run: () => void;
  }): HTMLButtonElement {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'editor-ctx-item';
    btn.setAttribute('role', 'menuitem');
    if (opts.danger) btn.classList.add('is-danger');

    if (opts.icon) {
      const icon = document.createElement('span');
      icon.className = 'editor-ctx-item-icon';
      icon.innerHTML = opts.icon;
      btn.append(icon);
    }

    const label = document.createElement('span');
    label.className = 'editor-ctx-item-label';
    label.textContent = opts.label;
    btn.append(label);

    if (opts.hint) {
      const hint = document.createElement('span');
      hint.className = 'editor-ctx-item-hint';
      hint.textContent = opts.hint;
      btn.append(hint);
    }

    btn.addEventListener('mousedown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      opts.run();
    });
    return btn;
  }

  function divider(): HTMLElement {
    const el = document.createElement('div');
    el.className = 'editor-ctx-divider';
    return el;
  }

  function sizeRow(info: TableInfo, axis: 'rows' | 'cols'): HTMLElement {
    const row = document.createElement('div');
    row.className = 'table-toolbar-size';

    const label = document.createElement('span');
    label.className = 'table-toolbar-size-label';
    label.textContent = axis === 'rows' ? '行数' : '列数';

    const current = axis === 'rows' ? info.rows : info.cols;

    const value = document.createElement('span');
    value.className = 'table-toolbar-size-value';
    value.textContent = String(current);

    const step = (delta: number): HTMLButtonElement => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'table-toolbar-step';
      btn.innerHTML = delta > 0 ? ICONS.plus : ICONS.minus;
      btn.setAttribute('aria-label', `${axis === 'rows' ? '行数' : '列数'}${delta > 0 ? '加一' : '减一'}`);
      if (current + delta < 1) {
        btn.disabled = true;
        btn.classList.add('is-disabled');
      }
      btn.addEventListener('mousedown', (e) => {
        e.preventDefault();
        e.stopPropagation();
        if (btn.disabled) return;
        const nextRows = axis === 'rows' ? current + delta : info.rows;
        const nextCols = axis === 'cols' ? current + delta : info.cols;
        run(() => setTableSize(editor, nextRows, nextCols));
      });
      return btn;
    };

    row.append(label, step(-1), value, step(1));
    return row;
  }

  /**
   * Run a table command against the active table and rebuild the panel so the
   * counters stay honest. Pressing a panel button never steals the caret, so the
   * command still has a valid cell selection; `focusTable` is a safety net for
   * the hover case, where the caret started outside the table.
   */
  function run(command: () => boolean): void {
    const caret = currentTableInfo(editor);
    const tablePos = caret?.tablePos ?? activeTablePos;
    if (tablePos == null) return;
    if (caret?.tablePos !== tablePos) focusTable(editor, tablePos);
    command();
    refresh();
  }

  function renderPanel(info: TableInfo): void {
    const el = ensurePanel();
    rendered = { tablePos: info.tablePos, rows: info.rows, cols: info.cols };
    el.replaceChildren();

    const title = document.createElement('div');
    title.className = 'table-toolbar-title';
    title.textContent = `表格 ${info.rows} × ${info.cols}`;
    el.append(title);

    el.append(
      itemButton({
        label: '在上方插入行',
        hint: `${mod()}Shift+Enter`,
        icon: ICONS.rowAbove,
        run: () => run(() => insertRow(editor, 'before')),
      }),
      itemButton({
        label: '在下方插入行',
        hint: `${mod()}Enter`,
        icon: ICONS.rowBelow,
        run: () => run(() => insertRow(editor, 'after')),
      }),
      itemButton({
        label: '删除行',
        hint: `${mod()}Backspace`,
        icon: ICONS.rowDelete,
        run: () => run(() => deleteSelectedRows(editor)),
      }),
      divider(),
      itemButton({
        label: '在左侧插入列',
        hint: `${mod()}Shift+${alt()}Enter`,
        icon: ICONS.colLeft,
        run: () => run(() => insertColumn(editor, 'before')),
      }),
      itemButton({
        label: '在右侧插入列',
        hint: `${mod()}${alt()}Enter`,
        icon: ICONS.colRight,
        run: () => run(() => insertColumn(editor, 'after')),
      }),
      itemButton({
        label: '删除列',
        hint: `${mod()}${alt()}Backspace`,
        icon: ICONS.colDelete,
        run: () => run(() => deleteSelectedColumns(editor)),
      }),
      divider(),
      itemButton({
        label: '合并 / 拆分单元格',
        icon: ICONS.merge,
        run: () => run(() => mergeOrSplitCells(editor)),
      }),
      itemButton({
        label: '切换首行表头',
        icon: ICONS.header,
        run: () => run(() => toggleHeaderRow(editor)),
      }),
      divider(),
      sizeRow(info, 'rows'),
      sizeRow(info, 'cols'),
      divider(),
      itemButton({
        label: '删除表格',
        icon: ICONS.trash,
        danger: true,
        run: () => run(() => removeTable(editor)),
      }),
    );

    el.hidden = false;
    positionPanel();
  }

  /** Pin the panel under the handle, keeping it inside the viewport. */
  function positionPanel(): void {
    if (!panel || panel.hidden) return;
    const anchor = handle?.getBoundingClientRect();
    const left = anchor ? anchor.left : VIEWPORT_GAP;
    const top = anchor ? anchor.bottom + HANDLE_GAP : VIEWPORT_GAP;
    panel.style.left = `${left}px`;
    panel.style.top = `${top}px`;
    clamp(panel, left, top);
  }

  function hidePanel(): void {
    open = false;
    if (panel) {
      panel.hidden = true;
      panel.replaceChildren();
    }
    rendered = { tablePos: -1, rows: 0, cols: 0 };
    handle?.setAttribute('aria-expanded', 'false');
  }

  function hideAll(): void {
    hidePanel();
    if (handle) handle.hidden = true;
  }

  function toggle(): void {
    const info = targetInfo();
    if (!info) {
      hideAll();
      return;
    }
    if (open) {
      hidePanel();
      return;
    }

    // The handle may belong to a table the caret is not in yet (hover case).
    // Put the caret there first so row/column commands act on that table.
    const caret = currentTableInfo(editor);
    if (!caret || caret.tablePos !== info.tablePos) {
      focusTable(editor, info.tablePos);
    }

    open = true;
    activeTablePos = info.tablePos;
    handle?.setAttribute('aria-expanded', 'true');
    renderPanel(targetInfo() ?? info);
  }

  /** Reposition the handle and, when open, the panel. */
  function refresh(): void {
    // Read-only documents (raw markdown preview) should not offer editing UI.
    if (!editor.isEditable) {
      hideAll();
      return;
    }

    const info = targetInfo();
    if (!info) {
      hideAll();
      return;
    }
    const dom = tableDom(info.tablePos);
    if (!dom) {
      hideAll();
      return;
    }

    const rect = dom.getBoundingClientRect();
    if (rect.width === 0 && rect.height === 0) {
      hideAll();
      return;
    }

    const btn = ensureHandle();
    btn.hidden = false;

    let left = rect.left - 24;
    let top = rect.top - 2;
    if (left < VIEWPORT_GAP) {
      // No room to the left of the table: sit just inside its top-left corner.
      left = Math.max(VIEWPORT_GAP, rect.left + 4);
      top = rect.top + 2;
    }
    btn.style.left = `${left}px`;
    btn.style.top = `${top}px`;

    if (open) {
      if (rendered.tablePos !== info.tablePos || rendered.rows !== info.rows || rendered.cols !== info.cols) {
        renderPanel(info);
      } else {
        positionPanel();
      }
    }
  }

  const onOutsideMouseDown = (e: MouseEvent): void => {
    if (!open) return;
    const target = e.target as Node | null;
    if (!target) return;
    if (panel?.contains(target) || handle?.contains(target)) return;
    hidePanel();
  };

  const onKeyDown = (e: KeyboardEvent): void => {
    if (!open || e.key !== 'Escape') return;
    e.preventDefault();
    e.stopPropagation();
    hidePanel();
    editor.view.focus();
  };

  // `mousemove` is a hot path, so the hover state is keyed on the table element:
  // repeated moves over the same table cost one `closest` call and nothing else.
  let hoverTableEl: HTMLElement | null = null;

  const onMouseMove = (e: MouseEvent): void => {
    const target = e.target as Node | null;
    if (!target || panel?.contains(target) || handle?.contains(target)) return;
    const el = target instanceof Element ? target : target.parentElement;
    if (!el) return;

    const tableEl = el.closest("table");
    if (tableEl === hoverTableEl) return;
    hoverTableEl = tableEl;

    const next = tableEl ? tablePosFromDom(tableEl) : null;
    if (next === hoverTablePos) return;
    hoverTablePos = next;
    if (next === null && !open) hideAll();
    refresh();
  };

  const onMouseLeaveEditor = (): void => {
    hoverTableEl = null;
    if (hoverTablePos === null) return;
    hoverTablePos = null;
    if (!open) refresh();
  };

  // Scroll and resize move the table under a `position: fixed` handle, so the
  // handle (and an open panel) follow it instead of closing.
  const onViewportChange = (): void => refresh();

  let frame: number | null = null;
  const onTransaction = (): void => {
    if (frame != null) return;
    frame = requestAnimationFrame(() => {
      frame = null;
      refresh();
    });
  };

  editor.on('transaction', onTransaction);
  editor.on('selectionUpdate', onTransaction);
  document.addEventListener('mousedown', onOutsideMouseDown, true);
  document.addEventListener('keydown', onKeyDown, true);
  document.addEventListener('mousemove', onMouseMove, true);
  editor.view.dom.addEventListener('mouseleave', onMouseLeaveEditor);
  document.addEventListener('scroll', onViewportChange, true);
  window.addEventListener('resize', onViewportChange);

  // Render immediately, then once more after the first paint so the measured
  // table rectangle accounts for web fonts and images loading in.
  refresh();
  requestAnimationFrame(() => refresh());

  return {
    destroy() {
      editor.off('transaction', onTransaction);
      editor.off('selectionUpdate', onTransaction);
      document.removeEventListener('mousedown', onOutsideMouseDown, true);
      document.removeEventListener('keydown', onKeyDown, true);
      document.removeEventListener('mousemove', onMouseMove, true);
      editor.view.dom.removeEventListener('mouseleave', onMouseLeaveEditor);
      document.removeEventListener('scroll', onViewportChange, true);
      window.removeEventListener('resize', onViewportChange);
      if (frame != null) cancelAnimationFrame(frame);
      handle?.remove();
      panel?.remove();
      handle = null;
      panel = null;
    },
  };
}

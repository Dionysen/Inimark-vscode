import type { Editor } from '@tiptap/core';
import { openSearchBar } from './searchBar';
import { showLinkDialog } from './linkDialog';
import {
  addColumnLeft,
  addColumnRight,
  addRowAbove,
  addRowBelow,
  deleteSelectedColumns,
  deleteSelectedRows,
  isInsideTable,
  mergeOrSplitCells,
  removeTable,
  toggleHeaderRow,
} from './tableShortcuts';
import {
  copyFormattedSelection,
  copySelectionAsHtmlSource,
  copySelectionAsRawMarkdown,
  copySelectionWithFormatting,
  liveSelectionRange,
  showCopyToast,
} from './copyToolbar';

export interface EditorContextMenuOptions {
  /** Open the find bar. Defaults to the built-in search bar. */
  onOpenSearch?: () => void;
}

export interface EditorContextMenuController {
  destroy(): void;
}

const MENU_CLASS = 'editor-ctx-menu';
const FLYOUT_CLASS = 'editor-ctx-flyout';

/** Remove any open menu. Safe to call when none is open. */
export function hideEditorContextMenu(): void {
  if (typeof document === 'undefined') return;
  document.querySelectorAll(`.${MENU_CLASS}, .${FLYOUT_CLASS}`).forEach((el) => el.remove());
}

/* ------------------------------------------------------------------------- *
 * Icons (inline SVG, currentColor so they follow the VS Code theme)
 * ------------------------------------------------------------------------- */

function svg(paths: string, size = 18): string {
  return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths}</svg>`;
}

function badge(text: string): string {
  return `<span class="editor-ctx-badge">${text}</span>`;
}

const ICONS = {
  undo: svg('<path d="M9 14 4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/>', 16),
  redo: svg('<path d="m15 14 5-5-5-5"/><path d="M20 9H9.5a5.5 5.5 0 0 0 0 11H13"/>', 16),
  cut: svg(
    '<circle cx="6" cy="6" r="3"/><circle cx="6" cy="18" r="3"/><line x1="20" y1="4" x2="8.12" y2="15.88"/><line x1="14.47" y1="14.48" x2="20" y2="20"/><line x1="8.12" y1="8.12" x2="12" y2="12"/>',
  ),
  copy: svg(
    '<rect x="9" y="9" width="13" height="13" rx="2" ry="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>',
  ),
  paste: svg(
    '<path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/><rect x="8" y="2" width="8" height="4" rx="1" ry="1"/>',
  ),
  trash: svg(
    '<path d="M3 6h18M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/>',
  ),
  search: svg('<circle cx="11" cy="11" r="7"/><line x1="20" y1="20" x2="16.65" y2="16.65"/>'),
  selectAll: svg(
    '<path d="M8 3H5a2 2 0 0 0-2 2v3M16 3h3a2 2 0 0 1 2 2v3M8 21H5a2 2 0 0 1-2-2v-3M16 21h3a2 2 0 0 0 2-2v-3"/>',
  ),
  bold: svg('<path d="M6 4h8a4 4 0 0 1 4 4 4 4 0 0 1-4 4H6z"/><path d="M6 12h9a4 4 0 0 1 4 4 4 4 0 0 1-4 4H6z"/>'),
  italic: svg(
    '<line x1="19" y1="4" x2="10" y2="4"/><line x1="14" y1="20" x2="5" y2="20"/><line x1="15" y1="4" x2="9" y2="20"/>',
  ),
  strike: svg(
    '<path d="M16 4H9a3 3 0 0 0-2.83 4"/><path d="M14 12a4 4 0 0 1 0 8H6"/><line x1="4" y1="12" x2="20" y2="12"/>',
  ),
  inlineCode: svg('<polyline points="16 18 22 12 16 6"/><polyline points="8 6 2 12 8 18"/>'),
  codeBlock: svg(
    '<rect x="3" y="3" width="18" height="18" rx="2"/><polyline points="15 10 18 12 15 14"/><polyline points="9 10 6 12 9 14"/>',
  ),
  link: svg(
    '<path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/>',
  ),
  quote: svg(
    '<path d="M3 21c3 0 7-1 7-8V5c0-1.25-.756-2.017-2-2H4c-1.25 0-2 .75-2 1.972V11c0 1.25.75 2 2 2 1 0 1 0 1 1v1c0 1-1 2-2 2s-1 .008-1 1.031V21z"/><path d="M15 21c3 0 7-1 7-8V5c0-1.25-.757-2.017-2-2h-4c-1.25 0-2 .75-2 1.972V11c0 1.25.75 2 2 2h.75c0 2.25.25 4-2.75 4v3z"/>',
  ),
  listUnordered: svg(
    '<line x1="8" y1="6" x2="21" y2="6"/><line x1="8" y1="12" x2="21" y2="12"/><line x1="8" y1="18" x2="21" y2="18"/><circle cx="4" cy="6" r="1" fill="currentColor"/><circle cx="4" cy="12" r="1" fill="currentColor"/><circle cx="4" cy="18" r="1" fill="currentColor"/>',
  ),
  listOrdered: svg(
    '<line x1="10" y1="6" x2="21" y2="6"/><line x1="10" y1="12" x2="21" y2="12"/><line x1="10" y1="18" x2="21" y2="18"/><text x="2" y="8" font-size="7" fill="currentColor" stroke="none" font-family="sans-serif">1</text><text x="2" y="14" font-size="7" fill="currentColor" stroke="none" font-family="sans-serif">2</text><text x="2" y="20" font-size="7" fill="currentColor" stroke="none" font-family="sans-serif">3</text>',
  ),
  taskList: svg(
    '<polyline points="9 11 12 14 22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/>',
  ),
  heading: svg('<path d="M6 4v16M18 4v16M6 12h12"/>'),
  plus: svg('<line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/>'),
  chevronRight: svg('<polyline points="9 18 15 12 9 6"/>', 12),
  image: svg(
    '<rect x="3" y="3" width="18" height="18" rx="2" ry="2"/><circle cx="8.5" cy="8.5" r="1.5"/><polyline points="21 15 16 10 5 21"/>',
    16,
  ),
  minus: svg('<line x1="5" y1="12" x2="19" y2="12"/>', 16),
  table: svg(
    '<rect x="3" y="3" width="18" height="18" rx="2"/><line x1="3" y1="9" x2="21" y2="9"/><line x1="3" y1="15" x2="21" y2="15"/><line x1="9" y1="3" x2="9" y2="21"/><line x1="15" y1="3" x2="15" y2="21"/>',
    16,
  ),
  tableRow: svg(
    '<rect x="3" y="4" width="18" height="16" rx="2"/><line x1="3" y1="10" x2="21" y2="10"/><line x1="3" y1="15" x2="21" y2="15"/>',
    16,
  ),
  tableColumn: svg(
    '<rect x="3" y="4" width="18" height="16" rx="2"/><line x1="9" y1="4" x2="9" y2="20"/><line x1="15" y1="4" x2="15" y2="20"/>',
    16,
  ),
  tableAdd: svg(
    '<rect x="3" y="4" width="12" height="16" rx="2"/><line x1="3" y1="10" x2="15" y2="10"/><line x1="19" y1="8" x2="19" y2="16"/><line x1="15" y1="12" x2="23" y2="12"/>',
    16,
  ),
  tableDelete: svg(
    '<rect x="3" y="4" width="12" height="16" rx="2"/><line x1="3" y1="10" x2="15" y2="10"/><line x1="15" y1="12" x2="23" y2="12"/>',
    16,
  ),
  merge: svg(
    '<rect x="3" y="4" width="18" height="16" rx="2"/><line x1="12" y1="4" x2="12" y2="10"/><line x1="12" y1="14" x2="12" y2="20"/>',
    16,
  ),
  headerRow: svg(
    '<rect x="3" y="4" width="18" height="16" rx="2"/><rect x="3" y="4" width="18" height="4" rx="2" fill="currentColor" stroke="none"/>',
    16,
  ),
  clock: svg('<circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/>', 16),
  clipboardAs: svg(
    '<rect x="9" y="9" width="13" height="13" rx="2" ry="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/><path d="M13 13h5"/>',
  ),
};

/** GitHub alert kinds, mirroring `gfmAlert.ts`. */
const CALLOUT_ICONS: Record<string, string> = {
  note: svg(
    '<circle cx="12" cy="12" r="9"/><line x1="12" y1="11" x2="12" y2="16"/><circle cx="12" cy="8" r="0.6" fill="currentColor" stroke="none"/>',
    16,
  ),
  tip: svg('<path d="M9 18h6M10 22h4M12 2a7 7 0 0 0-4 12.7V17h8v-2.3A7 7 0 0 0 12 2z"/>', 16),
  important: svg(
    '<circle cx="12" cy="12" r="9"/><line x1="12" y1="7" x2="12" y2="13"/><circle cx="12" cy="16.5" r="0.6" fill="currentColor" stroke="none"/>',
    16,
  ),
  warning: svg(
    '<path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><circle cx="12" cy="16.5" r="0.6" fill="currentColor" stroke="none"/>',
    16,
  ),
  caution: svg(
    '<path d="m8 2 10 10-10 10H2V2z"/><line x1="8" y1="9" x2="8" y2="13"/><circle cx="8" cy="16.5" r="0.6" fill="currentColor" stroke="none"/>',
    16,
  ),
};

/* ------------------------------------------------------------------------- *
 * Model
 * ------------------------------------------------------------------------- */

interface IconAction {
  label: string;
  hint?: string;
  icon: string;
  disabled?: boolean;
  run: () => void;
}

interface FlyoutLeaf {
  kind: 'item';
  label: string;
  hint?: string;
  icon?: string;
  disabled?: boolean;
  run: () => void;
}

type FlyoutEntry = FlyoutLeaf | { kind: 'divider' };

interface FlyoutRow {
  label: string;
  icon: string;
  items: FlyoutEntry[];
}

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

function formatNow(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

function insertCallout(editor: Editor, kind: string): void {
  editor
    .chain()
    .focus()
    .insertContent({
      type: 'blockquote',
      content: [
        { type: 'paragraph', content: [{ type: 'text', text: `[!${kind}]` }] },
        { type: 'paragraph' },
      ],
    })
    .run();
}

async function cutSelection(editor: Editor): Promise<void> {
  editor.view.focus();
  try {
    if (document.execCommand('cut')) return;
  } catch {
    // fall through
  }
  const copied = await copyFormattedSelection(editor);
  if (!copied) {
    showCopyToast('没有可剪切的内容');
    return;
  }
  editor.chain().focus().deleteSelection().run();
}

async function pasteFromClipboard(editor: Editor): Promise<void> {
  const view = editor.view as unknown as {
    pasteText?: (text: string) => boolean;
    pasteHTML?: (html: string) => boolean;
  };
  const clip = typeof navigator !== 'undefined' ? navigator.clipboard : undefined;

  try {
    if (clip && typeof clip.read === 'function' && typeof view.pasteHTML === 'function') {
      for (const item of await clip.read()) {
        if (!item.types.includes('text/html')) continue;
        const html = await (await item.getType('text/html')).text();
        editor.view.focus();
        if (view.pasteHTML(html)) return;
        break;
      }
    }
  } catch {
    // fall through to plain text
  }

  try {
    if (clip && typeof clip.readText === 'function') {
      const text = await clip.readText();
      if (text && typeof view.pasteText === 'function') {
        editor.view.focus();
        view.pasteText(text);
        return;
      }
    }
  } catch {
    // fall through to the toast
  }

  showCopyToast('无法读取剪贴板，请用 ' + mod() + 'V 粘贴');
}

async function pasteAsPlainText(editor: Editor): Promise<void> {
  const view = editor.view as unknown as { pasteText?: (text: string) => boolean };
  try {
    const text = await navigator.clipboard.readText();
    if (!text) return;
    editor.view.focus();
    if (typeof view.pasteText === 'function') view.pasteText(text);
  } catch {
    showCopyToast('无法读取剪贴板，请用 ' + mod() + 'Shift+V 粘贴');
  }
}

/** Single-field prompt for the image insert action. */
function promptText(title: string, placeholder: string): Promise<string | null> {
  return new Promise((resolve) => {
    const overlay = document.createElement('div');
    overlay.className = 'editor-ctx-prompt';

    const label = document.createElement('div');
    label.className = 'editor-ctx-prompt-label';
    label.textContent = title;

    const input = document.createElement('input');
    input.className = 'editor-ctx-prompt-input';
    input.type = 'text';
    input.placeholder = placeholder;

    overlay.append(label, input);
    document.body.append(overlay);

    let settled = false;
    const finish = (value: string | null): void => {
      if (settled) return;
      settled = true;
      overlay.remove();
      document.removeEventListener('keydown', onKey, true);
      resolve(value);
    };
    function onKey(e: KeyboardEvent): void {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        finish(null);
      } else if (e.key === 'Enter') {
        e.preventDefault();
        e.stopPropagation();
        finish(input.value.trim());
      }
    }
    overlay.addEventListener('mousedown', (e) => e.stopPropagation());
    document.addEventListener('keydown', onKey, true);

    input.focus();
  });
}

/* ------------------------------------------------------------------------- *
 * Menu content
 * ------------------------------------------------------------------------- */

function buildIconRows(
  editor: Editor,
  hasSelection: boolean,
  onOpenSearch: () => void,
): IconAction[][] {
  const chain = () => editor.chain().focus();

  return [
    [
      { label: '撤销', hint: `${mod()}Z`, icon: ICONS.undo, run: () => void chain().undo().run() },
      { label: '重做', hint: `${mod()}Shift+Z`, icon: ICONS.redo, run: () => void chain().redo().run() },
      {
        label: '剪切',
        hint: `${mod()}X`,
        icon: ICONS.cut,
        disabled: !hasSelection,
        run: () => void cutSelection(editor),
      },
      {
        label: '复制（带格式）',
        hint: `${mod()}C`,
        icon: ICONS.copy,
        disabled: !hasSelection,
        run: () => copySelectionWithFormatting(editor),
      },
      { label: '粘贴', hint: `${mod()}V`, icon: ICONS.paste, run: () => void pasteFromClipboard(editor) },
    ],
    [
      {
        label: '删除',
        icon: ICONS.trash,
        disabled: !hasSelection,
        run: () => void chain().deleteSelection().run(),
      },
      { label: '全选', hint: `${mod()}A`, icon: ICONS.selectAll, run: () => void chain().selectAll().run() },
      { label: '粗体', hint: `${mod()}B`, icon: ICONS.bold, run: () => void chain().toggleBold().run() },
      { label: '斜体', hint: `${mod()}I`, icon: ICONS.italic, run: () => void chain().toggleItalic().run() },
      {
        label: '删除线',
        hint: `${mod()}Shift+S`,
        icon: ICONS.strike,
        run: () => void chain().toggleStrike().run(),
      },
    ],
    [
      {
        label: '行内代码',
        hint: `${mod()}E`,
        icon: ICONS.inlineCode,
        run: () => void chain().toggleCode().run(),
      },
      { label: '链接', hint: `${mod()}K`, icon: ICONS.link, run: () => showLinkDialog(editor) },
      { label: '引用', icon: ICONS.quote, run: () => void chain().toggleBlockquote().run() },
      {
        label: '无序列表',
        icon: ICONS.listUnordered,
        run: () => void chain().toggleBulletList().run(),
      },
      {
        label: '有序列表',
        icon: ICONS.listOrdered,
        run: () => void chain().toggleOrderedList().run(),
      },
    ],
    [
      { label: '任务列表', icon: ICONS.taskList, run: () => void chain().toggleTaskList().run() },
      { label: '代码块', icon: ICONS.codeBlock, run: () => void chain().setCodeBlock().run() },
      { label: '查找', hint: `${mod()}F`, icon: ICONS.search, run: onOpenSearch },
    ],
  ];
}

function buildFlyoutRows(editor: Editor, hasSelection: boolean): FlyoutRow[] {
  const chain = () => editor.chain().focus();

  const headingItems: FlyoutEntry[] = [];
  ([1, 2, 3, 4, 5, 6] as const).forEach((level) => {
    headingItems.push({
      kind: 'item',
      label: `标题 ${level}`,
      hint: `${mod()}Alt+${level}`,
      icon: badge(`H${level}`),
      run: () => void chain().toggleHeading({ level }).run(),
    });
  });
  headingItems.push({ kind: 'divider' });
  headingItems.push({
    kind: 'item',
    label: '正文',
    hint: `${mod()}Alt+0`,
    icon: badge('P'),
    run: () => void chain().setParagraph().run(),
  });

  const inTable = isInsideTable(editor);
  const tableItems: FlyoutEntry[] = [
    {
      kind: 'item',
      label: '在下方插入行',
      hint: `${mod()}Enter`,
      icon: ICONS.tableRow,
      disabled: !inTable,
      run: () => void addRowBelow(editor),
    },
    {
      kind: 'item',
      label: '在上方插入行',
      hint: `${mod()}Shift+Enter`,
      icon: ICONS.tableAdd,
      disabled: !inTable,
      run: () => void addRowAbove(editor),
    },
    {
      kind: 'item',
      label: '删除行',
      hint: `${mod()}Backspace`,
      icon: ICONS.tableDelete,
      disabled: !inTable,
      run: () => void deleteSelectedRows(editor),
    },
    { kind: 'divider' },
    {
      kind: 'item',
      label: '在右侧插入列',
      hint: `${mod()}${alt()}Enter`,
      icon: ICONS.tableColumn,
      disabled: !inTable,
      run: () => void addColumnRight(editor),
    },
    {
      kind: 'item',
      label: '在左侧插入列',
      hint: `${mod()}Shift+${alt()}Enter`,
      icon: ICONS.tableAdd,
      disabled: !inTable,
      run: () => void addColumnLeft(editor),
    },
    {
      kind: 'item',
      label: '删除列',
      hint: `${mod()}${alt()}Backspace`,
      icon: ICONS.tableDelete,
      disabled: !inTable,
      run: () => void deleteSelectedColumns(editor),
    },
    { kind: 'divider' },
    {
      kind: 'item',
      label: '合并 / 拆分单元格',
      icon: ICONS.merge,
      disabled: !inTable,
      run: () => void mergeOrSplitCells(editor),
    },
    {
      kind: 'item',
      label: '切换首行表头',
      icon: ICONS.headerRow,
      disabled: !inTable,
      run: () => void toggleHeaderRow(editor),
    },
    { kind: 'divider' },
    {
      kind: 'item',
      label: '删除表格',
      icon: ICONS.trash,
      disabled: !inTable,
      run: () => void removeTable(editor),
    },
  ];

  return [
    { label: '标题', icon: ICONS.heading, items: headingItems },
    {
      label: '插入',
      icon: ICONS.plus,
      items: [
        {
          kind: 'item',
          label: '图片…',
          icon: ICONS.image,
          run: () => {
            void promptText('图片路径或 URL', 'images/diagram.png').then((src) => {
              if (!src) return;
              chain().insertContent({ type: 'localImage', attrs: { src, alt: '' } }).run();
            });
          },
        },
        {
          kind: 'item',
          label: '表格',
          icon: ICONS.table,
          run: () => void chain().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run(),
        },
        { kind: 'item', label: '分割线', icon: ICONS.minus, run: () => void chain().setHorizontalRule().run() },
        { kind: 'item', label: '代码块', icon: ICONS.codeBlock, run: () => void chain().setCodeBlock().run() },
        { kind: 'divider' },
        {
          kind: 'item',
          label: '当前时间',
          icon: ICONS.clock,
          run: () => void chain().insertContent(formatNow()).run(),
        },
      ],
    },
    {
      label: '表格',
      icon: ICONS.table,
      items: tableItems,
    },
    {
      label: '提示框',
      icon: CALLOUT_ICONS.note,
      items: [
        { kind: 'item', label: 'NOTE 提示', icon: CALLOUT_ICONS.note, run: () => insertCallout(editor, 'NOTE') },
        { kind: 'item', label: 'TIP 技巧', icon: CALLOUT_ICONS.tip, run: () => insertCallout(editor, 'TIP') },
        {
          kind: 'item',
          label: 'IMPORTANT 重要',
          icon: CALLOUT_ICONS.important,
          run: () => insertCallout(editor, 'IMPORTANT'),
        },
        {
          kind: 'item',
          label: 'WARNING 警告',
          icon: CALLOUT_ICONS.warning,
          run: () => insertCallout(editor, 'WARNING'),
        },
        {
          kind: 'item',
          label: 'CAUTION 危险',
          icon: CALLOUT_ICONS.caution,
          run: () => insertCallout(editor, 'CAUTION'),
        },
      ],
    },
    {
      label: '复制为',
      icon: ICONS.clipboardAs,
      items: [
        {
          kind: 'item',
          label: '复制（带格式）',
          hint: `${mod()}C`,
          icon: ICONS.copy,
          disabled: !hasSelection,
          run: () => copySelectionWithFormatting(editor),
        },
        {
          kind: 'item',
          label: '复制 Raw（Markdown）',
          hint: `${mod()}Shift+C`,
          icon: ICONS.inlineCode,
          disabled: !hasSelection,
          run: () => copySelectionAsRawMarkdown(editor),
        },
        {
          kind: 'item',
          label: '复制 HTML 源码',
          icon: ICONS.codeBlock,
          disabled: !hasSelection,
          run: () => copySelectionAsHtmlSource(editor),
        },
        { kind: 'divider' },
        {
          kind: 'item',
          label: '粘贴为纯文本',
          hint: `${mod()}Shift+V`,
          icon: ICONS.paste,
          run: () => void pasteAsPlainText(editor),
        },
      ],
    },
  ];
}

/* ------------------------------------------------------------------------- *
 * Controller
 * ------------------------------------------------------------------------- */

const FLYOUT_GAP = 4;
const VIEWPORT_GAP = 4;
const FLYOUT_CLOSE_MS = 180;

export function installEditorContextMenu(
  editor: Editor,
  editorRoot: HTMLElement,
  options: EditorContextMenuOptions = {},
): EditorContextMenuController {
  let menuEl: HTMLDivElement | null = null;
  let flyoutEl: HTMLDivElement | null = null;
  let openRow: HTMLElement | null = null;
  let closeTimer: ReturnType<typeof setTimeout> | null = null;

  const pmElement = (): HTMLElement => (editor.view?.dom as HTMLElement | undefined) ?? editorRoot;

  /** Right-clicks only count inside the editable surface, never in a text field. */
  const onEditableSurface = (target: EventTarget | null): boolean => {
    const node = target as Node | null;
    if (!node) return false;
    if (!pmElement().contains(node)) return false;
    const el = node instanceof Element ? node : node.parentElement;
    if (!el) return true;
    return el.closest('input, textarea, select') === null;
  };

  const openSearch = options.onOpenSearch ?? (() => openSearchBar(editor));

  function clearCloseTimer(): void {
    if (closeTimer != null) {
      clearTimeout(closeTimer);
      closeTimer = null;
    }
  }

  function hideFlyout(): void {
    clearCloseTimer();
    openRow?.classList.remove('is-open');
    openRow = null;
    if (flyoutEl) {
      flyoutEl.hidden = true;
      flyoutEl.replaceChildren();
    }
  }

  function hide(): void {
    hideFlyout();
    if (menuEl) {
      menuEl.hidden = true;
      menuEl.replaceChildren();
    }
  }

  function scheduleHideFlyout(): void {
    clearCloseTimer();
    closeTimer = setTimeout(() => {
      closeTimer = null;
      hideFlyout();
    }, FLYOUT_CLOSE_MS);
  }

  function ensureElements(): { menu: HTMLDivElement; flyout: HTMLDivElement } {
    if (menuEl && flyoutEl) return { menu: menuEl, flyout: flyoutEl };

    menuEl = document.createElement('div');
    menuEl.className = MENU_CLASS;
    menuEl.setAttribute('role', 'menu');
    menuEl.hidden = true;

    flyoutEl = document.createElement('div');
    flyoutEl.className = FLYOUT_CLASS;
    flyoutEl.setAttribute('role', 'menu');
    flyoutEl.hidden = true;

    flyoutEl.addEventListener('mouseenter', clearCloseTimer);
    flyoutEl.addEventListener('mouseleave', scheduleHideFlyout);

    document.body.append(menuEl, flyoutEl);
    return { menu: menuEl, flyout: flyoutEl };
  }

  function clampToViewport(el: HTMLElement, x: number, y: number): void {
    const rect = el.getBoundingClientRect();
    let left = x;
    let top = y;
    if (left + rect.width > window.innerWidth - VIEWPORT_GAP) left = x - rect.width;
    if (left < VIEWPORT_GAP) left = VIEWPORT_GAP;
    if (left + rect.width > window.innerWidth - VIEWPORT_GAP) {
      left = Math.max(VIEWPORT_GAP, window.innerWidth - rect.width - VIEWPORT_GAP);
    }
    if (top + rect.height > window.innerHeight - VIEWPORT_GAP) top = y - rect.height;
    if (top < VIEWPORT_GAP) top = VIEWPORT_GAP;
    if (top + rect.height > window.innerHeight - VIEWPORT_GAP) {
      top = Math.max(VIEWPORT_GAP, window.innerHeight - rect.height - VIEWPORT_GAP);
    }
    el.style.left = `${left}px`;
    el.style.top = `${top}px`;
  }

  function makeIconButton(action: IconAction): HTMLElement {
    const wrap = document.createElement('div');
    wrap.className = 'editor-ctx-icon-wrap';

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'editor-ctx-icon-btn';
    btn.innerHTML = action.icon;
    btn.setAttribute('aria-label', action.label);
    btn.title = action.hint ? `${action.label} (${action.hint})` : action.label;
    if (action.disabled) {
      btn.disabled = true;
      btn.classList.add('is-disabled');
    }
    btn.addEventListener('mousedown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (action.disabled) return;
      hide();
      action.run();
    });

    wrap.append(btn);
    return wrap;
  }

  function fillFlyout(row: FlyoutRow, anchor: HTMLElement): void {
    const { flyout } = ensureElements();
    clearCloseTimer();
    flyout.replaceChildren();

    for (const entry of row.items) {
      if (entry.kind === 'divider') {
        const divider = document.createElement('div');
        divider.className = 'editor-ctx-divider';
        flyout.append(divider);
        continue;
      }

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'editor-ctx-item';
      btn.setAttribute('role', 'menuitem');

      if (entry.icon) {
        const icon = document.createElement('span');
        icon.className = 'editor-ctx-item-icon';
        icon.innerHTML = entry.icon;
        btn.append(icon);
      }

      const label = document.createElement('span');
      label.className = 'editor-ctx-item-label';
      label.textContent = entry.label;
      btn.append(label);

      if (entry.hint) {
        const hint = document.createElement('span');
        hint.className = 'editor-ctx-item-hint';
        hint.textContent = entry.hint;
        btn.append(hint);
      }

      if (entry.disabled) {
        btn.disabled = true;
        btn.classList.add('is-disabled');
      }

      btn.addEventListener('mousedown', (e) => {
        e.preventDefault();
        e.stopPropagation();
        if (entry.disabled) return;
        hide();
        entry.run();
      });

      flyout.append(btn);
    }

    flyout.hidden = false;

    const anchorRect = anchor.getBoundingClientRect();
    let left = anchorRect.right + FLYOUT_GAP;
    let top = anchorRect.top;
    const rect = flyout.getBoundingClientRect();
    if (left + rect.width > window.innerWidth - VIEWPORT_GAP) {
      left = anchorRect.left - rect.width - FLYOUT_GAP;
    }
    if (left < VIEWPORT_GAP) left = VIEWPORT_GAP;
    if (top + rect.height > window.innerHeight - VIEWPORT_GAP) {
      top = Math.max(VIEWPORT_GAP, window.innerHeight - rect.height - VIEWPORT_GAP);
    }
    if (top < VIEWPORT_GAP) top = VIEWPORT_GAP;
    flyout.style.left = `${left}px`;
    flyout.style.top = `${top}px`;
  }

  function fillMenu(): void {
    const { menu } = ensureElements();
    menu.replaceChildren();

    const hasSelection = liveSelectionRange(editor) !== null;

    for (const row of buildIconRows(editor, hasSelection, openSearch)) {
      const rowEl = document.createElement('div');
      rowEl.className = 'editor-ctx-icon-row';
      for (const action of row) rowEl.append(makeIconButton(action));
      menu.append(rowEl);
    }

    const divider = document.createElement('div');
    divider.className = 'editor-ctx-divider';
    menu.append(divider);

    for (const row of buildFlyoutRows(editor, hasSelection)) {
      const wrap = document.createElement('div');
      wrap.className = 'editor-ctx-row';

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'editor-ctx-item';
      btn.setAttribute('role', 'menuitem');
      btn.setAttribute('aria-haspopup', 'true');

      const icon = document.createElement('span');
      icon.className = 'editor-ctx-item-icon';
      icon.innerHTML = row.icon;

      const label = document.createElement('span');
      label.className = 'editor-ctx-item-label';
      label.textContent = row.label;

      const arrow = document.createElement('span');
      arrow.className = 'editor-ctx-item-arrow';
      arrow.innerHTML = ICONS.chevronRight;

      btn.append(icon, label, arrow);
      wrap.append(btn);

      wrap.addEventListener('mouseenter', () => {
        clearCloseTimer();
        openRow?.classList.remove('is-open');
        openRow = wrap;
        wrap.classList.add('is-open');
        fillFlyout(row, wrap);
      });
      wrap.addEventListener('mouseleave', scheduleHideFlyout);

      menu.append(wrap);
    }
  }

  function openAt(x: number, y: number): void {
    const { menu } = ensureElements();
    hideFlyout();
    fillMenu();
    menu.hidden = false;
    menu.style.left = `${x}px`;
    menu.style.top = `${y}px`;
    requestAnimationFrame(() => clampToViewport(menu, x, y));
  }

  /**
   * Right-press guard. ProseMirror turns a right press into a caret move, which
   * collapses the selection the copy entries need. When something is selected we
   * take the press over; with no selection we let ProseMirror place the caret so
   * "paste" still lands where the user clicked.
   */
  const onMouseDownRight = (e: MouseEvent): void => {
    if (e.button !== 2) return;
    if (!onEditableSurface(e.target)) return;
    if (liveSelectionRange(editor) === null) return;
    e.preventDefault();
    e.stopPropagation();
  };

  const onContextMenu = (e: MouseEvent): void => {
    if (!onEditableSurface(e.target)) {
      hide();
      return;
    }
    // Suppress VS Code's native menu; ours replaces it inside the editor.
    e.preventDefault();
    openAt(e.clientX, e.clientY);
  };

  const onKeyDown = (e: KeyboardEvent): void => {
    if (e.key === 'Escape') {
      if (menuEl && !menuEl.hidden) {
        hide();
        return;
      }
      hideFlyout();
      return;
    }

    const modKey = e.metaKey || e.ctrlKey;
    if (!modKey || e.altKey) return;
    if (e.key.toLowerCase() !== 'c' || !e.shiftKey) return;
    if (!onEditableSurface(e.target)) return;
    if (liveSelectionRange(editor) === null) return;

    e.preventDefault();
    e.stopPropagation();
    copySelectionAsRawMarkdown(editor);
  };

  const onMouseDown = (e: MouseEvent): void => {
    if (!menuEl || menuEl.hidden) return;
    const target = e.target as Node | null;
    if (target && (menuEl.contains(target) || flyoutEl?.contains(target))) return;
    hide();
  };

  const onViewportChange = (): void => hide();

  document.addEventListener('mousedown', onMouseDownRight, true);
  document.addEventListener('contextmenu', onContextMenu, true);
  document.addEventListener('keydown', onKeyDown, true);
  document.addEventListener('mousedown', onMouseDown, true);
  document.addEventListener('scroll', onViewportChange, true);
  window.addEventListener('resize', onViewportChange);
  window.addEventListener('blur', onViewportChange);

  return {
    destroy() {
      document.removeEventListener('mousedown', onMouseDownRight, true);
      document.removeEventListener('contextmenu', onContextMenu, true);
      document.removeEventListener('keydown', onKeyDown, true);
      document.removeEventListener('mousedown', onMouseDown, true);
      document.removeEventListener('scroll', onViewportChange, true);
      window.removeEventListener('resize', onViewportChange);
      window.removeEventListener('blur', onViewportChange);
      clearCloseTimer();
      menuEl?.remove();
      flyoutEl?.remove();
      menuEl = null;
      flyoutEl = null;
    },
  };
}

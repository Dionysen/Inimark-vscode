import { Extension } from '@tiptap/core';
import type { Editor } from '@tiptap/core';
import { Plugin, PluginKey } from '@tiptap/pm/state';
import type { EditorView } from '@tiptap/pm/view';
import type { ResolvedPos } from '@tiptap/pm/model';
import { insertCallout } from './callouts';

export interface SlashMatch {
  from: number;
  to: number;
  query: string;
}

/** Slash trigger only when the whole line up to the cursor is `/` + filter text. */
export function getSlashMatch($from: ResolvedPos): SlashMatch | null {
  const { parent, parentOffset } = $from;
  if (!parent.isTextblock || parentOffset < 1) return null;
  const textBefore = parent.textBetween(0, parentOffset, undefined, '\ufffc');
  const match = textBefore.match(/^\/([\w\u4e00-\u9fff-]*)$/i);
  if (!match) return null;
  const tokenLen = match[0].length;
  return {
    from: $from.start() + parentOffset - tokenLen,
    to: $from.pos,
    query: (match[1] ?? '').toLowerCase(),
  };
}

interface SlashItem {
  id: string;
  title: string;
  hint?: string;
  keywords: string[];
  run: (editor: Editor) => void;
}

function buildSlashItems(): SlashItem[] {
  return [
    {
      id: 'h1',
      title: '标题 1',
      hint: '# ',
      keywords: ['h1', 'heading1', '标题', '一级'],
      run: (e) => e.chain().focus().toggleHeading({ level: 1 }).run(),
    },
    {
      id: 'h2',
      title: '标题 2',
      hint: '## ',
      keywords: ['h2', 'heading2', '二级'],
      run: (e) => e.chain().focus().toggleHeading({ level: 2 }).run(),
    },
    {
      id: 'h3',
      title: '标题 3',
      hint: '### ',
      keywords: ['h3', 'heading3', '三级'],
      run: (e) => e.chain().focus().toggleHeading({ level: 3 }).run(),
    },
    {
      id: 'bullet',
      title: '无序列表',
      hint: '- ',
      keywords: ['ul', 'bullet', 'list', '列表'],
      run: (e) => e.chain().focus().toggleBulletList().run(),
    },
    {
      id: 'ordered',
      title: '有序列表',
      hint: '1. ',
      keywords: ['ol', 'ordered', 'number', '编号'],
      run: (e) => e.chain().focus().toggleOrderedList().run(),
    },
    {
      id: 'task',
      title: '任务列表',
      hint: '- [ ]',
      keywords: ['task', 'todo', 'checkbox', '任务'],
      run: (e) => e.chain().focus().toggleTaskList().run(),
    },
    {
      id: 'quote',
      title: '引用',
      hint: '> ',
      keywords: ['quote', 'blockquote', '引用'],
      run: (e) => e.chain().focus().toggleBlockquote().run(),
    },
    {
      id: 'code',
      title: '代码块',
      hint: '```',
      keywords: ['code', 'codeblock', '代码'],
      run: (e) => e.chain().focus().setCodeBlock().run(),
    },
    {
      id: 'table',
      title: '表格',
      hint: '| |',
      keywords: ['table', 'grid', '表格'],
      run: (e) => e.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run(),
    },
    {
      id: 'frontmatter',
      title: 'Metadata',
      hint: '---',
      keywords: ['yaml', 'frontmatter', 'metadata', '元数据'],
      run: (e) => e.chain().focus().insertYamlFrontMatter().run(),
    },
    {
      id: 'hr',
      title: '分割线',
      hint: '---',
      keywords: ['hr', 'divider', 'line', '分割'],
      run: (e) => e.chain().focus().setHorizontalRule().run(),
    },
    {
      id: 'note',
      title: 'Note',
      hint: '[!NOTE]',
      keywords: ['note', 'alert', 'callout', '提示'],
      run: (e) => insertCallout(e, 'note'),
    },
    {
      id: 'tip',
      title: 'Tip',
      hint: '[!TIP]',
      keywords: ['tip', 'alert', 'callout', '技巧'],
      run: (e) => insertCallout(e, 'tip'),
    },
    {
      id: 'important',
      title: 'Important',
      hint: '[!IMPORTANT]',
      keywords: ['important', 'alert', 'callout', '重要'],
      run: (e) => insertCallout(e, 'important'),
    },
    {
      id: 'warning',
      title: 'Warning',
      hint: '[!WARNING]',
      keywords: ['warning', 'warn', 'caution', 'alert', 'callout', '警告'],
      run: (e) => insertCallout(e, 'warning'),
    },
    {
      id: 'danger',
      title: 'Danger',
      hint: '[!DANGER]',
      keywords: ['danger', 'alert', 'callout', '危险'],
      run: (e) => insertCallout(e, 'danger'),
    },
  ];
}

export function filterSlashItems(items: SlashItem[], query: string): SlashItem[] {
  if (!query) return items;
  return items.filter((item) => {
    if (item.id.startsWith(query)) return true;
    if (item.title.toLowerCase().includes(query)) return true;
    return item.keywords.some((k) => k.toLowerCase().includes(query));
  });
}

class SlashMenuController {
  private editor: Editor;
  private root: HTMLDivElement;
  private listEl: HTMLUListElement;
  private visible = false;
  private activeIndex = 0;
  private filtered: SlashItem[] = [];
  private currentMatch: SlashMatch | null = null;
  private readonly allItems = buildSlashItems();

  constructor(editor: Editor) {
    this.editor = editor;
    this.root = document.createElement('div');
    this.root.className = 'slash-menu';
    this.root.style.display = 'none';

    this.listEl = document.createElement('ul');
    this.listEl.className = 'slash-menu-list';
    this.root.appendChild(this.listEl);
    document.body.appendChild(this.root);
  }

  isVisible(): boolean {
    return this.visible;
  }

  hide(): void {
    if (!this.visible) return;
    this.visible = false;
    this.currentMatch = null;
    this.root.style.display = 'none';
    this.listEl.replaceChildren();
  }

  destroy(): void {
    this.hide();
    this.root.remove();
  }

  sync(view: EditorView, match: SlashMatch): void {
    this.currentMatch = match;
    this.filtered = filterSlashItems(this.allItems, match.query);
    if (this.filtered.length === 0) {
      this.hide();
      return;
    }
    if (this.activeIndex >= this.filtered.length) {
      this.activeIndex = this.filtered.length - 1;
    }
    this.visible = true;
    this.root.style.display = 'block';
    this.renderList();
    this.positionAt(view, match.to);
  }

  private positionAt(view: EditorView, pos: number): void {
    const coords = view.coordsAtPos(pos);
    const menuW = 280;
    let left = coords.left;
    let top = coords.bottom + 6;
    const maxLeft = window.innerWidth - menuW - 8;
    if (left > maxLeft) left = Math.max(8, maxLeft);
    const maxTop = window.innerHeight - 240;
    if (top > maxTop) top = Math.max(8, coords.top - 8);
    this.root.style.left = `${left}px`;
    this.root.style.top = `${top}px`;
  }

  private renderList(): void {
    this.listEl.replaceChildren();
    this.filtered.forEach((item, index) => {
      const li = document.createElement('li');
      li.className = 'slash-menu-item' + (index === this.activeIndex ? ' is-active' : '');
      li.dataset.index = String(index);

      const title = document.createElement('span');
      title.className = 'slash-menu-title';
      title.textContent = item.title;

      const hint = document.createElement('span');
      hint.className = 'slash-menu-hint';
      hint.textContent = item.hint ?? '';

      li.appendChild(title);
      li.appendChild(hint);

      li.addEventListener('mousedown', (e) => {
        e.preventDefault();
        this.pick(index);
      });
      this.listEl.appendChild(li);
    });
  }

  handleKeyDown(event: KeyboardEvent): boolean {
    if (!this.visible || !this.currentMatch) return false;
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      this.activeIndex = (this.activeIndex + 1) % this.filtered.length;
      this.renderList();
      return true;
    }
    if (event.key === 'ArrowUp') {
      event.preventDefault();
      this.activeIndex = (this.activeIndex - 1 + this.filtered.length) % this.filtered.length;
      this.renderList();
      return true;
    }
    if (event.key === 'Enter') {
      event.preventDefault();
      this.pick(this.activeIndex);
      return true;
    }
    if (event.key === 'Escape') {
      event.preventDefault();
      this.hide();
      return true;
    }
    return false;
  }

  private pick(index: number): void {
    const item = this.filtered[index];
    const match = this.currentMatch;
    if (!item || !match) return;

    const { from, to } = match;
    this.editor.chain().focus().deleteRange({ from, to }).run();
    item.run(this.editor);
    this.hide();
  }
}

const slashMenuPluginKey = new PluginKey('slashMenu');

export const SlashMenuExtension = Extension.create({
  name: 'slashMenu',

  addProseMirrorPlugins() {
    const editor = this.editor;
    let controller: SlashMenuController | null = null;

    return [
      new Plugin({
        key: slashMenuPluginKey,
        view(view) {
          controller = new SlashMenuController(editor);
          return {
            update(v) {
              if (!v.editable) {
                controller?.hide();
                return;
              }
              const { selection } = v.state;
              if (!selection.empty) {
                controller?.hide();
                return;
              }
              const match = getSlashMatch(selection.$from);
              if (!match) {
                controller?.hide();
                return;
              }
              controller?.sync(v, match);
            },
            destroy() {
              controller?.destroy();
              controller = null;
            },
          };
        },
        props: {
          handleKeyDown(_view, event) {
            return controller?.handleKeyDown(event) ?? false;
          },
        },
      }),
    ];
  },
});

import type { Editor } from '@tiptap/core';
import type { Node as ProseMirrorNode } from '@tiptap/pm/model';
import {
  OUTLINE_DEFAULT_EXPAND_TO_LEVEL,
  OUTLINE_DEFAULT_WIDTH,
  OUTLINE_MAX_WIDTH,
  OUTLINE_MIN_WIDTH,
  clampOutlineExpandToLevel,
  clampOutlineWidth,
} from '../shared/outlinePrefs';

export interface OutlineEntry {
  level: number;
  text: string;
  pos: number;
}

export interface OutlineTreeNode {
  entry: OutlineEntry;
  children: OutlineTreeNode[];
  key: string;
}

interface VsCodeApi {
  postMessage(message: unknown): void;
}

/** Walk the ProseMirror doc and collect heading nodes (levels 1–6). */
export function collectHeadings(doc: ProseMirrorNode): OutlineEntry[] {
  const entries: OutlineEntry[] = [];
  doc.descendants((node, pos) => {
    if (node.type.name !== 'heading') return;
    const level = Number(node.attrs.level);
    if (!Number.isFinite(level) || level < 1 || level > 6) return;
    entries.push({
      level,
      text: node.textContent || 'Untitled',
      pos,
    });
  });
  return entries;
}

/** Build a heading tree from a flat level-ordered list. */
export function buildOutlineTree(entries: OutlineEntry[]): OutlineTreeNode[] {
  const roots: OutlineTreeNode[] = [];
  const stack: OutlineTreeNode[] = [];

  entries.forEach((entry, index) => {
    const node: OutlineTreeNode = {
      entry,
      children: [],
      key: `${index}:${entry.level}:${entry.text}`,
    };
    while (stack.length > 0 && stack[stack.length - 1].entry.level >= entry.level) {
      stack.pop();
    }
    if (stack.length === 0) {
      roots.push(node);
    } else {
      stack[stack.length - 1].children.push(node);
    }
    stack.push(node);
  });

  return roots;
}

/** Flatten visible nodes given expand-to depth and session collapsed keys. */
export function collectVisibleOutlineNodes(
  roots: OutlineTreeNode[],
  expandToLevel: number,
  collapsedKeys: ReadonlySet<string>,
): OutlineTreeNode[] {
  const visible: OutlineTreeNode[] = [];

  const walk = (nodes: OutlineTreeNode[], ancestorCollapsed: boolean): void => {
    for (const node of nodes) {
      if (node.entry.level > expandToLevel) continue;
      if (ancestorCollapsed) continue;
      visible.push(node);
      const selfCollapsed = collapsedKeys.has(node.key);
      if (node.children.length > 0) {
        walk(node.children, selfCollapsed);
      }
    }
  };

  walk(roots, false);
  return visible;
}

function collectExpandableKeys(roots: OutlineTreeNode[]): string[] {
  const keys: string[] = [];
  const walk = (nodes: OutlineTreeNode[]): void => {
    for (const node of nodes) {
      if (node.children.length > 0) {
        keys.push(node.key);
        walk(node.children);
      }
    }
  };
  walk(roots);
  return keys;
}

export class OutlinePanel {
  private readonly editor: Editor;
  private readonly vscode: VsCodeApi;
  private readonly panelEl: HTMLElement;
  private readonly listEl: HTMLElement;
  private readonly emptyEl: HTMLElement;
  private readonly resizeEl: HTMLElement;
  private readonly levelsBtn: HTMLButtonElement;
  private readonly expandAllBtn: HTMLButtonElement;
  private readonly expandToBtn: HTMLButtonElement;
  private readonly expandMenu: HTMLElement;
  private visible = false;
  private width = OUTLINE_DEFAULT_WIDTH;
  private showLevels = false;
  private expandToLevel = OUTLINE_DEFAULT_EXPAND_TO_LEVEL;
  private collapsedKeys = new Set<string>();
  private updateHandler: (() => void) | null = null;
  private selectionHandler: (() => void) | null = null;
  private dragging = false;
  private dragStartX = 0;
  private dragStartWidth = 0;
  private menuOpen = false;

  constructor(editor: Editor, vscode: VsCodeApi) {
    this.editor = editor;
    this.vscode = vscode;

    const panel = document.getElementById('outline-panel');
    const list = panel?.querySelector('.outline-list');
    const empty = panel?.querySelector('.outline-empty');
    const resize = panel?.querySelector('[data-outline-resize]');
    const levelsBtn = panel?.querySelector('[data-outline-action="levels"]');
    const expandAllBtn = panel?.querySelector('[data-outline-action="expand-all"]');
    const expandToBtn = panel?.querySelector('[data-outline-action="expand-to"]');
    const expandMenu = panel?.querySelector('.outline-expand-menu');
    if (
      !panel ||
      !(list instanceof HTMLElement) ||
      !(empty instanceof HTMLElement) ||
      !(resize instanceof HTMLElement) ||
      !(levelsBtn instanceof HTMLButtonElement) ||
      !(expandAllBtn instanceof HTMLButtonElement) ||
      !(expandToBtn instanceof HTMLButtonElement) ||
      !(expandMenu instanceof HTMLElement)
    ) {
      throw new Error('Outline panel DOM is missing');
    }

    this.panelEl = panel;
    this.listEl = list;
    this.emptyEl = empty;
    this.resizeEl = resize;
    this.levelsBtn = levelsBtn;
    this.expandAllBtn = expandAllBtn;
    this.expandToBtn = expandToBtn;
    this.expandMenu = expandMenu;

    this.resizeEl.addEventListener('pointerdown', this.onResizePointerDown);
    window.addEventListener('pointermove', this.onResizePointerMove);
    window.addEventListener('pointerup', this.onResizePointerUp);

    this.levelsBtn.addEventListener('click', () => {
      this.setShowLevels(!this.showLevels);
    });
    this.expandAllBtn.addEventListener('click', () => {
      this.toggleExpandCollapseAll();
    });
    this.expandToBtn.addEventListener('click', (event) => {
      event.stopPropagation();
      this.setMenuOpen(!this.menuOpen);
    });
    this.expandMenu.addEventListener('click', (event) => {
      const target = event.target;
      if (!(target instanceof HTMLElement)) return;
      const level = Number(target.dataset.expandLevel);
      if (!Number.isFinite(level)) return;
      this.setExpandToLevel(level);
      this.setMenuOpen(false);
    });
    window.addEventListener('click', this.onWindowClick);
    window.addEventListener('keydown', this.onWindowKeyDown);

    this.updateHandler = () => this.refresh();
    this.selectionHandler = () => this.highlightActive();
    this.editor.on('update', this.updateHandler);
    this.editor.on('selectionUpdate', this.selectionHandler);

    this.applyWidth(this.width);
    this.syncChrome();
    this.setVisible(false);
  }

  applyPrefs(prefs: {
    visible?: boolean;
    width?: number;
    showLevels?: boolean;
    expandToLevel?: number;
  }): void {
    if (typeof prefs.width === 'number') {
      this.applyWidth(prefs.width);
    }
    if (typeof prefs.showLevels === 'boolean') {
      this.showLevels = prefs.showLevels;
    }
    if (typeof prefs.expandToLevel === 'number') {
      this.expandToLevel = clampOutlineExpandToLevel(prefs.expandToLevel);
      this.collapsedKeys.clear();
    }
    if (typeof prefs.visible === 'boolean') {
      this.setVisible(prefs.visible, false);
    } else if (this.visible) {
      this.syncChrome();
      this.refresh();
    } else {
      this.syncChrome();
    }
  }

  toggle(): void {
    this.setVisible(!this.visible);
  }

  isVisible(): boolean {
    return this.visible;
  }

  getWidth(): number {
    return this.width;
  }

  getShowLevels(): boolean {
    return this.showLevels;
  }

  getExpandToLevel(): number {
    return this.expandToLevel;
  }

  setVisible(visible: boolean, persist = true): void {
    this.visible = visible;
    this.panelEl.hidden = !visible;
    this.panelEl.setAttribute('aria-hidden', visible ? 'false' : 'true');
    if (!visible) {
      this.setMenuOpen(false);
    }
    if (visible) {
      this.refresh();
    }
    if (persist) {
      this.persist();
    }
  }

  dispose(): void {
    if (this.updateHandler) this.editor.off('update', this.updateHandler);
    if (this.selectionHandler) this.editor.off('selectionUpdate', this.selectionHandler);
    this.resizeEl.removeEventListener('pointerdown', this.onResizePointerDown);
    window.removeEventListener('pointermove', this.onResizePointerMove);
    window.removeEventListener('pointerup', this.onResizePointerUp);
    window.removeEventListener('click', this.onWindowClick);
    window.removeEventListener('keydown', this.onWindowKeyDown);
  }

  private setShowLevels(showLevels: boolean, persist = true): void {
    this.showLevels = showLevels;
    this.syncChrome();
    if (persist) this.persist();
  }

  private setExpandToLevel(level: number, persist = true): void {
    this.expandToLevel = clampOutlineExpandToLevel(level);
    this.collapsedKeys.clear();
    this.syncChrome();
    this.refresh();
    if (persist) this.persist();
  }

  private toggleExpandCollapseAll(): void {
    if (this.isFullyExpanded()) {
      const roots = buildOutlineTree(collectHeadings(this.editor.state.doc));
      this.collapsedKeys = new Set(collectExpandableKeys(roots));
    } else {
      this.expandToLevel = OUTLINE_DEFAULT_EXPAND_TO_LEVEL;
      this.collapsedKeys.clear();
    }
    this.syncChrome();
    this.refresh();
    this.persist();
  }

  private isFullyExpanded(): boolean {
    return this.expandToLevel >= 6 && this.collapsedKeys.size === 0;
  }

  private applyWidth(width: number): void {
    this.width = clampOutlineWidth(width);
    this.panelEl.style.setProperty('--outline-width', `${this.width}px`);
  }

  private persist(): void {
    this.vscode.postMessage({
      type: 'outlineStateUpdate',
      visible: this.visible,
      width: this.width,
      showLevels: this.showLevels,
      expandToLevel: this.expandToLevel,
    });
  }

  private syncChrome(): void {
    this.panelEl.classList.toggle('show-levels', this.showLevels);
    this.levelsBtn.setAttribute('aria-pressed', this.showLevels ? 'true' : 'false');
    this.levelsBtn.classList.toggle('is-active', this.showLevels);

    const fullyExpanded = this.isFullyExpanded();
    this.expandAllBtn.textContent = fullyExpanded ? '⊟' : '⊞';
    this.expandAllBtn.title = fullyExpanded ? 'Collapse all' : 'Expand all';
    this.expandAllBtn.setAttribute('aria-label', this.expandAllBtn.title);

    for (const item of Array.from(this.expandMenu.querySelectorAll('[data-expand-level]'))) {
      if (!(item instanceof HTMLElement)) continue;
      const level = Number(item.dataset.expandLevel);
      item.classList.toggle('is-active', level === this.expandToLevel);
    }
  }

  private setMenuOpen(open: boolean): void {
    this.menuOpen = open;
    this.expandMenu.hidden = !open;
    this.expandToBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
    this.expandToBtn.classList.toggle('is-active', open);
  }

  private onWindowClick = (event: MouseEvent): void => {
    if (!this.menuOpen) return;
    const target = event.target;
    if (!(target instanceof Node)) return;
    if (this.expandToBtn.contains(target) || this.expandMenu.contains(target)) return;
    this.setMenuOpen(false);
  };

  private onWindowKeyDown = (event: KeyboardEvent): void => {
    if (event.key === 'Escape' && this.menuOpen) {
      this.setMenuOpen(false);
    }
  };

  private refresh(): void {
    if (!this.visible) return;
    const entries = collectHeadings(this.editor.state.doc);
    const roots = buildOutlineTree(entries);
    // Drop stale session keys that no longer exist after edits.
    const liveKeys = new Set(collectExpandableKeys(roots));
    for (const key of Array.from(this.collapsedKeys)) {
      if (!liveKeys.has(key)) this.collapsedKeys.delete(key);
    }
    const visibleNodes = collectVisibleOutlineNodes(roots, this.expandToLevel, this.collapsedKeys);
    this.render(visibleNodes);
    this.highlightActive();
    this.syncChrome();
  }

  private render(nodes: OutlineTreeNode[]): void {
    this.listEl.replaceChildren();
    const hasEntries = nodes.length > 0;
    this.emptyEl.hidden = hasEntries;
    this.listEl.hidden = !hasEntries;

    for (const node of nodes) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `outline-item outline-h${node.entry.level}`;
      btn.setAttribute('role', 'listitem');
      btn.dataset.pos = String(node.entry.pos);
      btn.dataset.level = String(node.entry.level);
      btn.dataset.key = node.key;
      btn.title = node.entry.text;

      const twist = document.createElement('span');
      twist.className = 'outline-twist';
      const hasChildren = node.children.some((child) => child.entry.level <= this.expandToLevel);
      if (hasChildren) {
        const collapsed = this.collapsedKeys.has(node.key);
        twist.textContent = collapsed ? '▸' : '▾';
        twist.classList.add('is-toggle');
        twist.title = collapsed ? 'Expand' : 'Collapse';
        twist.addEventListener('click', (event) => {
          event.preventDefault();
          event.stopPropagation();
          this.toggleCollapsed(node.key);
        });
      } else {
        twist.classList.add('is-spacer');
        twist.textContent = '';
      }

      const badge = document.createElement('span');
      badge.className = 'outline-level-badge';
      badge.textContent = `H${node.entry.level}`;

      const label = document.createElement('span');
      label.className = 'outline-label';
      label.textContent = node.entry.text;

      btn.append(twist, badge, label);
      btn.addEventListener('click', () => this.jumpTo(node.entry.pos));
      this.listEl.appendChild(btn);
    }
  }

  private toggleCollapsed(key: string): void {
    if (this.collapsedKeys.has(key)) {
      this.collapsedKeys.delete(key);
    } else {
      this.collapsedKeys.add(key);
    }
    this.refresh();
  }

  private jumpTo(pos: number): void {
    const node = this.editor.state.doc.nodeAt(pos);
    if (!node || node.type.name !== 'heading') return;
    const from = pos + 1;
    const to = pos + node.nodeSize - 1;
    this.editor.chain().focus().setTextSelection({ from, to }).scrollIntoView().run();
  }

  private highlightActive(): void {
    if (!this.visible) return;
    const { from } = this.editor.state.selection;
    let activePos: number | null = null;
    const entries = collectHeadings(this.editor.state.doc);
    for (const entry of entries) {
      if (entry.pos <= from) {
        activePos = entry.pos;
      } else {
        break;
      }
    }

    for (const el of Array.from(this.listEl.querySelectorAll('.outline-item'))) {
      if (!(el instanceof HTMLElement)) continue;
      const pos = Number(el.dataset.pos);
      el.classList.toggle('is-active', activePos !== null && pos === activePos);
    }
  }

  private onResizePointerDown = (event: PointerEvent): void => {
    if (!this.visible) return;
    event.preventDefault();
    this.dragging = true;
    this.dragStartX = event.clientX;
    this.dragStartWidth = this.width;
    this.resizeEl.setPointerCapture?.(event.pointerId);
    document.body.classList.add('outline-resizing');
  };

  private onResizePointerMove = (event: PointerEvent): void => {
    if (!this.dragging) return;
    // Dragging the left edge: moving left grows the panel.
    const delta = this.dragStartX - event.clientX;
    const next = Math.min(
      OUTLINE_MAX_WIDTH,
      Math.max(OUTLINE_MIN_WIDTH, this.dragStartWidth + delta),
    );
    this.applyWidth(next);
  };

  private onResizePointerUp = (): void => {
    if (!this.dragging) return;
    this.dragging = false;
    document.body.classList.remove('outline-resizing');
    this.persist();
  };
}

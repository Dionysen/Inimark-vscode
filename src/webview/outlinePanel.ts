import type { Editor } from '@tiptap/core';
import type { Node as ProseMirrorNode } from '@tiptap/pm/model';
import {
  OUTLINE_DEFAULT_WIDTH,
  OUTLINE_MAX_WIDTH,
  OUTLINE_MIN_WIDTH,
  clampOutlineWidth,
} from '../shared/outlinePrefs';

export interface OutlineEntry {
  level: number;
  text: string;
  pos: number;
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

export class OutlinePanel {
  private readonly editor: Editor;
  private readonly vscode: VsCodeApi;
  private readonly panelEl: HTMLElement;
  private readonly listEl: HTMLElement;
  private readonly emptyEl: HTMLElement;
  private readonly resizeEl: HTMLElement;
  private visible = false;
  private width = OUTLINE_DEFAULT_WIDTH;
  private updateHandler: (() => void) | null = null;
  private selectionHandler: (() => void) | null = null;
  private dragging = false;
  private dragStartX = 0;
  private dragStartWidth = 0;

  constructor(editor: Editor, vscode: VsCodeApi) {
    this.editor = editor;
    this.vscode = vscode;

    const panel = document.getElementById('outline-panel');
    const list = panel?.querySelector('.outline-list');
    const empty = panel?.querySelector('.outline-empty');
    const resize = panel?.querySelector('[data-outline-resize]');
    if (!panel || !(list instanceof HTMLElement) || !(empty instanceof HTMLElement) || !(resize instanceof HTMLElement)) {
      throw new Error('Outline panel DOM is missing');
    }

    this.panelEl = panel;
    this.listEl = list;
    this.emptyEl = empty;
    this.resizeEl = resize;

    this.resizeEl.addEventListener('pointerdown', this.onResizePointerDown);
    window.addEventListener('pointermove', this.onResizePointerMove);
    window.addEventListener('pointerup', this.onResizePointerUp);

    this.updateHandler = () => this.refresh();
    this.selectionHandler = () => this.highlightActive();
    this.editor.on('update', this.updateHandler);
    this.editor.on('selectionUpdate', this.selectionHandler);

    this.applyWidth(this.width);
    this.setVisible(false);
  }

  applyPrefs(prefs: { visible?: boolean; width?: number }): void {
    if (typeof prefs.width === 'number') {
      this.applyWidth(prefs.width);
    }
    if (typeof prefs.visible === 'boolean') {
      this.setVisible(prefs.visible, false);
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

  setVisible(visible: boolean, persist = true): void {
    this.visible = visible;
    this.panelEl.hidden = !visible;
    this.panelEl.setAttribute('aria-hidden', visible ? 'false' : 'true');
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
    });
  }

  private refresh(): void {
    if (!this.visible) return;
    const entries = collectHeadings(this.editor.state.doc);
    this.render(entries);
    this.highlightActive();
  }

  private render(entries: OutlineEntry[]): void {
    this.listEl.replaceChildren();
    const hasEntries = entries.length > 0;
    this.emptyEl.hidden = hasEntries;
    this.listEl.hidden = !hasEntries;

    for (const entry of entries) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `outline-item outline-h${entry.level}`;
      btn.setAttribute('role', 'listitem');
      btn.dataset.pos = String(entry.pos);
      btn.dataset.level = String(entry.level);
      btn.textContent = entry.text;
      btn.title = entry.text;
      btn.addEventListener('click', () => this.jumpTo(entry.pos));
      this.listEl.appendChild(btn);
    }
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

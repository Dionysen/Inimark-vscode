/** @vitest-environment happy-dom */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { collectHeadings, OutlinePanel } from '../../webview/outlinePanel';
import { clampOutlineWidth, OUTLINE_DEFAULT_WIDTH } from '../../shared/outlinePrefs';

function makeDoc(nodes: Array<{ level: number; text: string; pos: number }>) {
  return {
    descendants(fn: (node: any, pos: number) => void) {
      for (const n of nodes) {
        fn({ type: { name: 'heading' }, attrs: { level: n.level }, textContent: n.text }, n.pos);
      }
      // also include a non-heading to ensure filtering
      fn({ type: { name: 'paragraph' }, attrs: {}, textContent: 'p' }, 999);
    },
  } as any;
}

describe('clampOutlineWidth', () => {
  it('clamps to min/max and rounds', () => {
    expect(clampOutlineWidth(10)).toBe(160);
    expect(clampOutlineWidth(999)).toBe(480);
    expect(clampOutlineWidth(221.6)).toBe(222);
    expect(clampOutlineWidth(Number.NaN)).toBe(OUTLINE_DEFAULT_WIDTH);
  });
});

describe('collectHeadings', () => {
  it('returns only heading levels 1–6 in document order', () => {
    const doc = makeDoc([
      { level: 1, text: 'Title', pos: 0 },
      { level: 2, text: 'Section', pos: 10 },
      { level: 7, text: 'Bad', pos: 20 },
      { level: 3, text: '', pos: 30 },
    ]);
    expect(collectHeadings(doc)).toEqual([
      { level: 1, text: 'Title', pos: 0 },
      { level: 2, text: 'Section', pos: 10 },
      { level: 3, text: 'Untitled', pos: 30 },
    ]);
  });

  it('returns empty list when there are no headings', () => {
    const doc = {
      descendants(fn: (node: any, pos: number) => void) {
        fn({ type: { name: 'paragraph' }, attrs: {}, textContent: 'hi' }, 0);
      },
    } as any;
    expect(collectHeadings(doc)).toEqual([]);
  });
});

describe('OutlinePanel', () => {
  beforeEach(() => {
    document.body.innerHTML = `
      <div id="work-area">
        <div id="editor-scroll"><div id="editor"></div></div>
        <aside id="outline-panel" class="outline-panel" hidden>
          <div class="outline-resize" data-outline-resize></div>
          <div class="outline-header">Outline</div>
          <div class="outline-empty" hidden>No headings</div>
          <div class="outline-list" role="list"></div>
        </aside>
      </div>
    `;
  });

  function makeEditor(nodes: Array<{ level: number; text: string; pos: number }> = []) {
    const handlers = new Map<string, Function>();
    const doc = makeDoc(nodes);
    return {
      state: {
        doc,
        selection: { from: 0 },
      },
      on: vi.fn((event: string, fn: Function) => handlers.set(event, fn)),
      off: vi.fn(),
      chain: () => {
        const api: any = {
          focus: () => api,
          setTextSelection: vi.fn(() => api),
          scrollIntoView: () => api,
          run: vi.fn(() => true),
        };
        return api;
      },
      _handlers: handlers,
    } as any;
  }

  it('toggles visibility, shows empty state, and persists prefs', () => {
    const editor = makeEditor([]);
    const vscode = { postMessage: vi.fn() };
    const panel = new OutlinePanel(editor, vscode);

    expect(panel.isVisible()).toBe(false);
    panel.toggle();
    expect(panel.isVisible()).toBe(true);
    expect(document.querySelector('.outline-empty')?.hasAttribute('hidden')).toBe(false);
    expect(vscode.postMessage).toHaveBeenCalledWith({
      type: 'outlineStateUpdate',
      visible: true,
      width: OUTLINE_DEFAULT_WIDTH,
    });

    panel.applyPrefs({ visible: false, width: 300 });
    expect(panel.isVisible()).toBe(false);
    expect(panel.getWidth()).toBe(300);
  });

  it('renders heading items and jumps on click', () => {
    const editor = makeEditor([
      { level: 1, text: 'A', pos: 0 },
      { level: 2, text: 'B', pos: 5 },
    ]);
    // nodeAt used by jumpTo
    editor.state.doc.nodeAt = (pos: number) => {
      if (pos === 5) {
        return { type: { name: 'heading' }, nodeSize: 4, textContent: 'B' };
      }
      return null;
    };

    const chainApi: any = {
      focus: vi.fn(() => chainApi),
      setTextSelection: vi.fn(() => chainApi),
      scrollIntoView: vi.fn(() => chainApi),
      run: vi.fn(() => true),
    };
    editor.chain = () => chainApi;

    const panel = new OutlinePanel(editor, { postMessage: vi.fn() });
    panel.setVisible(true, false);

    const items = Array.from(document.querySelectorAll('.outline-item'));
    expect(items.map((el) => el.textContent)).toEqual(['A', 'B']);

    (items[1] as HTMLButtonElement).click();
    expect(chainApi.setTextSelection).toHaveBeenCalledWith({ from: 6, to: 8 });
    expect(chainApi.scrollIntoView).toHaveBeenCalled();
  });
});

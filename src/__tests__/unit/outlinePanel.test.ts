/** @vitest-environment happy-dom */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  buildOutlineTree,
  collectHeadings,
  collectVisibleOutlineNodes,
  OutlinePanel,
} from '../../webview/outlinePanel';
import {
  clampOutlineExpandToLevel,
  clampOutlineWidth,
  OUTLINE_DEFAULT_EXPAND_TO_LEVEL,
  OUTLINE_DEFAULT_WIDTH,
} from '../../shared/outlinePrefs';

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

describe('clampOutlineExpandToLevel', () => {
  it('clamps to 1–6', () => {
    expect(clampOutlineExpandToLevel(0)).toBe(1);
    expect(clampOutlineExpandToLevel(9)).toBe(6);
    expect(clampOutlineExpandToLevel(3.2)).toBe(3);
    expect(clampOutlineExpandToLevel(Number.NaN)).toBe(OUTLINE_DEFAULT_EXPAND_TO_LEVEL);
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

describe('outline tree visibility', () => {
  const entries = [
    { level: 1, text: 'A', pos: 0 },
    { level: 2, text: 'B', pos: 1 },
    { level: 3, text: 'C', pos: 2 },
    { level: 2, text: 'D', pos: 3 },
  ];

  it('builds parent/child relationships by heading level', () => {
    const roots = buildOutlineTree(entries);
    expect(roots).toHaveLength(1);
    expect(roots[0].entry.text).toBe('A');
    expect(roots[0].children.map((c) => c.entry.text)).toEqual(['B', 'D']);
    expect(roots[0].children[0].children.map((c) => c.entry.text)).toEqual(['C']);
  });

  it('hides deeper levels and collapsed subtrees', () => {
    const roots = buildOutlineTree(entries);
    const toH2 = collectVisibleOutlineNodes(roots, 2, new Set());
    expect(toH2.map((n) => n.entry.text)).toEqual(['A', 'B', 'D']);

    const collapsedA = collectVisibleOutlineNodes(roots, 6, new Set([roots[0].key]));
    expect(collapsedA.map((n) => n.entry.text)).toEqual(['A']);
  });
});

describe('OutlinePanel', () => {
  beforeEach(() => {
    document.body.innerHTML = `
      <div id="work-area">
        <div id="editor-scroll"><div id="editor"></div></div>
        <aside id="outline-panel" class="outline-panel" hidden>
          <div class="outline-resize" data-outline-resize></div>
          <div class="outline-header">
            <span class="outline-title">Outline</span>
            <div class="outline-actions">
              <button type="button" class="outline-action" data-outline-action="levels" aria-pressed="false">H</button>
              <button type="button" class="outline-action" data-outline-action="expand-all">⊟</button>
              <div class="outline-expand-to">
                <button type="button" class="outline-action" data-outline-action="expand-to" aria-expanded="false">↧</button>
                <div class="outline-expand-menu" hidden role="menu">
                  <button type="button" role="menuitem" data-expand-level="1">Expand to H1</button>
                  <button type="button" role="menuitem" data-expand-level="2">Expand to H2</button>
                  <button type="button" role="menuitem" data-expand-level="6">Expand to H6</button>
                </div>
              </div>
            </div>
          </div>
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
      showLevels: false,
      expandToLevel: OUTLINE_DEFAULT_EXPAND_TO_LEVEL,
    });

    panel.applyPrefs({ visible: false, width: 300, showLevels: true, expandToLevel: 2 });
    expect(panel.isVisible()).toBe(false);
    expect(panel.getWidth()).toBe(300);
    expect(panel.getShowLevels()).toBe(true);
    expect(panel.getExpandToLevel()).toBe(2);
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

    const labels = Array.from(document.querySelectorAll('.outline-label'));
    expect(labels.map((el) => el.textContent)).toEqual(['A', 'B']);

    (document.querySelectorAll('.outline-item')[1] as HTMLButtonElement).click();
    expect(chainApi.setTextSelection).toHaveBeenCalledWith({ from: 6, to: 8 });
    expect(chainApi.scrollIntoView).toHaveBeenCalled();
  });

  it('toggles level badges and expand-to filtering', () => {
    const editor = makeEditor([
      { level: 1, text: 'A', pos: 0 },
      { level: 2, text: 'B', pos: 1 },
      { level: 3, text: 'C', pos: 2 },
    ]);
    const vscode = { postMessage: vi.fn() };
    const panel = new OutlinePanel(editor, vscode);
    panel.setVisible(true, false);

    const levelsBtn = document.querySelector('[data-outline-action="levels"]') as HTMLButtonElement;
    levelsBtn.click();
    expect(panel.getShowLevels()).toBe(true);
    expect(document.getElementById('outline-panel')?.classList.contains('show-levels')).toBe(true);

    const menuItem = document.querySelector('[data-expand-level="2"]') as HTMLButtonElement;
    menuItem.click();
    expect(panel.getExpandToLevel()).toBe(2);
    expect(Array.from(document.querySelectorAll('.outline-label')).map((el) => el.textContent)).toEqual([
      'A',
      'B',
    ]);

    expect(vscode.postMessage).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'outlineStateUpdate',
        showLevels: true,
        expandToLevel: 2,
      }),
    );
  });
});

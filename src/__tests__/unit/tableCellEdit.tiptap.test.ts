// @vitest-environment happy-dom

import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { createEditor } from '../../webview/editor';
import type { Editor } from '@tiptap/core';
import { TextSelection } from '@tiptap/pm/state';

const TABLE = [
  '### 三端样板文件',
  '',
  '| 端   | 样板文件相对路径（相对于exe）              |',
  '| ---- | ------------------------------------------ |',
  '| Gap  | `Templates\\zh_CN\\LocalDefaultTemplate.gap` |',
  '| Gst  | `Templates\\zh_CN\\EmptyTemplate.gst`        |',
  '| Gmep | `Templates\\DefaultTemplate.gmep`           |',
].join('\n');

describe('TipTap table cell edit does not corrupt sibling rows', () => {
  let editor: Editor;
  let container: HTMLElement;

  beforeAll(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
    editor = createEditor(container);
  });

  afterAll(() => {
    editor.destroy();
    container.remove();
  });

  function md(): string {
    return editor.storage.markdown.getMarkdown();
  }

  function findTextPos(needle: string): number | null {
    let found: number | null = null;
    editor.state.doc.descendants((node, pos) => {
      if (found !== null) return false;
      if (node.isText && node.text?.includes(needle)) {
        found = pos + node.text!.indexOf(needle) + needle.length;
        return false;
      }
      return true;
    });
    return found;
  }

  it('inserting a trailing space in EmptyTemplate.gst keeps Gap row content', () => {
    editor.commands.setContent(TABLE);
    const before = md();
    expect(before).toContain('LocalDefaultTemplate.gap');
    expect(before).toContain('EmptyTemplate.gst');

    const pos = findTextPos('EmptyTemplate.gst');
    expect(pos).not.toBeNull();

    const tr = editor.state.tr;
    tr.setSelection(TextSelection.create(tr.doc, pos!));
    tr.insertText(' ');
    editor.view.dispatch(tr);

    const after = md();
    const lines = after.split('\n');
    const gapLines = lines.filter((l) => l.includes('Gap'));
    const gstLines = lines.filter((l) => /\|\s*Gst\s*\|/.test(l));
    const emptyCount = (after.match(/EmptyTemplate\.gst/g) || []).length;
    const localCount = (after.match(/LocalDefaultTemplate\.gap/g) || []).length;

    expect(localCount).toBe(1);
    expect(emptyCount).toBe(1);
    expect(gapLines.length).toBeGreaterThanOrEqual(1);
    expect(gstLines.some((l) => l.includes('EmptyTemplate.gst'))).toBe(true);
    // Gap must not be rewritten into a second EmptyTemplate row
    expect(after).not.toMatch(/\|\s*Gap\s*\|[^\n]*EmptyTemplate\.gst/);
  });

  it('round-trip alone does not turn Gap into Gst', () => {
    editor.commands.setContent(TABLE);
    const out = md();
    expect(out).toMatch(/\|\s*Gap\s*\|[^\n]*LocalDefaultTemplate\.gap/);
    expect(out).toMatch(/\|\s*Gst\s*\|[^\n]*EmptyTemplate\.gst/);
    expect((out.match(/EmptyTemplate\.gst/g) || []).length).toBe(1);
  });
});

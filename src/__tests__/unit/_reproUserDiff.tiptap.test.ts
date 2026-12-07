// @vitest-environment happy-dom

import * as fs from 'fs';
import * as path from 'path';
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { createEditor } from '../../webview/editor';
import type { Editor } from '@tiptap/core';
import { TextSelection } from '@tiptap/pm/state';

const workDir = path.resolve(__dirname, '../../../.thinkrail/context/_work');
const blogPath = 'C:/Users/zhaoys-c/Documents/BlogSource/source/_posts/note/Job/Jobs/MCP/脚本规范.md';

describe('TipTap serialize full 脚本规范 after Gst space', () => {
  let editor: Editor;
  let container: HTMLElement;
  let original: string;

  beforeAll(() => {
    original = fs.readFileSync(blogPath, 'utf8').replace(/\r\n/g, '\n');
    fs.writeFileSync(path.join(workDir, 'script-spec-orig.md'), original, 'utf8');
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

  function dump(label: string, text: string) {
    const lines = text.split('\n');
    const idx = lines.findIndex((l) => l.includes('三端样板'));
    console.log('====', label, 'bottom ====');
    lines.slice(Math.max(0, idx), idx + 10).forEach((l, i) => console.log(idx + i, JSON.stringify(l)));
    const idx2 = lines.findIndex((l) => l.includes('扫到的工程'));
    console.log('----', label, 'scan ====');
    lines.slice(idx2, idx2 + 8).forEach((l, i) => console.log(idx2 + i, JSON.stringify(l)));
  }

  it('writes baseline/edited fixtures', () => {
    editor.commands.setContent(original);
    const baseline = md();
    fs.writeFileSync(path.join(workDir, 'script-spec-baseline-full.md'), baseline, 'utf8');

    const pos = findTextPos('EmptyTemplate.gst');
    expect(pos).not.toBeNull();
    const tr = editor.state.tr;
    tr.setSelection(TextSelection.create(tr.doc, pos!));
    tr.insertText(' ');
    editor.view.dispatch(tr);

    const edited = md();
    fs.writeFileSync(path.join(workDir, 'script-spec-edited-full.md'), edited, 'utf8');

    dump('ORIGINAL', original);
    dump('BASELINE', baseline);
    dump('EDITED', edited);

    // How many lines differ baseline vs edited?
    const b = baseline.split('\n');
    const e = edited.split('\n');
    let diffs = 0;
    for (let i = 0; i < Math.max(b.length, e.length); i++) {
      if (b[i] !== e[i]) {
        diffs++;
        if (diffs <= 20) console.log('DIFF', i, JSON.stringify(b[i]), '=>', JSON.stringify(e[i]));
      }
    }
    console.log('total differing lines', diffs, 'blen', b.length, 'elen', e.length);

    expect(edited).toContain('EmptyTemplate.gst');
  }, 30000);
});

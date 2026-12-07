// @vitest-environment happy-dom

import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { createEditor } from '../../webview/editor';
import { prepareMarkdownForEditor, prepareMarkdownForSync } from '../../webview/markdownPostProcess';
import type { Editor } from '@tiptap/core';

describe('table pipes in code spans via prepareMarkdownForEditor', () => {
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

  const table = [
    '| **扫到的工程** | **动作** |',
    '| --- | --- |',
    '| 一个（重复出现同一键算一个） | `resolveTestAssetPath` 得到本地绝对路径，打开它 |',
    '| 没有，或只有 `.gac 等族文件` | 打开 `{exe目录}\\Templates\\zh_CN\\LocalDefaultTemplate.{gap | gst | gmep}`，族由脚本自己 `load_families` |',
    '| 多个 | 失败 |',
  ].join('\n');

  it('raw setContent truncates at pipe', () => {
    editor.commands.setContent(table);
    expect(editor.state.doc.textContent).not.toContain('gmep');
  });

  it('prepareMarkdownForEditor keeps gap|gst|gmep in the doc', () => {
    editor.commands.setContent(prepareMarkdownForEditor(table));
    expect(editor.state.doc.textContent).toContain('{gap | gst | gmep}');

    const synced = prepareMarkdownForSync(editor.storage.markdown.getMarkdown());
    expect(synced).toContain('gmep');
    expect(synced).toMatch(/gap\\\s*\\\|\s*gst\\\s*\\\|\s*gmep|gap \\| gst \\| gmep/);
  });
});

// @vitest-environment happy-dom

import { Editor } from '@tiptap/core';
import StarterKit from '@tiptap/starter-kit';
import { Markdown } from 'tiptap-markdown';
import { describe, expect, it, beforeEach, afterEach } from 'vitest';
import { YamlFrontMatter, docHasYamlFrontMatter } from '../../webview/yamlFrontMatter';
import { wrapYamlFrontMatterForEditor } from '../../webview/markdownPostProcess';

function makeEditor(content?: string): Editor {
  const el = document.createElement('div');
  document.body.appendChild(el);
  return new Editor({
    element: el,
    extensions: [
      StarterKit,
      Markdown.configure({ html: true }),
      YamlFrontMatter,
    ],
    content: content ?? '<p></p>',
  });
}

describe('YamlFrontMatter editable node', () => {
  let editor: Editor;

  afterEach(() => {
    editor?.destroy();
    document.body.innerHTML = '';
  });

  it('parses wrapped front matter HTML into an editable text block', () => {
    const html = wrapYamlFrontMatterForEditor('---\ntitle: Hello\n---\n\n# Body\n');
    editor = makeEditor(html);
    expect(docHasYamlFrontMatter(editor.state.doc)).toBe(true);
    expect(editor.state.doc.firstChild?.type.name).toBe('yamlFrontMatter');
    expect(editor.state.doc.firstChild?.textContent).toBe('title: Hello');
  });

  it('serializes the text block back to a --- fence', () => {
    editor = makeEditor();
    editor.commands.insertYamlFrontMatter();
    editor.commands.insertContent('title: Hi');
    const md = (editor.storage as any).markdown.getMarkdown() as string;
    expect(md.startsWith('---\n')).toBe(true);
    expect(md).toContain('title: Hi');
    expect(md).toMatch(/---\s*\n/);
  });

  it('insertYamlFrontMatter focuses an existing block instead of duplicating', () => {
    const html = wrapYamlFrontMatterForEditor('---\na: 1\n---\n\n');
    editor = makeEditor(html);
    editor.commands.insertYamlFrontMatter();
    editor.commands.insertYamlFrontMatter();
    let count = 0;
    editor.state.doc.forEach((node) => {
      if (node.type.name === 'yamlFrontMatter') count += 1;
    });
    expect(count).toBe(1);
  });

  it('guard moves a mid-document front matter block to the top', async () => {
    editor = makeEditor('<p>body</p>');
    editor.commands.insertContentAt(editor.state.doc.content.size, {
      type: 'yamlFrontMatter',
      content: [{ type: 'text', text: 'x: 1' }],
    });
    // appendTransaction runs synchronously after the dispatch
    expect(editor.state.doc.firstChild?.type.name).toBe('yamlFrontMatter');
    expect(editor.state.doc.firstChild?.textContent).toBe('x: 1');
  });
});

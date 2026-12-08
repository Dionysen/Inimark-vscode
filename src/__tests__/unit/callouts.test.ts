// @vitest-environment happy-dom

import { Editor } from '@tiptap/core';
import StarterKit from '@tiptap/starter-kit';
import { Markdown } from 'tiptap-markdown';
import { afterEach, describe, expect, it } from 'vitest';
import {
  CalloutExtension,
  foldBlockquoteCallout,
  insertCallout,
  normalizeCalloutKind,
} from '../../webview/callouts';
import { CalloutBlockquote } from '../../webview/calloutBlockquote';

function makeEditor(): Editor {
  const el = document.createElement('div');
  document.body.appendChild(el);
  return new Editor({
    element: el,
    extensions: [
      StarterKit.configure({ blockquote: false }),
      CalloutBlockquote,
      CalloutExtension,
      Markdown.configure({ html: true }),
    ],
    content: '<p></p>',
  });
}

describe('normalizeCalloutKind', () => {
  it('maps CAUTION/WARN to warning and keeps danger', () => {
    expect(normalizeCalloutKind('CAUTION')).toBe('warning');
    expect(normalizeCalloutKind('warn')).toBe('warning');
    expect(normalizeCalloutKind('DANGER')).toBe('danger');
    expect(normalizeCalloutKind('NOTE')).toBe('note');
  });
});

describe('callout fold + serialize', () => {
  let editor: Editor;

  afterEach(() => {
    editor?.destroy();
    document.body.innerHTML = '';
  });

  it('folds a marker paragraph into alert attrs', () => {
    editor = makeEditor();
    editor.commands.setContent({
      type: 'doc',
      content: [
        {
          type: 'blockquote',
          content: [
            {
              type: 'paragraph',
              content: [{ type: 'text', text: '[!NOTE]' }],
            },
            {
              type: 'paragraph',
              content: [{ type: 'text', text: 'body' }],
            },
          ],
        },
      ],
    });

    const bq = editor.state.doc.firstChild!;
    expect(bq.type.name).toBe('blockquote');
    // auto-fold plugin should have run
    expect(bq.attrs.alert).toBe('note');
    expect(bq.attrs.alertSource).toBe('NOTE');
    expect(bq.textContent).toBe('body');
    expect(bq.textContent.includes('[!NOTE]')).toBe(false);
  });

  it('serializes folded callouts back to > [!TYPE]', () => {
    editor = makeEditor();
    insertCallout(editor, 'tip');
    editor.commands.insertContent('hello');
    const md = (editor.storage as any).markdown.getMarkdown() as string;
    expect(md).toContain('[!TIP]');
    expect(md).toMatch(/^>/m);
    expect(md).toContain('hello');
  });

  it('foldBlockquoteCallout maps CAUTION to warning', () => {
    editor = makeEditor();
    const schema = editor.schema;
    const raw = schema.nodes.blockquote.create(null, [
      schema.nodes.paragraph.create(null, schema.text('[!CAUTION]')),
      schema.nodes.paragraph.create(null, schema.text('risk')),
    ]);
    const folded = foldBlockquoteCallout(raw);
    expect(folded.attrs.alert).toBe('warning');
    expect(folded.attrs.alertSource).toBe('WARNING');
    expect(folded.textContent).toBe('risk');
  });
});

import { describe, it, expect } from 'vitest';
import { Schema } from '@tiptap/pm/model';
import { filterSlashItems, getSlashMatch } from '../../webview/slashMenu';

const schema = new Schema({
  nodes: {
    doc: { content: 'block+' },
    paragraph: { content: 'text*', group: 'block' },
    text: { group: 'inline' },
  },
});

describe('getSlashMatch', () => {
  it('matches slash-only line', () => {
    const doc = schema.node('doc', null, [schema.node('paragraph', null, [schema.text('/')])]);
    const $from = doc.resolve(2);
    expect(getSlashMatch($from)).toEqual({ from: 1, to: 2, query: '' });
  });

  it('matches slash with filter query', () => {
    const doc = schema.node('doc', null, [
      schema.node('paragraph', null, [schema.text('/tab')]),
    ]);
    const $from = doc.resolve(5);
    expect(getSlashMatch($from)?.query).toBe('tab');
  });

  it('ignores slash mid-paragraph', () => {
    const doc = schema.node('doc', null, [
      schema.node('paragraph', null, [schema.text('see /table')]),
    ]);
    const $from = doc.resolve(10);
    expect(getSlashMatch($from)).toBeNull();
  });
});

describe('filterSlashItems', () => {
  const items = [
    { id: 'table', title: '表格', keywords: ['table', '表格'], run: () => {} },
    { id: 'code', title: '代码块', keywords: ['code'], run: () => {} },
  ] as any;

  it('returns all when query empty', () => {
    expect(filterSlashItems(items, '').length).toBe(2);
  });

  it('filters by keyword', () => {
    expect(filterSlashItems(items, 'tab').map((i) => i.id)).toEqual(['table']);
  });
});

import { describe, it, expect } from 'vitest';
import { escapePipesInTableCodeSpans, splitGfTableRow } from '../../shared/markdownTablePipes';
import {
  prepareMarkdownForEditor,
  unescapeInlineCode,
} from '../../webview/markdownPostProcess';

describe('escapePipesInTableCodeSpans', () => {
  it('escapes pipes inside code spans on table rows only', () => {
    const input = [
      '| 端 | 动作 |',
      '| --- | --- |',
      '| Gap | 打开 `{exe}\\Templates\\{gap | gst | gmep}` 结束 |',
      '',
      'inline `{gap | gst}` outside tables stays',
    ].join('\n');

    const out = escapePipesInTableCodeSpans(input);
    const lines = out.split('\n');
    expect(lines[2]).toContain('{gap \\| gst \\| gmep}');
    expect(lines[2].startsWith('| Gap |')).toBe(true);
    expect(lines[2].endsWith('|')).toBe(true);
    // column separators must stay raw pipes (code pipes become \|)
    expect(splitGfTableRow(lines[2]).length).toBe(splitGfTableRow(lines[0]).length);
    expect(lines[4]).toBe('inline `{gap | gst}` outside tables stays');
  });

  it('is idempotent for already-escaped pipes', () => {
    const once = escapePipesInTableCodeSpans(
      '| a | `x | y` |\n| --- | --- |',
    );
    const twice = escapePipesInTableCodeSpans(once);
    expect(twice).toBe(once);
  });

  it('prepareMarkdownForEditor enables markdown-it to keep pipe code', () => {
    const row =
      '| 没有 | 打开 `{exe}\\Templates\\LocalDefaultTemplate.{gap | gst | gmep}`，尾 |';
    const prepared = prepareMarkdownForEditor(
      ['| h1 | h2 |', '| --- | --- |', row].join('\n'),
    );
    expect(prepared).toContain('\\|');
    expect(prepared).toContain('gmep');
  });
});

describe('unescapeInlineCode', () => {
  it('still unescapes over-escaped inline code', () => {
    expect(unescapeInlineCode('`a\\*b`')).toBe('`a*b`');
  });
});

import { describe, it, expect, vi } from 'vitest';

vi.mock('vscode', () => ({
  Uri: {
    file: (fsPath: string) => ({ fsPath }),
    parse: (href: string) => {
      if (href.startsWith('vscode-webview:')) {
        return { fsPath: 'G:/wiki/from-webview.md', path: '/G:/wiki/from-webview.md' };
      }
      if (href.startsWith('file:')) {
        return { fsPath: 'G:/abs/file.md' };
      }
      return { fsPath: '', path: '' };
    },
  },
}));

import * as vscode from 'vscode';
import { decodeLinkPathSegments, resolveLocalFileUri } from '../../sync/resolveLocalFileUri';

describe('decodeLinkPathSegments', () => {
  it('decodes percent-encoded spaces and unicode', () => {
    expect(decodeLinkPathSegments('foo%20bar.md')).toBe('foo bar.md');
    expect(decodeLinkPathSegments('%E6%96%87%E6%A1%A3.md')).toBe('文档.md');
  });
});

describe('resolveLocalFileUri', () => {
  const doc = vscode.Uri.file('G:/wiki/readme.md');

  it('resolves relative path with encoding against document directory', () => {
    const uri = resolveLocalFileUri(doc, 'notes/foo%20bar.md');
    expect(uri?.fsPath.replace(/\\/g, '/')).toBe('G:/wiki/notes/foo bar.md');
  });

  it('resolves ./ prefixed paths', () => {
    const uri = resolveLocalFileUri(doc, './other.md');
    expect(uri?.fsPath.replace(/\\/g, '/')).toBe('G:/wiki/other.md');
  });

  it('returns null for http links', () => {
    expect(resolveLocalFileUri(doc, 'https://example.com')).toBeNull();
  });
});

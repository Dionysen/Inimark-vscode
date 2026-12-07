vi.mock('vscode', () => ({
  Range: vi.fn().mockImplementation(function (sl: number, sc: number, el: number, ec: number) {
    return { sl, sc, el, ec };
  }),
  WorkspaceEdit: vi.fn().mockImplementation(function () {
    return { replace: vi.fn() };
  }),
  workspace: { applyEdit: vi.fn().mockResolvedValue(true) },
  commands: { executeCommand: vi.fn().mockResolvedValue(undefined) },
}));

import * as fs from 'fs';
import * as path from 'path';
import * as vscode from 'vscode';
import { DocumentSyncManager } from '../../sync/documentSync';

const workDir = path.resolve(__dirname, '../../../.thinkrail/context/_work');

function makeWebview() {
  return { postMessage: vi.fn() };
}

function makeDocument(content: string, uri = 'file:///script-spec.md') {
  return {
    getText: vi.fn().mockReturnValue(content),
    uri: { toString: () => uri },
    lineCount: content.split('\n').length,
    save: vi.fn().mockResolvedValue(true),
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  (vscode.WorkspaceEdit as any).mockImplementation(function () {
    return { replace: vi.fn() };
  });
  (vscode.workspace.applyEdit as any).mockResolvedValue(true);
});

describe('full-file table cell merge (脚本规范)', () => {
  it('does not rewrite Gap when only Gst gains a trailing space', async () => {
    const original = fs.readFileSync(path.join(workDir, 'script-spec-orig.md'), 'utf8');
    const baseline = fs.readFileSync(path.join(workDir, 'script-spec-baseline.md'), 'utf8');
    const edited = fs.readFileSync(path.join(workDir, 'script-spec-edited.md'), 'utf8');
    const buggyCurrent = fs.readFileSync(path.join(workDir, 'script-spec-current.md'), 'utf8');

    // Sanity: fixtures capture the intended vs buggy shapes
    expect(original).toContain('| Gap  |');
    expect(edited).toContain('| Gap |');
    expect(edited).toContain('EmptyTemplate.gst `');
    expect(buggyCurrent).not.toMatch(/\| Gap/);
    expect(buggyCurrent.match(/EmptyTemplate\.gst/g)?.length).toBe(2);

    const doc = makeDocument(original);
    const webview = makeWebview();
    const mgr = new DocumentSyncManager(doc as any, webview as any);

    await mgr.handleWebviewMessage({ type: 'ready' });
    await mgr.handleWebviewMessage({ type: 'baseline', markdown: baseline });

    vi.clearAllMocks();
    (vscode.WorkspaceEdit as any).mockImplementation(function () {
      return { replace: vi.fn() };
    });

    await mgr.handleWebviewMessage({ type: 'edit', markdown: edited, version: 0 });
    const editInstance = (vscode.WorkspaceEdit as any).mock.results[0].value;
    const applied = editInstance.replace.mock.calls[0][2] as string;

    expect(applied).toContain('LocalDefaultTemplate.gap');
    expect(applied).toMatch(/\| Gap\s+\|/);
    expect(applied.match(/EmptyTemplate\.gst/g)?.length).toBe(1);
    expect(applied).not.toBe(buggyCurrent);
  });
});

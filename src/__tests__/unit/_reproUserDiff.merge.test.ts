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

function makeDocument(content: string) {
  return {
    getText: vi.fn().mockReturnValue(content),
    uri: { toString: () => 'file:///script-spec.md' },
    lineCount: content.split('\n').length,
    save: vi.fn().mockResolvedValue(true),
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  (vscode.WorkspaceEdit as any).mockImplementation(function () {
    return { replace: vi.fn() };
  });
});

describe('merge full TipTap fixtures', () => {
  it('applies Gst trailing-space edit without corrupting Gap or scan table', async () => {
    const original = fs.readFileSync(path.join(workDir, 'script-spec-orig.md'), 'utf8');
    const baseline = fs.readFileSync(path.join(workDir, 'script-spec-baseline-full.md'), 'utf8');
    const edited = fs.readFileSync(path.join(workDir, 'script-spec-edited-full.md'), 'utf8');

    const doc = makeDocument(original);
    const mgr = new DocumentSyncManager(doc as any, makeWebview() as any);
    await mgr.handleWebviewMessage({ type: 'ready' });
    await mgr.handleWebviewMessage({ type: 'baseline', markdown: baseline });

    vi.clearAllMocks();
    (vscode.WorkspaceEdit as any).mockImplementation(function () {
      return { replace: vi.fn() };
    });
    await mgr.handleWebviewMessage({ type: 'edit', markdown: edited, version: 0 });
    const editInstance = (vscode.WorkspaceEdit as any).mock.results[0].value;
    const applied = editInstance.replace.mock.calls[0][2] as string;
    fs.writeFileSync(path.join(workDir, 'script-spec-applied-full.md'), applied, 'utf8');

    const lines = applied.split('\n');
    const idx = lines.findIndex((l) => l.includes('三端样板'));
    console.log('==== APPLIED bottom ====');
    lines.slice(idx, idx + 10).forEach((l, i) => console.log(idx + i, JSON.stringify(l)));
    const idx2 = lines.findIndex((l) => l.includes('扫到的工程'));
    console.log('---- APPLIED scan ====');
    lines.slice(idx2, idx2 + 8).forEach((l, i) => console.log(idx2 + i, JSON.stringify(l)));

    // Diff original vs applied
    const o = original.split('\n');
    const a = applied.split('\n');
    let diffs = 0;
    for (let i = 0; i < Math.max(o.length, a.length); i++) {
      if (o[i] !== a[i]) {
        diffs++;
        if (diffs <= 30) console.log('ODIFF', i, JSON.stringify(o[i]), '=>', JSON.stringify(a[i]));
      }
    }
    console.log('total orig-vs-applied diffs', diffs);

    expect(applied).toContain('一个（重复出现同一键算一个）');
    expect(applied).toMatch(/\|\s*Gap\s*\|/);
    expect(applied.match(/EmptyTemplate\.gst/g)?.length).toBe(1);
  });

  it('DIAG: baseline wrongly equals original (TipTap edit treated as huge change)', async () => {
    const original = fs.readFileSync(path.join(workDir, 'script-spec-orig.md'), 'utf8');
    const tipTap = fs.readFileSync(path.join(workDir, 'script-spec-baseline-full.md'), 'utf8');
    const edited = tipTap.replace(
      '| Gst | `Templates\\zh_CN\\EmptyTemplate.gst` |',
      '| Gst | `Templates\\zh_CN\\EmptyTemplate.gst ` |',
    );

    const doc = makeDocument(original);
    const mgr = new DocumentSyncManager(doc as any, makeWebview() as any);
    await mgr.handleWebviewMessage({ type: 'ready' });
    // Intentionally wrong: baseline = original disk text, not TipTap serialization
    await mgr.handleWebviewMessage({ type: 'baseline', markdown: original });

    vi.clearAllMocks();
    (vscode.WorkspaceEdit as any).mockImplementation(function () {
      return { replace: vi.fn() };
    });
    await mgr.handleWebviewMessage({ type: 'edit', markdown: edited, version: 0 });
    const editInstance = (vscode.WorkspaceEdit as any).mock.results[0].value;
    const applied = editInstance.replace.mock.calls[0][2] as string;
    fs.writeFileSync(path.join(workDir, 'script-spec-applied-wrong-baseline.md'), applied, 'utf8');

    const lines = applied.split('\n');
    const idx = lines.findIndex((l) => l.includes('三端样板'));
    console.log('==== WRONG-BASELINE bottom ====');
    lines.slice(idx, idx + 10).forEach((l, i) => console.log(idx + i, JSON.stringify(l)));
    const idx2 = lines.findIndex((l) => l.includes('扫到的工程'));
    console.log('---- WRONG-BASELINE scan ====');
    lines.slice(idx2, idx2 + 8).forEach((l, i) => console.log(idx2 + i, JSON.stringify(l)));

    const o = original.split('\n');
    const a = applied.split('\n');
    let diffs = 0;
    for (let i = 0; i < Math.max(o.length, a.length); i++) {
      if (o[i] !== a[i]) {
        diffs++;
        if (diffs <= 40) console.log('WDIFF', i, JSON.stringify(o[i])?.slice(0, 90), '=>', JSON.stringify(a[i])?.slice(0, 90));
      }
    }
    console.log('total wrong-baseline diffs', diffs);
  });
});

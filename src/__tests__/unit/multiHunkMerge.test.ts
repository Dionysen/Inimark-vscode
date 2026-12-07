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

async function apply(original: string, baseline: string, edited: string): Promise<string> {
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
  return editInstance.replace.mock.calls[0][2] as string;
}

function semanticDiffCount(original: string, applied: string): number {
  const o = original.replace(/\r/g, '').split('\n');
  const a = applied.replace(/\r/g, '').split('\n');
  let diffs = 0;
  for (let i = 0; i < Math.max(o.length, a.length); i++) {
    if (o[i] !== a[i]) {
      diffs++;
      if (diffs <= 20) {
        console.log('DIFF', i, JSON.stringify(o[i])?.slice(0, 100), '=>', JSON.stringify(a[i])?.slice(0, 100));
      }
    }
  }
  console.log('total semantic diffs', diffs);
  return diffs;
}

describe('multi-hunk merge with distant silent diffs', () => {
  it('keeps 标准族 when FTP trailing-space and Gst space both differ', async () => {
    const original = fs.readFileSync(path.join(workDir, 'script-spec-orig.md'), 'utf8');
    const baseline = fs.readFileSync(path.join(workDir, 'script-spec-baseline-list.md'), 'utf8');

    const edited = baseline
      .replace(
        '- 覆盖 FTP 上已经登记、hash 不同的文件。',
        '- 覆盖 FTP 上已经登记、hash 不同的文件。 ',
      )
      .replace(
        '| Gst | `Templates\\zh_CN\\EmptyTemplate.gst` |',
        '| Gst | `Templates\\zh_CN\\EmptyTemplate.gst ` |',
      );

    const applied = await apply(original, baseline, edited);
    fs.writeFileSync(path.join(workDir, 'script-spec-applied-hull.md'), applied, 'utf8');
    expect(semanticDiffCount(original, applied)).toBe(1);

    expect(applied).toContain('把宿主已经带的标准族再上传一份');
    expect(applied).toMatch(/\| Gap\s+\|/);
    expect(applied.match(/EmptyTemplate\.gst/g)?.length).toBe(1);
    expect(applied).toMatch(/EmptyTemplate\.gst /);
    expect(applied).toContain('- 覆盖 FTP 上已经登记、hash 不同的文件。');
    expect(applied).not.toMatch(/覆盖 FTP 上已经登记、hash 不同的文件。 /);
  });

  it('Gst-only edit still only touches Gst row', async () => {
    const original = fs.readFileSync(path.join(workDir, 'script-spec-orig.md'), 'utf8');
    const baseline = fs.readFileSync(path.join(workDir, 'script-spec-baseline-list.md'), 'utf8');
    const edited = baseline.replace(
      '| Gst | `Templates\\zh_CN\\EmptyTemplate.gst` |',
      '| Gst | `Templates\\zh_CN\\EmptyTemplate.gst ` |',
    );
    const applied = await apply(original, baseline, edited);
    expect(semanticDiffCount(original, applied)).toBe(1);
    expect(applied).toContain('把宿主已经带的标准族再上传一份');
  });
});

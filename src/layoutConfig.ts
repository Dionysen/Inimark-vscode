import * as vscode from 'vscode';

export const DEFAULT_EDITOR_MAX_WIDTH = 800;

export function getEditorMaxWidth(): number {
  const raw = vscode.workspace.getConfiguration('inimark').get<number>(
    'editorMaxWidth',
    DEFAULT_EDITOR_MAX_WIDTH,
  );
  if (typeof raw !== 'number' || !Number.isFinite(raw) || raw < 0) {
    return DEFAULT_EDITOR_MAX_WIDTH;
  }
  if (raw === 0) {
    return 0;
  }
  return Math.round(raw);
}

/** When true, disk writes use TipTap canonical markdown (skip preserve-original merge). */
export function getCanonicalMarkdown(): boolean {
  return vscode.workspace.getConfiguration('inimark').get<boolean>('canonicalMarkdown', true) !== false;
}

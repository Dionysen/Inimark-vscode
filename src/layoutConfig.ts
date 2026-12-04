import * as vscode from 'vscode';

export const DEFAULT_EDITOR_MAX_WIDTH = 800;

export function getEditorMaxWidth(): number {
  const raw = vscode.workspace.getConfiguration('liveMarkdown').get<number>(
    'editorMaxWidth',
    DEFAULT_EDITOR_MAX_WIDTH,
  );
  if (typeof raw !== 'number' || !Number.isFinite(raw) || raw < 0) {
    return DEFAULT_EDITOR_MAX_WIDTH;
  }
  if (raw === 0) {
    return 0;
  }
  return Math.min(Math.round(raw), 2400);
}

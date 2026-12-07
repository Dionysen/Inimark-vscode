import type * as vscode from 'vscode';
import {
  OUTLINE_DEFAULT_WIDTH,
  clampOutlineWidth,
} from './shared/outlinePrefs';

export {
  OUTLINE_DEFAULT_WIDTH,
  OUTLINE_MIN_WIDTH,
  OUTLINE_MAX_WIDTH,
  clampOutlineWidth,
} from './shared/outlinePrefs';

export const OUTLINE_VISIBLE_KEY = 'inimark.outlineVisible';
export const OUTLINE_WIDTH_KEY = 'inimark.outlineWidth';

export interface OutlinePrefs {
  visible: boolean;
  width: number;
}

export function getOutlinePrefs(context: vscode.ExtensionContext): OutlinePrefs {
  const visible = context.globalState.get<boolean>(OUTLINE_VISIBLE_KEY) ?? false;
  const width = clampOutlineWidth(
    context.globalState.get<number>(OUTLINE_WIDTH_KEY) ?? OUTLINE_DEFAULT_WIDTH,
  );
  return { visible, width };
}

export async function setOutlinePrefs(
  context: vscode.ExtensionContext,
  prefs: Partial<OutlinePrefs>,
): Promise<void> {
  if (typeof prefs.visible === 'boolean') {
    await context.globalState.update(OUTLINE_VISIBLE_KEY, prefs.visible);
  }
  if (typeof prefs.width === 'number') {
    await context.globalState.update(OUTLINE_WIDTH_KEY, clampOutlineWidth(prefs.width));
  }
}

import type * as vscode from 'vscode';
import {
  OUTLINE_DEFAULT_EXPAND_TO_LEVEL,
  OUTLINE_DEFAULT_WIDTH,
  clampOutlineExpandToLevel,
  clampOutlineWidth,
} from './shared/outlinePrefs';

export {
  OUTLINE_DEFAULT_EXPAND_TO_LEVEL,
  OUTLINE_DEFAULT_WIDTH,
  OUTLINE_MIN_WIDTH,
  OUTLINE_MAX_WIDTH,
  clampOutlineExpandToLevel,
  clampOutlineWidth,
} from './shared/outlinePrefs';

export const OUTLINE_VISIBLE_KEY = 'inimark.outlineVisible';
export const OUTLINE_WIDTH_KEY = 'inimark.outlineWidth';
export const OUTLINE_SHOW_LEVELS_KEY = 'inimark.outlineShowLevels';
export const OUTLINE_EXPAND_TO_LEVEL_KEY = 'inimark.outlineExpandToLevel';

export interface OutlinePrefs {
  visible: boolean;
  width: number;
  showLevels: boolean;
  expandToLevel: number;
}

export function getOutlinePrefs(context: vscode.ExtensionContext): OutlinePrefs {
  const visible = context.globalState.get<boolean>(OUTLINE_VISIBLE_KEY) ?? false;
  const width = clampOutlineWidth(
    context.globalState.get<number>(OUTLINE_WIDTH_KEY) ?? OUTLINE_DEFAULT_WIDTH,
  );
  const showLevels = context.globalState.get<boolean>(OUTLINE_SHOW_LEVELS_KEY) ?? false;
  const expandToLevel = clampOutlineExpandToLevel(
    context.globalState.get<number>(OUTLINE_EXPAND_TO_LEVEL_KEY) ?? OUTLINE_DEFAULT_EXPAND_TO_LEVEL,
  );
  return { visible, width, showLevels, expandToLevel };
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
  if (typeof prefs.showLevels === 'boolean') {
    await context.globalState.update(OUTLINE_SHOW_LEVELS_KEY, prefs.showLevels);
  }
  if (typeof prefs.expandToLevel === 'number') {
    await context.globalState.update(
      OUTLINE_EXPAND_TO_LEVEL_KEY,
      clampOutlineExpandToLevel(prefs.expandToLevel),
    );
  }
}

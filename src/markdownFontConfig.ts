import type * as vscode from 'vscode';
import {
  MARKDOWN_FONT_DEFAULTS,
  type MarkdownFontPrefs,
  normalizeMarkdownFontPrefs,
} from './shared/markdownFontPrefs';

export const MARKDOWN_FONT_KEY = 'inimark.markdownFonts';

export function getMarkdownFontPrefs(context: vscode.ExtensionContext): MarkdownFontPrefs {
  return normalizeMarkdownFontPrefs(context.globalState.get(MARKDOWN_FONT_KEY));
}

export async function setMarkdownFontPrefs(
  context: vscode.ExtensionContext,
  prefs: MarkdownFontPrefs,
): Promise<void> {
  await context.globalState.update(MARKDOWN_FONT_KEY, normalizeMarkdownFontPrefs(prefs));
}

export async function resetMarkdownFontPrefs(context: vscode.ExtensionContext): Promise<void> {
  await context.globalState.update(MARKDOWN_FONT_KEY, { ...MARKDOWN_FONT_DEFAULTS });
}

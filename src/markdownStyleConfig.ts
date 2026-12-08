import type * as vscode from 'vscode';
import {
  MARKDOWN_STYLE_DEFAULTS,
  type MarkdownStylePrefs,
  normalizeMarkdownStylePrefs,
} from './shared/markdownStylePrefs';

export const MARKDOWN_STYLE_KEY = 'inimark.markdownStyle';

export function getMarkdownStylePrefs(context: vscode.ExtensionContext): MarkdownStylePrefs {
  return normalizeMarkdownStylePrefs(context.globalState.get(MARKDOWN_STYLE_KEY));
}

export async function setMarkdownStylePrefs(
  context: vscode.ExtensionContext,
  prefs: MarkdownStylePrefs,
): Promise<void> {
  await context.globalState.update(MARKDOWN_STYLE_KEY, normalizeMarkdownStylePrefs(prefs));
}

export async function resetMarkdownStylePrefs(context: vscode.ExtensionContext): Promise<void> {
  await context.globalState.update(MARKDOWN_STYLE_KEY, {
    colors: { ...MARKDOWN_STYLE_DEFAULTS.colors },
    opacities: { ...MARKDOWN_STYLE_DEFAULTS.opacities },
    radii: { ...MARKDOWN_STYLE_DEFAULTS.radii },
  });
}

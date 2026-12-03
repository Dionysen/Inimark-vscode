import * as vscode from "vscode";
import { MarkdownEditorProvider } from "./markdownEditorProvider";
import {
  BUILTIN_THEMES,
  DARK_THEMES,
  LIGHT_THEMES,
  THEME_LABELS,
  normalizeThemeId,
  setThemeCommandId,
  type BuiltinThemeId,
} from "./themes";

export function activate(context: vscode.ExtensionContext): void {
  context.subscriptions.push(MarkdownEditorProvider.register(context));

  // Desktop Inimark keeps the editor process warm. Here we at least prefetch
  // webview assets on startup so the first Custom Editor open hits OS/V8 cache.
  void warmWebviewAssets(context);

  context.subscriptions.push(
    vscode.commands.registerCommand("inimark.openWith", async (uri?: vscode.Uri) => {
      const target =
        uri ??
        vscode.window.activeTextEditor?.document.uri ??
        (await pickMarkdownFile());
      if (!target) {
        return;
      }
      await vscode.commands.executeCommand(
        "vscode.openWith",
        target,
        MarkdownEditorProvider.viewType,
      );
    }),
  );

  context.subscriptions.push(
    vscode.commands.registerCommand("inimark.toggleSource", async () => {
      await MarkdownEditorProvider.toggleNativeSource();
    }),
  );

  context.subscriptions.push(
    vscode.commands.registerCommand("inimark.selectTheme", async () => {
      await pickAndSetTheme();
    }),
  );

  context.subscriptions.push(
    vscode.commands.registerCommand("inimark.resetFontSize", async () => {
      await vscode.workspace
        .getConfiguration("inimark")
        .update("fontSize", 16, vscode.ConfigurationTarget.Global);
    }),
  );

  context.subscriptions.push(
    vscode.commands.registerCommand("inimark.toggleOutline", async () => {
      await vscode.commands.executeCommand("inimark.internal.toggleOutline");
    }),
  );

  for (const theme of BUILTIN_THEMES) {
    context.subscriptions.push(
      vscode.commands.registerCommand(setThemeCommandId(theme), async () => {
        await setTheme(theme);
      }),
    );
  }
}

async function setTheme(theme: BuiltinThemeId): Promise<void> {
  await vscode.workspace
    .getConfiguration("inimark")
    .update("theme", theme, vscode.ConfigurationTarget.Global);
}

async function pickAndSetTheme(): Promise<void> {
  const current = normalizeThemeId(
    vscode.workspace.getConfiguration("inimark").get<string>("theme"),
  );

  type Item = vscode.QuickPickItem & { themeId: BuiltinThemeId };
  const items: Item[] = [
    ...LIGHT_THEMES.map((id) => ({
      label: `$(color-mode) ${THEME_LABELS[id]}`,
      description: "Light",
      themeId: id,
      picked: id === current,
    })),
    ...DARK_THEMES.map((id) => ({
      label: `$(color-mode) ${THEME_LABELS[id]}`,
      description: "Dark",
      themeId: id,
      picked: id === current,
    })),
  ];

  const picked = await vscode.window.showQuickPick(items, {
    title: "Inimark Theme",
    placeHolder: "Select a builtin editor theme",
    matchOnDescription: true,
  });
  if (!picked) {
    return;
  }
  await setTheme(picked.themeId);
}

async function pickMarkdownFile(): Promise<vscode.Uri | undefined> {
  const picked = await vscode.window.showOpenDialog({
    canSelectMany: false,
    filters: { Markdown: ["md", "markdown"] },
  });
  return picked?.[0];
}

async function warmWebviewAssets(context: vscode.ExtensionContext): Promise<void> {
  try {
    const media = vscode.Uri.joinPath(context.extensionUri, "media");
    await Promise.all([
      vscode.workspace.fs.readFile(vscode.Uri.joinPath(media, "editor.js")),
      vscode.workspace.fs.readFile(vscode.Uri.joinPath(media, "editor.css")),
      vscode.workspace.fs.readFile(vscode.Uri.joinPath(media, "widgets.css")),
    ]);
  } catch {
    // Best-effort; opening still works without a warm cache.
  }
}

export function deactivate(): void {}

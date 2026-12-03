import * as vscode from "vscode";
import { MarkdownEditorProvider } from "./markdownEditorProvider";

const MD_GLOBS = ["*.md", "*.markdown"] as const;
const INIMARK_VIEW = MarkdownEditorProvider.viewType;

function tabResourceUri(tab: vscode.Tab): vscode.Uri | undefined {
  const input = tab.input;
  if (
    input instanceof vscode.TabInputText ||
    input instanceof vscode.TabInputCustom ||
    input instanceof vscode.TabInputNotebook
  ) {
    return input.uri;
  }
  if (input instanceof vscode.TabInputTextDiff) {
    return input.modified;
  }
  return undefined;
}

function tabIsInimark(tab: vscode.Tab): boolean {
  return (
    tab.input instanceof vscode.TabInputCustom &&
    tab.input.viewType === INIMARK_VIEW
  );
}

function tabIsText(tab: vscode.Tab): boolean {
  return tab.input instanceof vscode.TabInputText;
}

function findTabsForUri(uri: vscode.Uri): vscode.Tab[] {
  const key = uri.toString();
  const out: vscode.Tab[] = [];
  for (const group of vscode.window.tabGroups.all) {
    for (const tab of group.tabs) {
      if (tabResourceUri(tab)?.toString() === key) {
        out.push(tab);
      }
    }
  }
  return out;
}

/**
 * Focus an existing tab without recreating its editor/webview.
 * Returns true when a matching tab was found and revealed.
 */
async function revealExisting(
  uri: vscode.Uri,
  wantInimark: boolean,
): Promise<boolean> {
  const tabs = findTabsForUri(uri);
  const match = tabs.find((tab) =>
    wantInimark ? tabIsInimark(tab) : tabIsText(tab),
  );
  if (!match) {
    return false;
  }

  // Reveal the existing surface. preview:false so a warm Inimark tab is
  // not replaced (and disposed) by the next file open.
  await vscode.commands.executeCommand(
    "vscode.openWith",
    uri,
    wantInimark ? INIMARK_VIEW : "default",
    {
      viewColumn: match.group.viewColumn,
      preview: false,
      preserveFocus: false,
    },
  );

  // Drop the native text tab when returning to Inimark. Never close the
  // Inimark tab on the way to source — disposing it is a full webview
  // cold start (~1s) the next time we switch back.
  if (wantInimark) {
    await closeTextTabs(uri);
  }
  return true;
}

/**
 * Open with the target editor. Text tabs are closed only when showing
 * Inimark; the Inimark tab stays mounted across source toggles.
 */
async function openReplacing(
  uri: vscode.Uri,
  wantInimark: boolean,
): Promise<void> {
  const column =
    vscode.window.tabGroups.activeTabGroup.viewColumn ??
    vscode.ViewColumn.Active;

  await vscode.commands.executeCommand(
    "vscode.openWith",
    uri,
    wantInimark ? INIMARK_VIEW : "default",
    { viewColumn: column, preview: false, preserveFocus: false },
  );

  if (wantInimark) {
    await closeTextTabs(uri);
  }
}

async function closeTextTabs(uri: vscode.Uri): Promise<void> {
  const leftovers = findTabsForUri(uri).filter(tabIsText);
  if (leftovers.length > 0) {
    await vscode.window.tabGroups.close(leftovers);
  }
}

export function isInimarkDefaultEnabled(): boolean {
  return vscode.workspace
    .getConfiguration("inimark")
    .get<boolean>("useAsDefaultEditor", true);
}

/**
 * Sync workbench.editorAssociations so future opens of md/markdown follow
 * the global Inimark switch.
 */
export async function syncEditorAssociations(
  useInimark: boolean,
): Promise<void> {
  const cfg = vscode.workspace.getConfiguration("workbench");
  const current =
    cfg.get<Record<string, string>>("editorAssociations") ?? {};
  const next: Record<string, string> = { ...current };
  let changed = false;

  for (const glob of MD_GLOBS) {
    const desired = useInimark ? INIMARK_VIEW : "default";
    if (next[glob] !== desired) {
      next[glob] = desired;
      changed = true;
    }
  }

  if (!changed) {
    return;
  }

  await cfg.update(
    "editorAssociations",
    next,
    vscode.ConfigurationTarget.Global,
  );
}

export async function setInimarkAsDefaultEditor(
  useInimark: boolean,
): Promise<void> {
  const inimarkCfg = vscode.workspace.getConfiguration("inimark");
  if (inimarkCfg.get<boolean>("useAsDefaultEditor") !== useInimark) {
    await inimarkCfg.update(
      "useAsDefaultEditor",
      useInimark,
      vscode.ConfigurationTarget.Global,
    );
  }
  await syncEditorAssociations(useInimark);
}

function activeMarkdownUri(): vscode.Uri | undefined {
  const custom = MarkdownEditorProvider.getActiveDocumentUri();
  if (custom) {
    return custom;
  }
  const editor = vscode.window.activeTextEditor;
  if (!editor) {
    return undefined;
  }
  const doc = editor.document;
  const isMd =
    doc.languageId === "markdown" ||
    /\.(md|markdown)$/i.test(doc.uri.fsPath) ||
    /\.(md|markdown)$/i.test(doc.uri.path);
  return isMd ? doc.uri : undefined;
}

function activeIsInimark(): boolean {
  const active = vscode.window.tabGroups.activeTabGroup.activeTab;
  if (active && tabIsInimark(active)) {
    return true;
  }
  // A warm Inimark tab can sit behind the text editor. Don't treat that
  // background panel as the active editor.
  if (active && tabIsText(active)) {
    return false;
  }
  return MarkdownEditorProvider.getActiveDocumentUri() !== undefined;
}

/**
 * Ctrl+/ : flip the global Inimark default and reopen the current markdown
 * file with the other editor, preferring an already-warm tab when present.
 */
export async function toggleMarkdownEditor(): Promise<void> {
  const uri = activeMarkdownUri();
  if (!uri) {
    return;
  }

  const currentlyInimark = activeIsInimark();
  const wantInimark = !currentlyInimark;

  // Switch the visible editor before writing settings. Awaiting
  // workbench.editorAssociations first stalls the toggle on a settings
  // flush, and the webview (if kept alive above) is already warm.
  if (!(await revealExisting(uri, wantInimark))) {
    await openReplacing(uri, wantInimark);
  }

  void setInimarkAsDefaultEditor(wantInimark);
}

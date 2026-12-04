import * as vscode from "vscode";
import { normalizeThemeId } from "./themes";
import { getNonce } from "./util";
import { INIMARK_BUILD_MARKER, inimarkLog } from "./log.ts";
import {
  preloadWebviewAssets,
  type WebviewAssets,
} from "./webviewAssets";

type HighlighterModule = typeof import("./highlighter");

type HostToWebview =
  | {
      type: "init";
      text: string;
      theme: string;
      borderRadius: number;
      fontSize: number;
      mediaBaseUrl: string;
      showOutline: boolean;
      outlineWidth: number;
    }
  | { type: "update"; text: string }
  | { type: "setTheme"; theme: string }
  | { type: "setBorderRadius"; borderRadius: number }
  | { type: "setFontSize"; fontSize: number }
  | { type: "setMediaBaseUrl"; mediaBaseUrl: string }
  | { type: "setOutline"; visible: boolean; width?: number }
  | { type: "toggleOutline" }
  | {
      type: "highlightResult";
      id: number;
      blocks: Array<{
        pos: number;
        spans: Array<{ start: number; end: number; color: string }>;
      }>;
    }
  | { type: "refreshHighlight" }
  | { type: "editAck"; text: string };

type WebviewToHost =
  | { type: "ready" }
  | { type: "edit"; text: string }
  | { type: "log"; message: string }
  | { type: "setFontSize"; fontSize: number }
  | { type: "toggleNativeSource" }
  | { type: "setOutline"; visible: boolean; width: number }
  | {
      type: "highlight";
      id: number;
      blocks: Array<{ pos: number; lang: string; code: string }>;
    };

/** Compare markdown for sync; ignore CRLF vs LF on Windows. */
function markdownBodyEqual(a: string, b: string): boolean {
  if (a === b) {
    return true;
  }
  return a.replace(/\r\n/g, "\n") === b.replace(/\r\n/g, "\n");
}

/**
 * Custom text editor that hosts vendored typora-web inside a webview.
 * TextDocument remains the source of truth for save / dirty / hot-exit.
 */
export class MarkdownEditorProvider implements vscode.CustomTextEditorProvider {
  public static readonly viewType = "inimark.markdownEditor";

  public static register(context: vscode.ExtensionContext): vscode.Disposable {
    const provider = new MarkdownEditorProvider(context);
    return vscode.window.registerCustomEditorProvider(
      MarkdownEditorProvider.viewType,
      provider,
      {
        webviewOptions: { retainContextWhenHidden: true },
        supportsMultipleEditorsPerDocument: false,
      },
    );
  }

  /** Panels currently showing this custom editor, keyed by document URI. */
  private readonly panels = new Map<string, Set<vscode.WebviewPanel>>();

  /** Document URI of the currently focused Inimark custom editor, if any. */
  private static activeDocumentUri: vscode.Uri | undefined;

  /** Skip echoing document→webview when the edit originated from the webview. */
  private readonly updatingFromWebview = new Set<string>();

  /** Ignore config echo after we write fontSize from the webview zoom. */
  private writingFontSize = false;

  /** Ignore config echo after outline sidebar persistence. */
  private writingOutline = false;

  /** Lazily load Shiki core. Grammars are separate chunks, loaded per language. */
  private highlighterMod: Promise<HighlighterModule> | null = null;

  /** Decode editor.js/css once so resolve can inline them. */
  public static preload(context: vscode.ExtensionContext): Promise<void> {
    return preloadWebviewAssets(context).then(
      () => undefined,
      () => undefined,
    );
  }

  private loadHighlighter(): Promise<HighlighterModule> {
    if (!this.highlighterMod) {
      // ESM chunk (scripts/build.mjs). Not on the activate path.
      this.highlighterMod = import("./highlighter.mjs") as Promise<HighlighterModule>;
    }
    return this.highlighterMod;
  }

  private isDarkColorTheme(kind: number): boolean {
    // ColorThemeKind: Light=1, Dark=2, HighContrast=3, HighContrastLight=4
    return kind === 2 || kind === 3;
  }

  public static getActiveDocumentUri(): vscode.Uri | undefined {
    return MarkdownEditorProvider.activeDocumentUri;
  }

  /**
   * Toggle between Inimark WYSIWYG and the VS Code native text editor.
   * Also flips the global default (see editorSwitch.ts).
   */
  public static async toggleNativeSource(): Promise<void> {
    const { toggleMarkdownEditor } = await import("./editorSwitch");
    await toggleMarkdownEditor();
  }

  constructor(private readonly context: vscode.ExtensionContext) {
    context.subscriptions.push(
      vscode.workspace.onDidChangeConfiguration((e) => {
        if (e.affectsConfiguration("inimark.theme")) {
          this.broadcast({ type: "setTheme", theme: this.getTheme() });
        }
        if (e.affectsConfiguration("inimark.borderRadius")) {
          this.broadcast({
            type: "setBorderRadius",
            borderRadius: this.getBorderRadius(),
          });
        }
        if (e.affectsConfiguration("inimark.fontSize") && !this.writingFontSize) {
          this.broadcast({
            type: "setFontSize",
            fontSize: this.getFontSize(),
          });
        }
        if (
          (e.affectsConfiguration("inimark.showOutline") ||
            e.affectsConfiguration("inimark.outlineWidth")) &&
          !this.writingOutline
        ) {
          this.broadcast({
            type: "setOutline",
            visible: this.getShowOutline(),
            width: this.getOutlineWidth(),
          });
        }
      }),
    );

    context.subscriptions.push(
      vscode.commands.registerCommand("inimark.internal.toggleOutline", () => {
        for (const panelSet of this.panels.values()) {
          for (const panel of panelSet) {
            if (panel.active) {
              this.post(panel.webview, { type: "toggleOutline" });
              return;
            }
          }
        }
        // No active panel: still flip the persisted setting.
        void this.persistOutline(!this.getShowOutline(), this.getOutlineWidth());
      }),
    );

    context.subscriptions.push(
      vscode.window.onDidChangeActiveColorTheme(() => {
        this.broadcast({ type: "refreshHighlight" });
      }),
    );
  }

  public async resolveCustomTextEditor(
    document: vscode.TextDocument,
    webviewPanel: vscode.WebviewPanel,
    _token: vscode.CancellationToken,
  ): Promise<void> {
    inimarkLog(
      `★ BUILD_MARKER=${INIMARK_BUILD_MARKER} ★ (custom editor open ${document.uri.fsPath})`,
      { reveal: true },
    );
    // Explorer single-click opens a preview tab. The next file replaces
    // that tab and disposes the webview, so every switch pays iframe +
    // service-worker startup again. Pin once the editor exists.
    this.pinTab(webviewPanel);

    const key = document.uri.toString();
    let set = this.panels.get(key);
    if (!set) {
      set = new Set();
      this.panels.set(key, set);
    }
    set.add(webviewPanel);

    if (webviewPanel.active) {
      MarkdownEditorProvider.activeDocumentUri = document.uri;
    }
    webviewPanel.onDidChangeViewState((e) => {
      if (e.webviewPanel.active) {
        MarkdownEditorProvider.activeDocumentUri = document.uri;
      } else if (
        MarkdownEditorProvider.activeDocumentUri?.toString() === document.uri.toString()
      ) {
        MarkdownEditorProvider.activeDocumentUri = undefined;
      }
    });

    webviewPanel.webview.options = {
      enableScripts: true,
      localResourceRoots: this.getLocalResourceRoots(document),
    };
    let assets: WebviewAssets | undefined;
    try {
      assets = await preloadWebviewAssets(this.context);
    } catch (err) {
      inimarkLog(`failed to inline webview assets: ${String(err)}`);
    }
    webviewPanel.webview.html = this.getHtml(webviewPanel.webview, document, assets);

    const changeSub = vscode.workspace.onDidChangeTextDocument((e) => {
      if (e.document.uri.toString() !== key) {
        return;
      }
      if (this.updatingFromWebview.has(key)) {
        return;
      }
      if (e.contentChanges.length === 0) {
        return;
      }
      this.post(webviewPanel.webview, {
        type: "update",
        text: e.document.getText(),
      });
    });

    webviewPanel.onDidDispose(() => {
      changeSub.dispose();
      set!.delete(webviewPanel);
      if (set!.size === 0) {
        this.panels.delete(key);
      }
      if (
        MarkdownEditorProvider.activeDocumentUri?.toString() === document.uri.toString()
      ) {
        MarkdownEditorProvider.activeDocumentUri = undefined;
      }
    });

    webviewPanel.webview.onDidReceiveMessage(async (raw: WebviewToHost) => {
      switch (raw.type) {
        case "ready":
          this.post(webviewPanel.webview, {
            type: "init",
            text: document.getText(),
            theme: this.getTheme(),
            borderRadius: this.getBorderRadius(),
            fontSize: this.getFontSize(),
            mediaBaseUrl: this.getMediaBaseUrl(webviewPanel.webview, document),
            showOutline: this.getShowOutline(),
            outlineWidth: this.getOutlineWidth(),
          });
          return;
        case "edit": {
          inimarkLog(
            `edit received ${document.uri.toString()} bytes=${raw.text.length}`,
            { reveal: true },
          );
          const ackText = await this.writeDocument(document, raw.text);
          if (ackText !== undefined) {
            this.post(webviewPanel.webview, {
              type: "editAck",
              text: ackText,
            });
          } else {
            inimarkLog(`edit not applied ${document.uri.toString()}`, {
              reveal: true,
            });
          }
          return;
        }
        case "setFontSize":
          await this.persistFontSize(raw.fontSize);
          return;
        case "setOutline":
          await this.persistOutline(raw.visible, raw.width);
          return;
        case "toggleNativeSource":
          await MarkdownEditorProvider.toggleNativeSource();
          return;
        case "highlight":
          await this.handleHighlight(webviewPanel.webview, raw.id, raw.blocks);
          return;
        case "log":
          inimarkLog(raw.message, { reveal: raw.message.includes("edit post") });
          return;
      }
    });
  }

  private async handleHighlight(
    webview: vscode.Webview,
    id: number,
    blocks: Array<{ pos: number; lang: string; code: string }>,
  ): Promise<void> {
    const { highlightToSpans, MAX_HIGHLIGHT_CHARS } = await this.loadHighlighter();
    const dark = this.isDarkColorTheme(vscode.window.activeColorTheme.kind);
    const results: Array<{
      pos: number;
      spans: Array<{ start: number; end: number; color: string }>;
    }> = [];

    // Sequential + occasional yield: parallel Promise.all on many fences
    // contended the extension host during open.
    for (let i = 0; i < blocks.length; i++) {
      const block = blocks[i]!;
      if (!block.code || block.code.length > MAX_HIGHLIGHT_CHARS) {
        results.push({ pos: block.pos, spans: [] });
      } else {
        results.push({
          pos: block.pos,
          spans: await highlightToSpans(block.code, block.lang, dark),
        });
      }
      if (i > 0 && i % 2 === 0) {
        await new Promise<void>((resolve) => setImmediate(resolve));
      }
    }
    this.post(webview, { type: "highlightResult", id, blocks: results });
  }

  private getTheme(): string {
    return normalizeThemeId(
      vscode.workspace.getConfiguration("inimark").get<string>("theme"),
    );
  }

  private getBorderRadius(): number {
    const raw = vscode.workspace
      .getConfiguration("inimark")
      .get<number>("borderRadius", 6);
    if (typeof raw !== "number" || Number.isNaN(raw)) {
      return 6;
    }
    return Math.max(0, Math.min(24, raw));
  }

  private getFontSize(): number {
    const raw = vscode.workspace
      .getConfiguration("inimark")
      .get<number>("fontSize", 16);
    if (typeof raw !== "number" || Number.isNaN(raw)) {
      return 16;
    }
    return Math.max(10, Math.min(32, Math.round(raw)));
  }

  private getLocalResourceRoots(document: vscode.TextDocument): vscode.Uri[] {
    const roots: vscode.Uri[] = [
      vscode.Uri.joinPath(this.context.extensionUri, "media"),
    ];
    if (document.uri.scheme === "file" || document.uri.scheme === "vscode-remote") {
      roots.push(vscode.Uri.joinPath(document.uri, ".."));
    }
    for (const folder of vscode.workspace.workspaceFolders ?? []) {
      roots.push(folder.uri);
    }
    return roots;
  }

  /** Webview-accessible base URL for the markdown file's directory (trailing /). */
  private getMediaBaseUrl(webview: vscode.Webview, document: vscode.TextDocument): string {
    if (document.uri.scheme !== "file" && document.uri.scheme !== "vscode-remote") {
      return "";
    }
    const dir = vscode.Uri.joinPath(document.uri, "..");
    const asWeb = webview.asWebviewUri(dir).toString();
    return asWeb.endsWith("/") ? asWeb : `${asWeb}/`;
  }

  private async persistFontSize(fontSize: number): Promise<void> {
    const next = Math.max(10, Math.min(32, Math.round(fontSize)));
    if (this.getFontSize() === next) {
      return;
    }
    this.writingFontSize = true;
    try {
      await vscode.workspace
        .getConfiguration("inimark")
        .update("fontSize", next, vscode.ConfigurationTarget.Global);
      // Keep other open editors in sync without waiting for config event.
      this.broadcast({ type: "setFontSize", fontSize: next });
    } finally {
      setTimeout(() => {
        this.writingFontSize = false;
      }, 0);
    }
  }

  private getShowOutline(): boolean {
    return vscode.workspace
      .getConfiguration("inimark")
      .get<boolean>("showOutline", false);
  }

  private getOutlineWidth(): number {
    const raw = vscode.workspace
      .getConfiguration("inimark")
      .get<number>("outlineWidth", 240);
    if (typeof raw !== "number" || Number.isNaN(raw)) {
      return 240;
    }
    return Math.max(160, Math.min(480, Math.round(raw)));
  }

  private async persistOutline(visible: boolean, width: number): Promise<void> {
    const nextWidth = Math.max(160, Math.min(480, Math.round(width)));
    const same =
      this.getShowOutline() === visible && this.getOutlineWidth() === nextWidth;
    if (same) {
      return;
    }
    this.writingOutline = true;
    try {
      const cfg = vscode.workspace.getConfiguration("inimark");
      await Promise.all([
        cfg.update("showOutline", visible, vscode.ConfigurationTarget.Global),
        cfg.update("outlineWidth", nextWidth, vscode.ConfigurationTarget.Global),
      ]);
      this.broadcast({ type: "setOutline", visible, width: nextWidth });
    } finally {
      setTimeout(() => {
        this.writingOutline = false;
      }, 0);
    }
  }

  private broadcast(message: HostToWebview): void {
    for (const panelSet of this.panels.values()) {
      for (const panel of panelSet) {
        this.post(panel.webview, message);
      }
    }
  }

  private post(webview: vscode.Webview, message: HostToWebview): void {
    webview.postMessage(message);
  }

  /**
   * @returns document text to ack in webview, or undefined if apply failed.
   */
  private async writeDocument(
    document: vscode.TextDocument,
    text: string,
  ): Promise<string | undefined> {
    const doc = await vscode.workspace.openTextDocument(document.uri);
    const before = doc.getText();
    if (markdownBodyEqual(before, text)) {
      inimarkLog(
        `edit noop (body unchanged) dirty=${doc.isDirty} ${doc.uri.toString()}`,
      );
      return before;
    }
    const fullRange = new vscode.Range(
      doc.positionAt(0),
      doc.positionAt(before.length),
    );
    const key = document.uri.toString();
    this.updatingFromWebview.add(key);
    try {
      const edit = new vscode.WorkspaceEdit();
      edit.replace(doc.uri, fullRange, text);
      const ok = await vscode.workspace.applyEdit(edit);
      const afterDoc = await vscode.workspace.openTextDocument(document.uri);
      const after = afterDoc.getText();
      if (!ok) {
        inimarkLog(`applyEdit failed ${key}`, { reveal: true });
        return undefined;
      }
      inimarkLog(
        `edit applied ${key} dirty=${afterDoc.isDirty} beforeBytes=${before.length} afterBytes=${after.length}`,
        { reveal: true },
      );
      if (!afterDoc.isDirty) {
        inimarkLog(
          `warning: applyEdit ok but document not dirty — save dot may be missing`,
          { reveal: true },
        );
      }
      return after;
    } finally {
      setTimeout(() => this.updatingFromWebview.delete(key), 150);
    }
  }

  /**
   * Turn a preview custom-editor tab into a pinned one so it survives
   * switching files. `keepEditor` is a no-op once the tab is pinned.
   * Retries cover the gap before the workbench marks the tab as preview.
   */
  private pinTab(webviewPanel: vscode.WebviewPanel): void {
    let stopped = false;
    const keep = () => {
      if (stopped || !webviewPanel.active) {
        return;
      }
      void vscode.commands.executeCommand("workbench.action.keepEditor");
    };
    keep();
    const timers = [0, 40, 120].map((ms) => setTimeout(keep, ms));
    const sub = webviewPanel.onDidChangeViewState(() => keep());
    const stop = setTimeout(() => {
      stopped = true;
      sub.dispose();
    }, 400);
    webviewPanel.onDidDispose(() => {
      stopped = true;
      sub.dispose();
      clearTimeout(stop);
      for (const timer of timers) {
        clearTimeout(timer);
      }
    });
  }

  private getHtml(
    webview: vscode.Webview,
    document: vscode.TextDocument,
    assets: WebviewAssets | undefined,
  ): string {
    const theme = this.getTheme();
    const radius = this.getBorderRadius();
    const fontSize = this.getFontSize();
    const nonce = getNonce();
    // Embed boot payload so the webview can mount without waiting for the
    // ready→init postMessage round-trip (often 100–300ms in custom editors).
    const boot = {
      text: document.getText(),
      theme,
      borderRadius: radius,
      fontSize,
      mediaBaseUrl: this.getMediaBaseUrl(webview, document),
      showOutline: this.getShowOutline(),
      outlineWidth: this.getOutlineWidth(),
    };
    const bootJson = JSON.stringify(boot).replace(/</g, "\\u003c");
    const csp = [
      `default-src 'none'`,
      `style-src ${webview.cspSource} 'unsafe-inline'`,
      `script-src 'nonce-${nonce}'`,
      `font-src ${webview.cspSource}`,
      `img-src ${webview.cspSource} https: http: data: blob:`,
    ].join("; ");

    const styleTags = assets
      ? `<style>${assets.widgetsCss}</style>\n  <style>${assets.editorCss}</style>`
      : `<link href="${webview.asWebviewUri(vscode.Uri.joinPath(this.context.extensionUri, "media", "widgets.css"))}" rel="stylesheet" />\n  <link href="${webview.asWebviewUri(vscode.Uri.joinPath(this.context.extensionUri, "media", "editor.css"))}" rel="stylesheet" />`;
    const scriptTag = assets
      ? `<script nonce="${nonce}">${assets.js}</script>`
      : `<script nonce="${nonce}" src="${webview.asWebviewUri(vscode.Uri.joinPath(this.context.extensionUri, "media", "editor.js"))}"></script>`;

    return `<!DOCTYPE html>
<html lang="en" data-theme="${theme}" style="--radius: ${radius}px; --editor-font-size: ${fontSize}px">
<head>
  <meta charset="UTF-8" />
  <meta http-equiv="Content-Security-Policy" content="${csp}" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  ${styleTags}
  <title>Inimark</title>
  <style>
    #inimark-boot-placeholder {
      max-width: 860px;
      margin: 48px auto 0;
      padding: 0 28px;
      color: var(--vscode-descriptionForeground, #888);
      font: 13px/1.5 var(--vscode-font-family, sans-serif);
    }
  </style>
</head>
<body>
  <div id="shell">
    <div id="main"><div id="app"><div id="inimark-boot-placeholder">Loading…</div></div></div>
  </div>
  <script nonce="${nonce}">window.__INIMARK_BOOT__=${bootJson};</script>
  ${scriptTag}
</body>
</html>`;
  }
}

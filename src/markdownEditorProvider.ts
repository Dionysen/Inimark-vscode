import * as vscode from 'vscode';
import { randomBytes } from 'crypto';
import { DocumentSyncManager } from './sync/documentSync';
import { CommentHandler } from './gh/commentHandler';
import { getCanonicalMarkdown, getEditorMaxWidth } from './layoutConfig';
import { getOutlinePrefs, setOutlinePrefs } from './outlineConfig';
import { getMarkdownFontPrefs, setMarkdownFontPrefs } from './markdownFontConfig';
import { getMarkdownStylePrefs, setMarkdownStylePrefs } from './markdownStyleConfig';

interface PanelAnchorState {
  lastAnchor: { anchorText: string; roughFraction: number } | null;
  webview: vscode.Webview;
}

export class MarkdownEditorProvider implements vscode.CustomTextEditorProvider {
  private readonly context: vscode.ExtensionContext;
  private anchorStates = new Map<string, PanelAnchorState>();
  private pendingPreviewAnchors = new Map<string, { anchorText: string; lineIndex: number; totalLines: number; roughFraction?: number }>();
  private activeDocUri: string | null = null;
  private pendingRawAnchor: { anchorText: string; roughFraction: number } | null = null;

  constructor(context: vscode.ExtensionContext) {
    this.context = context;
  }

  async resolveCustomTextEditor(
    document: vscode.TextDocument,
    webviewPanel: vscode.WebviewPanel,
    _token: vscode.CancellationToken
  ): Promise<void> {
    const webview = webviewPanel.webview;

    // Configure webview
    const workspaceFolder = vscode.workspace.getWorkspaceFolder(document.uri);
    const resourceRoot = workspaceFolder?.uri ?? vscode.Uri.joinPath(document.uri, '..');
    webview.options = {
      enableScripts: true,
      localResourceRoots: [
        vscode.Uri.joinPath(this.context.extensionUri, 'dist'),
        vscode.Uri.joinPath(this.context.extensionUri, 'media'),
        resourceRoot,
      ],
    };

    // Get URIs for webview assets
    const scriptUri = webview.asWebviewUri(
      vscode.Uri.joinPath(this.context.extensionUri, 'dist', 'webview.js')
    );
    const styleUri = webview.asWebviewUri(
      vscode.Uri.joinPath(this.context.extensionUri, 'dist', 'webview.css')
    );
    const calloutIconUris = {
      note: webview.asWebviewUri(
        vscode.Uri.joinPath(this.context.extensionUri, 'media', 'callouts', 'note.svg')
      ).toString(),
      tip: webview.asWebviewUri(
        vscode.Uri.joinPath(this.context.extensionUri, 'media', 'callouts', 'tip.svg')
      ).toString(),
      important: webview.asWebviewUri(
        vscode.Uri.joinPath(this.context.extensionUri, 'media', 'callouts', 'important.svg')
      ).toString(),
      warning: webview.asWebviewUri(
        vscode.Uri.joinPath(this.context.extensionUri, 'media', 'callouts', 'warning.svg')
      ).toString(),
      danger: webview.asWebviewUri(
        vscode.Uri.joinPath(this.context.extensionUri, 'media', 'callouts', 'danger.svg')
      ).toString(),
    };

    // Generate nonce for CSP
    const nonce = getNonce();

    // Set HTML content
    webview.html = getWebviewContent(webview, scriptUri, styleUri, nonce, calloutIconUris);

    // Register scroll state for this document
    const docKey = document.uri.toString();
    this.anchorStates.set(docKey, { lastAnchor: null, webview: webviewPanel.webview });
    this.activeDocUri = docKey;

    // Create sync manager
    const documentDir = vscode.Uri.joinPath(document.uri, '..');
    const documentDirUri = webview.asWebviewUri(documentDir).toString();
    const workspaceRelativePath = vscode.workspace.asRelativePath(document.uri, false);
    const syncManager = new DocumentSyncManager(
      document,
      webview,
      false,
      documentDirUri,
      workspaceRelativePath,
      getEditorMaxWidth,
      () => getOutlinePrefs(this.context),
      () => getMarkdownStylePrefs(this.context),
      () => getMarkdownFontPrefs(this.context),
      getCanonicalMarkdown,
    );

    // Create comment handler
    const cwd = vscode.workspace.getWorkspaceFolder(document.uri)?.uri.fsPath ?? '';
    const commentHandler = new CommentHandler(webview, this.context, document.uri, cwd);

    // Wire up message handling from webview
    const messageDisposable = webview.onDidReceiveMessage((msg) => {
      if (msg.type === 'scrollAnchorUpdate') {
        if (typeof msg.anchorText !== 'string') return;
        const fraction = Number(msg.roughFraction);
        if (!Number.isFinite(fraction)) return;
        const state = this.anchorStates.get(docKey);
        if (state) state.lastAnchor = { anchorText: msg.anchorText, roughFraction: Math.max(0, Math.min(1, fraction)) };
        return;
      }

      if (msg.type === 'outlineStateUpdate') {
        const visible = Boolean(msg.visible);
        const width = Number(msg.width);
        const showLevels = Boolean(msg.showLevels);
        const expandToLevel = Number(msg.expandToLevel);
        void setOutlinePrefs(this.context, {
          visible,
          width: Number.isFinite(width) ? width : undefined,
          showLevels,
          expandToLevel: Number.isFinite(expandToLevel) ? expandToLevel : undefined,
        });
        return;
      }

      if (msg.type === 'markdownStyleUpdate') {
        void setMarkdownStylePrefs(this.context, {
          colors: (msg.colors && typeof msg.colors === 'object' ? msg.colors : {}) as Record<string, string>,
          opacities: (msg.opacities && typeof msg.opacities === 'object' ? msg.opacities : {}) as Record<string, number>,
          radii: (msg.radii && typeof msg.radii === 'object' ? msg.radii : {}) as Record<string, number>,
        });
        return;
      }

      if (msg.type === 'markdownFontsUpdate') {
        void setMarkdownFontPrefs(this.context, {
          bodyFont: typeof msg.bodyFont === 'string' ? msg.bodyFont : '',
          codeFont: typeof msg.codeFont === 'string' ? msg.codeFont : '',
          bodySize: msg.bodySize === null || typeof msg.bodySize === 'number' ? msg.bodySize : null,
          codeSize: msg.codeSize === null || typeof msg.codeSize === 'number' ? msg.codeSize : null,
          lineHeight: msg.lineHeight === null || typeof msg.lineHeight === 'number' ? msg.lineHeight : null,
          blockSpacing: msg.blockSpacing === null || typeof msg.blockSpacing === 'number' ? msg.blockSpacing : null,
        });
        return;
      }

      // Route comment-related messages to CommentHandler
      switch (msg.type) {
        case 'commentToggle':
          commentHandler.handleCommentToggle(msg).catch((err: unknown) => {
            const message = err instanceof Error ? err.message : 'Unknown error';
            console.error('[Inimark] Comment toggle error:', message);
          });
          return;
        case 'commentRefresh':
          commentHandler.handleCommentRefresh().catch((err: unknown) => {
            const message = err instanceof Error ? err.message : 'Unknown error';
            console.error('[Inimark] Comment refresh error:', message);
          });
          return;
        case 'commentOpenPr':
          commentHandler.handleCommentOpenPr();
          return;
        case 'validateLine':
          commentHandler.handleValidateLine(msg);
          return;
        case 'submitReview':
          commentHandler.handleSubmitReview(msg).catch((err: unknown) => {
            const message = err instanceof Error ? err.message : 'Unknown error';
            console.error('[Inimark] Submit review error:', message);
          });
          return;
        case 'savePendingQueue':
          commentHandler.handleSavePendingQueue(msg);
          return;
      }

      syncManager.handleWebviewMessage(msg).then(() => {
        if (msg.type === 'ready') {
          const pendingAnchor = this.pendingPreviewAnchors.get(docKey);
          if (pendingAnchor) {
            this.pendingPreviewAnchors.delete(docKey);
            webview.postMessage({ type: 'scrollToAnchor', ...pendingAnchor });
          }
        }
      }).catch((err) => {
        const message = err instanceof Error ? err.message : 'Unknown error';
        console.error('[Inimark] Error handling webview message:', message);
      });
    });

    // Wire up document change handling
    const changeDisposable = vscode.workspace.onDidChangeTextDocument((e) => {
      if (e.document.uri.toString() === document.uri.toString()) {
        syncManager.handleDocumentChange(e.document);
      }
    });

    // Re-sync when panel becomes visible again
    const viewStateDisposable = webviewPanel.onDidChangeViewState(() => {
      if (webviewPanel.visible) {
        webview.postMessage({
          type: 'externalUpdate',
          markdown: document.getText(),
          version: 0,
        });
        this.activeDocUri = document.uri.toString();
      }
    });

    // Cleanup on dispose
    webviewPanel.onDidDispose(() => {
      messageDisposable.dispose();
      changeDisposable.dispose();
      viewStateDisposable.dispose();
      this.anchorStates.delete(docKey);
      if (this.activeDocUri === docKey) this.activeDocUri = null;
    });
  }

  getLastWebviewScrollAnchor(docUri: string): { anchorText: string; roughFraction: number } | null {
    return this.anchorStates.get(docUri)?.lastAnchor ?? null;
  }

  setPendingPreviewAnchor(docUri: string, anchor: { anchorText: string; lineIndex: number; totalLines: number; roughFraction?: number }): void {
    this.pendingPreviewAnchors.set(docUri, anchor);
  }

  getActiveDocUri(): string | null {
    return this.activeDocUri;
  }

  storePendingRawAnchor(anchor: { anchorText: string; roughFraction: number }): void {
    this.pendingRawAnchor = anchor;
  }

  consumePendingRawAnchor(): { anchorText: string; roughFraction: number } | null {
    const a = this.pendingRawAnchor;
    this.pendingRawAnchor = null;
    return a;
  }

  getWebviewForUri(docUri: string): vscode.Webview | null {
    return this.anchorStates.get(docUri)?.webview ?? null;
  }

  broadcastEditorLayout(): void {
    const editorMaxWidth = getEditorMaxWidth();
    for (const state of this.anchorStates.values()) {
      state.webview.postMessage({ type: 'editorLayout', editorMaxWidth });
    }
  }

}

function getWebviewContent(
  webview: vscode.Webview,
  scriptUri: vscode.Uri,
  styleUri: vscode.Uri,
  nonce: string,
  calloutIconUris: {
    note: string;
    tip: string;
    important: string;
    warning: string;
    danger: string;
  },
): string {
  const cspSource = webview.cspSource;

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src ${cspSource} 'unsafe-inline'; script-src 'nonce-${nonce}'; font-src ${cspSource}; img-src ${cspSource} data:;">
  <link href="${styleUri}" rel="stylesheet">
  <style>
    /* Same Material icons as Inimark web — loaded via webview URI (CSP-safe). */
    .ProseMirror blockquote.md-alert-note { --md-alert-icon: url("${calloutIconUris.note}"); }
    .ProseMirror blockquote.md-alert-tip { --md-alert-icon: url("${calloutIconUris.tip}"); }
    .ProseMirror blockquote.md-alert-important { --md-alert-icon: url("${calloutIconUris.important}"); }
    .ProseMirror blockquote.md-alert-warning { --md-alert-icon: url("${calloutIconUris.warning}"); }
    .ProseMirror blockquote.md-alert-danger { --md-alert-icon: url("${calloutIconUris.danger}"); }
  </style>
  <title>Inimark</title>
</head>
<body>
  <div id="loading-overlay"><div class="loading-spinner"></div></div>
  <aside id="md-style-panel" class="md-style-panel" hidden aria-hidden="true">
    <div class="md-style-header">
      <span class="md-style-title">Markdown style</span>
      <div class="md-style-header-actions">
        <button type="button" class="md-style-reset" data-md-style-reset title="Reset current tab">Reset</button>
        <button type="button" class="md-style-close" data-md-style-close title="Close" aria-label="Close">×</button>
      </div>
    </div>
    <div class="md-style-tabs" role="tablist">
      <button type="button" class="md-style-tab" role="tab" data-md-style-tab="style" aria-selected="true">Style</button>
      <button type="button" class="md-style-tab" role="tab" data-md-style-tab="fonts" aria-selected="false">Fonts</button>
    </div>
    <div class="md-style-body" data-md-style-body></div>
  </aside>
  <div id="work-area">
    <div id="editor-scroll">
      <div id="editor"></div>
    </div>
    <aside id="outline-panel" class="outline-panel" hidden aria-hidden="true">
      <div class="outline-resize" data-outline-resize></div>
      <div class="outline-header">
        <span class="outline-title">Outline</span>
        <div class="outline-actions">
          <button type="button" class="outline-action" data-outline-action="levels" title="Show heading levels" aria-label="Show heading levels" aria-pressed="false">H</button>
          <button type="button" class="outline-action" data-outline-action="expand-all" title="Expand/collapse all" aria-label="Expand/collapse all">⊟</button>
          <div class="outline-expand-to">
            <button type="button" class="outline-action" data-outline-action="expand-to" title="Expand to" aria-label="Expand to" aria-haspopup="menu" aria-expanded="false">↧</button>
            <div class="outline-expand-menu" hidden role="menu">
              <button type="button" role="menuitem" data-expand-level="1">Expand to H1</button>
              <button type="button" role="menuitem" data-expand-level="2">Expand to H2</button>
              <button type="button" role="menuitem" data-expand-level="3">Expand to H3</button>
              <button type="button" role="menuitem" data-expand-level="4">Expand to H4</button>
              <button type="button" role="menuitem" data-expand-level="5">Expand to H5</button>
              <button type="button" role="menuitem" data-expand-level="6">Expand to H6</button>
            </div>
          </div>
        </div>
      </div>
      <div class="outline-empty" hidden>No headings</div>
      <div class="outline-list" role="list"></div>
    </aside>
  </div>
  <script nonce="${nonce}" src="${scriptUri}"></script>
</body>
</html>`;
}

function getNonce(): string {
  return randomBytes(16).toString('hex');
}


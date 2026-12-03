import * as vscode from "vscode";

export type WebviewAssets = {
  /** editor.js with sourceMappingURL stripped and `</script` escaped. */
  js: string;
  editorCss: string;
  widgetsCss: string;
};

let pending: Promise<WebviewAssets> | null = null;

function stripSourceMap(source: string): string {
  return source
    .replace(/\/\*# sourceMappingURL=[\s\S]*?\*\//g, "")
    .replace(/\/\/# sourceMappingURL=\S+/g, "");
}

function decode(bytes: Uint8Array): string {
  return stripSourceMap(new TextDecoder("utf-8").decode(bytes));
}

/**
 * Read the webview bundle once per session and inline it into editor HTML.
 *
 * Custom-editor webviews each get a fresh iframe. A `<script src>` goes
 * through that iframe's service worker and a round trip back to the
 * extension host; on Windows that fetch is most of the 1s+ blank tab.
 * Inlining makes `window.load` wait only on script parse, not on the
 * resource protocol.
 */
export function preloadWebviewAssets(
  context: vscode.ExtensionContext,
): Promise<WebviewAssets> {
  if (!pending) {
    const media = vscode.Uri.joinPath(context.extensionUri, "media");
    pending = Promise.all([
      vscode.workspace.fs.readFile(vscode.Uri.joinPath(media, "editor.js")),
      vscode.workspace.fs.readFile(vscode.Uri.joinPath(media, "editor.css")),
      vscode.workspace.fs.readFile(vscode.Uri.joinPath(media, "widgets.css")),
    ])
      .then(([js, editorCss, widgetsCss]) => ({
        js: decode(js).replace(/<\/(script)/gi, "<\\/$1"),
        editorCss: decode(editorCss).replace(/<\/(style)/gi, "<\\/$1"),
        widgetsCss: decode(widgetsCss).replace(/<\/(style)/gi, "<\\/$1"),
      }))
      .catch((err) => {
        pending = null;
        throw err;
      });
  }
  return pending;
}

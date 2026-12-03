declare global {
  // eslint-disable-next-line no-var
  var __inimarkResolveMediaUrl: ((src: string) => string) | undefined;
  // eslint-disable-next-line no-var
  var __inimarkResetImageLoadStatus: (() => void) | undefined;
}

let mediaBaseUrl = "";

/**
 * Configure the base URL (trailing slash) used to resolve relative image
 * paths inside the webview — typically `webview.asWebviewUri(docDir)`.
 */
export function setMediaBaseUrl(base: string): void {
  mediaBaseUrl = base ? (base.endsWith("/") ? base : `${base}/`) : "";
  globalThis.__inimarkResolveMediaUrl = resolveMediaUrl;
  globalThis.__inimarkResetImageLoadStatus?.();
}

export function resolveMediaUrl(src: string): string {
  const raw = (src || "").trim();
  if (!raw) {
    return raw;
  }
  if (/^(https?:|data:|blob:|vscode-webview:|vscode-file:|file:)/i.test(raw)) {
    return raw;
  }
  // Windows drive paths — leave alone (not loadable in webview without host help).
  if (/^[a-zA-Z]:[\\/]/.test(raw)) {
    return raw;
  }
  if (!mediaBaseUrl) {
    return raw;
  }
  try {
    return new URL(raw.replace(/\\/g, "/"), mediaBaseUrl).toString();
  } catch {
    return raw;
  }
}

import * as path from 'node:path';
import * as vscode from 'vscode';

const REMOTE_OR_SPECIAL = /^(https?|mailto|ftp|javascript|data):/i;

/** Decode percent-encoding per path segment (keeps slashes). */
export function decodeLinkPathSegments(linkPath: string): string {
  const slash = linkPath.includes('\\') ? '\\' : '/';
  const parts = linkPath.split(/[/\\]/);
  const decoded = parts.map((seg) => {
    if (!seg) return seg;
    try {
      return decodeURIComponent(seg);
    } catch {
      return seg;
    }
  });
  return decoded.join(slash);
}

function stripLeadingDotSlash(p: string): string {
  return p.replace(/^\.[/\\]/, '');
}

function fsPathFromWebviewUri(href: string): string | null {
  try {
    const uri = vscode.Uri.parse(href);
    let fsPath = uri.fsPath;
    if (!fsPath && uri.path) {
      fsPath = decodeLinkPathSegments(uri.path);
    }
    if (/^[/\\][a-zA-Z]:/.test(fsPath)) {
      fsPath = fsPath.slice(1);
    }
    return fsPath || null;
  } catch {
    return null;
  }
}

/**
 * Resolve a link href from the webview to a workspace file URI.
 * Returns null for external/special URLs that should not open as local files.
 */
export function resolveLocalFileUri(documentUri: vscode.Uri, href: string): vscode.Uri | null {
  const trimmed = href.trim();
  if (!trimmed || trimmed.startsWith('#')) return null;
  if (REMOTE_OR_SPECIAL.test(trimmed)) return null;

  if (trimmed.startsWith('file:')) {
    try {
      return vscode.Uri.parse(trimmed);
    } catch {
      return null;
    }
  }

  let targetPath: string;

  if (/^vscode-webview:/i.test(trimmed)) {
    const fromWebview = fsPathFromWebviewUri(trimmed);
    if (!fromWebview) return null;
    targetPath = fromWebview;
  } else {
    targetPath = decodeLinkPathSegments(stripLeadingDotSlash(trimmed));
  }

  if (path.isAbsolute(targetPath)) {
    return vscode.Uri.file(targetPath);
  }

  const docDir = path.dirname(documentUri.fsPath);
  const resolved = path.normalize(path.join(docDir, targetPath));
  return vscode.Uri.file(resolved);
}

import * as vscode from "vscode";

declare const __INIMARK_BUILD_MARKER__: string;

/** Injected at build time by scripts/build.mjs (esbuild define). */
export const INIMARK_BUILD_MARKER: string =
  typeof __INIMARK_BUILD_MARKER__ !== "undefined"
    ? __INIMARK_BUILD_MARKER__
    : "unknown";

let channel: vscode.OutputChannel | undefined;

export function getInimarkOutput(): vscode.OutputChannel {
  if (!channel) {
    channel = vscode.window.createOutputChannel("Inimark", { log: true });
  }
  return channel;
}

export function inimarkLog(message: string, options?: { reveal?: boolean }): void {
  const ch = getInimarkOutput();
  ch.appendLine(message);
  if (options?.reveal) {
    ch.show(true);
  }
}

export function revealInimarkLog(): void {
  const ch = getInimarkOutput();
  ch.show(true);
  inimarkLog(`★ BUILD_MARKER=${INIMARK_BUILD_MARKER} ★ (show log command)`);
}

import { Plugin } from "prosemirror-state";
import { createEditor, type Editor } from "../vendor/typora-web/src/lib.ts";
import {
  applyHighlightResult,
  createCodeHighlightPlugin,
  getAttachedHighlightView,
  requestHighlightRefresh,
  type HostHighlightResult,
} from "./codeHighlight.ts";
import { setMediaBaseUrl } from "./mediaUrl.ts";
import {
  initOutline,
  refreshOutline,
  setOutlineVisible,
  setOutlineWidth,
  toggleOutline,
} from "./outline.ts";

import "./styles/themes.css";
import "./styles/editor-content.css";
import "./vscode.css";

declare const __INIMARK_BUILD_MARKER__: string;

declare function acquireVsCodeApi(): {
  postMessage(message: unknown): void;
  getState(): unknown;
  setState(state: unknown): void;
};

type BootPayload = {
  text: string;
  theme: string;
  borderRadius: number;
  fontSize: number;
  mediaBaseUrl: string;
  showOutline: boolean;
  outlineWidth: number;
};

type HostToWebview =
  | { type: "editAck"; text: string }
  | ({ type: "init" } & BootPayload)
  | { type: "update"; text: string }
  | { type: "setTheme"; theme: string }
  | { type: "setBorderRadius"; borderRadius: number }
  | { type: "setFontSize"; fontSize: number }
  | { type: "setMediaBaseUrl"; mediaBaseUrl: string }
  | { type: "setOutline"; visible: boolean; width?: number }
  | { type: "toggleOutline" }
  | { type: "highlightResult"; id: number; blocks: HostHighlightResult[] }
  | { type: "refreshHighlight" };

declare global {
  interface Window {
    __INIMARK_BOOT__?: BootPayload;
  }
}

const FONT_MIN = 10;
const FONT_MAX = 32;
const FONT_STEP = 1;

const vscode = acquireVsCodeApi();

function markdownSame(a: string, b: string): boolean {
  if (a === b) {
    return true;
  }
  return a.replace(/\r\n/g, "\n") === b.replace(/\r\n/g, "\n");
}

const app = document.getElementById("app");
if (!app) {
  throw new Error("#app missing");
}

let editor: Editor | null = null;
let applyingExternal = false;
let editTimer: number | undefined;
let fontSizePersistTimer: number | undefined;
let outlinePersistTimer: number | undefined;
/** Last markdown we believe is on the TextDocument (or last posted edit). */
let syncedText = "";
let currentFontSize = 16;
let outlineReady = false;
let booted = false;

function applyTheme(theme: string): void {
  document.documentElement.dataset.theme = theme || "ocean";
}

function applyBorderRadius(px: number): void {
  const value = `${Math.max(0, Math.min(24, Number.isFinite(px) ? px : 6))}px`;
  document.documentElement.style.setProperty("--radius", value);
}

function clampFontSize(px: number): number {
  if (!Number.isFinite(px)) {
    return 16;
  }
  return Math.max(FONT_MIN, Math.min(FONT_MAX, Math.round(px)));
}

function applyFontSize(px: number, persist = false): void {
  currentFontSize = clampFontSize(px);
  document.documentElement.style.setProperty(
    "--editor-font-size",
    `${currentFontSize}px`,
  );
  if (persist) {
    window.clearTimeout(fontSizePersistTimer);
    fontSizePersistTimer = window.setTimeout(() => {
      vscode.postMessage({ type: "setFontSize", fontSize: currentFontSize });
    }, 200);
  }
}

function traceWebview(msg: string): void {
  vscode.postMessage({ type: "log", message: `[webview] ${msg}` });
}

/** Fallback when dispatchTransaction/onChange does not run (IME / focus issues). */
function wireDomInputSync(ed: Editor): void {
  const dom = ed.view.dom;
  const flush = (): void => {
    if (ed.isSourceMode()) {
      return;
    }
    const md = ed.getMarkdown();
    traceWebview(`dom-sync bytes=${md.length}`);
    scheduleEdit(md);
  };
  dom.addEventListener("input", flush);
  dom.addEventListener("compositionend", flush);
}

function createDocChangePlugin(ed: Editor): Plugin {
  return new Plugin({
    view() {
      return {
        update(view, prevState) {
          if (view.state.doc.eq(prevState.doc)) {
            return;
          }
          const md = ed.getMarkdown();
          traceWebview(`doc-plugin bytes=${md.length}`);
          scheduleEdit(md);
        },
      };
    },
  });
}

function scheduleEdit(md: string): void {
  if (applyingExternal) {
    traceWebview("scheduleEdit skip: applyingExternal");
    return;
  }
  if (markdownSame(md, syncedText)) {
    traceWebview(
      `scheduleEdit skip: md matches synced (${md.length} bytes)`,
    );
    return;
  }
  window.clearTimeout(editTimer);
  editTimer = window.setTimeout(() => {
    if (markdownSame(md, syncedText)) {
      return;
    }
    traceWebview(
      `edit posting bytes=${md.length} (synced was ${syncedText.length})`,
    );
    vscode.postMessage({ type: "edit", text: md });
  }, 80);
  refreshOutline();
}

function persistOutline(state: { visible: boolean; width: number }): void {
  window.clearTimeout(outlinePersistTimer);
  outlinePersistTimer = window.setTimeout(() => {
    vscode.postMessage({
      type: "setOutline",
      visible: state.visible,
      width: state.width,
    });
  }, 150);
}

function ensureEditor(
  initial: string,
  outline?: { visible: boolean; width: number },
): Editor {
  if (editor) {
    return editor;
  }
  syncedText = initial;
  app.replaceChildren();
  editor = createEditor(app, {
    initialContent: initial,
    onChange: (md) => {
      traceWebview(`onChange bytes=${md.length}`);
      scheduleEdit(md);
    },
    bindSourceShortcut: false,
  });
  wireDomInputSync(editor);

  // Outline + highlighting after first paint — keep open path on parse/view only.
  const outlineOpts = {
    visible: outline?.visible ?? false,
    width: outline?.width ?? 240,
    onPersist: persistOutline,
  };
  window.requestAnimationFrame(() => {
    if (!editor) {
      return;
    }
    initOutline(editor, outlineOpts);
    outlineReady = true;

    window.setTimeout(() => {
      if (!editor) {
        return;
      }
      const highlightPlugin = createCodeHighlightPlugin(vscode);
      const docChangePlugin = createDocChangePlugin(editor);
      editor.view.updateState(
        editor.view.state.reconfigure({
          plugins: [
            ...editor.view.state.plugins,
            highlightPlugin,
            docChangePlugin,
          ],
        }),
      );
    }, 0);
  });

  return editor;
}

function applyBoot(payload: BootPayload, focus = false): void {
  setMediaBaseUrl(payload.mediaBaseUrl);
  applyTheme(payload.theme);
  applyBorderRadius(payload.borderRadius);
  applyFontSize(payload.fontSize);
  syncedText = payload.text;
  ensureEditor(payload.text, {
    visible: payload.showOutline,
    width: payload.outlineWidth,
  });
  booted = true;
  if (focus) {
    window.requestAnimationFrame(() => editor?.focus());
  }
}

function setMarkdownExternal(text: string): void {
  const prevSynced = syncedText;
  syncedText = text;
  if (!editor) {
    ensureEditor(text);
    return;
  }
  if (markdownSame(editor.getMarkdown(), text)) {
    return;
  }
  traceWebview(
    `setMarkdownExternal reset editor (${text.length}b, was synced ${prevSynced.length}b)`,
  );
  applyingExternal = true;
  try {
    editor.setMarkdown(text);
  } finally {
    queueMicrotask(() => {
      applyingExternal = false;
      refreshOutline();
    });
  }
}

document.addEventListener(
  "beforeinput",
  (e) => {
    const target = e.target as Element | null;
    const inPm = !!target?.closest(".ProseMirror");
    const active = document.activeElement;
    const activePm = !!active?.closest?.(".ProseMirror");
    traceWebview(
      `beforeinput type=${e.inputType ?? "?"} inPM=${inPm} activeInPM=${activePm} tag=${target?.tagName ?? "?"}`,
    );
    if (!inPm && !activePm) {
      traceWebview("beforeinput: focus not in ProseMirror — calling editor.focus()");
      editor?.focus();
    }
  },
  true,
);

window.addEventListener(
  "wheel",
  (e) => {
    if (!(e.ctrlKey || e.metaKey)) {
      return;
    }
    e.preventDefault();
    const delta = e.deltaY < 0 ? FONT_STEP : -FONT_STEP;
    applyFontSize(currentFontSize + delta, true);
  },
  { passive: false },
);

window.addEventListener(
  "keydown",
  (e) => {
    if (e.key !== "/") {
      return;
    }
    const isMac = /Mac/.test(navigator.platform);
    if (!(isMac ? e.metaKey : e.ctrlKey)) {
      return;
    }
    if (e.shiftKey || e.altKey) {
      return;
    }
    e.preventDefault();
    e.stopPropagation();
    vscode.postMessage({ type: "toggleNativeSource" });
  },
  true,
);

window.addEventListener("message", (event: MessageEvent<HostToWebview>) => {
  const msg = event.data;
  switch (msg.type) {
    case "init":
      // Prefer HTML boot; init is fallback / late sync of media roots.
      if (!booted) {
        applyBoot(msg, true);
      } else {
        setMediaBaseUrl(msg.mediaBaseUrl);
        if (msg.text !== syncedText) {
          setMarkdownExternal(msg.text);
        }
      }
      break;
    case "setMediaBaseUrl":
      setMediaBaseUrl(msg.mediaBaseUrl);
      break;
    case "update":
      if (editor && markdownSame(editor.getMarkdown(), msg.text)) {
        syncedText = msg.text;
        break;
      }
      setMarkdownExternal(msg.text);
      break;
    case "setTheme":
      applyTheme(msg.theme);
      break;
    case "setBorderRadius":
      applyBorderRadius(msg.borderRadius);
      break;
    case "setFontSize":
      applyFontSize(msg.fontSize);
      break;
    case "setOutline":
      if (typeof msg.width === "number") {
        setOutlineWidth(msg.width, false);
      }
      setOutlineVisible(msg.visible, false);
      break;
    case "toggleOutline":
      if (!outlineReady && editor) {
        initOutline(editor, { onPersist: persistOutline });
        outlineReady = true;
      }
      toggleOutline();
      break;
    case "highlightResult": {
      const view = getAttachedHighlightView() ?? editor?.view ?? null;
      if (view) {
        applyHighlightResult(view, msg.id, msg.blocks);
      }
      break;
    }
    case "editAck":
      syncedText = msg.text;
      break;
    case "refreshHighlight":
      requestHighlightRefresh(editor?.view ?? null);
      break;
  }
});

const boot = window.__INIMARK_BOOT__;
if (boot) {
  // Let the themed shell paint before the sync parse/view construction.
  window.requestAnimationFrame(() => {
    applyBoot(boot, false);
    window.requestAnimationFrame(() => editor?.focus());
  });
}

vscode.postMessage({
  type: "log",
  message: `[inimark] ★ WEBVIEW BUILD_MARKER=${__INIMARK_BUILD_MARKER__} ★`,
});
vscode.postMessage({ type: "ready" });

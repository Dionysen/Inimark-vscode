import type { Editor } from '@tiptap/core';
import { DOMSerializer } from '@tiptap/pm/model';

const TOAST_CLASS = 'editor-copy-toast';

interface SelectionRange {
  from: number;
  to: number;
}

/** Serialize a ProseMirror slice to raw markdown (no trailing newline). */
export function serializeSliceToRawMarkdown(
  editor: Editor,
  from: number,
  to: number,
): string | null {
  if (from >= to) return null;
  const { state } = editor;
  const slice = state.doc.slice(from, to);
  const doc = editor.schema.topNodeType.create(null, slice.content);
  const raw = editor.storage.markdown.serializer.serialize(doc);
  return raw.endsWith('\n') ? raw.slice(0, -1) : raw;
}

function copyTextFallback(text: string): boolean {
  if (typeof document === 'undefined') return false;
  const ta = document.createElement('textarea');
  ta.value = text;
  ta.setAttribute('readonly', '');
  ta.style.position = 'fixed';
  ta.style.top = '-1000px';
  ta.style.opacity = '0';
  document.body.appendChild(ta);
  ta.select();
  let ok = false;
  try {
    ok = document.execCommand('copy');
  } catch {
    ok = false;
  }
  ta.remove();
  return ok;
}

/** Transient bottom-centre confirmation. */
export function showCopyToast(message: string): void {
  if (typeof document === 'undefined') return;
  const existing = document.querySelector(`.${TOAST_CLASS}`);
  if (existing) existing.remove();
  const el = document.createElement('div');
  el.className = TOAST_CLASS;
  el.textContent = message;
  document.body.appendChild(el);
  window.setTimeout(() => el.remove(), 1400);
}

/**
 * Derive a range from the browser's own selection. Right-click can land in the
 * window between the DOM selection changing and ProseMirror applying it, in
 * which case `editor.state.selection` still looks collapsed.
 */
function selectionFromDom(editor: Editor): SelectionRange | null {
  if (typeof window === 'undefined' || typeof window.getSelection !== 'function') return null;
  const view = editor.view as unknown as { posAtDOM?: (node: Node, offset: number) => number };
  if (typeof view?.posAtDOM !== 'function') return null;

  const sel = window.getSelection();
  if (!sel || sel.rangeCount === 0 || sel.isCollapsed) return null;

  const range = sel.getRangeAt(0);
  try {
    const a = view.posAtDOM(range.startContainer, range.startOffset);
    const b = view.posAtDOM(range.endContainer, range.endOffset);
    if (typeof a !== 'number' || typeof b !== 'number') return null;
    const from = Math.min(a, b);
    const to = Math.max(a, b);
    return to > from ? { from, to } : null;
  } catch {
    return null;
  }
}

/**
 * The range a user just selected. Context menus move focus out of the webview
 * and right-clicking can collapse the editor selection, so the range is
 * remembered briefly and used only as a short-lived fallback.
 */
interface RememberedRange {
  range: SelectionRange;
  at: number;
}

const REMEMBER_MS = 3000;
const remembered = new WeakMap<object, RememberedRange>();

function remember(editor: Editor, range: SelectionRange): void {
  remembered.set(editor, { range, at: Date.now() });
}

/** The range the user currently has selected, ignoring any history. */
export function liveSelectionRange(editor: Editor): SelectionRange | null {
  const { from, to } = editor.state.selection;
  if (to > from) {
    remember(editor, { from, to });
    return { from, to };
  }

  const domRange = selectionFromDom(editor);
  if (domRange) {
    remember(editor, domRange);
    return domRange;
  }
  return null;
}

/**
 * Current copyable range. Falls back to the recently remembered range, because
 * opening the context menu can collapse the editor selection before the user
 * picks a copy action.
 */
export function resolveCopyRange(editor: Editor): SelectionRange | null {
  const live = liveSelectionRange(editor);
  if (live) return live;

  const prev = remembered.get(editor);
  if (prev && Date.now() - prev.at <= REMEMBER_MS) return prev.range;
  return null;
}

/** Resolve the range and push it into the editor so copying has a target. */
function syncCopyRange(editor: Editor): SelectionRange | null {
  const range = resolveCopyRange(editor);
  if (!range) return null;

  const { from, to } = editor.state.selection;
  if (from === range.from && to === range.to) return range;

  const commands = editor.commands as unknown as {
    setTextSelection?: (selection: SelectionRange) => boolean;
  };
  if (typeof commands?.setTextSelection === 'function') {
    try {
      commands.setTextSelection(range);
    } catch {
      // keep the DOM range; serialization below still uses `range`
    }
  }
  return range;
}

/** Copy the current selection as raw markdown text. */
export async function copyRawMarkdown(editor: Editor): Promise<boolean> {
  const range = syncCopyRange(editor);
  if (!range) return false;

  const text = serializeSliceToRawMarkdown(editor, range.from, range.to);
  if (text === null) return false;

  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // fall through to the legacy path
  }
  return copyTextFallback(text);
}

/**
 * Raw copy triggered from the host (context menu entry or the Ctrl+Shift+C
 * keybinding that VS Code intercepts before the webview sees it).
 */
export function copySelectionAsRawMarkdown(editor: Editor): void {
  void copyRawMarkdown(editor).then((ok) => {
    showCopyToast(ok ? '已复制 Raw Markdown' : '没有可复制的内容');
  });
}

function sliceToHtml(editor: Editor, from: number, to: number): string {
  const slice = editor.state.doc.slice(from, to);
  const serializer = DOMSerializer.fromSchema(editor.schema);
  const fragment = serializer.serializeFragment(slice.content);
  const container = document.createElement('div');
  container.appendChild(fragment);
  return container.innerHTML;
}

/**
 * Copy the current selection with its formatting (HTML + plain text).
 * Tries the native copy command first so the rendered styling survives, then
 * falls back to an explicit async clipboard write.
 */
export async function copyFormattedSelection(editor: Editor): Promise<boolean> {
  const range = syncCopyRange(editor);
  if (!range) return false;

  try {
    editor.view.focus();
    if (document.execCommand('copy')) return true;
  } catch {
    // fall through
  }

  const html = sliceToHtml(editor, range.from, range.to);
  const plain = editor.state.doc.textBetween(range.from, range.to, '\n', '\n');

  try {
    const ClipboardItemCtor = (globalThis as { ClipboardItem?: typeof ClipboardItem }).ClipboardItem;
    if (ClipboardItemCtor && navigator.clipboard?.write) {
      await navigator.clipboard.write([
        new ClipboardItemCtor({
          'text/html': new Blob([html], { type: 'text/html' }),
          'text/plain': new Blob([plain], { type: 'text/plain' }),
        }),
      ]);
      return true;
    }
  } catch {
    // fall through
  }

  return copyTextFallback(plain);
}

/** Formatted copy triggered from the host (keybinding or menu). */
export function copySelectionWithFormatting(editor: Editor): void {
  void copyFormattedSelection(editor).then((ok) => {
    showCopyToast(ok ? '已复制（带格式）' : '没有可复制的内容');
  });
}

/** Copy the selection as an HTML source snippet (text on the clipboard). */
export async function copyHtmlSource(editor: Editor): Promise<boolean> {
  const range = syncCopyRange(editor);
  if (!range) return false;

  let html: string;
  try {
    html = sliceToHtml(editor, range.from, range.to);
  } catch {
    return false;
  }
  if (!html) return false;
  return copyTextFallback(html);
}

/** Menu / keybinding entry point for the HTML-source copy. */
export function copySelectionAsHtmlSource(editor: Editor): void {
  void copyHtmlSource(editor).then((ok) => {
    showCopyToast(ok ? '已复制 HTML 源码' : '没有可复制的内容');
  });
}

import { TextSelection } from "prosemirror-state";
import type { EditorView } from "prosemirror-view";
import {
  findHashTarget,
  scrollHashTarget,
  slugifyHeading,
} from "../vendor/typora-web/src/heading-id.ts";
import type { Editor } from "../vendor/typora-web/src/lib.ts";

export type OutlineItem = {
  level: number;
  text: string;
  /** Document position of the heading node. */
  pos: number;
  /** Same unique id stamped on the heading DOM by headingIdPlugin. */
  id: string;
};

const WIDTH_MIN = 160;
const WIDTH_MAX = 480;
const WIDTH_DEFAULT = 240;

let panel: HTMLElement | null = null;
let listEl: HTMLElement | null = null;
let visible = false;
let width = WIDTH_DEFAULT;
let editorRef: Editor | null = null;
let updateTimer: number | undefined;
let onPersist: ((state: { visible: boolean; width: number }) => void) | null =
  null;

function collectHeadings(view: EditorView): OutlineItem[] {
  const items: OutlineItem[] = [];
  const seen = new Map<string, number>();
  view.state.doc.descendants((node, pos) => {
    if (node.type.name !== "heading") {
      return true;
    }
    const level = Number(node.attrs.level ?? 1);
    const text = node.textContent.trim() || "(untitled)";
    let base = slugifyHeading(node.textContent);
    if (!base) {
      base = "heading";
    }
    const n = seen.get(base) ?? 0;
    seen.set(base, n + 1);
    const id = n === 0 ? base : `${base}-${n}`;
    items.push({ level, text, pos, id });
    return false;
  });
  return items;
}

function renderList(items: OutlineItem[]): void {
  if (!listEl) {
    return;
  }
  listEl.replaceChildren();
  if (items.length === 0) {
    const empty = document.createElement("div");
    empty.className = "outline-empty";
    empty.textContent = "No headings";
    listEl.appendChild(empty);
    return;
  }
  for (const item of items) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = `outline-item outline-h${Math.min(6, Math.max(1, item.level))}`;
    btn.textContent = item.text;
    btn.title = item.text;
    btn.dataset.headingId = item.id;
    btn.dataset.headingPos = String(item.pos);
    listEl.appendChild(btn);
  }
}

function jumpTo(item: Pick<OutlineItem, "id" | "pos">): void {
  const view = editorRef?.view;
  if (!view) {
    return;
  }

  // Re-resolve against the live doc so a stale pos from an older render
  // still lands on the right heading when the id matches.
  let headingPos = item.pos;
  const live = collectHeadings(view);
  const matched = live.find((h) => h.id === item.id);
  if (matched) {
    headingPos = matched.pos;
  }

  try {
    const max = view.state.doc.content.size;
    const at = Math.min(Math.max(headingPos + 1, 1), max);
    const node = view.state.doc.nodeAt(headingPos);
    if (node?.type.name === "heading") {
      const sel = TextSelection.near(view.state.doc.resolve(at), 1);
      view.dispatch(view.state.tr.setSelection(sel));
    }
  } catch {
    // Selection is best-effort; scrolling by id still helps.
  }

  const target =
    findHashTarget(view.dom, matched?.id ?? item.id) ??
    (view.nodeDOM(headingPos) as HTMLElement | null);

  if (!target) {
    view.focus();
    return;
  }

  // Focus first, then scroll on the next frame so the browser's
  // focus-driven caret scroll (often window-only) doesn't win over
  // our explicit `#main` scroll — same path as in-doc hash links.
  view.focus();
  requestAnimationFrame(() => {
    scrollHashTarget(view, target);
  });
}

function scheduleRefresh(): void {
  window.clearTimeout(updateTimer);
  updateTimer = window.setTimeout(() => {
    if (!editorRef || !visible) {
      return;
    }
    renderList(collectHeadings(editorRef.view));
  }, 120);
}

function applyWidth(px: number): void {
  width = Math.max(WIDTH_MIN, Math.min(WIDTH_MAX, Math.round(px)));
  document.documentElement.style.setProperty("--outline-width", `${width}px`);
  if (panel) {
    panel.style.width = `${width}px`;
  }
}

function persist(): void {
  onPersist?.({ visible, width });
}

function ensureDom(): void {
  if (panel) {
    return;
  }
  const shell = document.getElementById("shell");
  if (!shell) {
    return;
  }

  const aside = document.createElement("aside");
  aside.id = "outline";
  aside.className = "outline-panel";
  aside.hidden = true;

  const resizer = document.createElement("div");
  resizer.className = "outline-resizer";
  resizer.title = "Drag to resize";

  const header = document.createElement("div");
  header.className = "outline-header";
  const title = document.createElement("span");
  title.className = "outline-title";
  title.textContent = "Outline";
  const close = document.createElement("button");
  close.type = "button";
  close.className = "outline-close";
  close.title = "Hide outline";
  close.setAttribute("aria-label", "Hide outline");
  close.textContent = "×";
  close.addEventListener("click", () => setOutlineVisible(false));
  header.append(title, close);

  const list = document.createElement("div");
  list.className = "outline-list";
  // Event delegation survives list re-renders mid-gesture better than
  // per-button closures, and avoids mousedown-preventDefault quirks.
  list.addEventListener("click", (e) => {
    const btn = (e.target as Element | null)?.closest(
      "button.outline-item",
    ) as HTMLButtonElement | null;
    if (!btn || !list.contains(btn)) {
      return;
    }
    e.preventDefault();
    const id = btn.dataset.headingId;
    const pos = Number(btn.dataset.headingPos);
    if (!id || !Number.isFinite(pos)) {
      return;
    }
    jumpTo({ id, pos });
  });
  listEl = list;

  aside.append(resizer, header, list);
  shell.appendChild(aside);
  panel = aside;

  let dragging = false;
  let startX = 0;
  let startWidth = width;

  const onMove = (e: MouseEvent): void => {
    if (!dragging) {
      return;
    }
    const delta = startX - e.clientX;
    applyWidth(startWidth + delta);
  };
  const onUp = (): void => {
    if (!dragging) {
      return;
    }
    dragging = false;
    document.body.classList.remove("outline-resizing");
    window.removeEventListener("mousemove", onMove);
    window.removeEventListener("mouseup", onUp);
    persist();
  };

  resizer.addEventListener("mousedown", (e) => {
    e.preventDefault();
    dragging = true;
    startX = e.clientX;
    startWidth = width;
    document.body.classList.add("outline-resizing");
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
  });
}

export function initOutline(
  editor: Editor,
  options: {
    visible?: boolean;
    width?: number;
    onPersist?: (state: { visible: boolean; width: number }) => void;
  } = {},
): void {
  editorRef = editor;
  onPersist = options.onPersist ?? null;
  ensureDom();
  applyWidth(options.width ?? WIDTH_DEFAULT);
  setOutlineVisible(Boolean(options.visible), false);
  scheduleRefresh();
}

export function refreshOutline(): void {
  scheduleRefresh();
}

export function setOutlineVisible(next: boolean, save = true): void {
  ensureDom();
  visible = next;
  document.body.classList.toggle("outline-open", visible);
  if (panel) {
    panel.hidden = !visible;
  }
  if (visible) {
    scheduleRefresh();
  }
  if (save) {
    persist();
  }
}

export function toggleOutline(): void {
  setOutlineVisible(!visible);
}

export function isOutlineVisible(): boolean {
  return visible;
}

export function getOutlineWidth(): number {
  return width;
}

export function setOutlineWidth(px: number, save = true): void {
  applyWidth(px);
  if (save) {
    persist();
  }
}

import { Plugin, PluginKey } from "prosemirror-state";
import { Decoration, DecorationSet, type EditorView } from "prosemirror-view";
import type { Node as PMNode } from "prosemirror-model";

// GFM / GitHub-ish heading ids so in-doc `[text](#slug)` TOC links resolve.
// Punctuation stripped (including `/`), whitespace → `-`, lowercased;
// duplicate headings get `-1`, `-2`, … suffixes.

export function slugifyHeading(text: string): string {
  return text
    .trim()
    .toLowerCase()
    .replace(/[!"#$%&'()*+,./:;<=>?@[\\\]^`{|}~]/g, "")
    .replace(/\s+/g, "-");
}

export function findHashTarget(
  root: ParentNode,
  rawId: string,
): HTMLElement | null {
  let id = rawId;
  try {
    id = decodeURIComponent(rawId);
  } catch {
    // keep raw
  }
  if (!id) return null;

  const byId =
    (root.querySelector(`#${CSS.escape(id)}`) as HTMLElement | null) ??
    (root.querySelector(`[name="${CSS.escape(id)}"]`) as HTMLElement | null) ??
    (root.querySelector(
      `[data-html-anchor-target][id="${CSS.escape(id)}"]`,
    ) as HTMLElement | null);
  if (byId) return byId;

  const want = id.toLowerCase();
  for (const h of root.querySelectorAll("h1,h2,h3,h4,h5,h6")) {
    const el = h as HTMLElement;
    const own = el.id || slugifyHeading(el.textContent ?? "");
    if (own === id || own.toLowerCase() === want) return el;
  }
  return null;
}

export function scrollHashTarget(
  view: EditorView,
  target: HTMLElement,
): void {
  const main = document.getElementById("main");
  if (main && main.contains(target)) {
    // Prefer instant scrollTop over smooth scrollBy: focus()/selection
    // changes can cancel an in-flight smooth scroll in webviews.
    const mainRect = main.getBoundingClientRect();
    const targetRect = target.getBoundingClientRect();
    const delta =
      targetRect.top - mainRect.top - Math.min(48, mainRect.height * 0.12);
    main.scrollTop += delta;
  } else {
    target.scrollIntoView({ block: "center", behavior: "instant" });
  }
  view.focus();
}

function buildHeadingIdDecos(doc: PMNode): DecorationSet {
  const decos: Decoration[] = [];
  const seen = new Map<string, number>();
  doc.descendants((node, pos) => {
    if (node.type.name !== "heading") return true;
    let base = slugifyHeading(node.textContent);
    if (!base) base = "heading";
    const n = seen.get(base) ?? 0;
    seen.set(base, n + 1);
    const id = n === 0 ? base : `${base}-${n}`;
    decos.push(
      Decoration.node(pos, pos + node.nodeSize, { id, "data-heading-id": id }),
    );
    return false;
  });
  return DecorationSet.create(doc, decos);
}

const headingIdKey = new PluginKey<DecorationSet>("heading-id");

export function headingIdPlugin(): Plugin {
  return new Plugin({
    key: headingIdKey,
    state: {
      init: (_, state) => buildHeadingIdDecos(state.doc),
      apply(tr, old) {
        // Selection-only txs used to rebuild this set on every decorations()
        // read during open — major cost. Only recompute when the doc moves.
        if (!tr.docChanged) return old;
        return buildHeadingIdDecos(tr.doc);
      },
    },
    props: {
      decorations(state) {
        return headingIdKey.getState(state);
      },
    },
  });
}

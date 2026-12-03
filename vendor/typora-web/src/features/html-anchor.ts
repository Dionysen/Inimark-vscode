import { Plugin } from "prosemirror-state";

import { findHashTarget, scrollHashTarget } from "../heading-id.ts";
import { markConsumed, type InlineSpan } from "../inline-parse.ts";
import type { FeatureSpec, InlineFeatureSpec } from "./_types.ts";

// Empty HTML anchors used as citation targets, e.g. `<a id="ref-1"></a>`.
// Kept in the source for round-trip; visually hidden with a zero-size
 // widget that preserves the id so in-doc `#ref-1` links can scroll to it.

const ANCHOR_RE =
  /<a\s+(?:[^>]*?\s)?(?:id|name)=["']([^"']+)["'][^>]*>\s*<\/a>/gi;

const scan: InlineFeatureSpec["scan"] = (text, consumed) => {
  const out: InlineSpan[] = [];
  ANCHOR_RE.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = ANCHOR_RE.exec(text))) {
    const fullStart = m.index;
    const fullEnd = fullStart + m[0].length;
    let blocked = false;
    for (let i = fullStart; i < fullEnd; i++) {
      if (consumed[i]) {
        blocked = true;
        break;
      }
    }
    if (blocked) continue;
    markConsumed(consumed, fullStart, fullEnd);
    const id = m[1]!;
    out.push({
      type: "html_anchor",
      from: fullStart,
      to: fullEnd,
      openFrom: fullStart,
      openTo: fullStart,
      closeFrom: fullEnd,
      closeTo: fullEnd,
      delimRanges: [{ from: fullStart, to: fullEnd, forceHidden: true }],
      widgetDecorations: [
        {
          pos: fullStart,
          when: "always",
          kind: "html-anchor",
          side: -1,
          attrs: { id },
        },
      ],
    });
  }
  return out;
};

function hashClickPlugin(): Plugin {
  return new Plugin({
    props: {
      handleClick(view, _pos, event) {
        const a = (event.target as Element | null)?.closest("a");
        if (!a) return false;
        const href = a.getAttribute("href");
        if (!href || !href.startsWith("#") || href.length < 2) return false;
        const target = findHashTarget(view.dom, href.slice(1));
        if (!target) return false;
        event.preventDefault();
        scrollHashTarget(view, target);
        return true;
      },
    },
  });
}

export const htmlAnchor: FeatureSpec = {
  name: "html-anchor",

  marks: {
    html_anchor: {
      inclusive: false,
      parseDOM: [{ tag: "span[data-html-anchor]" }],
      toDOM: () => ["span", { "data-html-anchor": "" }, 0],
    },
  },

  markDelims: {
    html_anchor: { open: "", close: "" },
  },

  plugins: () => [hashClickPlugin()],

  inline: {
    // Before html-comment / most others — claim the whole empty <a id> early.
    priority: 0.4,
    scan,
    markNames: ["html_anchor"],
    extRanges: (parent) => {
      const ranges: Array<[number, number]> = [];
      const t = parent.type.schema.marks.html_anchor;
      if (!t) return ranges;
      let start = -1;
      let off = 0;
      const flush = (end: number): void => {
        if (start < 0) return;
        ranges.push([start, end]);
        start = -1;
      };
      parent.forEach((child) => {
        if (child.isText) {
          const has = child.marks.some((mk) => mk.type === t);
          if (has) {
            if (start < 0) start = off;
          } else {
            flush(off);
          }
        }
        off += child.nodeSize;
      });
      flush(off);
      return ranges;
    },
  },
};

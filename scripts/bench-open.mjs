import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { performance } from "node:perf_hooks";
import { EditorState, TextSelection } from "prosemirror-state";
import { EditorView } from "prosemirror-view";
import { defaultPlugins } from "../vendor/typora-web/src/editor.ts";
import { parseInline } from "../vendor/typora-web/src/inline-parse.ts";
import { parse } from "../vendor/typora-web/src/parser.ts";
import { schema } from "../vendor/typora-web/src/schema.ts";

const require = createRequire(import.meta.url);
const { Window } = require("happy-dom");

const win = new Window({ url: "https://localhost/" });
globalThis.window = win;
globalThis.document = win.document;
globalThis.HTMLElement = win.HTMLElement;
globalThis.DocumentFragment = win.DocumentFragment;
globalThis.Node = win.Node;
globalThis.CSS = { escape: (s) => s };
globalThis.getComputedStyle = () => ({ getPropertyValue: () => "" });
globalThis.requestAnimationFrame = (cb) => setTimeout(cb, 0);
globalThis.Image = class {
  set src(_v) {
    queueMicrotask(() => this.onload?.());
  }
};

const md = readFileSync(process.argv[2], "utf8");

function mark(label, fn) {
  const t0 = performance.now();
  const r = fn();
  console.log(label.padEnd(32), `${(performance.now() - t0).toFixed(1)}ms`);
  return r;
}

console.log("chars", md.length);
const host = document.createElement("div");
document.body.append(host);

const doc = mark("parse", () => parse(md));
mark("parseInline all textblocks", () => {
  let n = 0;
  let spans = 0;
  doc.descendants((node, _pos, parent) => {
    if (!node.isTextblock) return true;
    const s = parseInline(node.textContent, parent);
    n++;
    spans += s.length;
  });
  console.log("  textblocks", n, "spans", spans);
});
const plugins = mark("defaultPlugins()", () =>
  defaultPlugins({ cursorWidget: false }),
);
const base = mark("EditorState.create", () =>
  EditorState.create({ schema, doc, plugins }),
);
const state = mark("normalize bootstrap tx", () =>
  base.apply(base.tr.setSelection(TextSelection.atStart(doc))),
);
mark("new EditorView", () => new EditorView(host, { state }));
console.log("DOM html length", host.innerHTML.length);

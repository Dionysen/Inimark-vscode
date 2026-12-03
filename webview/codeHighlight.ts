import { Plugin, PluginKey, type EditorState, type Transaction } from "prosemirror-state";
import { Decoration, DecorationSet, type EditorView } from "prosemirror-view";

export type HostHighlightBlock = {
  /** Document position of the code_block node. */
  pos: number;
  lang: string;
  code: string;
};

export type HostHighlightSpan = {
  start: number;
  end: number;
  color: string;
};

export type HostHighlightResult = {
  pos: number;
  spans: HostHighlightSpan[];
};

type HighlightApi = {
  postMessage(message: unknown): void;
};

const key = new PluginKey<DecorationsSet>("inimarkCodeHighlight");

/** Match host-side MAX_HIGHLIGHT_CHARS — don't ship huge fences across IPC. */
const MAX_HIGHLIGHT_CHARS = 80_000;
const DEBOUNCE_MS = 220;
const FIRST_DEBOUNCE_MS = 450;

let requestSeq = 0;
let timer: number | undefined;
let attachedView: EditorView | null = null;
let vscodeApi: HighlightApi | null = null;
let firstRequest = true;

function collectBlocks(state: EditorState): HostHighlightBlock[] {
  const blocks: HostHighlightBlock[] = [];
  state.doc.descendants((node, pos) => {
    if (node.type.name !== "code_block") {
      return;
    }
    const lang = String(node.attrs.lang ?? "").trim();
    const code = node.textContent;
    if (!lang || !code || code.length > MAX_HIGHLIGHT_CHARS) {
      return;
    }
    const lower = lang.toLowerCase();
    if (lower === "text" || lower === "plaintext" || lower === "txt") {
      return;
    }
    blocks.push({ pos, lang, code });
  });
  return blocks;
}

function buildDecorations(
  state: EditorState,
  results: HostHighlightResult[],
): DecorationSet {
  const byPos = new Map(results.map((r) => [r.pos, r.spans]));
  const decos: Decoration[] = [];
  state.doc.descendants((node, pos) => {
    if (node.type.name !== "code_block") {
      return;
    }
    const spans = byPos.get(pos);
    if (!spans?.length) {
      return;
    }
    const code = node.textContent;
    const innerStart = pos + 1;
    for (const span of spans) {
      if (span.end <= span.start || span.start < 0 || span.end > code.length) {
        continue;
      }
      if (!span.color) {
        continue;
      }
      decos.push(
        Decoration.inline(innerStart + span.start, innerStart + span.end, {
          style: `color: ${span.color}`,
        }),
      );
    }
  });
  return DecorationSet.create(state.doc, decos);
}

function scheduleRequest(view: EditorView): void {
  window.clearTimeout(timer);
  const delay = firstRequest ? FIRST_DEBOUNCE_MS : DEBOUNCE_MS;
  timer = window.setTimeout(() => {
    firstRequest = false;
    if (!vscodeApi) {
      return;
    }
    const blocks = collectBlocks(view.state);
    if (blocks.length === 0) {
      return;
    }
    const id = ++requestSeq;
    vscodeApi.postMessage({
      type: "highlight",
      id,
      blocks: blocks.map((b) => ({ pos: b.pos, lang: b.lang, code: b.code })),
    });
  }, delay);
}

export function createCodeHighlightPlugin(api: HighlightApi): Plugin {
  vscodeApi = api;
  return new Plugin({
    key,
    state: {
      init: () => DecorationSet.empty,
      apply(tr, old) {
        const incoming = tr.getMeta(key) as DecorationSet | undefined;
        if (incoming) {
          return incoming;
        }
        return tr.docChanged ? old.map(tr.mapping, tr.doc) : old;
      },
    },
    view(view) {
      attachedView = view;
      scheduleRequest(view);
      return {
        update(v, prev) {
          attachedView = v;
          if (v.state.doc.eq(prev.state.doc)) {
            return;
          }
          scheduleRequest(v);
        },
        destroy() {
          if (attachedView === view) {
            attachedView = null;
          }
          window.clearTimeout(timer);
        },
      };
    },
    props: {
      decorations(state) {
        return key.getState(state);
      },
    },
  });
}

export function applyHighlightResult(
  view: EditorView,
  id: number,
  results: HostHighlightResult[],
): void {
  if (id !== requestSeq) {
    return;
  }
  const decos = buildDecorations(view.state, results);
  const tr: Transaction = view.state.tr.setMeta(key, decos);
  view.dispatch(tr);
}

export function requestHighlightRefresh(view: EditorView | null = attachedView): void {
  if (!view) {
    return;
  }
  scheduleRequest(view);
}

export function getAttachedHighlightView(): EditorView | null {
  return attachedView;
}

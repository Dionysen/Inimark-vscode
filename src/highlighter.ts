import { createHighlighterCore } from "shiki/core";
import { createJavaScriptRegexEngine } from "shiki/engine/javascript";
import darkPlus from "@shikijs/themes/dark-plus";
import lightPlus from "@shikijs/themes/light-plus";

export type TokenSpan = {
  start: number;
  end: number;
  color: string;
};

type Highlighter = Awaited<ReturnType<typeof createHighlighterCore>>;

/** Skip highlighting for huge fences — keeps open/edit responsive. */
export const MAX_HIGHLIGHT_CHARS = 80_000;

type LangModule = { default: unknown };

// Dynamic import() so esbuild emits one chunk per grammar. A static import
// pulled every TextMate grammar into highlighter.js (~2.6MB) and parsing
// that on the first highlight stalled the extension host.
const LANG_LOADERS: Record<string, () => Promise<LangModule>> = {
  bash: () => import("@shikijs/langs/bash"),
  c: () => import("@shikijs/langs/c"),
  cpp: () => import("@shikijs/langs/cpp"),
  csharp: () => import("@shikijs/langs/csharp"),
  css: () => import("@shikijs/langs/css"),
  diff: () => import("@shikijs/langs/diff"),
  docker: () => import("@shikijs/langs/docker"),
  go: () => import("@shikijs/langs/go"),
  graphql: () => import("@shikijs/langs/graphql"),
  html: () => import("@shikijs/langs/html"),
  ini: () => import("@shikijs/langs/ini"),
  java: () => import("@shikijs/langs/java"),
  javascript: () => import("@shikijs/langs/javascript"),
  json: () => import("@shikijs/langs/json"),
  jsonc: () => import("@shikijs/langs/jsonc"),
  jsx: () => import("@shikijs/langs/jsx"),
  kotlin: () => import("@shikijs/langs/kotlin"),
  makefile: () => import("@shikijs/langs/makefile"),
  markdown: () => import("@shikijs/langs/markdown"),
  php: () => import("@shikijs/langs/php"),
  python: () => import("@shikijs/langs/python"),
  ruby: () => import("@shikijs/langs/ruby"),
  rust: () => import("@shikijs/langs/rust"),
  shellscript: () => import("@shikijs/langs/shellscript"),
  sql: () => import("@shikijs/langs/sql"),
  svelte: () => import("@shikijs/langs/svelte"),
  swift: () => import("@shikijs/langs/swift"),
  toml: () => import("@shikijs/langs/toml"),
  typescript: () => import("@shikijs/langs/typescript"),
  tsx: () => import("@shikijs/langs/tsx"),
  vue: () => import("@shikijs/langs/vue"),
  xml: () => import("@shikijs/langs/xml"),
  yaml: () => import("@shikijs/langs/yaml"),
};

const ALIASES: Record<string, string> = {
  js: "javascript",
  ts: "typescript",
  py: "python",
  sh: "shellscript",
  shell: "shellscript",
  zsh: "bash",
  yml: "yaml",
  "c++": "cpp",
  "c#": "csharp",
  cs: "csharp",
  rs: "rust",
  md: "markdown",
};

let highlighterPromise: Promise<Highlighter> | null = null;
const loadedLangs = new Set<string>();

function getHighlighter(): Promise<Highlighter> {
  if (!highlighterPromise) {
    // Start with zero langs — compiling every grammar on first paint was a
    // major open-doc stall. Languages load on demand below.
    highlighterPromise = createHighlighterCore({
      themes: [darkPlus, lightPlus],
      langs: [],
      engine: createJavaScriptRegexEngine(),
    });
  }
  return highlighterPromise;
}

function resolveLang(lang: string): string | null {
  const key = (lang || "").trim().toLowerCase();
  if (!key || key === "text" || key === "plaintext" || key === "txt") {
    return null;
  }
  const mapped = ALIASES[key] ?? key;
  return mapped in LANG_LOADERS ? mapped : null;
}

async function ensureLanguage(
  highlighter: Highlighter,
  lang: string,
): Promise<void> {
  if (loadedLangs.has(lang)) {
    return;
  }
  const loader = LANG_LOADERS[lang];
  if (!loader) {
    return;
  }
  const loaded = (await loader()).default;
  const list = Array.isArray(loaded) ? loaded : [loaded];
  await highlighter.loadLanguage(...(list as never[]));
  loadedLangs.add(lang);
}

/**
 * Tokenize with VS Code Dark+/Light+ TextMate themes (Shiki).
 * VS Code does not expose its live tokenizer to extensions; this is the
 * closest public equivalent.
 */
export async function highlightToSpans(
  code: string,
  lang: string,
  dark: boolean,
): Promise<TokenSpan[]> {
  if (!code || code.length > MAX_HIGHLIGHT_CHARS) {
    return [];
  }
  const resolved = resolveLang(lang);
  if (!resolved) {
    return [];
  }

  const highlighter = await getHighlighter();
  await ensureLanguage(highlighter, resolved);
  const theme = dark ? "dark-plus" : "light-plus";

  let tokens;
  try {
    tokens = highlighter.codeToTokens(code, {
      lang: resolved as never,
      theme,
    });
  } catch {
    return [];
  }

  const spans: TokenSpan[] = [];
  let offset = 0;
  const lines = tokens.tokens;
  for (let i = 0; i < lines.length; i++) {
    for (const token of lines[i]) {
      const content = token.content;
      if (!content) {
        continue;
      }
      const start = offset;
      const end = offset + content.length;
      if (token.color) {
        spans.push({ start, end, color: token.color });
      }
      offset = end;
    }
    if (i < lines.length - 1) {
      offset += 1;
    }
  }
  return spans;
}

export function isDarkColorTheme(kind: number): boolean {
  // ColorThemeKind: Light=1, Dark=2, HighContrast=3, HighContrastLight=4
  return kind === 2 || kind === 3;
}

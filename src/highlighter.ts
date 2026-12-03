import { createHighlighterCore } from "shiki/core";
import { createJavaScriptRegexEngine } from "shiki/engine/javascript";
import darkPlus from "@shikijs/themes/dark-plus";
import lightPlus from "@shikijs/themes/light-plus";

import langBash from "@shikijs/langs/bash";
import langC from "@shikijs/langs/c";
import langCpp from "@shikijs/langs/cpp";
import langCsharp from "@shikijs/langs/csharp";
import langCss from "@shikijs/langs/css";
import langDiff from "@shikijs/langs/diff";
import langDocker from "@shikijs/langs/docker";
import langGo from "@shikijs/langs/go";
import langGraphql from "@shikijs/langs/graphql";
import langHtml from "@shikijs/langs/html";
import langIni from "@shikijs/langs/ini";
import langJava from "@shikijs/langs/java";
import langJs from "@shikijs/langs/javascript";
import langJson from "@shikijs/langs/json";
import langJsonc from "@shikijs/langs/jsonc";
import langJsx from "@shikijs/langs/jsx";
import langKotlin from "@shikijs/langs/kotlin";
import langMakefile from "@shikijs/langs/makefile";
import langMarkdown from "@shikijs/langs/markdown";
import langPhp from "@shikijs/langs/php";
import langPython from "@shikijs/langs/python";
import langRuby from "@shikijs/langs/ruby";
import langRust from "@shikijs/langs/rust";
import langShell from "@shikijs/langs/shellscript";
import langSql from "@shikijs/langs/sql";
import langSvelte from "@shikijs/langs/svelte";
import langSwift from "@shikijs/langs/swift";
import langToml from "@shikijs/langs/toml";
import langTs from "@shikijs/langs/typescript";
import langTsx from "@shikijs/langs/tsx";
import langVue from "@shikijs/langs/vue";
import langXml from "@shikijs/langs/xml";
import langYaml from "@shikijs/langs/yaml";

export type TokenSpan = {
  start: number;
  end: number;
  color: string;
};

type Highlighter = Awaited<ReturnType<typeof createHighlighterCore>>;

/** Skip highlighting for huge fences — keeps open/edit responsive. */
export const MAX_HIGHLIGHT_CHARS = 80_000;

const LANG_LOADERS: Record<string, unknown> = {
  bash: langBash,
  c: langC,
  cpp: langCpp,
  csharp: langCsharp,
  css: langCss,
  diff: langDiff,
  docker: langDocker,
  go: langGo,
  graphql: langGraphql,
  html: langHtml,
  ini: langIni,
  java: langJava,
  javascript: langJs,
  json: langJson,
  jsonc: langJsonc,
  jsx: langJsx,
  kotlin: langKotlin,
  makefile: langMakefile,
  markdown: langMarkdown,
  php: langPhp,
  python: langPython,
  ruby: langRuby,
  rust: langRust,
  shellscript: langShell,
  sql: langSql,
  svelte: langSvelte,
  swift: langSwift,
  toml: langToml,
  typescript: langTs,
  tsx: langTsx,
  vue: langVue,
  xml: langXml,
  yaml: langYaml,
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
  await highlighter.loadLanguage(loader as never);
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

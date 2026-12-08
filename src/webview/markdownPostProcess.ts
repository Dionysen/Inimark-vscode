import { escapePipesInTableCodeSpans } from '../shared/markdownTablePipes';

export { escapePipesInTableCodeSpans } from '../shared/markdownTablePipes';

// Backtick-delimited inline code spans don't need markdown escaping for these
// characters, but prosemirror-markdown's renderInline incorrectly escapes them
// when a non-code mark (e.g. llmComment) sits above the code mark. This
// reverses that over-escape inside inline code spans only.
const INLINE_CODE_RE = /(`+)([\s\S]*?)\1/g;
const ESCAPED_CHAR_RE = /\\([`*\\~\[\]_])/g;

/** Opening YAML front matter fence at the start of the document. */
const YAML_FRONT_MATTER_RE = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/;

export function unescapeInlineCode(markdown: string): string {
  return markdown.replace(INLINE_CODE_RE, (_match, fence, inner) =>
    `${fence}${inner.replace(ESCAPED_CHAR_RE, '$1')}${fence}`,
  );
}

function escapeHtmlText(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

/** Lift opening YAML front matter into an HTML node TipTap can parse. */
export function wrapYamlFrontMatterForEditor(markdown: string): string {
  const match = markdown.match(YAML_FRONT_MATTER_RE);
  if (!match) return markdown;
  const body = match[1] ?? '';
  const rest = markdown.slice(match[0].length);
  const html =
    `<div data-type="yaml-front-matter">${escapeHtmlText(body)}</div>\n\n`;
  return html + rest;
}

/** Prepare markdown for TipTap setContent (parse-safe tables + front matter). */
export function prepareMarkdownForEditor(markdown: string): string {
  return escapePipesInTableCodeSpans(wrapYamlFrontMatterForEditor(markdown));
}

/** Prepare editor serialization before posting to the extension. */
export function prepareMarkdownForSync(markdown: string): string {
  return escapePipesInTableCodeSpans(unescapeInlineCode(markdown));
}

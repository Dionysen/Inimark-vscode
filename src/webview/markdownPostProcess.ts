import { escapePipesInTableCodeSpans } from '../shared/markdownTablePipes';

export { escapePipesInTableCodeSpans } from '../shared/markdownTablePipes';

// Backtick-delimited inline code spans don't need markdown escaping for these
// characters, but prosemirror-markdown's renderInline incorrectly escapes them
// when a non-code mark (e.g. llmComment) sits above the code mark. This
// reverses that over-escape inside inline code spans only.
const INLINE_CODE_RE = /(`+)([\s\S]*?)\1/g;
const ESCAPED_CHAR_RE = /\\([`*\\~\[\]_])/g;

export function unescapeInlineCode(markdown: string): string {
  return markdown.replace(INLINE_CODE_RE, (_match, fence, inner) =>
    `${fence}${inner.replace(ESCAPED_CHAR_RE, '$1')}${fence}`,
  );
}

/** Prepare markdown for TipTap setContent (parse-safe tables). */
export function prepareMarkdownForEditor(markdown: string): string {
  return escapePipesInTableCodeSpans(markdown);
}

/** Prepare editor serialization before posting to the extension. */
export function prepareMarkdownForSync(markdown: string): string {
  return escapePipesInTableCodeSpans(unescapeInlineCode(markdown));
}

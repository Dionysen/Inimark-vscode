function isGfTableRow(line: string): boolean {
  const trimmed = line.trim();
  return trimmed.startsWith('|') && trimmed.endsWith('|') && trimmed.includes('|', 1);
}

/**
 * GFM table parsers split on raw `|`, even inside inline code. Escape pipes
 * that appear inside backtick spans on table rows so `{gap | gst | gmep}`
 * survives parse / round-trip. Already-escaped `\|` is normalized first.
 */
export function escapePipesInTableCodeSpans(markdown: string): string {
  return markdown.split('\n').map((line) => escapePipesInTableRow(line)).join('\n');
}

function escapePipesInTableRow(line: string): string {
  if (!isGfTableRow(line)) return line;

  let out = '';
  let i = 0;
  while (i < line.length) {
    if (line[i] === '`') {
      let j = i + 1;
      while (j < line.length && line[j] !== '`') j++;
      if (j >= line.length) {
        out += line.slice(i);
        break;
      }
      const inner = line.slice(i + 1, j);
      const escaped = inner
        .replace(/\\\|/g, '|')
        .replace(/\|/g, '\\|');
      out += '`' + escaped + '`';
      i = j + 1;
      continue;
    }
    out += line[i];
    i++;
  }
  return out;
}

/**
 * Split a GFM table row into cells (same shape as `line.split('|')`), but do
 * not treat `|` inside backtick code spans as column separators. Cell text is
 * returned unchanged (raw `|` preserved).
 */
export function splitGfTableRow(line: string): string[] {
  const parts: string[] = [];
  let current = '';
  let inCode = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '`') {
      inCode = !inCode;
      current += ch;
      continue;
    }
    if (ch === '|' && !inCode) {
      // honor already-escaped \| outside code (rare)
      if (i > 0 && line[i - 1] === '\\') {
        current += ch;
        continue;
      }
      parts.push(current);
      current = '';
      continue;
    }
    current += ch;
  }
  parts.push(current);
  return parts;
}

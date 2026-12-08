/** Editor font prefs for the WYSIWYG surface. Empty / null = pre-Fonts-feature stylesheet defaults. */

export interface MarkdownFontPrefs {
  /** CSS font-family; empty → workbench `--vscode-font-family` */
  bodyFont: string;
  /** CSS font-family; empty → `--vscode-editor-font-family` */
  codeFont: string;
  /** px; null → `--vscode-font-size` */
  bodySize: number | null;
  /** px; null → relative em sizes (inline 0.9 / block 0.875 / front matter 0.85) */
  codeSize: number | null;
}

export const MARKDOWN_FONT_SIZE_MIN = 10;
export const MARKDOWN_FONT_SIZE_MAX = 32;
export const MARKDOWN_FONT_SIZE_STEP = 1;

/** Empty overrides — same look as before the Fonts feature. */
export const MARKDOWN_FONT_DEFAULTS: MarkdownFontPrefs = {
  bodyFont: '',
  codeFont: '',
  bodySize: null,
  codeSize: null,
};

export function clampMarkdownFontSize(value: unknown, fallback: number): number {
  const n = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(MARKDOWN_FONT_SIZE_MAX, Math.max(MARKDOWN_FONT_SIZE_MIN, Math.round(n)));
}

export function normalizeMarkdownFontPrefs(input: unknown): MarkdownFontPrefs {
  const out: MarkdownFontPrefs = {
    bodyFont: '',
    codeFont: '',
    bodySize: null,
    codeSize: null,
  };
  if (!input || typeof input !== 'object') return out;
  const raw = input as Record<string, unknown>;

  if (typeof raw.bodyFont === 'string') out.bodyFont = raw.bodyFont.trim();
  if (typeof raw.codeFont === 'string') out.codeFont = raw.codeFont.trim();

  if (raw.bodySize !== null && raw.bodySize !== undefined && raw.bodySize !== '') {
    out.bodySize = clampMarkdownFontSize(raw.bodySize, 14);
  }
  if (raw.codeSize !== null && raw.codeSize !== undefined && raw.codeSize !== '') {
    out.codeSize = clampMarkdownFontSize(raw.codeSize, 14);
  }

  return out;
}

/** CSS vars on `.ProseMirror`. Empty/null → leave stylesheet defaults. */
export function markdownFontToCssVars(prefs: MarkdownFontPrefs): Record<string, string> {
  const out: Record<string, string> = {};
  if (prefs.bodyFont) out['--md-body-font'] = prefs.bodyFont;
  if (prefs.codeFont) out['--md-code-font'] = prefs.codeFont;
  if (prefs.bodySize !== null) out['--md-body-size'] = `${prefs.bodySize}px`;
  if (prefs.codeSize !== null) out['--md-code-size'] = `${prefs.codeSize}px`;
  return out;
}

export const FONT_CSS_VAR_NAMES = [
  '--md-body-font',
  '--md-code-font',
  '--md-body-size',
  '--md-code-size',
] as const;

/** Bump both sizes (Ctrl+wheel). Materializes null → concrete px from baseline first. */
export function bumpMarkdownFontSizes(
  prefs: MarkdownFontPrefs,
  delta: number,
  bodyBaselinePx: number,
  codeBaselinePx: number,
): MarkdownFontPrefs {
  const bodyBase = clampMarkdownFontSize(bodyBaselinePx, 14);
  const codeBase = clampMarkdownFontSize(codeBaselinePx, bodyBase);
  return normalizeMarkdownFontPrefs({
    ...prefs,
    bodySize: clampMarkdownFontSize((prefs.bodySize ?? bodyBase) + delta, bodyBase),
    codeSize: clampMarkdownFontSize((prefs.codeSize ?? codeBase) + delta, codeBase),
  });
}

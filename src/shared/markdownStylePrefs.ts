/** Theme token names (e.g. editor.foreground) — never store raw hex. */

export const MARKDOWN_COLOR_KEYS = [
  'inlineCodeForeground',
  'inlineCodeBackground',
  'codeBlockBorder',
  'codeBlockBackground',
  'linkForeground',
  'headingForeground',
  'blockquoteForeground',
  'blockquoteBackground',
  'blockquoteBorder',
  'frontMatterForeground',
  'frontMatterBackground',
  'frontMatterBorder',
] as const;

export type MarkdownColorKey = (typeof MARKDOWN_COLOR_KEYS)[number];

export const MARKDOWN_RADIUS_KEYS = [
  'inlineCode',
  'codeBlock',
  'blockquote',
  'frontMatter',
] as const;

export type MarkdownRadiusKey = (typeof MARKDOWN_RADIUS_KEYS)[number];

export interface MarkdownStylePrefs {
  colors: Partial<Record<MarkdownColorKey, string>>;
  /** Opacity percent 0–100 for a selected color token. Omitted / 100 = fully opaque. */
  opacities: Partial<Record<MarkdownColorKey, number>>;
  radii: Partial<Record<MarkdownRadiusKey, number>>;
}

/** Built-in look — mirrors the curated theme-token chrome. */
export const MARKDOWN_STYLE_DEFAULTS: MarkdownStylePrefs = {
  colors: {
    inlineCodeForeground: 'editor.foreground',
    inlineCodeBackground: 'textCodeBlock.background',
    codeBlockBorder: 'textPreformat.foreground',
    codeBlockBackground: 'list.hoverBackground',
    blockquoteBackground: 'editor.foreground',
    blockquoteBorder: 'editor.foreground',
  },
  opacities: {
    codeBlockBorder: 10,
    blockquoteBackground: 5,
    blockquoteBorder: 70,
  },
  radii: {
    inlineCode: 2,
    codeBlock: 2,
    blockquote: 0,
    frontMatter: 2,
  },
};

export const MARKDOWN_RADIUS_MIN = 0;
export const MARKDOWN_RADIUS_MAX = 24;
export const MARKDOWN_OPACITY_MIN = 0;
export const MARKDOWN_OPACITY_MAX = 100;
export const MARKDOWN_OPACITY_DEFAULT = 100;

/** Curated VS Code theme tokens shown in the style panel swatch list. */
export const THEME_COLOR_TOKENS: readonly string[] = [
  'editor.foreground',
  'editor.background',
  'descriptionForeground',
  'textPreformat.foreground',
  'textCodeBlock.background',
  'textBlockQuote.foreground',
  'textBlockQuote.border',
  'textLink.foreground',
  'textLink.activeForeground',
  'focusBorder',
  'widget.border',
  'editorWidget.background',
  'editorWidget.foreground',
  'editorWidget.border',
  'sideBar.background',
  'sideBar.foreground',
  'panel.border',
  'input.background',
  'input.foreground',
  'input.border',
  'badge.background',
  'badge.foreground',
  'list.hoverBackground',
  'list.activeSelectionBackground',
  'list.activeSelectionForeground',
  'editorInfo.foreground',
  'editorWarning.foreground',
  'editorError.foreground',
  'symbolIcon.functionForeground',
  'symbolIcon.classForeground',
  'debugTokenExpression.name',
  'debugTokenExpression.string',
  'debugTokenExpression.number',
  'debugTokenExpression.boolean',
];

export const COLOR_KEY_TO_CSS_VAR: Record<MarkdownColorKey, string> = {
  inlineCodeForeground: '--md-inline-code-fg',
  inlineCodeBackground: '--md-inline-code-bg',
  codeBlockBorder: '--md-codeblock-border',
  codeBlockBackground: '--md-codeblock-bg',
  linkForeground: '--md-link-fg',
  headingForeground: '--md-heading-fg',
  blockquoteForeground: '--md-blockquote-fg',
  blockquoteBackground: '--md-blockquote-bg',
  blockquoteBorder: '--md-blockquote-border',
  frontMatterForeground: '--md-frontmatter-fg',
  frontMatterBackground: '--md-frontmatter-bg',
  frontMatterBorder: '--md-frontmatter-border',
};

export const RADIUS_KEY_TO_CSS_VAR: Record<MarkdownRadiusKey, string> = {
  inlineCode: '--md-inline-code-radius',
  codeBlock: '--md-codeblock-radius',
  blockquote: '--md-blockquote-radius',
  frontMatter: '--md-frontmatter-radius',
};

export const COLOR_KEY_LABELS: Record<MarkdownColorKey, string> = {
  inlineCodeForeground: 'Inline code text',
  inlineCodeBackground: 'Inline code background',
  codeBlockBorder: 'Code block border',
  codeBlockBackground: 'Code block background',
  linkForeground: 'Link',
  headingForeground: 'Headings',
  blockquoteForeground: 'Quote text',
  blockquoteBackground: 'Quote background',
  blockquoteBorder: 'Quote left bar',
  frontMatterForeground: 'Front matter text',
  frontMatterBackground: 'Front matter background',
  frontMatterBorder: 'Front matter border',
};

export const RADIUS_KEY_LABELS: Record<MarkdownRadiusKey, string> = {
  inlineCode: 'Inline code radius',
  codeBlock: 'Code block radius',
  blockquote: 'Quote radius',
  frontMatter: 'Front matter radius',
};

/** editor.foreground → --vscode-editor-foreground */
export function themeTokenToCssVar(token: string): string {
  return `--vscode-${token.replace(/\./g, '-')}`;
}

export function clampMarkdownRadius(value: number, fallback: number): number {
  if (!Number.isFinite(value)) return fallback;
  return Math.min(MARKDOWN_RADIUS_MAX, Math.max(MARKDOWN_RADIUS_MIN, Math.round(value)));
}

export function clampMarkdownOpacity(value: number): number {
  if (!Number.isFinite(value)) return MARKDOWN_OPACITY_DEFAULT;
  return Math.min(MARKDOWN_OPACITY_MAX, Math.max(MARKDOWN_OPACITY_MIN, Math.round(value)));
}

export function isKnownThemeToken(token: string): boolean {
  return THEME_COLOR_TOKENS.includes(token);
}

/** Theme-adaptive color with optional opacity via color-mix. */
export function themeTokenToCssValue(token: string, opacityPercent: number = MARKDOWN_OPACITY_DEFAULT): string {
  const cssVar = `var(${themeTokenToCssVar(token)})`;
  const opacity = clampMarkdownOpacity(opacityPercent);
  if (opacity >= MARKDOWN_OPACITY_DEFAULT) return cssVar;
  return `color-mix(in srgb, ${cssVar} ${opacity}%, transparent)`;
}

export function normalizeMarkdownStylePrefs(input: unknown): MarkdownStylePrefs {
  const colors: Partial<Record<MarkdownColorKey, string>> = {
    ...MARKDOWN_STYLE_DEFAULTS.colors,
  };
  const opacities: Partial<Record<MarkdownColorKey, number>> = {
    ...MARKDOWN_STYLE_DEFAULTS.opacities,
  };
  const radii: Partial<Record<MarkdownRadiusKey, number>> = {
    ...MARKDOWN_STYLE_DEFAULTS.radii,
  };

  if (input && typeof input === 'object') {
    const raw = input as { colors?: unknown; opacities?: unknown; radii?: unknown };
    if (raw.colors && typeof raw.colors === 'object') {
      for (const key of MARKDOWN_COLOR_KEYS) {
        const token = (raw.colors as Record<string, unknown>)[key];
        if (typeof token === 'string' && token.trim() && isKnownThemeToken(token.trim())) {
          colors[key] = token.trim();
        }
      }
    }
    if (raw.opacities && typeof raw.opacities === 'object') {
      for (const key of MARKDOWN_COLOR_KEYS) {
        const value = (raw.opacities as Record<string, unknown>)[key];
        if (typeof value === 'number') {
          const opacity = clampMarkdownOpacity(value);
          if (!colors[key] || opacity >= MARKDOWN_OPACITY_DEFAULT) {
            delete opacities[key];
          } else {
            opacities[key] = opacity;
          }
        }
      }
    }
    // Drop opacities for colors that are no longer set.
    for (const key of MARKDOWN_COLOR_KEYS) {
      if (!colors[key]) delete opacities[key];
    }
    if (raw.radii && typeof raw.radii === 'object') {
      for (const key of MARKDOWN_RADIUS_KEYS) {
        const value = (raw.radii as Record<string, unknown>)[key];
        if (typeof value === 'number') {
          radii[key] = clampMarkdownRadius(value, MARKDOWN_STYLE_DEFAULTS.radii[key] ?? 0);
        }
      }
    }
  }

  return { colors, opacities, radii };
}

/** Build inline style declarations for .ProseMirror overrides. */
export function markdownStyleToCssVars(prefs: MarkdownStylePrefs): Record<string, string> {
  const out: Record<string, string> = {};
  for (const key of MARKDOWN_COLOR_KEYS) {
    const token = prefs.colors[key];
    if (!token) continue;
    out[COLOR_KEY_TO_CSS_VAR[key]] = themeTokenToCssValue(
      token,
      prefs.opacities[key] ?? MARKDOWN_OPACITY_DEFAULT,
    );
  }
  for (const key of MARKDOWN_RADIUS_KEYS) {
    const radius = prefs.radii[key];
    if (typeof radius !== 'number') continue;
    out[RADIUS_KEY_TO_CSS_VAR[key]] = `${clampMarkdownRadius(radius, MARKDOWN_STYLE_DEFAULTS.radii[key] ?? 0)}px`;
  }
  return out;
}

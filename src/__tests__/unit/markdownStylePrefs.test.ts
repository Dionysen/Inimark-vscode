import { describe, expect, it } from 'vitest';
import {
  MARKDOWN_STYLE_DEFAULTS,
  markdownStyleToCssVars,
  normalizeMarkdownStylePrefs,
  themeTokenToCssValue,
  themeTokenToCssVar,
} from '../../shared/markdownStylePrefs';
import { wrapYamlFrontMatterForEditor } from '../../webview/markdownPostProcess';

describe('markdownStylePrefs', () => {
  it('maps theme tokens to vscode CSS variables', () => {
    expect(themeTokenToCssVar('editor.foreground')).toBe('--vscode-editor-foreground');
    expect(themeTokenToCssVar('textLink.foreground')).toBe('--vscode-textLink-foreground');
  });

  it('seeds built-in defaults and overlays valid prefs', () => {
    const prefs = normalizeMarkdownStylePrefs({
      colors: {
        inlineCodeForeground: 'descriptionForeground',
        linkForeground: '#ff0000',
        headingForeground: 'not.a.token',
      },
      radii: {
        codeBlock: 99,
        inlineCode: -3,
      },
    });
    expect(prefs.colors.inlineCodeForeground).toBe('descriptionForeground');
    expect(prefs.colors.codeBlockBorder).toBe(MARKDOWN_STYLE_DEFAULTS.colors.codeBlockBorder);
    expect(prefs.colors.linkForeground).toBeUndefined();
    expect(prefs.radii.codeBlock).toBe(24);
    expect(prefs.radii.inlineCode).toBe(0);
  });

  it('keeps opacity only for selected colors and drops 100%', () => {
    const prefs = normalizeMarkdownStylePrefs({
      colors: {
        ...MARKDOWN_STYLE_DEFAULTS.colors,
        codeBlockBackground: 'textCodeBlock.background',
      },
      opacities: {
        ...MARKDOWN_STYLE_DEFAULTS.opacities,
        codeBlockBackground: 40,
        linkForeground: 50,
        inlineCodeForeground: 100,
      },
    });
    expect(prefs.opacities.codeBlockBackground).toBe(40);
    expect(prefs.opacities.linkForeground).toBeUndefined();
    expect(prefs.opacities.inlineCodeForeground).toBeUndefined();
    expect(prefs.opacities.codeBlockBorder).toBe(10);
  });

  it('builds CSS var overrides with color-mix opacity', () => {
    const vars = markdownStyleToCssVars({
      colors: { codeBlockBorder: 'widget.border' },
      opacities: { codeBlockBorder: 35 },
      radii: { ...MARKDOWN_STYLE_DEFAULTS.radii, codeBlock: 10 },
    });
    expect(vars['--md-codeblock-border']).toBe(
      'color-mix(in srgb, var(--vscode-widget-border) 35%, transparent)',
    );
    expect(vars['--md-codeblock-radius']).toBe('10px');
  });

  it('uses plain var() when opacity is full', () => {
    expect(themeTokenToCssValue('editor.foreground', 100)).toBe('var(--vscode-editor-foreground)');
  });

  it('empty input returns the built-in default look', () => {
    expect(normalizeMarkdownStylePrefs(undefined)).toEqual(MARKDOWN_STYLE_DEFAULTS);
  });
});

describe('wrapYamlFrontMatterForEditor', () => {
  it('wraps opening YAML front matter as an HTML node', () => {
    const input = '---\ntitle: Hello\n---\n\n# Body\n';
    const out = wrapYamlFrontMatterForEditor(input);
    expect(out.startsWith('<div data-type="yaml-front-matter">')).toBe(true);
    expect(out).toContain('title: Hello');
    expect(out).toContain('# Body');
    expect(out).not.toMatch(/^---/);
  });

  it('leaves documents without front matter unchanged', () => {
    expect(wrapYamlFrontMatterForEditor('# Hi\n')).toBe('# Hi\n');
  });

  it('escapes HTML-sensitive characters in front matter', () => {
    const out = wrapYamlFrontMatterForEditor('---\nnote: a <b> & c\n---\n\n');
    expect(out).toContain('a &lt;b&gt; &amp; c');
  });
});

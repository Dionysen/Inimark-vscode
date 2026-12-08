import { describe, expect, it } from 'vitest';
import {
  bumpMarkdownFontSizes,
  clampMarkdownFontSize,
  markdownFontToCssVars,
  normalizeMarkdownFontPrefs,
} from '../../shared/markdownFontPrefs';

describe('normalizeMarkdownFontPrefs', () => {
  it('treats empty as original stylesheet defaults', () => {
    expect(normalizeMarkdownFontPrefs(undefined)).toEqual({
      bodyFont: '',
      codeFont: '',
      bodySize: null,
      codeSize: null,
      lineHeight: null,
      blockSpacing: null,
    });
  });

  it('trims font families and clamps sizes', () => {
    const prefs = normalizeMarkdownFontPrefs({
      bodyFont: '  Segoe UI  ',
      codeFont: 'Menlo',
      bodySize: 99,
      codeSize: 3,
      lineHeight: 4,
      blockSpacing: -1,
    });
    expect(prefs.bodyFont).toBe('Segoe UI');
    expect(prefs.codeFont).toBe('Menlo');
    expect(prefs.bodySize).toBe(32);
    expect(prefs.codeSize).toBe(10);
    expect(prefs.lineHeight).toBe(3);
    expect(prefs.blockSpacing).toBe(0);
  });
});

describe('markdownFontToCssVars', () => {
  it('only emits overrides', () => {
    expect(markdownFontToCssVars({
      bodyFont: '',
      codeFont: 'JetBrains Mono',
      bodySize: null,
      codeSize: 13,
      lineHeight: 1.8,
      blockSpacing: null,
    })).toEqual({
      '--md-code-font': 'JetBrains Mono',
      '--md-code-size': '13px',
      '--md-body-line-height': '1.8',
    });
  });

  it('emits block spacing as em', () => {
    expect(markdownFontToCssVars({
      bodyFont: '',
      codeFont: '',
      bodySize: null,
      codeSize: null,
      lineHeight: null,
      blockSpacing: 1.25,
    })).toEqual({
      '--md-block-spacing': '1.25em',
    });
  });
});

describe('bumpMarkdownFontSizes', () => {
  it('materializes null sizes from baselines then bumps both', () => {
    const next = bumpMarkdownFontSizes(
      {
        bodyFont: '',
        codeFont: '',
        bodySize: null,
        codeSize: null,
        lineHeight: 1.7,
        blockSpacing: 1,
      },
      1,
      14,
      13,
    );
    expect(next.bodySize).toBe(15);
    expect(next.codeSize).toBe(14);
    expect(next.lineHeight).toBe(1.7);
    expect(next.blockSpacing).toBe(1);
  });

  it('clamps at bounds', () => {
    expect(clampMarkdownFontSize(100, 14)).toBe(32);
    const next = bumpMarkdownFontSizes(
      {
        bodyFont: '',
        codeFont: '',
        bodySize: 32,
        codeSize: 32,
        lineHeight: null,
        blockSpacing: null,
      },
      1,
      14,
      14,
    );
    expect(next.bodySize).toBe(32);
    expect(next.codeSize).toBe(32);
  });
});

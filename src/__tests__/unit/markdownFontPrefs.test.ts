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
    });
  });

  it('trims font families and clamps sizes', () => {
    const prefs = normalizeMarkdownFontPrefs({
      bodyFont: '  Segoe UI  ',
      codeFont: 'Menlo',
      bodySize: 99,
      codeSize: 3,
    });
    expect(prefs.bodyFont).toBe('Segoe UI');
    expect(prefs.codeFont).toBe('Menlo');
    expect(prefs.bodySize).toBe(32);
    expect(prefs.codeSize).toBe(10);
  });
});

describe('markdownFontToCssVars', () => {
  it('only emits overrides', () => {
    expect(markdownFontToCssVars({
      bodyFont: '',
      codeFont: 'JetBrains Mono',
      bodySize: null,
      codeSize: 13,
    })).toEqual({
      '--md-code-font': 'JetBrains Mono',
      '--md-code-size': '13px',
    });
  });
});

describe('bumpMarkdownFontSizes', () => {
  it('materializes null sizes from baselines then bumps both', () => {
    const next = bumpMarkdownFontSizes(
      { bodyFont: '', codeFont: '', bodySize: null, codeSize: null },
      1,
      14,
      13,
    );
    expect(next.bodySize).toBe(15);
    expect(next.codeSize).toBe(14);
  });

  it('clamps at bounds', () => {
    expect(clampMarkdownFontSize(100, 14)).toBe(32);
    const next = bumpMarkdownFontSizes(
      { bodyFont: '', codeFont: '', bodySize: 32, codeSize: 32 },
      1,
      14,
      14,
    );
    expect(next.bodySize).toBe(32);
    expect(next.codeSize).toBe(32);
  });
});

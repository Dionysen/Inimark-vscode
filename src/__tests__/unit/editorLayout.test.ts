import { describe, it, expect, beforeEach } from 'vitest';
import { applyEditorMaxWidth } from '../../webview/editorLayout';

describe('applyEditorMaxWidth', () => {
  let el: HTMLElement;

  beforeEach(() => {
    el = document.createElement('div');
  });

  it('centers and caps width when max > 0', () => {
    applyEditorMaxWidth(el, 800);
    expect(el.style.maxWidth).toBe('800px');
    expect(el.style.marginLeft).toBe('auto');
    expect(el.style.marginRight).toBe('auto');
  });

  it('clears constraints when max is 0', () => {
    applyEditorMaxWidth(el, 720);
    applyEditorMaxWidth(el, 0);
    expect(el.style.maxWidth).toBe('');
    expect(el.style.marginLeft).toBe('');
    expect(el.style.marginRight).toBe('');
  });
});

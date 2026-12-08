import {
  COLOR_KEY_LABELS,
  COLOR_KEY_TO_CSS_VAR,
  MARKDOWN_COLOR_KEYS,
  MARKDOWN_OPACITY_DEFAULT,
  MARKDOWN_RADIUS_KEYS,
  MARKDOWN_STYLE_DEFAULTS,
  RADIUS_KEY_LABELS,
  RADIUS_KEY_TO_CSS_VAR,
  THEME_COLOR_TOKENS,
  markdownStyleToCssVars,
  normalizeMarkdownStylePrefs,
  themeTokenToCssVar,
  type MarkdownColorKey,
  type MarkdownRadiusKey,
  type MarkdownStylePrefs,
} from '../shared/markdownStylePrefs';
import {
  FONT_CSS_VAR_NAMES,
  MARKDOWN_FONT_DEFAULTS,
  MARKDOWN_FONT_SIZE_MAX,
  MARKDOWN_FONT_SIZE_MIN,
  MARKDOWN_FONT_SIZE_STEP,
  bumpMarkdownFontSizes,
  markdownFontToCssVars,
  normalizeMarkdownFontPrefs,
  type MarkdownFontPrefs,
} from '../shared/markdownFontPrefs';

interface VsCodeApi {
  postMessage(message: unknown): void;
}

type StyleTab = 'style' | 'fonts';

function readTokenColor(token: string): string {
  const cssVar = themeTokenToCssVar(token);
  const value = getComputedStyle(document.documentElement).getPropertyValue(cssVar).trim();
  return value || 'transparent';
}

function readPx(el: Element | null, fallback: number): number {
  if (!el) return fallback;
  const px = parseFloat(getComputedStyle(el).fontSize);
  return Number.isFinite(px) && px > 0 ? Math.round(px) : fallback;
}

function readFontBaselines(): { body: number; code: number } {
  const prose = document.querySelector('.ProseMirror');
  const body = readPx(prose, 14);
  const codeEl =
    prose?.querySelector('pre code') ??
    prose?.querySelector('code') ??
    prose;
  const code = readPx(codeEl, Math.round(body * 0.9));
  return { body, code };
}

export class MarkdownStylePanel {
  private readonly panel: HTMLElement | null;
  private readonly body: HTMLElement | null;
  private readonly vscode: VsCodeApi;
  private prefs: MarkdownStylePrefs = normalizeMarkdownStylePrefs(MARKDOWN_STYLE_DEFAULTS);
  private fonts: MarkdownFontPrefs = normalizeMarkdownFontPrefs(MARKDOWN_FONT_DEFAULTS);
  private visible = false;
  private tab: StyleTab = 'style';

  constructor(vscode: VsCodeApi) {
    this.vscode = vscode;
    this.panel = document.getElementById('md-style-panel');
    this.body = this.panel?.querySelector('[data-md-style-body]') ?? null;

    this.panel?.querySelector('[data-md-style-close]')?.addEventListener('click', () => {
      this.setVisible(false);
    });
    this.panel?.querySelector('[data-md-style-reset]')?.addEventListener('click', () => {
      if (this.tab === 'fonts') {
        this.applyFonts(MARKDOWN_FONT_DEFAULTS);
        this.persistFonts();
      } else {
        this.applyPrefs({
          colors: { ...MARKDOWN_STYLE_DEFAULTS.colors },
          opacities: { ...MARKDOWN_STYLE_DEFAULTS.opacities },
          radii: { ...MARKDOWN_STYLE_DEFAULTS.radii },
        });
        this.persistStyle();
      }
      this.render();
    });

    this.panel?.querySelectorAll('[data-md-style-tab]').forEach((el) => {
      el.addEventListener('click', () => {
        const next = (el as HTMLElement).dataset.mdStyleTab;
        if (next === 'style' || next === 'fonts') this.setTab(next);
      });
    });

    this.render();
    requestAnimationFrame(() => {
      this.applyCssVars();
      this.applyFontCssVars();
    });
  }

  toggle(): void {
    this.setVisible(!this.visible);
  }

  setVisible(visible: boolean): void {
    this.visible = visible;
    if (!this.panel) return;
    this.panel.hidden = !visible;
    this.panel.setAttribute('aria-hidden', visible ? 'false' : 'true');
    if (visible) this.render();
  }

  applyPrefs(input: unknown): void {
    this.prefs = normalizeMarkdownStylePrefs(input);
    this.applyCssVars();
    if (this.visible && this.tab === 'style') this.render();
  }

  applyFonts(input: unknown): void {
    this.fonts = normalizeMarkdownFontPrefs(input);
    this.applyFontCssVars();
    if (this.visible && this.tab === 'fonts') this.render();
  }

  /** Ctrl+wheel: bump body + code size together and persist. */
  bumpFontSizes(deltaSteps: number): void {
    if (!deltaSteps) return;
    const delta = deltaSteps * MARKDOWN_FONT_SIZE_STEP;
    const baseline = readFontBaselines();
    this.fonts = bumpMarkdownFontSizes(this.fonts, delta, baseline.body, baseline.code);
    this.applyFontCssVars();
    this.persistFonts();
    if (this.visible && this.tab === 'fonts') this.render();
  }

  private setTab(tab: StyleTab): void {
    this.tab = tab;
    this.panel?.querySelectorAll('[data-md-style-tab]').forEach((el) => {
      const selected = (el as HTMLElement).dataset.mdStyleTab === tab;
      el.setAttribute('aria-selected', selected ? 'true' : 'false');
    });
    this.render();
  }

  private applyCssVars(): void {
    const target = document.querySelector('.ProseMirror') as HTMLElement | null;
    if (!target) return;

    for (const key of MARKDOWN_COLOR_KEYS) {
      target.style.removeProperty(COLOR_KEY_TO_CSS_VAR[key]);
    }
    for (const key of MARKDOWN_RADIUS_KEYS) {
      target.style.removeProperty(RADIUS_KEY_TO_CSS_VAR[key]);
    }

    const vars = markdownStyleToCssVars(this.prefs);
    for (const [name, value] of Object.entries(vars)) {
      target.style.setProperty(name, value);
    }
  }

  private applyFontCssVars(): void {
    const target = document.querySelector('.ProseMirror') as HTMLElement | null;
    if (!target) return;

    for (const name of FONT_CSS_VAR_NAMES) {
      target.style.removeProperty(name);
    }

    const vars = markdownFontToCssVars(this.fonts);
    for (const [name, value] of Object.entries(vars)) {
      target.style.setProperty(name, value);
    }
  }

  private persistStyle(): void {
    this.vscode.postMessage({
      type: 'markdownStyleUpdate',
      colors: this.prefs.colors,
      opacities: this.prefs.opacities,
      radii: this.prefs.radii,
    });
  }

  private persistFonts(): void {
    this.vscode.postMessage({
      type: 'markdownFontsUpdate',
      bodyFont: this.fonts.bodyFont,
      codeFont: this.fonts.codeFont,
      bodySize: this.fonts.bodySize,
      codeSize: this.fonts.codeSize,
      lineHeight: this.fonts.lineHeight,
      blockSpacing: this.fonts.blockSpacing,
    });
  }

  private setColor(key: MarkdownColorKey, token: string): void {
    const nextColors = { ...this.prefs.colors };
    const nextOpacities = { ...this.prefs.opacities };
    if (!token) {
      const fallback = MARKDOWN_STYLE_DEFAULTS.colors[key];
      if (fallback) {
        nextColors[key] = fallback;
        const defaultOpacity = MARKDOWN_STYLE_DEFAULTS.opacities[key];
        if (typeof defaultOpacity === 'number') nextOpacities[key] = defaultOpacity;
        else delete nextOpacities[key];
      } else {
        delete nextColors[key];
        delete nextOpacities[key];
      }
    } else {
      nextColors[key] = token;
    }
    this.prefs = normalizeMarkdownStylePrefs({
      colors: nextColors,
      opacities: nextOpacities,
      radii: this.prefs.radii,
    });
    this.applyCssVars();
    this.persistStyle();
    if (this.visible) this.render();
  }

  private setOpacity(key: MarkdownColorKey, opacity: number): void {
    if (!this.prefs.colors[key]) return;
    this.prefs = normalizeMarkdownStylePrefs({
      colors: this.prefs.colors,
      opacities: { ...this.prefs.opacities, [key]: opacity },
      radii: this.prefs.radii,
    });
    this.applyCssVars();
    this.persistStyle();
  }

  private setRadius(key: MarkdownRadiusKey, value: number): void {
    this.prefs = normalizeMarkdownStylePrefs({
      colors: this.prefs.colors,
      opacities: this.prefs.opacities,
      radii: { ...this.prefs.radii, [key]: value },
    });
    this.applyCssVars();
    this.persistStyle();
  }

  private patchFonts(patch: Partial<MarkdownFontPrefs>): void {
    this.fonts = normalizeMarkdownFontPrefs({ ...this.fonts, ...patch });
    this.applyFontCssVars();
    this.persistFonts();
    if (this.visible) this.render();
  }

  private render(): void {
    if (!this.body) return;
    this.body.replaceChildren();

    if (this.tab === 'fonts') {
      this.renderFontsTab();
      return;
    }

    const colorsTitle = document.createElement('div');
    colorsTitle.className = 'md-style-section';
    colorsTitle.textContent = 'Colors (theme tokens)';
    this.body.appendChild(colorsTitle);

    for (const key of MARKDOWN_COLOR_KEYS) {
      this.body.appendChild(this.buildColorRow(key));
    }

    const radiiTitle = document.createElement('div');
    radiiTitle.className = 'md-style-section';
    radiiTitle.textContent = 'Corner radius (px)';
    this.body.appendChild(radiiTitle);

    for (const key of MARKDOWN_RADIUS_KEYS) {
      this.body.appendChild(this.buildRadiusRow(key));
    }
  }

  private renderFontsTab(): void {
    if (!this.body) return;

    const hint = document.createElement('div');
    hint.className = 'md-style-hint';
    hint.textContent =
      'Empty = original look (body: workbench font/size + line-height 1.6; body-block spacing 0.75em; code: editor.fontFamily + relative sizes). Block spacing does not change headings or table cell text. Ctrl+scroll changes both sizes only.';
    this.body.appendChild(hint);

    this.body.appendChild(
      this.buildFontTextRow(
        'Body font',
        this.fonts.bodyFont,
        'vscode-font-family',
        (v) => this.patchFonts({ bodyFont: v }),
      ),
    );
    this.body.appendChild(
      this.buildFontTextRow(
        'Code font',
        this.fonts.codeFont,
        'editor.fontFamily',
        (v) => this.patchFonts({ codeFont: v }),
      ),
    );
    this.body.appendChild(
      this.buildFontSizeRow('Body size (px)', this.fonts.bodySize, (v) =>
        this.patchFonts({ bodySize: v }),
      ),
    );
    this.body.appendChild(
      this.buildFontSizeRow('Code size (px)', this.fonts.codeSize, (v) =>
        this.patchFonts({ codeSize: v }),
      ),
    );
    this.body.appendChild(
      this.buildNullableNumberRow(
        'Line height',
        this.fonts.lineHeight,
        { min: 1, max: 3, step: 0.05, placeholder: '1.6' },
        (v) => this.patchFonts({ lineHeight: v }),
      ),
    );
    this.body.appendChild(
      this.buildNullableNumberRow(
        'Body block spacing (em)',
        this.fonts.blockSpacing,
        { min: 0, max: 3, step: 0.05, placeholder: '0.75' },
        (v) => this.patchFonts({ blockSpacing: v }),
      ),
    );

    const resetFonts = document.createElement('button');
    resetFonts.type = 'button';
    resetFonts.className = 'md-style-follow';
    resetFonts.textContent = 'Use original fonts';
    resetFonts.addEventListener('click', () => {
      this.applyFonts(MARKDOWN_FONT_DEFAULTS);
      this.persistFonts();
      this.render();
    });
    this.body.appendChild(resetFonts);
  }

  private buildFontTextRow(
    labelText: string,
    value: string,
    placeholder: string,
    onChange: (value: string) => void,
  ): HTMLElement {
    const row = document.createElement('div');
    row.className = 'md-style-row';

    const label = document.createElement('label');
    label.className = 'md-style-label';
    label.textContent = labelText;

    const input = document.createElement('input');
    input.className = 'md-style-text';
    input.type = 'text';
    input.placeholder = placeholder;
    input.value = value;
    input.spellcheck = false;
    input.addEventListener('change', () => onChange(input.value.trim()));

    row.append(label, input);
    return row;
  }

  private buildFontSizeRow(
    labelText: string,
    value: number | null,
    onChange: (value: number | null) => void,
  ): HTMLElement {
    return this.buildNullableNumberRow(
      labelText,
      value,
      {
        min: MARKDOWN_FONT_SIZE_MIN,
        max: MARKDOWN_FONT_SIZE_MAX,
        step: MARKDOWN_FONT_SIZE_STEP,
        placeholder: 'default',
      },
      onChange,
    );
  }

  private buildNullableNumberRow(
    labelText: string,
    value: number | null,
    opts: { min: number; max: number; step: number; placeholder: string },
    onChange: (value: number | null) => void,
  ): HTMLElement {
    const row = document.createElement('div');
    row.className = 'md-style-row';

    const label = document.createElement('label');
    label.className = 'md-style-label';
    label.textContent = labelText;

    const input = document.createElement('input');
    input.className = 'md-style-number';
    input.type = 'number';
    input.min = String(opts.min);
    input.max = String(opts.max);
    input.step = String(opts.step);
    input.placeholder = opts.placeholder;
    if (value !== null) input.value = String(value);
    input.addEventListener('change', () => {
      if (input.value.trim() === '') onChange(null);
      else onChange(Number(input.value));
    });

    row.append(label, input);
    return row;
  }

  private buildColorRow(key: MarkdownColorKey): HTMLElement {
    const row = document.createElement('div');
    row.className = 'md-style-row';

    const label = document.createElement('label');
    label.className = 'md-style-label';
    label.textContent = COLOR_KEY_LABELS[key];

    const controls = document.createElement('div');
    controls.className = 'md-style-color-controls';

    const select = document.createElement('select');
    select.className = 'md-style-select';

    const defaultOpt = document.createElement('option');
    defaultOpt.value = '';
    defaultOpt.textContent = 'Default';
    select.appendChild(defaultOpt);

    const current = this.prefs.colors[key] ?? '';
    for (const token of THEME_COLOR_TOKENS) {
      const opt = document.createElement('option');
      opt.value = token;
      const swatch = readTokenColor(token);
      opt.textContent = `■ ${token}`;
      opt.style.color = swatch === 'transparent' ? 'inherit' : swatch;
      if (token === current) opt.selected = true;
      select.appendChild(opt);
    }
    if (!current) defaultOpt.selected = true;

    select.addEventListener('change', () => {
      this.setColor(key, select.value);
    });

    const opacityWrap = document.createElement('label');
    opacityWrap.className = 'md-style-opacity';
    opacityWrap.title = 'Opacity';

    const opacityInput = document.createElement('input');
    opacityInput.className = 'md-style-opacity-input';
    opacityInput.type = 'number';
    opacityInput.min = '0';
    opacityInput.max = '100';
    opacityInput.step = '1';
    opacityInput.value = String(this.prefs.opacities[key] ?? MARKDOWN_OPACITY_DEFAULT);
    opacityInput.disabled = !current;
    opacityInput.setAttribute('aria-label', `${COLOR_KEY_LABELS[key]} opacity`);
    opacityInput.addEventListener('change', () => {
      this.setOpacity(key, Number(opacityInput.value));
    });

    const opacitySuffix = document.createElement('span');
    opacitySuffix.textContent = '%';

    opacityWrap.append(opacityInput, opacitySuffix);
    controls.append(select, opacityWrap);
    row.append(label, controls);
    return row;
  }

  private buildRadiusRow(key: MarkdownRadiusKey): HTMLElement {
    const row = document.createElement('div');
    row.className = 'md-style-row';

    const label = document.createElement('label');
    label.className = 'md-style-label';
    label.textContent = RADIUS_KEY_LABELS[key];

    const input = document.createElement('input');
    input.className = 'md-style-number';
    input.type = 'number';
    input.min = '0';
    input.max = '24';
    input.step = '1';
    input.value = String(this.prefs.radii[key] ?? MARKDOWN_STYLE_DEFAULTS.radii[key] ?? 0);
    input.addEventListener('change', () => {
      this.setRadius(key, Number(input.value));
    });

    row.append(label, input);
    return row;
  }
}

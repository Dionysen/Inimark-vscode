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

interface VsCodeApi {
  postMessage(message: unknown): void;
}

function readTokenColor(token: string): string {
  const cssVar = themeTokenToCssVar(token);
  const value = getComputedStyle(document.documentElement).getPropertyValue(cssVar).trim();
  return value || 'transparent';
}

export class MarkdownStylePanel {
  private readonly panel: HTMLElement | null;
  private readonly body: HTMLElement | null;
  private readonly vscode: VsCodeApi;
  private prefs: MarkdownStylePrefs = normalizeMarkdownStylePrefs(MARKDOWN_STYLE_DEFAULTS);
  private visible = false;

  constructor(vscode: VsCodeApi) {
    this.vscode = vscode;
    this.panel = document.getElementById('md-style-panel');
    this.body = this.panel?.querySelector('[data-md-style-body]') ?? null;

    this.panel?.querySelector('[data-md-style-close]')?.addEventListener('click', () => {
      this.setVisible(false);
    });
    this.panel?.querySelector('[data-md-style-reset]')?.addEventListener('click', () => {
      this.applyPrefs({
        colors: { ...MARKDOWN_STYLE_DEFAULTS.colors },
        opacities: { ...MARKDOWN_STYLE_DEFAULTS.opacities },
        radii: { ...MARKDOWN_STYLE_DEFAULTS.radii },
      });
      this.persist();
      this.render();
    });

    this.render();
    requestAnimationFrame(() => this.applyCssVars());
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
    if (this.visible) this.render();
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

  private persist(): void {
    this.vscode.postMessage({
      type: 'markdownStyleUpdate',
      colors: this.prefs.colors,
      opacities: this.prefs.opacities,
      radii: this.prefs.radii,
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
    this.persist();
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
    this.persist();
  }

  private setRadius(key: MarkdownRadiusKey, value: number): void {
    this.prefs = normalizeMarkdownStylePrefs({
      colors: this.prefs.colors,
      opacities: this.prefs.opacities,
      radii: { ...this.prefs.radii, [key]: value },
    });
    this.applyCssVars();
    this.persist();
  }

  private render(): void {
    if (!this.body) return;
    this.body.replaceChildren();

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

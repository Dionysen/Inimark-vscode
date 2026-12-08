---
id: webview-ui
type: module-design
status: draft
title: Webview editor UI
parent: goal-inimark
---

## Responsibility

Owns the TipTap editor surface and in-webview chrome that is local to the open document: context menus, table toolbar, search, comment/LLM overlays, the **document outline** sidebar, and the **Markdown style** panel.

Markdown chrome uses local `--md-*` CSS variables mapped to `--vscode-*` tokens so spacing/radius/colors can change without hard-coding theme colors.

## Boundary

- **Allowed**: read the live ProseMirror document; post messages to the extension host for persistence and commands; style against VS Code CSS variables.
- **Forbidden**: parsing the on-disk Markdown file on the extension host just to drive the outline (the outline must track the WYSIWYG doc); mounting the outline in VS Code’s Secondary Side Bar.

## Decisions

### Document outline is a bordered right column in the webview

The outline sits in a flex row beside `#editor-scroll` (not a `WebviewView`, not an overlay). It keeps a floating look — inset margin, border, radius, shadow — but **occupies horizontal space** so body text is never covered. It lists every H1–H6 from the TipTap doc, updates on editor `update`, shows `No headings` when empty, and on click selects the heading text then `scrollIntoView`.

**Why:** the outline only serves the active WYSIWYG document; walking ProseMirror keeps it in lockstep with what the user sees. Occupying width keeps reading uninterrupted while the chrome still reads as a panel, not a flush sidebar.

### Outline open state and width are global silent prefs

Visibility, width, **show heading levels**, and **expand-to level** are stored in `context.globalState` (`inimark.outlineVisible` / `inimark.outlineWidth` / `inimark.outlineShowLevels` / `inimark.outlineExpandToLevel`), seeded on `init`, and updated via `outlineStateUpdate`. They are not Settings entries. Per-item collapse is session-only.

**Why:** these are toolbar momentary preferences shared across Markdown files; a Settings key would add noise without matching how users toggle them.

### Outline header actions

The Outline title row includes: toggle H1–H6 badges, expand/collapse all, and an “expand to Hn” menu. The list is a heading tree (fold hides descendants).

### Toggle entry points

`inimark.toggleOutline` appears in `editor/title` and is bound to `Ctrl/Cmd+Shift+O` only when `activeCustomEditorId == 'inimark.markdownEditor'` (overrides Go to Symbol inside Inimark).

### Markdown style panel maps theme tokens, not hex

`inimark.toggleMarkdownStylePanel` opens an in-webview panel. Users assign curated VS Code theme token names (e.g. `editor.foreground`) to Markdown slots — inline code, code block, link, shared heading color, blockquote, YAML front matter — plus per-color opacity (0–100%) and numeric corner radii. Opacity uses `color-mix` on the chosen token so theme switches stay correct; it applies only when a token is selected. Built-in defaults seed a curated token + opacity + radius look (code/quote chrome); Reset restores that. Prefs live in `globalState` (`inimark.markdownStyle`) and are applied as `--md-*` overrides. Storing tokens (not hex) keeps colors correct when the workbench theme changes.

### YAML front matter is a dedicated editable block

Opening `---` … `---` is lifted into a `yamlFrontMatter` TipTap text block (fences hidden in WYSIWYG) so authors can edit YAML in place and the style panel can style it; serialization writes the fence back. At most one block, always forced to document start. Create via `inimark.insertYamlFrontMatter`, slash menu **Metadata**, or typing `---` in the first block.

### Callouts match Inimark web

`> [!TYPE]` folds into blockquote `alert` / `alertSource` attrs (marker hidden in WYSIWYG) and renders with the same `.md-alert*` Material admonition chrome as the desktop/web editor. Kinds: note / tip / important / warning / danger; `CAUTION` and `WARN` normalize to warning. Serialization writes `> [!TYPE]` back.

### Webview must not steal `Ctrl/Cmd+K`

VS Code uses `Ctrl/Cmd+K` as a keychord prefix (e.g. Color Theme is `Ctrl+K Ctrl+T`). The link dialog is opened from the context menu, not via `Mod-k`, so workbench chords still reach the host.

### Fonts tab defaults to the pre-feature look

The Markdown style panel has **Style** and **Fonts** tabs. Fonts stores body/code `font-family`, px sizes, unitless **line height**, and top-level **block spacing** (em) in `globalState` (`inimark.markdownFonts`). Empty/null keeps the original stylesheet: body uses workbench `--vscode-font-family` / `--vscode-font-size` with line-height `1.6` and sibling block spacing `0.75em`; code uses `--vscode-editor-font-family` with relative sizes (inline `0.9em`, block `0.875em`). `Ctrl/Cmd+wheel` materializes sizes then bumps both by 1px (clamped) and persists — it does not change line height or block spacing. Block spacing sets `margin-top` only for **non-heading, non-table** top-level siblings (paragraphs, lists, code, callouts, …) via `.ProseMirror.ProseMirror > * + *:not(h1)…:not(table):not(.tableWrapper)`. Headings keep fixed margins; tables/`.tableWrapper` keep a fixed `0.75em` outer margin; paragraphs use `margin: 0` so table-cell (and other nested) copy is not controlled by Block spacing.

### Canonical Markdown on disk (default on)

`inimark.canonicalMarkdown` (default `true`) makes every disk write use the TipTap serialization (fixed markers such as `-` lists, ATX headings, fenced code, `> [!TYPE]` callouts, YAML fences) and **skips** preserve-original three-way merge so the same document content yields a stable source form. Disable the setting to restore merge-based preservation of unedited source formatting. First write may reformat an existing file.

## Known limitations

- Outline entries are not filterable/searchable.
- Width / outline / markdown-style / font prefs are not synced through Settings Sync as named settings (globalState only).
- YAML front matter is free text (no schema validation) and has no always-on empty-state chip.
- Syntax-highlight token colors and callout per-type colors are not user-mappable in the style panel (callouts use fixed Material tones like web).
- Canonical mode drops source constructs TipTap does not round-trip (raw HTML blocks, some comment/ref forms, idiosyncratic whitespace).

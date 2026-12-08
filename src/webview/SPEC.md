---
id: webview-ui
type: module-design
status: draft
title: Webview editor UI
parent: goal-inimark
---

## Responsibility

Owns the TipTap editor surface and in-webview chrome that is local to the open document: context menus, table toolbar, search, comment/LLM overlays, and the **document outline** sidebar.

Markdown chrome (inline code / fenced blocks) uses local `--md-*` CSS variables mapped to `--vscode-*` tokens so spacing/radius can change without hard-coding theme colors.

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

## Known limitations

- Outline entries are not filterable/searchable.
- Width / outline prefs are not synced through Settings Sync as named settings (globalState only).

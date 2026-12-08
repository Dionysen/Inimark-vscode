---
id: webview-ui
type: module-design
status: draft
title: Webview editor UI
parent: goal-inimark
---

## Responsibility

Owns the TipTap editor surface and in-webview chrome that is local to the open document: context menus, table toolbar, search, comment/LLM overlays, and the **document outline** sidebar.

## Boundary

- **Allowed**: read the live ProseMirror document; post messages to the extension host for persistence and commands; style against VS Code CSS variables.
- **Forbidden**: parsing the on-disk Markdown file on the extension host just to drive the outline (the outline must track the WYSIWYG doc); mounting the outline in VS Code’s Secondary Side Bar.

## Decisions

### Document outline is a floating webview panel

The outline is a **fixed, bordered floating panel** over the editor (top/right/bottom inset), not a docked column and not a `WebviewView`. It does not shrink the editor layout. It lists every H1–H6 from the TipTap doc, updates on editor `update`, shows `No headings` when empty, and on click selects the heading text then `scrollIntoView`.

**Why:** the outline only serves the active WYSIWYG document; walking ProseMirror keeps it in lockstep with what the user sees. Floating avoids fighting the workbench title/breadcrumb chrome and keeps reading width stable.

### Outline open state and width are global silent prefs

Visibility and width are stored in `context.globalState` (`inimark.outlineVisible` / `inimark.outlineWidth`), seeded on `init`, and updated via `outlineStateUpdate`. They are not Settings entries.

**Why:** this is a toolbar momentary preference shared across Markdown files; a Settings key would add noise without matching how users toggle it.

### Toggle entry points

`inimark.toggleOutline` appears in `editor/title` and is bound to `Ctrl/Cmd+Shift+O` only when `activeCustomEditorId == 'inimark.markdownEditor'` (overrides Go to Symbol inside Inimark).

## Known limitations

- Outline entries are not collapsible/filterable.
- Width is draggable but not synced through Settings Sync as a named setting (globalState only).

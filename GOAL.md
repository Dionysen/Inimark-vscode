---
id: goal-inimark
type: goal-and-requirements
status: draft
title: Inimark product goal
---

## Goal

Inimark replaces VS Code’s default Markdown experience with a live WYSIWYG editor so authors can read and write structured Markdown without leaving the visual surface.

## Audience

Developers and writers editing `.md` files inside VS Code / Cursor who want Typora-like editing without a separate app.

## Capabilities

- Live WYSIWYG editing of Markdown via a custom editor webview.
- Toggle between visual and raw Markdown.
- GFM tables, task lists, code fences, theme-aware chrome, Inimark-web-aligned callouts (`[!NOTE]`/`[!TIP]`/… with folded markers), and in-place editable YAML front matter (metadata) at the document start.
- In-editor **document outline**: a bordered right panel (floating look, occupies width) listing H1–H6, opened from the editor title bar / `Ctrl/Cmd+Shift+O`, jumping to and selecting the chosen heading.
- In-editor **Markdown style** panel: pick colors from the current VS Code theme token list for common Markdown chrome (code, quote, links, headings, front matter) and adjust corner radii; preferences are global and theme-adaptive (token names, not hex).

## Non-goals

- Replacing VS Code’s native Outline / Secondary Side Bar views.
- Syncing Inimark’s outline with the built-in Outline tree.

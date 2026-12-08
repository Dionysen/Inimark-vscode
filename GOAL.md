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
- In-editor **Markdown style** panel (Style + Fonts tabs): theme-token colors and radii; fonts/spacing default to the original look (workbench body font/size, line-height 1.6, body-block spacing 0.75em with fixed heading margins, editor code font + relative sizes) and can be overridden; `Ctrl/Cmd+wheel` bumps both sizes only. Prefs are global and theme-adaptive.
- **Canonical Markdown writes** (default on via `inimark.canonicalMarkdown`): disk content follows a stable TipTap serialization for consistent source format; can be disabled to preserve unedited original formatting where possible.

## Non-goals

- Replacing VS Code’s native Outline / Secondary Side Bar views.
- Syncing Inimark’s outline with the built-in Outline tree.

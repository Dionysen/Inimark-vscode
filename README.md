# Inimark

[![VS Code](https://img.shields.io/visual-studio-marketplace/v/Dionysen.inimark-vscode?label=VS%20Code&color=blue)](https://marketplace.visualstudio.com/items?itemName=Dionysen.inimark-vscode)
[![Cursor](https://img.shields.io/open-vsx/v/Dionysen/inimark-vscode?label=Cursor&color=purple)](https://open-vsx.org/extension/Dionysen/inimark-vscode)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://github.com/Dionysen/Inimark-vscode/blob/main/LICENSE)

A VS Code extension that replaces the default markdown preview with a live **WYSIWYG** editor. Edit markdown files visually — headings, links, tables, task lists, and code blocks render inline as you type.

Built with [TipTap](https://tiptap.dev) and the VS Code `CustomTextEditorProvider` API.

## Install

Install from the [VS Code Marketplace](https://marketplace.visualstudio.com/items?itemName=Dionysen.inimark-vscode), or search for **Inimark** in the Extensions sidebar (`Cmd+Shift+X`).

When you open a `.md` file for the first time, click the **"Toggle raw markdown"** button in the top-right editor toolbar (or press `Shift+Cmd+M` / `Ctrl+Shift+M`) to switch to the visual preview mode.

## Features

- **WYSIWYG editing** — rich-text editing for `.md` files, no split pane needed
- **Document outline** — title-bar button or `Ctrl/Cmd+Shift+O` opens a bordered right outline of H1–H6 (occupies width); header actions toggle level badges, expand/collapse, and expand-to depth; click to jump and select
- **Markdown style** — title-bar button opens a Style | Fonts panel: theme-token colors/radii, plus body/code fonts, sizes, line height, and body-block spacing (empty = original look: workbench body font/size, 1.6 line-height, 0.75em body-block spacing, fixed heading margins, editor code font + relative sizes); `Ctrl/Cmd+wheel` changes both sizes; prefs are global
- **GFM support** — tables, task lists, strikethrough, and fenced code blocks with syntax highlighting
- **Code block language** — when a code block is focused, a bottom-right language field with autocomplete sets the fence language (`js`, `ts`, `python`, …)
- **Full theme integration** — adapts to light, dark, and high-contrast VS Code themes
- **Native undo/redo** — keystrokes batch into groups with VS Code / Word timing (500 ms pause breaks a group); edits land in the document immediately so `files.autoSave` fires with no extra delay
- **Toggle view** — switch between visual and raw markdown with `Shift+Cmd+M`
- **Link insertion** — link overlay from the context menu (not `Ctrl/Cmd+K`, so VS Code keychords like Color Theme still work)
- **Table shortcuts** — Typora-compatible keys: `Ctrl+Enter` inserts a row below, `Ctrl+Shift+Enter` above, `Ctrl+Backspace` removes a row, `Ctrl+Alt+Enter` / `Ctrl+Alt+Backspace` handle columns
- **Table toolbar** — a grip at the table's top-left corner (shown while editing or hovering a table) opens a panel with row/column insert and delete, merge or split, header toggle, exact row/column counts and delete table; new cells receive the caret
- **Rich context menu** — right-click inside the editor for an icon toolbar plus Heading / Insert / Callout / Copy-as submenus (`Ctrl+C` formatted, `Ctrl+Shift+C` raw Markdown)
- **GFM alert callouts** — `[!NOTE]`, `[!TIP]`, `[!IMPORTANT]`, `[!WARNING]`, and `[!DANGER]` (CAUTION maps to warning), with Inimark-web Material icons
- **PR review comments** — view, reply, and create GitHub PR comments inline with batch draft submission (requires [`gh` CLI](https://cli.github.com))
- **LLM Assist mode** — annotate blocks or text selections with structured comments, then copy a machine-readable payload (file path, quoted source lines, and feedback) for pasting into an LLM chat
- **Real-time sync** — edits from other extensions or external tools appear instantly
- **Canonical Markdown** — by default (`inimark.canonicalMarkdown`) writes a consistent TipTap Markdown form to disk; turn off to prefer preserving unedited original formatting

## How it Works

The extension replaces VS Code's default text view for `.md` files. No split pane, no manual toggle — rendered content is the default. Raw markdown is one shortcut away when you need it.

Under the hood, the extension runs in two contexts connected via `postMessage`: the extension host manages document sync with VS Code's workspace API, while the webview runs a TipTap editor that dispatches edits synchronously and forwards explicit save commands back.

For more details, see:
- [Why Inimark?](https://github.com/Dionysen/Inimark-vscode/blob/main/docs/motivation.md) — the problem with VS Code's built-in preview and how this solves it
- [Features](https://github.com/Dionysen/Inimark-vscode/blob/main/docs/features.md) — quick feature overview
- [Detailed feature guide](https://github.com/Dionysen/Inimark-vscode/blob/main/docs/features-detailed.md) — in-depth behaviour, shortcuts, edge cases, and design rationale
- [Known issues](https://github.com/Dionysen/Inimark-vscode/blob/main/docs/known-issues.md) — current limitations and workarounds

## Licence

[MIT](https://github.com/Dionysen/Inimark-vscode/blob/main/LICENSE)

This repository is based on [live-markdown-previewer-extension](https://github.com/1abhishekpandey/live-markdown-previewer-extension) by Abhishek Pandey. The original work is licensed under the MIT License; the copyright notice and permission notice are retained in [`LICENSE`](./LICENSE).

---

**Made with ❤️ by Vibe Coding!**

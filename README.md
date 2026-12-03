# Inimark

VS Code 插件：用 vendored 的 [typora-web](https://github.com/Yuyz0112/typora-web) 做 Markdown 所见即所得编辑。

## 结构

```
src/                  VS Code extension（CustomTextEditor）
webview/              webview 入口，挂载 createEditor()
vendor/typora-web/    typora-web 完整源码（可直接改、修 bug）
media/                构建产物（JS / CSS）
samples/              调试用 Markdown
```

编辑器内核在 `vendor/typora-web`。改完源码后跑 `npm run build`（或 watch）即可进 Extension Development Host 验证。

## 安装（GitHub Release）

推送形如 `v0.1.0` 的 tag 后，CI 会自动打包并发布 `.vsix`。

```bash
# 下载最新 Release 里的 vsix（文件名含版本号）
gh release download -R Dionysen/Inimark-vscode -p "*.vsix" --clobber

# VS Code / Cursor
code --install-extension ./inimark-*.vsix
# 或: cursor --install-extension ./inimark-*.vsix
```

也可在 [Releases](https://github.com/Dionysen/Inimark-vscode/releases) 页面手动下载后，扩展视图选 **Install from VSIX…**。

## 开发

```bash
npm install
npm run build
```

## 发版

```bash
git tag v0.1.0
git push origin v0.1.0
```

GitHub Actions 会 `npm run build` → `vsce package` → 创建带 `.vsix` 的 Release。


在 VS Code / Cursor 里打开本仓库，按 `F5` 启动 **Run Extension**。新窗口会打开 `samples/`，双击 `welcome.md` 应直接进入 WYSIWYG。

- 另开文本编辑：命令面板 → `Reopen Editor With...` → Text Editor
- 切回所见即所得：`Inimark: Open Markdown with WYSIWYG Editor`
- 源码模式：`Ctrl+/`（Mac：`⌘/`）在 Inimark 与 VS Code **原生文本编辑器**之间切换（不再使用内嵌 textarea）
- 主题：webview 内右键 → **Inimark Themes**（与 `g:\Inimark` 内置主题一致），或命令 `Inimark: Select Theme` / 设置 `inimark.theme`
- 大纲：右键 → **Inimark: Toggle Outline**，右侧边栏可拖拽调宽、可关闭；点击标题跳转
- 代码块：等宽字体跟 VS Code `editor.fontFamily`；语法高亮用 Shiki 的 Dark+/Light+（与编辑器同系 TextMate，VS Code 未开放实时 tokenizer API）

## 同步模型

- 磁盘格式始终是 Markdown 文本（`TextDocument`）
- webview 内 `onChange` → `WorkspaceEdit` 写回文档
- 外部改动（另一编辑器 / disk）→ `setMarkdown`

## License

MIT。`vendor/typora-web` 遵循其上游 MIT 许可。

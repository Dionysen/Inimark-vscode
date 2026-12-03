import * as esbuild from "esbuild";
import { copyFile, mkdir } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const watch = process.argv.includes("--watch");
const minify = !watch;
const root = join(dirname(fileURLToPath(import.meta.url)), "..");

await mkdir(join(root, "dist"), { recursive: true });
await mkdir(join(root, "media"), { recursive: true });

async function copyStaticCss() {
  // Structural editor chrome only; aesthetic themes are bundled into editor.css.
  await copyFile(
    join(root, "vendor", "typora-web", "src", "styles", "widgets.css"),
    join(root, "media", "widgets.css"),
  );
}

const shared = {
  bundle: true,
  sourcemap: true,
  minify,
  logLevel: "info",
  absWorkingDir: root,
};

// Main activate path — keep this small. Shiki lives in highlighter.js.
const extensionBuild = {
  ...shared,
  entryPoints: ["src/extension.ts"],
  outfile: "dist/extension.js",
  platform: "node",
  format: "cjs",
  external: ["vscode", "./highlighter.js"],
  target: ["node18"],
};

// Loaded on first code-block highlight request only.
const highlighterBuild = {
  ...shared,
  entryPoints: ["src/highlighter.ts"],
  outfile: "dist/highlighter.js",
  platform: "node",
  format: "cjs",
  external: ["vscode"],
  target: ["node18"],
};

const webviewBuild = {
  ...shared,
  entryPoints: ["webview/main.ts"],
  outfile: "media/editor.js",
  platform: "browser",
  format: "iife",
  target: ["es2022"],
  loader: {
    ".ts": "ts",
    ".css": "css",
  },
  mainFields: ["browser", "module", "main"],
  conditions: ["import", "module", "browser", "default"],
  // Full emoji table is ~50KB and rarely needed at open; light set is enough.
  alias: {
    "markdown-it-emoji/lib/data/full.mjs":
      "markdown-it-emoji/lib/data/light.mjs",
  },
};

async function buildOnce() {
  await copyStaticCss();
  await Promise.all([
    esbuild.build(extensionBuild),
    esbuild.build(highlighterBuild),
    esbuild.build(webviewBuild),
  ]);
  console.log("[build] done");
}

if (watch) {
  await copyStaticCss();
  const extCtx = await esbuild.context(extensionBuild);
  const hlCtx = await esbuild.context(highlighterBuild);
  const webCtx = await esbuild.context(webviewBuild);
  await Promise.all([extCtx.watch(), hlCtx.watch(), webCtx.watch()]);
  console.log("[watch] extension + highlighter + webview");
} else {
  await buildOnce();
}

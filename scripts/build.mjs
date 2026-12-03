import * as esbuild from "esbuild";
import { copyFile, mkdir } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const watch = process.argv.includes("--watch");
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
  logLevel: "info",
  absWorkingDir: root,
};

const extensionBuild = {
  ...shared,
  entryPoints: ["src/extension.ts"],
  outfile: "dist/extension.js",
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
};

async function buildOnce() {
  await copyStaticCss();
  await Promise.all([
    esbuild.build(extensionBuild),
    esbuild.build(webviewBuild),
  ]);
  console.log("[build] done");
}

if (watch) {
  await copyStaticCss();
  const extCtx = await esbuild.context(extensionBuild);
  const webCtx = await esbuild.context(webviewBuild);
  await Promise.all([extCtx.watch(), webCtx.watch()]);
  console.log("[watch] extension + webview");
} else {
  await buildOnce();
}

import * as esbuild from "esbuild";
import { copyFile, mkdir, readdir, rm } from "node:fs/promises";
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
  external: ["vscode", "./highlighter.mjs"],
  target: ["node18"],
};

// Loaded on first code-block highlight. ESM + splitting so each grammar
// is its own chunk; the core file stays small enough to import quickly.
// .mjs because the extension package is CommonJS (dist/extension.js).
const highlighterBuild = {
  ...shared,
  entryPoints: ["src/highlighter.ts"],
  outdir: "dist",
  entryNames: "[name]",
  chunkNames: "hl-[hash]",
  platform: "node",
  format: "esm",
  splitting: true,
  outExtension: { ".js": ".mjs" },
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

async function cleanStaleHighlighter() {
  // Previous builds emitted a single CJS highlighter.js. Drop it, and drop
  // grammar chunks so a removed language does not linger in the vsix.
  await rm(join(root, "dist", "highlighter.js"), { force: true });
  await rm(join(root, "dist", "highlighter.js.map"), { force: true });
  let names = [];
  try {
    names = await readdir(join(root, "dist"));
  } catch {
    return;
  }
  await Promise.all(
    names
      .filter((name) => name.startsWith("hl-") && name.endsWith(".mjs"))
      .map((name) => rm(join(root, "dist", name), { force: true })),
  );
}

function applyBuildMarker() {
  const marker = new Date().toISOString();
  const define = { __INIMARK_BUILD_MARKER__: JSON.stringify(marker) };
  extensionBuild.define = define;
  webviewBuild.define = define;
  console.log(`[build] INIMARK_BUILD_MARKER=${marker}`);
  return marker;
}

async function buildOnce() {
  applyBuildMarker();
  await copyStaticCss();
  await cleanStaleHighlighter();
  await Promise.all([
    esbuild.build(extensionBuild),
    esbuild.build(highlighterBuild),
    esbuild.build(webviewBuild),
  ]);
  console.log("[build] done");
}

if (watch) {
  applyBuildMarker();
  await copyStaticCss();
  await cleanStaleHighlighter();
  const extCtx = await esbuild.context(extensionBuild);
  const hlCtx = await esbuild.context(highlighterBuild);
  const webCtx = await esbuild.context(webviewBuild);
  await Promise.all([extCtx.watch(), hlCtx.watch(), webCtx.watch()]);
  console.log("[watch] extension + highlighter + webview");
} else {
  await buildOnce();
}

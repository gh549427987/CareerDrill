import esbuild from "esbuild";
import * as fs from "fs";
import * as path from "path";

const rootDir = process.cwd();
const outDir = path.join(rootDir, "preview", "dist");
const mockObsidian = path.join(rootDir, "preview", "mock-obsidian.ts");
const mockNode = path.join(rootDir, "preview", "mock-node.ts");

fs.mkdirSync(outDir, { recursive: true });

const aliasPlugin = {
  name: "career-drill-preview-aliases",
  setup(build) {
    build.onResolve({ filter: /^obsidian$/ }, () => ({ path: mockObsidian }));
    build.onResolve(
      { filter: /^(?:node:)?(?:child_process|fs|os|path|util)$/ },
      () => ({ path: mockNode })
    );
  }
};

await esbuild.build({
  entryPoints: [path.join(rootDir, "preview", "boot.tsx")],
  bundle: true,
  jsx: "automatic",
  format: "iife",
  platform: "browser",
  target: "es2020",
  logLevel: "info",
  sourcemap: false,
  minify: true,
  treeShaking: true,
  define: {
    "process.env.NODE_ENV": '"production"',
    "process.platform": '"browser"',
    "process.env.PATH": '""'
  },
  plugins: [aliasPlugin],
  outfile: path.join(outDir, "bundle.js")
});

fs.copyFileSync(
  path.join(rootDir, "styles.css"),
  path.join(outDir, "styles.css")
);
fs.copyFileSync(
  path.join(rootDir, "preview", "preview.css"),
  path.join(outDir, "preview.css")
);
fs.copyFileSync(
  path.join(rootDir, "preview", "redesigns.css"),
  path.join(outDir, "redesigns.css")
);
fs.copyFileSync(
  path.join(rootDir, "preview", "index.html"),
  path.join(outDir, "index.html")
);

// Verify zero unresolved Node / Obsidian require() calls remain in bundle.js
const bundleCode = fs.readFileSync(path.join(outDir, "bundle.js"), "utf8");
const forbidden = /require\(["'](?:obsidian|fs|child_process|os|path|node:[^"']+)["']\)/g;
const leaked = bundleCode.match(forbidden);
if (leaked && leaked.length > 0) {
  console.error("ERROR: Unresolved Node/Obsidian require found in preview bundle:", leaked);
  process.exit(1);
}

console.log(`[build:preview] Built preview/dist/bundle.js (${bundleCode.length} bytes), 0 unresolved requires.`);

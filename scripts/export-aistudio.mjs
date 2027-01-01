import { execFileSync } from "node:child_process";
import * as fs from "node:fs";
import * as path from "node:path";

const rootDir = process.cwd();
const exportRoot = path.join(rootDir, "exports");
const stageDir = path.join(exportRoot, "career-drill-aistudio");
const zipPath = path.join(exportRoot, "career-drill-aistudio.zip");

const PREVIEW_FILES = [
  "boot.tsx",
  "fixture-vault.ts",
  "mock-obsidian.ts",
  "mock-node.ts",
  "preview.css",
  "redesigns.css"
];

const SECRET_PATTERNS = [
  { name: "API key (sk-...)", re: /\bsk-[a-zA-Z0-9]{10,}\b/ },
  { name: "appSecret", re: /\bappSecret\b/ },
  { name: "Feishu cli_ id", re: /\bcli_[a-z0-9]{10,}\b/ },
  { name: "GitHub token (ghp_...)", re: /\bghp_[a-zA-Z0-9]{10,}\b/ },
  {
    name: "Local Obsidian vault path",
    re: /Syncthing-Kopia|JHUA-Obsidian-Vault/i
  }
];

function copyDirRecursive(srcDir, dstDir) {
  fs.mkdirSync(dstDir, { recursive: true });
  for (const entry of fs.readdirSync(srcDir, { withFileTypes: true })) {
    const srcPath = path.join(srcDir, entry.name);
    const dstPath = path.join(dstDir, entry.name);
    if (entry.isDirectory()) {
      copyDirRecursive(srcPath, dstPath);
    } else if (entry.isFile() && /\.(?:ts|tsx)$/.test(entry.name)) {
      fs.copyFileSync(srcPath, dstPath);
    }
  }
}

function collectFilesRecursive(dir) {
  const results = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectFilesRecursive(full));
    } else if (entry.isFile()) {
      results.push(full);
    }
  }
  return results;
}

// 1. Clean & recreate staging folder
fs.rmSync(stageDir, { recursive: true, force: true });
fs.mkdirSync(stageDir, { recursive: true });

// 2. Copy base CSS, src/, and curated preview/ files
fs.copyFileSync(path.join(rootDir, "styles.css"), path.join(stageDir, "styles.css"));
copyDirRecursive(path.join(rootDir, "src"), path.join(stageDir, "src"));

const dstPreview = path.join(stageDir, "preview");
fs.mkdirSync(dstPreview, { recursive: true });
for (const file of PREVIEW_FILES) {
  const srcFile = path.join(rootDir, "preview", file);
  if (!fs.existsSync(srcFile)) {
    throw new Error(`Missing required preview file: ${srcFile}`);
  }
  fs.copyFileSync(srcFile, path.join(dstPreview, file));
}

// 3. Patch exported preview/boot.tsx default landing theme (export copy ONLY)
const exportedBootPath = path.join(dstPreview, "boot.tsx");
let bootSrc = fs.readFileSync(exportedBootPath, "utf8");
const redesignDefaultOld = `function readInitialRedesign(): RedesignEdition {
  if (typeof window === "undefined") return "classic";
  const params = new URLSearchParams(window.location.search);
  return normalizeRedesign(params.get("design"));
}`;
const redesignDefaultNew = `function readInitialRedesign(): RedesignEdition {
  if (typeof window === "undefined") return "atelier-glass";
  const params = new URLSearchParams(window.location.search);
  const raw = params.get("design");
  return raw ? normalizeRedesign(raw) : "atelier-glass";
}`;
if (!bootSrc.includes(redesignDefaultOld)) {
  throw new Error("Could not patch readInitialRedesign() in exported preview/boot.tsx");
}
bootSrc = bootSrc.replace(redesignDefaultOld, redesignDefaultNew);

const paletteDefaultOld = `function readInitialPalette(): PreviewPalette {
  if (typeof window === "undefined") return "linen";
  const params = new URLSearchParams(window.location.search);
  return normalizePalette(params.get("palette"));
}`;
const paletteDefaultNew = `function readInitialPalette(): PreviewPalette {
  if (typeof window === "undefined") return "aurora";
  const params = new URLSearchParams(window.location.search);
  const raw = params.get("palette");
  return raw ? normalizePalette(raw) : "aurora";
}`;
if (!bootSrc.includes(paletteDefaultOld)) {
  throw new Error("Could not patch readInitialPalette() in exported preview/boot.tsx");
}
bootSrc = bootSrc.replace(paletteDefaultOld, paletteDefaultNew);
fs.writeFileSync(exportedBootPath, bootSrc, "utf8");

// 4. Generate Google AI Studio / Vite root files
const aiStudioPkg = {
  name: "career-drill-ui-studio",
  private: true,
  version: "4.6.0",
  type: "module",
  scripts: {
    dev: "vite",
    build: "vite build",
    preview: "vite preview"
  },
  dependencies: {
    echarts: "^5.6.0",
    "lucide-react": "^0.475.0",
    react: "^18.3.1",
    "react-dom": "^18.3.1"
  },
  devDependencies: {
    "@types/node": "^22.0.0",
    "@types/react": "^18.3.18",
    "@types/react-dom": "^18.3.5",
    "@vitejs/plugin-react": "^4.3.4",
    typescript: "^5.7.2",
    vite: "^6.0.0"
  }
};
fs.writeFileSync(
  path.join(stageDir, "package.json"),
  JSON.stringify(aiStudioPkg, null, 2) + "\n",
  "utf8"
);

const viteConfig = `import path from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

const rootDir = path.dirname(fileURLToPath(import.meta.url));
const mockObsidian = path.resolve(rootDir, "preview/mock-obsidian.ts");
const mockNode = path.resolve(rootDir, "preview/mock-node.ts");

export default defineConfig({
  plugins: [react()],
  define: {
    "process.platform": JSON.stringify("browser"),
    "process.env.PATH": JSON.stringify("")
  },
  resolve: {
    alias: {
      obsidian: mockObsidian,
      "node:child_process": mockNode,
      child_process: mockNode,
      "node:fs": mockNode,
      fs: mockNode,
      "node:os": mockNode,
      os: mockNode,
      "node:path": mockNode,
      path: mockNode,
      "node:util": mockNode,
      util: mockNode
    }
  },
  server: {
    port: 3000,
    host: "0.0.0.0"
  }
});
`;
fs.writeFileSync(path.join(stageDir, "vite.config.ts"), viteConfig, "utf8");

const indexHtml = `<!DOCTYPE html>
<html lang="zh-CN">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <link rel="icon" href="data:," />
    <title>CareerDrill v4.6 · UI Studio (Offline Mock)</title>
  </head>
  <body class="theme-light">
    <div id="preview-root"></div>
    <script type="module" src="/index.tsx"></script>
  </body>
</html>
`;
fs.writeFileSync(path.join(stageDir, "index.html"), indexHtml, "utf8");

const indexTsx = `import "./styles.css";
import "./preview/preview.css";
import "./preview/redesigns.css";
import "./preview/boot";
`;
fs.writeFileSync(path.join(stageDir, "index.tsx"), indexTsx, "utf8");

const tsConfig = {
  compilerOptions: {
    target: "ES2020",
    module: "ESNext",
    lib: ["DOM", "DOM.Iterable", "ES2020"],
    jsx: "react-jsx",
    moduleResolution: "bundler",
    resolveJsonModule: true,
    isolatedModules: true,
    esModuleInterop: true,
    allowSyntheticDefaultImports: true,
    noImplicitAny: true,
    strictNullChecks: true,
    skipLibCheck: true,
    noEmit: true,
    baseUrl: ".",
    paths: {
      obsidian: ["./preview/mock-obsidian.ts"],
      child_process: ["./preview/mock-node.ts"],
      "node:child_process": ["./preview/mock-node.ts"],
      fs: ["./preview/mock-node.ts"],
      "node:fs": ["./preview/mock-node.ts"],
      os: ["./preview/mock-node.ts"],
      "node:os": ["./preview/mock-node.ts"],
      path: ["./preview/mock-node.ts"],
      "node:path": ["./preview/mock-node.ts"],
      util: ["./preview/mock-node.ts"],
      "node:util": ["./preview/mock-node.ts"]
    }
  },
  include: ["index.tsx", "vite-env.d.ts", "src/**/*.ts", "src/**/*.tsx", "preview/**/*.ts", "preview/**/*.tsx"]
};
fs.writeFileSync(
  path.join(stageDir, "tsconfig.json"),
  JSON.stringify(tsConfig, null, 2) + "\n",
  "utf8"
);

fs.writeFileSync(
  path.join(stageDir, "vite-env.d.ts"),
  '/// <reference types="vite/client" />\n',
  "utf8"
);

const metadataJson = {
  name: "CareerDrill UI Studio",
  description:
    "Standalone offline React + ECharts frontend playground for CareerDrill v4.6 with Atelier Zen, Aurora Glass, Tactile 3D, and Spatial Vision themes.",
  requestFramePermissions: []
};
fs.writeFileSync(
  path.join(stageDir, "metadata.json"),
  JSON.stringify(metadataJson, null, 2) + "\n",
  "utf8"
);

const guideMd = `# CareerDrill UI Studio（Google AI Studio 调试指南）

这是一个完全离线、可独立运行的 **Vite + React 18 + TypeScript + ECharts** 前端调试包，内置确定性 Mock 题库（24 题 / 20 条作答记录），不包含任何真实知识库路径或密钥。

## 1. 启动默认视图
- 默认打开：**\`atelier-glass\`（毛玻璃流光） + \`aurora\`（极光紫青）**
- 顶部控制条可实时切换：
  - 5 套外观：\`原版\` / \`Atelier 基准\` / \`毛玻璃流光\` / \`3D 软浮雕\` / \`空间景深\`
  - 6 套配色：\`暖亚麻\` / \`青瓷抹茶\` / \`暮光靛蓝\` / \`极光紫青\` / \`烟粉陶釉\` / \`玄墨黑金\`
  - 浅色 / 深色模式、大屏主工作台 / 右侧精练快栏、Mock 评分模式（正常 / 慢响应 / 模拟报错）

## 2. 关键文件位置（调试优先改这里）
- **\`preview/redesigns.css\`**：4 套 Atelier 主题（\`atelier-zen\` / \`atelier-glass\` / \`atelier-3d\` / \`atelier-spatial\`）与 6 套配色的全部视觉样式与动效（**只改样式优先改它，合回主仓库最省事！**）
- **\`styles.css\`**：基础布局、组件与原版（\`classic\`）令牌
- **\`src/ui/*.tsx\`**：7 大工作台标签页与公共组件（\`WorkspaceApp.tsx\`、\`StudioTab.tsx\`、\`EnglishL2Tab.tsx\`、\`MockInterviewTab.tsx\`、\`HistoryReviewTab.tsx\`、\`QuestionBankTab.tsx\`、\`AnalyticsTab.tsx\`、\`FactInboxTab.tsx\`）
- **\`preview/boot.tsx\`**：预览外壳、主题/配色切换器与 Mock 控制句柄
- **\`preview/mock-obsidian.ts\` / \`preview/mock-node.ts\`**：浏览器端 Obsidian / Node 适配层（**请勿删除或改动导出签名**）

## 3. 合回 CareerDrill 主仓库的红线（交给 AI Studio 时建议附上）
1. 保留现有 \`.cd-*\` 类名、\`data-redesign\` / \`data-palette\` / \`data-theme-option\` 属性钩子（确保 E2E 与 Obsidian 插件兼容）。
2. 所有展开/折叠交互继续使用 \`SmoothCollapse\` 与 \`CollapsibleSectionCard\`，不要改回原生 \`<details>\`。
3. 禁止使用原生 \`<select>\`、\`alert()\`、\`confirm()\`、\`prompt()\`。
4. 禁止给卡片/题号/胶囊加廉价的左边缘红绿竖条。
5. 文案克制三原则：默认不加解释性副标题/说明文案，仅必要时保留。
6. 所有文字/按钮/毛玻璃叠加层对比度须 ≥ **4.5:1**（浅深色模式都要检查）。
7. 不要修改 \`src/ui/WorkspaceApp.tsx\` 使其超过 1000 行。
8. 不要删除 \`preview/mock-obsidian.ts\` 中的 \`Scope\` / \`Notice\` / \`requestUrl\` 模拟实现。

## 4. 可直接粘贴给 Google AI Studio 的开场 Prompt
\`\`\`text
这是一个基于 Vite + React 18 + TypeScript + ECharts 的面试刷题工作台前端项目（CareerDrill UI Studio），已内置离线 Mock 数据。
请优先在 preview/redesigns.css 中优化视觉风格，不要破坏现有功能、.cd-* 类名、data-redesign / data-palette 属性和 mock-obsidian.ts 适配层。
约束：
- 不要使用左边缘红/绿竖条，卡片标题栏带浅底色并支持平滑展开/折叠（保留 SmoothCollapse）。
- 不要增加多余的说明文案。
- 保证浅色与深色模式下文字对比度 >= 4.5:1，切换顶部 7 个 Tab 零横向抖动。
- 改完后告诉我具体改了哪些文件和 CSS 区块，方便我合回主仓库。
\`\`\`
`;
fs.writeFileSync(path.join(stageDir, "AI_STUDIO_GUIDE.md"), guideMd, "utf8");

// 5. Security & hygiene scan across all exported files
const exportedFiles = collectFilesRecursive(stageDir);
const findings = [];
for (const filePath of exportedFiles) {
  const rel = path.relative(stageDir, filePath).replace(/\\/g, "/");
  const content = fs.readFileSync(filePath, "utf8");
  for (const pat of SECRET_PATTERNS) {
    if (pat.re.test(content)) {
      findings.push(`${rel}: matched ${pat.name}`);
    }
  }
}
if (findings.length > 0) {
  console.error("[export:aistudio] SECURITY SCAN FAILED:\n" + findings.join("\n"));
  process.exit(1);
}

// 6. Compress root-level ZIP archive via PowerShell Compress-Archive
if (fs.existsSync(zipPath)) {
  fs.rmSync(zipPath, { force: true });
}
execFileSync(
  "powershell.exe",
  [
    "-NoProfile",
    "-NonInteractive",
    "-Command",
    `Compress-Archive -Path '${stageDir.replace(/'/g, "''")}\\*' -DestinationPath '${zipPath.replace(/'/g, "''")}' -Force`
  ],
  { stdio: "inherit" }
);

const stat = fs.statSync(zipPath);
console.log(
  `[export:aistudio] Exported ${exportedFiles.length} files -> ${zipPath} (${stat.size} bytes), security scan CLEAN.`
);

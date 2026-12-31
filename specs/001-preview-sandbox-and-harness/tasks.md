# 任务清单（Tasks 001）

- **对应 Spec**：[spec.md](./spec.md)
- **对应 Plan**：[plan.md](./plan.md)
- **执行分支**：`feat/v4-studio`

## 一、`plugin-developer` 实现清单

- [ ] **T-001**：创建 `preview/fixtures.ts`
  - 编写符合 `src/parser.ts` 格式的题库 Markdown（含 `Q-001`..`Q-005`、Track B `Q-024`/`Q-053`–`Q-055`、Track D `Q-028`/`Q-029`/`Q-070`/`Q-072`/`Q-073`、外企英文 `Q-086`/`Q-087`/`Q-090` 等共 18–24 题）。
  - 编写 20 条真实感 `ProgressStore` 作答历史（含 `Q-001` 的 `0/2/2` 红题记录、`Q-002` 均分 `4.75` 记录、追问轮及多日期分布）。
  - 编写 `RubricOverrideStore`（含 `Q-006` 豁免样例）、`FactInboxStore`（含 `pending` / `approved` 样例）以及虚拟口语详答/项目弹药卡 Markdown（仅限已核实事实，延伸细节标 `待核实`）。
- [ ] **T-002**：创建 `preview/mock-node.ts`
  - 实现纯 JS `path`、`os`、`fs` 最小浏览器兼容垫片。
  - 实现 `spawn` 显式抛错（禁止浏览器沙盒静默降级 `agy-cli`）。
- [ ] **T-003**：创建 `preview/mock-obsidian.ts`
  - 实现内存 `FixtureVault`（`exists` / `read` / `write` / `mkdir`）。
  - 实现 Obsidian API stub（`Plugin` / `ItemView` / `WorkspaceLeaf` / `PluginSettingTab` / `Setting` / `Menu` / `MarkdownView` / `Editor` / `FileSystemAdapter` / `Notice` / `normalizePath`）。
  - 实现确定性 `requestUrl` Mock 响应器（支持 `normal` / `slow` / `error` 三模式与延迟配置）。
- [ ] **T-004**：创建 `preview/index.html` 与 `preview/entry.tsx`（及轻量兜底 CSS Tokens）
  - 渲染 `PreviewShell` 顶栏（`预览沙盒 · 确定性 Mock` 标识、Light/Dark 切换按钮、`normal`/`slow`/`error` 切换器、`重置夹具` 按钮）。
  - 切换 Light/Dark 同步修改 `document.body.classList`（`theme-light` / `theme-dark`）。
  - 挂载真实 `CareerDrillPlugin` + `WorkspaceApp`，默认设置 `engineMode: "llm-api"` 指向 `http://preview.mock/v1`。
  - 暴露 `window.__CAREER_DRILL_PREVIEW__`（`setMockMode` / `getMockMode` / `resetVault` / `getVaultSnapshot`）。
- [ ] **T-005**：创建 `esbuild.preview.mjs`
  - 配置 alias 重定向 `"obsidian"` 与 `"child_process"`/`"fs"`/`"os"`/`"path"`。
  - 打包输出 `preview/dist/bundle.js` 并拷贝 `styles.css`、`preview/index.html` 至 `preview/dist/`。
  - 验证产物不包含未解析的 Node `require("fs" | "child_process" | "os" | "path")` 或 `require("obsidian")`。
- [ ] **T-006**：创建 `preview/serve.mjs`
  - 零依赖静态服务，仅监听 `127.0.0.1`，默认端口 `4179`，支持 `--port 0` / `PREVIEW_PORT`。
  - 实现严格目录前缀校验，拒绝 `..` / `%2e%2e` 路径穿越（返回 `403`）。
- [ ] **T-007**：创建 `tests/e2e/preview.e2e.mjs`
  - 使用 `playwright-core` + 本机 Chrome（支持 `CHROME_PATH` 覆盖）。
  - 覆盖 GJ-01..GJ-05：6 个既有 Tab 全量渲染、Light/Dark 切换与 ECharts 非空、Mock `normal`/`slow`/`error` 三模式流程、草稿保留、重置夹具、XSS 载荷无执行、双视口（`1440×900` & `1024×768`）无水平溢出、`0` 外网请求、`0 console.error`、`0 pageerror`。
- [ ] **T-008**：更新 `package.json`（与必要 `.gitignore` 规则）
  - 新增 `build:preview`、`preview`、`test:e2e` 三个脚本。
  - 将 `preview/dist/` 加入 `.gitignore`（如需保留构建产物例外请说明）。
- [ ] **T-009**：执行 Gate 1 全量自检
  - 依次运行 `npm run typecheck`、`npm run build`、`npm run build:preview`、`npm test`、`npm run test:e2e`，全部退出码 `0`。

## 二、`adversarial-qa` 审计清单（Gate 2）

- [ ] **QA-001**：核验 `preview/serve.mjs` 路径穿越防护（`/../../package.json`、`/%2e%2e/main.js`、Windows 反斜杠变体均返回 `403`）。
- [ ] **QA-002**：核验 `mock-node.spawn()` 在浏览器沙盒被调用时明确抛错且不静默降级。
- [ ] **QA-003**：核验 `职业OS/` 目录（重点 `_drill_data/progress.json`）在构建、预览、E2E 全程零写入（对比 SHA-256 / `mtime`）。
- [ ] **QA-004**：核验 `1440×900` & `1024×768` × `Light` & `Dark` 四组合无水平溢出、无遮挡、无裸露 `<select>`/`alert()`/`confirm()`。
- [ ] **QA-005**：核验恶意输入 DDT（空白作答、超长 5000 字作答、`<img src=x onerror=alert(1)>` XSS 载荷）均安全处理、`0 pageerror`、`0` 外网请求。
- [ ] **QA-006**：核验 `main.js`（Obsidian 生产包）未受 `build:preview` 污染，且 `git diff main` 保持 `main` 锁定 `v3.0.0`。

## 三、`candidate-coach` 候选人走查

- [ ] **C-001**：确认夹具中 `Q-001`..`Q-005`、Track B XR、Track D Agent、`Q-087`/`Q-090` L2 英文及项目弹药事实零编造（仅用真实核实数据，未核实标注 `待核实`）。
- [ ] **C-002**：走查 Mock 反馈卡片的口语化可读性，确认已为 Stage 1（口语详答 & 个人项目弹药联动）做好 Schema 铺垫。

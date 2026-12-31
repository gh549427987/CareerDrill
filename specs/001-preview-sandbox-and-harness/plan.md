# 技术方案与架构设计（Plan 001）

- **对应 Spec**：[spec.md](./spec.md)
- **阶段**：Stage 0（`001-preview-sandbox-and-harness`）
- **分支**：`feat/v4-studio`

## 1. 架构总览

预览沙盒通过 esbuild 别名在打包期把 `obsidian` 与 Node 内置模块（`child_process`、`fs`、`os`、`path`）替换为内存/浏览器安全实现，直接挂载真实的 `CareerDrillPlugin` + `WorkspaceApp`，从而实现 **「一套源码，双端运行（Obsidian 插件 & 独立 Chrome 沙盒）」**。

```
preview/entry.tsx
  ├── 挂载轻量 PreviewShell 顶栏（Mock 标识 / Light-Dark / normal|slow|error / 重置夹具）
  ├── 实例化真实 CareerDrillPlugin(mockApp, manifest)
  │     └── src/main.ts → src/state.ts → src/store.ts → src/engine.ts → src/ui/WorkspaceApp.tsx
  ├── esbuild alias: "obsidian"      → preview/mock-obsidian.ts (FixtureVault + requestUrl Mock)
  └── esbuild alias: fs/os/path/cp   → preview/mock-node.ts     (纯 JS path + 显式拒绝 spawn)

preview/serve.mjs (Node http, 127.0.0.1:4179 或 E2E 127.0.0.1:0)
  └── 仅服务 preview/dist/（防目录穿越）

tests/e2e/preview.e2e.mjs (playwright-core + 本机 Chrome)
  └── 拉起 serve.mjs(0) → 无头 Chrome 验证 6 Tabs / 双模 / Mock 3 态 / XSS / 零外网 / 零报错
```

## 2. 文件映射与职责边界

| 文件路径 | 操作 | 职责说明 |
| --- | --- | --- |
| `esbuild.preview.mjs` | 新增 | 浏览器端打包配置：alias 插件重定向 `obsidian` 与 Node 模块，输出 `preview/dist/bundle.js`，拷贝 `styles.css` 与 `preview/index.html` 到 `preview/dist/` |
| `preview/index.html` | 新增 | 最小离线 HTML 宿主（无外部 Google Fonts CDN，引用 `./styles.css` 与 `./bundle.js`） |
| `preview/fixtures.ts` | 新增 | 高仿真离线夹具：符合 `parseQuestionBank()` 的 18–24 题 Markdown、`ProgressStore`（20 条历史样本，含 `Q-001` `0/2/2` 与 `Q-002` 均分 `4.75`）、`RubricOverrideStore`、`FactInboxStore`、样例口语详答与项目弹药卡 |
| `preview/mock-node.ts` | 新增 | 浏览器端 Node 内置模块最小垫片：`path.join`/`normalize` 纯 JS、`os.homedir` 返回虚拟值、`fs` 返回安全空实现、`child_process.spawn` 抛出明确禁止报错（绝不静默降级） |
| `preview/mock-obsidian.ts` | 新增 | `FixtureVault` 内存适配器（`exists`/`read`/`write`/`mkdir`）、Obsidian 类 stub（`Plugin`/`ItemView`/`WorkspaceLeaf`/`PluginSettingTab`/`Setting`/`Menu`/`MarkdownView`/`Editor`/`FileSystemAdapter`/`Notice`/`normalizePath`）及确定性 `requestUrl` Mock 响应器（`normal`/`slow`/`error`） |
| `preview/entry.tsx` | 新增 | 初始化 `mockApp` 与 `CareerDrillPlugin`、设置默认 `llm-api` Mock 配置、渲染 `PreviewShell` 顶栏 + `WorkspaceApp`，暴露 `window.__CAREER_DRILL_PREVIEW__` 句柄 |
| `preview/serve.mjs` | 新增 | 零依赖 Node 静态服务器（回环绑定、严格防路径穿越、支持 `--port` / `PREVIEW_PORT`、打印监听地址） |
| `tests/e2e/preview.e2e.mjs` | 新增 | `playwright-core` 无头 Chrome 端到端测试脚本（覆盖 GJ-01..GJ-05、双视口溢出检查、XSS 文本无执行、零外网拦截、支持 `CHROME_PATH` 环境变量覆盖） |
| `package.json` | 修改 | 新增脚本：`build:preview`、`preview`、`test:e2e`（不新增任何运行依赖） |
| `.gitignore` | 检查/修改 | 按需忽略 `preview/dist/`（确保构建产物不污染 Git，或由团队约定决定；建议加入 `.gitignore`） |

## 3. 关键技术决策与风险防呆

1. **为什么使用 `esbuild` Alias 而非修改 `src/`？**
   - 保持 `src/` 生产代码 100% 干净，零 `if (isBrowser)` 分支污染，Obsidian 包 `main.js` 零体积膨胀。
2. **Obsidian CSS 变量兼容**
   - 根 `styles.css` 依赖 Obsidian 的 `--background-primary`、`--text-normal`、`--background-modifier-border` 等基础变量（如有引用）。`preview/index.html`（或 `preview/preview.css`）需在 `body.theme-light` 与 `body.theme-dark` 下补齐最小兜底 CSS Token（对齐 `DESIGN.md` Porcelain 色板），避免脱离 Obsidian 宿主后白字白底或边框丢失。
3. **ECharts 容器尺寸与重绘**
   - 切换到 `数据仪表盘` 时，确保容器拥有明确高度/宽度；`useIsDark()` 通过 `MutationObserver` 监听 `document.body.classList` 变化，因此 `PreviewShell` 切换明暗模式时必须直接增删 `theme-dark` / `theme-light`。
4. **避免真实外网与本地 `agy.exe` 副作用**
   - `preview/entry.tsx` 显式写入 `engineMode: "llm-api"` 与 `apiBaseUrl: "http://preview.mock/v1"`，确保不触碰 `spawn`。
   - 即便外部误切到 `agy-cli`，`mock-node.ts` 的 `spawn` 会直接抛错而非假装成功。
5. **Windows PowerShell 5.1 兼容性**
   - 所有 npm 脚本使用纯 `node <script>` 调用，不含 POSIX 命令或 `&&`/`||`。
   - E2E 启动 `serve.mjs` 使用 `child_process.spawn(process.execPath, ...)` 并通过 stdout 行解析实际分配的 `127.0.0.1:<port>`，在 `finally` 中 `kill()` 清理进程。
6. **Chrome 可用性与 `playwright-core`**
   - `package.json` 已安装 `playwright-core: ^1.66.1`，本机已确认存在 `C:\Program Files\Google\Chrome\Application\chrome.exe`；脚本优先读 `process.env.CHROME_PATH`，默认回落至上述路径。
7. **类型检查范围**
   - `tsconfig.json` 目前 `include: ["src/**/*.ts", "src/**/*.tsx"]`，确保 `npm run typecheck` 继续聚焦 `src/`；如需校验 `preview/`，可在 `esbuild.preview.mjs` 打包阶段保证零错误，或在后续阶段引入独立 `tsconfig.preview.json`（Stage 0 不强制修改现有 `tsconfig.json`）。

## 4. 验证门禁顺序（Gate 1）

```powershell
npm run typecheck; if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
npm run build; if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
npm run build:preview; if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
npm test; if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
npm run test:e2e; if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
```

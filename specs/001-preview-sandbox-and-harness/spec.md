# Spec 001: 独立浏览器预览沙盒与 E2E 验收基准

- **编号**：`001-preview-sandbox-and-harness`
- **状态**：`Active`
- **创建日期**：`2026-12-31`
- **负责人**：`candidate-coach`（契约）/ `plugin-developer`（实现）/ `adversarial-qa`（Gate 2）
- **替代关系**：无（CareerDrill v4.0 Stage 0 基线契约）

## 1. 背景与目标

### 1.1 候选人视角痛点
我是准备广佛外企（Track B: XR/AI 眼镜/智能硬件 + Track D: AI Agent 评测与安全，L2 实用口语）的 7 年资深 SDET 候选人。目前真实 `_drill_data/progress.json` 里暴露了典型痛点——比如 `Q-001` 连续 3 次红题（`0 / 2 / 2` 分，“手动点”“有边界值分析”）、`Q-002` 4 次尝试均分 `4.75`（仍为红题）。

进入 Stage 1–4 改造（百题口语详答、项目弹药联动、限时开口脚手架、L2 英语教练、三主题与悬浮球）之前，必须先建立一个 **100% 脱离 Obsidian 桌面进程、100% 不碰真实 `职业OS/` 目录** 的独立浏览器预览沙盒与 Playwright E2E 基准。这样每次改 UI 或评分流程都能秒级真机验证，避免误写真实练习台账或回归破坏既有 6 个标签页。

### 1.2 本次明确做什么（In Scope）
1. 独立浏览器构建产物（`esbuild.preview.mjs` → `preview/dist/`），复用现有 `src/ui/*`、`src/state.ts`、`src/store.ts`、`src/engine.ts` 等核心业务代码。
2. `preview/mock-obsidian.ts`（含 `FixtureVault` 内存适配器）与 Node 内置模块浏览器垫片（`preview/mock-node.ts`），隔离 `obsidian` 与 `child_process`/`fs`/`os`/`path`。
3. 贴合真实 `职业OS/` Schema 的高仿真离线夹具（`Q-001`..`Q-005`、Track B XR、Track D Agent、`Q-087`/`Q-090` L2 英文、20 条作答历史样本、样例口语详答与项目弹药卡），以及支持 `normal` / `error` / `slow` 三模式的确定性 Mock 评分响应器。
4. 本地静态预览服务 `preview/serve.mjs`（默认 `127.0.0.1:4179`，E2E 支持 `127.0.0.1:0` 临时空闲端口）。
5. 基于本机 Chrome（`C:\Program Files\Google\Chrome\Application\chrome.exe`）与 `playwright-core` 的无头 E2E 基准测试 `tests/e2e/preview.e2e.mjs`。
6. `package.json` 补齐 `build:preview`、`preview`、`test:e2e` 三个脚本。

### 1.3 明确不做清单（Out of Scope）
- 不修改任何现有 `src/` 业务功能逻辑（若构建需要暴露极小环境钩子，须在 `plan.md` 中说明且不改变 Obsidian 生产行为）。
- 不实现 Stage 1 的口语详答渲染面板、Stage 2 的压力追问/Diff、Stage 3 的 L2 特训模式、Stage 4 的三主题与悬浮球 UI。
- 不读取或写入真实 `D:\Syncthing-Kopia\JHUA-Obsidian-Vault\...\职业OS\`。
- 不在预览沙盒内真实调用 `agy.exe` 或外部 LLM API（严格离线确定性 Mock）。
- 不在浏览器沙盒里通过 `agy-cli` 静默降级到 Mock 评分（须显式标注预览 Mock 模式）。

## 2. 功能与业务需求

- **FR-001：独立浏览器构建与依赖隔离（`esbuild.preview.mjs`）**
  - 新增 `esbuild.preview.mjs`，从 `preview/entry.tsx` 打包输出 `preview/dist/bundle.js`（ESM/IIFE，browser 平台，target `es2020`），并复制或引入根目录 `styles.css` 与 `preview/index.html`。
  - 通过 esbuild plugin / alias 将以下依赖重定向至沙盒实现：
    - `"obsidian"` → `preview/mock-obsidian.ts`
    - `"child_process"`、`"fs"`、`"os"`、`"path"` → `preview/mock-node.ts`
  - 构建过程不得修改根目录 `main.js`（Obsidian 生产包）或触发任何文件系统写入到 `职业OS/`。
  - `npm run build:preview` 必须退出码 `0`，且 `preview/dist/bundle.js` 不残留未解析的 Node `require("fs" | "child_process" | "os" | "path")` 或 `require("obsidian")`。

- **FR-002：内存 `FixtureVault` 与 `mock-obsidian.ts` API 契约**
  - `preview/mock-obsidian.ts` 完整模拟 `src/` 当前实际依赖的 Obsidian API 表面：
    - `Plugin`（含 `loadData` / `saveData` 内存化、`registerView`、`addRibbonIcon`、`addCommand`、`registerEvent`、`addSettingTab`）
    - `ItemView`、`WorkspaceLeaf`、`PluginSettingTab`、`Setting`、`Menu`、`MarkdownView`、`Editor`、`FileSystemAdapter`
    - `Notice`（渲染为可观测 DOM toast 或控制台记录，供 E2E 断言不崩）
    - `normalizePath`（与 Obsidian 一致的斜杠与边界归一化）
    - `requestUrl`（路由到确定性 Mock 评分响应器，严禁发出真实外网请求）
  - `app.vault.adapter` 完整实现 `exists`、`read`、`write`、`mkdir` 四个异步方法，全部操作内存 `Map<string, string>`（`FixtureVault`），**零磁盘写入**。
  - `preview/mock-node.ts` 提供 `path.join` 等纯 JS 最小实现；`spawn` 在浏览器环境被调用时必须抛出明确错误（如 `"预览沙盒禁调本地 agy.exe，请保持预览 Mock 评分模式"`），**严禁静默降级返回伪造成功**。

- **FR-003：贴合真实 Schema 的离线夹具数据（`preview/fixtures.ts`）**
  - 题库 Markdown 必须严格符合 `src/parser.ts` 的 `parseQuestionBank()` 表格格式（含 `## 模块名`、`| ID | 赛道 | 难度 | 面试高频题 | 核心得分锚点（盲答后再看） | 详答直达 |`）：
    - 必含基础红题样本：`Q-001`、`Q-002`、`Q-003`、`Q-004`、`Q-005`（通用基础 P5）。
    - 必含 Track B（XR/智能硬件）：至少包含 `Q-024`（AI 眼镜 OTA）、`Q-053`（Creed `v70` 闭源 SDK 排障）、`Q-054`（勇拳冲锋 `logcat` 观察者效应）、`Q-055`（驼崽派对边缘 PoP vs 端到端 RTT）。
    - 必含 Track D（AI Agent 评测与安全）：至少包含 `Q-028`（Text-to-SQL）、`Q-029`（多步 Agent 门禁）、`Q-070`（`moss` 摘除直连 MCP）、`Q-072`（`KrabAgent` 证据短编号）、`Q-073`（5 款游戏跨模型基准）。
    - 必含外企英文 L2：`Q-086`（英文自我介绍）、`Q-087`（Creed `v70` 项目英文叙事）、`Q-090`（紧排期优先级英文回答）。
    - 题库规模建议 `18–24` 题，覆盖全部 6 类既有模块，确保 `bank`（题库总览）筛选与 `analytics`（数据仪表盘）雷达/堆叠柱图非空且分布合理。
  - `progress.json` 夹具严格匹配 `ProgressStore`（`version: 1`、`updatedAt`、`items`）：
    - 包含 **20 条真实感 `DrillAttempt` 历史记录**（分布跨多题与多日期、含普通轮与 `isFollowUp: true` 追问轮、含 `red` / `yellow` / `green` 三色判定，其中 `Q-001` 真实反映 `0/2/2` 低分红题现状，`Q-002` 反映均分 `4.75` 红题现状，`Q-053` / `Q-070` / `Q-087` 含部分 `yellow` / `green` 样本）。
  - `rubric-overrides.json` 夹具严格匹配 `RubricOverrideStore`（预置至少 1 条类似真实 `Q-006` 软考点豁免规则）。
  - `fact-inbox.json` 夹具严格匹配 `FactInboxStore`（预置 `pending` 与 `approved` 样本，使 `经验与校准` Tab badge 数字可见）。
  - 预置样例 **口语详答（Spoken Guide）与项目弹药卡（Project Ammo）** 虚拟 Markdown 节点于 `FixtureVault`（供 Stage 1 开发直接消费），内容**严格限定已核实事实**：
    - `Creed v45→v70`（零源码 → `libUE4.so` 64B 补丁 + DEX + UMG → 双 PICO 真机验收）
    - `moss`（`37/38` 安全评测、摘除直连 MCP）
    - `KrabAgent`（5 款游戏跨模型基准 `110/110` 零失败、`434/434` HTTP 200、`$11.42` 封顶 `$14.54`）
    - `勇拳冲锋`（关闭 `logcat + MetricTool` 量化虚增 `200–300 MB`）
    - `驼崽派对`（广州 PoP Ping `258→30ms` 但大厅仍 `250ms`）
    - 未在本阶段读取原文核对的延伸细节统一标记 `待核实`，严禁编造数字。

- **FR-004：确定性 Mock 评分响应器与模式切换**
  - 预览环境默认将插件设置初始化为 `engineMode: "llm-api"`、`apiFormat: "openai-compatible"`、`apiBaseUrl: "http://preview.mock/v1"`、`apiKey: "preview-mock-key"`、`apiModel: "preview-mock-grader"`，并在预览顶栏显著展示 **「预览沙盒 · 确定性 Mock」** 标识（杜绝误以为连了真实模型）。
  - 支持三种确定性响应模式（可通过预览工具栏控件及 `window.__CAREER_DRILL_PREVIEW__.setMockMode(mode)` 切换）：
    - `normal`：返回符合 `EvalResult` Schema 的结构化 JSON（含 `score`、`verdict`、`summary`、`hit_points`、`missing_points`、`bonus_reminders`、`red_flags`、`corrections`、Markdown 分点结构的 `ideal_answer_zh` 与 L2 短句 `ideal_answer_en`、`follow_up_question`、`extracted_facts`），按作答长度/关键词给出可复现结果。
    - `error`：返回 HTTP `500` `{ error: "Mock grading service error (preview simulated)" }`，验证 UI 不白屏、不丢草稿、显示失败态与重试入口。
    - `slow`：延迟 `1800ms`（可配置 `delayMs`）后返回 `normal` 响应，验证防重复提交、排队/批改中状态、左下角 `TaskQueueDock` 计时展示。
  - 同时提供 `window.__CAREER_DRILL_PREVIEW__` 只读/控制句柄：暴露 `setMockMode`、`getMockMode`、`resetVault`、`getVaultSnapshot`（仅供 E2E 断言状态，不污染生产代码）。

- **FR-005：本地预览服务器（`preview/serve.mjs`）**
  - 使用 Node 内置 `http` + `fs` + `path` 实现零额外依赖静态服务器（服务目录仅限 `preview/dist`）。
  - **安全边界**：严格路径规范化与目录前缀校验，拒绝任何 `..` / `%2e%2e` 路径穿越请求（返回 `403`）；严格设置正确 `Content-Type`（`.html` / `.js` / `.css` / `.json` / `.svg`）。
  - 默认监听 `127.0.0.1:4179`（支持 `--port 0` 或环境变量 `PREVIEW_PORT` 覆盖）；启动后打印实际监听 URL（如 `http://127.0.0.1:4179`），支持 `SIGINT`/`SIGTERM` 优雅退出。
  - 严禁绑定 `0.0.0.0`（仅本机回环访问）。

- **FR-006：Playwright E2E 基准 harness 与 `package.json` 脚本**
  - `tests/e2e/preview.e2e.mjs` 使用 `playwright-core` 启动本机 Chrome（`executablePath: "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe"`，`headless: true`），自行拉起 `preview/serve.mjs`（临时空闲端口 `127.0.0.1:0`），测试结束 `finally` 中确保关闭 browser 与 server。
  - 验证范围：
    1. 6 个既有主标签页逐一点击渲染且非空：
       - `刷题工作台`（`studio`）
       - `模拟面试`（`mock`）
       - `作答记录`（`history`）
       - `题库总览`（`bank`）
       - `数据仪表盘`（`analytics`）
       - `经验与校准`（`inbox`）
    2. 全程断言 `0 console.error`、`0 pageerror`（注：在刻意触发 `error` Mock 测试中，需断言 UI 正常展示错误态而非未捕获异常 `pageerror`）。
    3. 预览工具栏 Light / Dark 双模切换（切换 `document.body` 的 `theme-light` / `theme-dark` 类，兼容 `src/ui/shared.tsx` 的 `useIsDark()`），断言 `useIsDark()` 驱动的视觉变量及 ECharts 图表正常重绘且无水平溢出。
    4. 隔离的确定性 Mock 评分流程（`normal` → 出分与反馈卡、`slow` → 排队/批改中 → 完成、`error` → 错误提示且保留草稿）。
    5. 验证无外网请求（拦截非 `127.0.0.1` 请求并断言为 `0`）。
  - `package.json` 新增脚本（由 `plugin-developer` 执行）：
    - `"build:preview": "node esbuild.preview.mjs"`
    - `"preview": "node preview/serve.mjs"`
    - `"test:e2e": "node tests/e2e/preview.e2e.mjs"`

## 3. UI 与交互说明（预览外壳）

- 对齐 [DESIGN.md](../../DESIGN.md)：预览外壳（`preview/index.html` + `preview/entry.tsx`）仅提供 **轻量顶部控制条**（高约 `40–44px`），包含：
  - 沙盒徽章：`预览沙盒 · 确定性 Mock`（附带说明：内存数据，绝不修改 Obsidian 题库与进度）
  - Light / Dark 模式切换按钮（使用 `lucide-react` `Sun`/`Moon` 图标，带 `aria-label` 与 `title`）
  - Mock 评分模式切换（`normal` / `slow` / `error`，使用非原生 `<select>` 的按钮组或自定义切换器）
  - `重置夹具` 按钮（清空内存修改并恢复初始 20 条样本）
- Light / Dark 切换必须同步更新 `document.body.classList`（`theme-light` ↔ `theme-dark`），确保与 `src/ui/shared.tsx` 中 `useIsDark()` 的 `MutationObserver` 100% 兼容。
- 关键交互态：
  - **加载态**：`slow` 模式下提交按钮进入加载反馈，左下角 `TaskQueueDock` 显示进行中任务数与耗时。
  - **异常态**：`error` 模式下保留输入框草稿，展示清晰中文错误原因与重试入口，无 `alert()`/`confirm()`。
  - **空态**：如筛选无结果或清空历史后展示明确提示，不白屏。
- 视口：`1440×900` 与 `1024×768` 双视口无水平滚动溢出。

## 4. 验收与测试契约（For TP / QA）

> 本区块是 `adversarial-qa`（Gate 2）与 Playwright E2E 自动化测试的直接输入契约。

### 4.1 Golden Journeys（P0 核心主链路）
1. **GJ-01（6 标签页冒烟与零报错）**：启动 `preview/serve.mjs`（`127.0.0.1:0`）→ Chrome 访问首页 → 默认落在 `刷题工作台` → 依次点击 `模拟面试`、`作答记录`、`题库总览`、`数据仪表盘`、`经验与校准` → 每个 Tab 渲染出实质业务内容（无空白壳、无加载卡死）→ 断言 `0 pageerror`、`0 console.error`、`0` 非本机外网请求。
2. **GJ-02（Light/Dark 双模切换与图表联动）**：在 `数据仪表盘` Tab 下切换 Light ↔ Dark → 断言 `document.body` 类名在 `theme-light` / `theme-dark` 间正确切换 → ECharts Canvas 存在且尺寸 `> 0` → `1440×900` 与 `1024×768` 均满足 `document.documentElement.scrollWidth <= window.innerWidth + 1`。
3. **GJ-03（确定性 Mock 评分主链路）**：回到 `刷题工作台` → 在 `normal` 模式下对 `Q-001` 输入一段包含“等价类、边界值、状态迁移”的作答并提交 → 断言反馈卡渲染（含分数、判定标签、中文要点与 L2 英文短句）→ 切至 `作答记录` 断言记录数从 `20` 增至 `21` → 刷新页面前可通过 `window.__CAREER_DRILL_PREVIEW__.getVaultSnapshot()` 断言 `progress.json` 已在内存更新且磁盘 `职业OS/` 未变动。
4. **GJ-04（Mock 慢响应与错误恢复）**：切换至 `slow` 模式并提交作答 → 断言出现批改中/排队态且 `TaskQueueDock` 可见，最终成功出分；再切换至 `error` 模式并提交一段草稿 → 断言 UI 展示错误态与失败原因、不白屏、原草稿保留未被清空、`0 pageerror`。
5. **GJ-05（夹具重置与只读隔离）**：执行重置夹具操作 → 断言 `progress.json` 恢复为初始 `20` 条记录；对比测试前后真实 `职业OS/_drill_data/progress.json` 的 SHA-256 / `mtime` 完全不变。

### 4.2 Mock & Stub 契约（前端离线/确定性测试）

| 调用入口 | 场景 | Mock 响应摘要 | 预期 UI 行为 |
| --- | --- | --- | --- |
| `requestUrl` (`POST /chat/completions`) | `normal`（默认） | `200` + OpenAI 格式 JSON，内嵌合法 `EvalResult`（`score` 0–10、`verdict`、分点 `ideal_answer_zh`/`ideal_answer_en`、`follow_up_question`） | 正常出分、更新掌握度徽章、`history` 增 1 条、`TaskQueueDock` 转完成 |
| `requestUrl` (`POST /chat/completions`) | `slow`（慢响应） | 延迟 `1800ms` 后返回 `200` `normal` 载荷 | 显示批改中态与耗时计时，结束后正常出分不丢结果 |
| `requestUrl` (`POST /chat/completions`) | `error`（服务端失败） | `500` `{ error: "Mock grading service error (preview simulated)" }` | 不白屏，保留用户草稿，槽位与队列展示错误原因与重试按钮 |
| `mock-node.spawn()` | `agy_cli_in_browser` | 抛出明确 `Error("预览沙盒禁调本地 agy.exe...")` | 明确报错，**严禁静默降级**为 Mock 评分成功 |
| `FixtureVault.adapter.read` | `missing_file` | 抛出/返回不存在（`exists` → `false`） | 按 `src/store.ts` 契约回退空 Store，不崩溃 |
| `preview/serve.mjs` | `path_traversal` | 请求 `/../../package.json` 或 `/%2e%2e/main.js` | 返回 `403 Forbidden`，绝不泄露沙盒外文件 |

### 4.3 DDT 数据驱动测试矩阵

| 维度 | 输入样本组 | 预期结果 | 建议层级 |
| --- | --- | --- | --- |
| 空值 / 缺省 | 空白作答 `""`、`   \n  `、缺失 `fact-inbox.json` | 空白作答被拦或提示补充内容；缺失文件回退空 Store 不报错 | E2E / Unit |
| 边界值 | `Q-001`（`0` 分历史）、`score=10`、`20` 条历史样本、超长 `5000` 字作答 | `tabular-nums` 不截断、进度统计准确、无水平溢出 | E2E |
| 非法 / 特殊字符 | 含 `<img src=x onerror=alert(1)>` 的作答文本、Unicode/Emoji/多行 Markdown、`/../../etc/passwd` 静态请求 | 作答内容作为纯文本/安全渲染不触发 XSS；静态穿越返回 `403` | E2E / HTTP |
| 双视口 / 双模式 | `1440×900` & `1024×768` × `Light` & `Dark` | 4 组合下均无水平滚动溢出、按钮文字不被遮挡 | E2E |
| 外网与只读隔离 | 运行全程监听非 `127.0.0.1` 请求 & 校验真实 `职业OS/` `mtime`/哈希 | 非本机请求数 = `0`；真实 `职业OS/` 零改动 | E2E / QA |

### 4.4 视觉与可访问性验收点
- [ ] 全量 6 标签页切换及 Mock 交互路径 **`0 console.error`、`0 pageerror`**（注：刻意测试 `error` Mock 时仅允许应用内错误 UI，不可产生未捕获 JS 异常）。
- [ ] Light / Dark 双模式文字对比度清晰、ECharts 图表配色随 `theme-dark` 实时更新。
- [ ] `1440×900` 与 `1024×768` 双视口均无水平溢出滚动条。
- [ ] 预览顶栏纯图标按钮（如明暗切换）具备 `aria-label` 与 `title`，无裸露 `<select>` / `alert()` / `confirm()`。
- [ ] 预览构建不污染根目录 `main.js`，`preview/dist` 不含真实 API Key 或个人绝对路径硬编码（除 E2E 本机 Chrome 路径支持环境变量覆盖 `CHROME_PATH`）。

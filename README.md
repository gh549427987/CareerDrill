# CareerDrill · 面试精练台

> 基于 Obsidian 的**只读**个人面试刷题与口述训练工作台（当前目标版本：`v4.5.0` · 开发分支：`feat/v4-studio`）。
> 面向「从看懂笔记到 30–60 秒结构化脱稿口述」的真实面试痛点，结合 React 18、ECharts 5、SM-2 间隔重复、双评分引擎与多轮压力追问链，提供零污染、可验证、可回滚的闭环训练体验。

---

## 1. 产品简介与 `v4.5.0` 演进路线

CareerDrill 将 Obsidian `职业OS/` 知识库中的面试题库、口述指南、诊断记录与项目复盘以 **100% 只读**方式挂载进双视图工作台：

- **v3.0.0（`main` 分支锁定基线）**：稳定的 Obsidian 原生插件与基础刷题闭环，支持一键回滚。
- **v4.0–v4.2.5（Studio 重构与真实库契约）**：React 18 工作台、7 大 Tab + Sidebar 双视图、3 套 `jhua-ui-ux` 主题、独立浏览器预览沙盒（`127.0.0.1:4179`）、ECharts 仪表盘、SM-2 队列、30–60s 口述脚手架、口癖与连击追踪、8 维用例设计与手撕代码 Think-Aloud 辅助。
- **v4.3.0（Wave 4 · Spec 013）**：`agy.exe` 12 题红绿对照多维校准基准（`scripts/run-agy-benchmark.mjs`），在 `os.tmpdir()` 隔离沙盒下验证单调区分度、`softRules` 0% 误扣、口述精炼度与延迟分布。
- **v4.4.0–v4.5.0（Wave 5–6 · Spec 014 / 015）**：`agy.exe` 三轮对抗追问链深度基准（`scripts/run-followup-chain-benchmark.mjs`，4 大原型 × `R1 → R2 → R3` = 12 次链式调用）与全景工程文档 `README.md`。

---

## 2. 核心特性与 7 大 Tab + Sidebar Quick-Drill

工作台采用 **主 Tab（全屏精练）+ 侧边栏快答（`Sidebar Quick-Drill`）** 双视图联动架构：

| 顺序 | Tab ID | 视图名称 | 核心能力 |
| --- | --- | --- | --- |
| 1 | `studio` | 刷题工作台 | 盲练/非盲练、30–60s 口述脚手架、不剧透破题提示、3 轮压力追问链、口语口癖与连击追踪、用例 8 维与手撕代码 Think-Aloud 辅助 |
| 2 | `english` | 外企英语 | L2 实用英语表达教练、中英双语口述精炼度反馈与高频行为面短句训练 |
| 3 | `mock` | 模拟面试 | 多题串联模拟面试、面试官人格切换（`friendly-lead` / `deep-architect` / `bar-raiser`）与整场复盘 |
| 4 | `history` | 作答记录 | 历史作答检索、得分演进与前后版本 Diff 对比、单次评分详情回看 |
| 5 | `bank` | 题库总览 | 只读题库浏览、分类/状态筛选、SM-2 到期提醒、JD 定向备战面板与考前黄金一页纸 |
| 6 | `analytics` | 数据仪表盘 | 基于 ECharts 5 的主题联动可视化（趋势、模块掌握度、薄弱分布、周报统计） |
| 7 | `inbox` | 经验与校准 | 受控原话与事实采集预览、全局/单题 `softRules`（`仅了解 · 不扣分`）校准管理 |
| 侧栏 | `sidebar` | Sidebar Quick-Drill | 伴随笔记浏览随时抽题快答、草稿联动与后台评分任务状态同步 |

**全局常驻能力**：
- **右下角 AI 教练悬浮球（`Ctrl/Cmd + K`）**：围绕当前题目与作答上下文提供即时教练问答。
- **左下角实时评分任务浮窗**：异步队列进度、计时器与多槽位状态一目了然。
- **零原生弹窗与统一组件**：全站使用封装原语（`Button`、`Badge`、`Card`、`CustomSelect`、`Dialog`、`SmoothCollapse`）与 `lucide-react` SVG 图标，所有分值/计时/百分比统一 `font-mono tabular-nums`。

---

## 3. 3 套主题预设（Light / Dark 全支持）

严格对齐 `src/settings.ts` 与 `src/types.ts` 的 `UI_THEME_PRESETS`，每套主题均完整适配 **Light / Dark** 双模式（共 6 种视觉变体），ECharts 图表色板随 CSS 变量实时同步：

| Preset ID | 中文 / 英文名称 | 视觉定位 |
| --- | --- | --- |
| `porcelain` | 瓷白 Porcelain（默认） | 清透高对比、低噪点，适合长时间精练 |
| `sage` | 暖纸 Sage Paper | 柔和护眼纸感，适合沉浸式阅读与复盘 |
| `azure` | 晴空 Azure Lab | 冷静理性实验风，适合数据仪表盘与代码思考 |

---

## 4. 完整快捷键表

与 `src/shortcuts.ts` 的 `SHORTCUT_DEFINITIONS` 及 `ALT_TAB_ORDER` 逐项一致：

| 分组 | 快捷键 | 功能 | 说明 |
| --- | --- | --- | --- |
| 助手与弹窗 | `Ctrl/Cmd + K` | 展开 / 收起 AI 教练悬浮球 | 输入框聚焦时也生效 |
| 助手与弹窗 | `?` | 打开 / 关闭快捷键速查 | 输入框聚焦时自动屏蔽 |
| 助手与弹窗 | `Esc` | 按层级关闭最顶层浮层 | 速查弹窗 → 演进对比 → AI 教练面板 |
| 作答效率 | `Ctrl/Cmd + Enter` | 提交当前作答 / 追问评分 | — |
| 作答效率 | `Alt + N` | 跳到下一题 | — |
| 作答效率 | `Alt + H` | 切换当前题「不剧透破题提示」 | — |
| 视图导航 | `Alt + 1` | 刷题工作台（`studio`） | — |
| 视图导航 | `Alt + 2` | 外企英语（`english`） | — |
| 视图导航 | `Alt + 3` | 模拟面试（`mock`） | — |
| 视图导航 | `Alt + 4` | 作答记录（`history`） | — |
| 视图导航 | `Alt + 5` | 题库总览（`bank`） | — |
| 视图导航 | `Alt + 6` | 数据仪表盘（`analytics`） | — |
| 视图导航 | `Alt + 7` | 经验与校准（`inbox`） | — |

---

## 5. 架构与运行拓扑

```text
CareerDrill/
├── src/
│   ├── main.ts / views.tsx / settings.ts   # Obsidian 插件入口、双视图挂载与设置页
│   ├── engine.ts                           # Prompt 构建、JSON Schema 解析、agy-cli / llm-api 双引擎
│   ├── state.ts / store.ts / history.ts    # 状态机、任务队列、多轮追问 historyDigest、历史持久化
│   ├── parser.ts / spokenGuideParser.ts / projectAmmoParser.ts  # 只读 Markdown 解析器
│   ├── sm2.ts / oralScaffold.ts / fluencyAnalyzer.ts / streakTracker.ts  # 复习与口述引擎
│   ├── caseAndCodeScaffold.ts / englishL2Coach.ts / jdPrep.ts / cheatSheet.ts
│   ├── shortcuts.ts / types.ts / chartOptions.ts / answerDiff.ts / weeklyReport.ts
│   └── ui/                                 # React 18 组件（7 个 Tab、Sidebar、AI 教练、浮窗、原语）
├── preview/                                # 独立浏览器预览沙盒（127.0.0.1:4179）
├── scripts/
│   ├── deploy-obsidian.mjs                 # 热部署构建产物到 Obsidian 插件目录
│   ├── rollback-v3.mjs                     # 一键回滚至 v3.0.0 备份
│   ├── run-agy-benchmark.mjs               # 12 题单轮红绿对照校准基准（隔离 os.tmpdir）
│   └── run-followup-chain-benchmark.mjs    # 4×3 三轮对抗追问链深度基准（隔离 os.tmpdir）
├── tests/                                  # Node 原生单测、对抗测试与 Playwright 预览 E2E
├── drill-schema.json                       # 结构化评分 JSON Schema
└── specs/                                  # Spec Kit 现行契约与历史归档
```

**双评分引擎策略**：
- **`agy-cli` 模式**：通过 `child_process.spawn` 参数数组直接调用本机 `agy` 可执行文件（禁止 `shell: true` 字符串拼接），参数顺序严格保持 `-r <conversationId>` 位于 `--print <prompt>` 之前。**严禁静默降级**：不可用、超时或返回畸形输出时必须显式报错并提示用户手动切换引擎。
- **`llm-api` 模式**：兼容常规 OpenAI 风格接口，通过 Obsidian `requestUrl` 发起请求，配置项仅保存在用户本地插件数据中。

**分支拓扑**：
- `main`：锁定 `v3.0.0` 稳定标签，严禁未经确认合并。
- `feat/v4-studio`：全部 v4.x 开发、预览验证与基准回归分支。

---

## 6. 独立浏览器预览沙盒

无需启动 Obsidian，即可在隔离的浏览器沙盒中预览与调试全部 UI 交互：

```powershell
npm run build:preview
npm run preview
```

默认监听地址：`http://127.0.0.1:4179`（可通过环境变量 `PREVIEW_PORT` 或 `--port <n>` 覆盖）。静态文件服务（`preview/serve.mjs`）内置路径穿越与多层 URL 编码防护，与真实 Obsidian 库完全物理隔离。

---

## 7. 全量质量门禁、压测与基准命令

| 命令 | 用途 | 是否调用真实 `agy.exe` |
| --- | --- | --- |
| `npm run typecheck` | TypeScript 严格类型检查（`tsc --noEmit`） | 否 |
| `npm run build` | 构建 Obsidian 插件生产包 `main.js` | 否 |
| `npm run build:preview` | 构建独立浏览器预览沙盒 `preview/dist/` | 否 |
| `npm test` | 运行全量离线单元与对抗测试套件（含 `stage12` / `stage14` 基准离线单测） | 否 |
| `npm run test:e2e` | 运行 Playwright Core（本机 Chrome）预览沙盒 E2E（临时端口 `127.0.0.1:0`） | 否 |
| `npm run benchmark:agy -- --dry-run` | 预览 12 题红绿对照基准隔离配置与 Prompt 摘要 | 否 |
| `npm run benchmark:agy` | 实跑 `agy.exe` 12 题单轮红绿对照校准基准 | **是（12 次）** |
| `node scripts/run-followup-chain-benchmark.mjs --dry-run` | 预览 4×3 三轮追问链配置、`historyDigest` 与 `-r` 参数位序 | 否 |
| `node scripts/run-followup-chain-benchmark.mjs` | 实跑 `agy.exe` 4 大原型 × 3 轮对抗追问链深度基准（默认 `--concurrency 2`，链内严格串行） | **是（12 次链式）** |
| `node scripts/run-followup-chain-benchmark.mjs --stateless-rounds` | 关闭 `-r` 会话续接、仅靠 `historyDigest` 做无状态多轮对照测试 | **是（12 次链式）** |

> 提示：若需运行混沌压测脚本，可执行对应 E2E 压测入口（例如 `tests/e2e/chaos-monkey.e2e.mjs` 或 `package.json` 后续接入的 `npm run test:chaos`）。所有真实 `agy.exe` 基准均在 `os.tmpdir()` 专属沙盒中运行，结束后在 `finally` 中自动清理，绝不会混入 `npm test` 或 `npm run test:e2e`。

---

## 8. Obsidian 热部署与 `v3.0.0` 一键回滚

> 仅在离线门禁 Gate 1 与对抗质检 Gate 2 全部通过后执行热部署。

```powershell
# 构建并热部署 4 个核心产物：manifest.json / main.js / styles.css / drill-schema.json
npm run build
npm run deploy

# 如需立即退回 v3.0.0 基线
npm run rollback:v3
```

两个脚本均支持通过环境变量覆盖默认路径：
- `CAREER_DRILL_OB_PLUGIN_DIR`：自定义目标 Obsidian 插件目录。
- `CAREER_DRILL_BACKUP_DIR`：自定义 `v3.0.0` 备份目录（仅 `rollback:v3` 使用）。

---

## 9. 安全、隐私与只读承诺

- **`职业OS/` 100% 只读**：所有题库、口述指南、项目复盘与诊断解析器均为只读读取；基准脚本内置路径安全守卫（`assertSafeOutputPath`），凡 `--out` 或 `--json-out` 指向 `职业OS` 或 `JHUA-Obsidian-Vault`（含大小写、全半角、反斜杠与符号链接变体）均立即以退出码 `2` 拒绝写入。
- **零 Secrets / 零 Token / 零真实凭证**：本仓库源码、测试、基准夹具与 `README.md` 严禁包含任何 API Key、Access Token、`appSecret`、`open_id` 或真实个人凭证。LLM API Key 仅由用户在本地 Obsidian 插件设置中自行填写。
- **严禁危险模式**：子进程调用一律使用 `spawn` 参数数组（无 `shell: true`）；前端禁止通过 `dangerouslySetInnerHTML` 注入不可信 HTML；评分失败绝不静默降级为假数据。
- **容错解析**：缺失文件、畸形 Markdown 表格或损坏 JSON 均被解析器优雅降级捕获，不崩溃主界面。

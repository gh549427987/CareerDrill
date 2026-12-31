# Plan 002: 口语详答直连与项目弹药库技术方案

- **对应 Spec**：[spec.md](./spec.md)
- **分支**：`feat/v4-studio`（严禁合并 `main`）
- **原则**：小而纯的解析器模块 + 拆分独立 UI 子组件（不继续膨胀已达 1768 行的 `src/ui/WorkspaceApp.tsx`）+ 100% Vault 只读 + 零静默改写历史 Spec。

## 1. 架构总览

```text
只读 Obsidian Vault（或 preview/FixtureVault）
  ├─ spokenGuideFolder/
  │   ├─ 00-个人20次作答深度诊断与急救手册.md
  │   └─ 01..07-详解-*.md
  └─ projectReviewFolders[]/
      ├─ 03-项目复盘/*.md
      └─ _staging_20261224/B-项目沉淀/*.md
                │
                ▼（adapter.exists / adapter.list / adapter.read，100% 只读）
  ┌──────────────────────────────────────────────┐
  │ src/spokenGuideParser.ts                     │  纯解析 + 只读 loader
  │   - parseSpokenGuideModule(md, sourceFile)   │
  │   - parseDiagnosticManual(md, sourceFile)    │
  │   - loadSpokenGuideBundle(app, folder)       │
  ├──────────────────────────────────────────────┤
  │ src/projectAmmoParser.ts                     │  纯解析 + 排序 + 只读 loader
  │   - parseProjectAmmoFile(md, sourceFile)     │
  │   - rankProjectAmmoForQuestion(q, g, cards)  │
  │   - loadProjectAmmoBundle(app, folders)      │
  └──────────────────────────────────────────────┘
                │
                ▼（挂载于 CareerDrillPlugin + DrillController 只读缓存）
  ┌──────────────────────────────────────────────┐
  │ 新增轻量 UI 组件（不膨胀 WorkspaceApp）       │
  │   - src/ui/SmoothCollapse.tsx                │  grid 0fr->1fr, 280ms
  │   - src/ui/SpokenGuidePanel.tsx              │  盲答防剧透提示 + 题后四段详答 + L2 + 急救改写
  │   - src/ui/ProjectAmmoPanel.tsx              │  关联 Top3 + 全部筛选 + S/A 隔离 + 待核实徽标
  ├──────────────────────────────────────────────┤
  │ 最小侵入接入点                                │
  │   - src/types.ts / src/settings.ts / main.ts │  新配置项 + 重载入口
  │   - src/state.ts                             │  只读 bundle getter + reloadKnowledge()
  │   - src/ui/WorkspaceApp.tsx                  │  Studio 插入 2 个组件 + Bank 行徽标/筛选 pill
  │   - styles.css                               │  新组件语义令牌样式（Light/Dark 自适应）
  └──────────────────────────────────────────────┘
```

## 2. 纯模块数据结构与接口契约

### 2.1 `src/spokenGuideParser.ts`
```ts
export interface SpokenGuideSummaryRow {
  questionId: string;
  oneLiner: string;
  pitfallGuard: string;
  ammoHint: string;
  tags: string[];
}

export interface L2BufferLine {
  index: number;
  en: string;
  zh: string;
}

export interface FollowUpDefenseItem {
  question: string;
  answer: string;
}

export interface SpokenGuideEntry {
  questionId: string;
  title: string;
  sourceFile: string;
  moduleTag: string;
  suggestedDuration: string;
  oneLiner: string;
  pitfallGuard: string;
  ammoHint: string;
  coreConclusion: string;
  actionHooks: string[];
  followUpDefenses: FollowUpDefenseItem[];
  pitfallBoundary: string[];
  l2English: string;
  l2Keywords: string[];
}

export interface DiagnosticRescueEntry {
  questionId: string;
  status: "red" | "yellow" | "green" | "unknown";
  attemptsCount: number | null;
  scoreTrail: string;
  statsSummary: string;
  mainDuration: string;
  easeFactor: string;
  lossReason: string;
  originalQuoteIssue: string;
  p7Rewrite: string;
  severity: "critical" | "warning" | "normal";
}

export interface SpokenGuideBundle {
  guidesById: Record<string, SpokenGuideEntry>;
  diagnosticsById: Record<string, DiagnosticRescueEntry>;
  l2BufferLines: L2BufferLine[];
  snapshotSummary: {
    distribution: string;
    avgScore: string;
    medianDuration: string;
  };
  warnings: string[];
  loadedFiles: string[];
}
```
- **核心纯函数**：
  - `parseSpokenGuideModule(markdown: string, sourceFile: string): { summaries: Record<string, SpokenGuideSummaryRow>; entries: SpokenGuideEntry[]; l2BufferLines: L2BufferLine[]; warnings: string[] }`
  - `parseDiagnosticManual(markdown: string, sourceFile: string): { entries: DiagnosticRescueEntry[]; snapshotSummary: SpokenGuideBundle["snapshotSummary"]; warnings: string[] }`
  - `mergeSpokenGuideBundle(parts): SpokenGuideBundle`（确定性合并：速览表字段注入对应 `SpokenGuideEntry`；缺失逐题但有速览表行时仅保留 `oneLiner`/`pitfallGuard`/`ammoHint`）
- **关键解析规则**：
  - 表格切分复用与 `src/parser.ts` 一致的转义 `\|` 处理（可抽小 helper 或独立复用，避免跨模块耦合循环）。
  - 表格表头语义匹配：按包含关键词识别列索引（如含 `口诀` / `一句话` → `oneLiner`；含 `痛点` / `防线` → `pitfallGuard`；含 `主力弹药` → `ammoHint`；含 `失分主因` → `lossReason`；含 `原话` / `致命问题` → `originalQuoteIssue`；含 `急救改写` → `p7Rewrite`）。
  - `<br>` / `<br/>` 在解析层转换为换行符 `\n`（绝不作为 HTML 注入 DOM）。
  - 行内粗体 `**...**` 与代码 `` `...` `` 在 UI 层通过小型纯 React token 渲染器（如 `renderInlineMarkdown`）安全渲染为 `<strong>` / `<code>` / 文本节点。

### 2.2 `src/projectAmmoParser.ts`
```ts
export type ProjectTier = "S" | "A" | "B";
export type ProjectTierCategory = "commercial-verified" | "personal-experiment";

export interface ProjectAmmoCard {
  id: string;                 // 归一化 slug/文件名，保证 React key 唯一
  title: string;              // 去掉 "项目复盘-" 前缀的简洁展示名
  fileName: string;
  sourceFile: string;
  tier: ProjectTier;
  tierCategory: ProjectTierCategory;
  tierBadgeLabel: string;     // "S 级 · 商业/已实证" | "A 级 · 个人预研/实验"
  subCategory: string;        // 如 "商业交付" | "个人预研" | "实验平台"
  status: string;
  tracks: string[];           // 归一化如 ["Track B", "Track D"] + 原始描述保留在 rawTracks
  rawTracks: string[];
  tags: string[];
  oneLinePitch: string;
  statusStatement: string;
  highlights: string[];       // 从实证口径表提炼 <=4 条
  honestBoundaries: string[]; // <=3 条
  englishHook: string;
  hasUnverified: boolean;
  unverifiedFlags: string[];  // 含 待核实/待补-事实缺数/待落地/📌 线索（去重 <=5）
}

export interface RankedProjectAmmo {
  card: ProjectAmmoCard;
  score: number;
  matchReasons: string[];
}

export interface ProjectAmmoBundle {
  cards: ProjectAmmoCard[];   // 仅含 S/A（已排除 B 与索引页）
  ignoredFiles: string[];
  warnings: string[];
}
```
- **YAML frontmatter 解析**：零额外 npm 依赖，按行处理 `key: value` 与 `  - item` 数组，**正确剥离非引号包裹的行尾 `# comment`**（处理 `tier: A  # 暂建议 A 级...`）。
- **关联打分策略（零单题硬编码）**：
  - Track 匹配（提取 `/Track\s*[A-D]/i`）：`+6`（primary）
  - 英文/技术实体词匹配（基于卡片 `title` 括号/连字符拆词 + `tags`，过滤停用词如 `Track`、`QA`、`测试`、`项目`、`复盘`、`设计`、`平台` 等过泛词）：题干命中 `+5`、锚点/详答抓手命中 `+3`、`ammoHint` 命中 `+6`。
  - 若基础相关性 `> 0`，再按 `tier === "S" ? +1.5 : 0` 做同相关性 S 级优先排序；**若基础相关性 `=== 0` 则不返回进推荐列表**（防止无关联基础题被硬塞项目）。

### 2.3 只读 Vault Adapter 访问与兼容
- 抽取统一 helper `listMarkdownFiles(app, folderPath)`：
  - 先 `exists(normFolder)`，不存在则返回 `{ files: [], warning: "目录不存在：..." }`。
  - 若 `typeof app.vault.adapter.list === "function"`，调用 `list(normFolder)` 过滤 `.md` 文件并按文件名排序。
  - 若异常或 `list` 不可用，捕获并返回 warning，**绝不抛崩溃异常**。
- `preview/mock-obsidian.ts` 补充 `FileSystemAdapter.list(p: string)`：返回该目录直系子文件与直系子目录（归一化路径，与 Obsidian `DataAdapter.list` 一致）。

## 3. UI 集成点与职责拆分

| 文件 | 变更类型 | 职责 |
| --- | --- | --- |
| `src/ui/SmoothCollapse.tsx` | 新增 | CSS Grid `0fr -> 1fr` 280ms `cubic-bezier(0.22, 1, 0.36, 1)` 平滑折叠容器（含 `aria-expanded` 配合规范与 `prefers-reduced-motion`） |
| `src/ui/SpokenGuidePanel.tsx` | 新增 | 封装 3 个导出子组件：`RedRescueBanner`（盲答前红题警示）、`BlindHintCollapse`（盲答前非剧透口诀/防线/L2 救命缓冲句）、`PostAnswerGuidePanel`（题后四段式详答 + 原话→P7 急救改写 + L2 英文口语版/词汇 + 手动急救展开入口 + 缺失空态） |
| `src/ui/ProjectAmmoPanel.tsx` | 新增 | 关联 Top 3 弹药卡 + 全部弹药浏览抽屉/折叠区（Track/Tier 过滤 pill、S/A 清晰徽标、`待核实` 琥珀徽标与明细、英文口述钩子） |
| `src/ui/shared.tsx` | 小改 | 新增小型纯函数 `renderInlineRichText(text: string): React.ReactNode`（安全渲染 `**加粗**` 与 `` `code` ``，零 `dangerouslySetInnerHTML`），供 `SpokenGuidePanel` 与 `ProjectAmmoPanel` 复用 |
| `src/ui/WorkspaceApp.tsx` | 最小修改 | 仅在 Studio 题目卡内挂载 `RedRescueBanner` 与 `BlindHintCollapse`、题后挂载 `PostAnswerGuidePanel` 与 `ProjectAmmoPanel`、Bank 增加 `详答`/`急救` 微标与 `有急救`/`有 L2` 筛选 pill。不把解析逻辑或大段 JSX 塞进 `WorkspaceApp.tsx` |
| `src/types.ts` / `src/settings.ts` / `src/main.ts` / `src/state.ts` | 小改 | 新设置默认值、设置页只读路径编辑与重载按钮、`onload` 异步加载 bundle（失败仅记 warning，绝不阻断插件启动） |
| `styles.css` | 小改 | 新增 `.cd-smooth-collapse`、`.cd-rescue-banner`、`.cd-guide-*`、`.cd-ammo-*` 样式，全部绑定既有 CSS 变量并兼容 Light / Dark |
| `preview/mock-obsidian.ts` | 小改 | `FileSystemAdapter` 增加 `list(p)` |
| `preview/fixture-vault.ts` | 升级 | 对齐真实 `00-高频面试刷题总表.md` 题号与 `00/01/05/07`、`03-项目复盘`、`B-项目沉淀` 真实 Markdown 格式 |

## 4. 风险与应对

1. **盲答剧透风险**：在 `BlindHintCollapse` 与 `PostAnswerGuidePanel` 之间做严格数据边界拆分；未提交时除非用户主动点击「急救展开完整详答」，不渲染 `coreConclusion`、`actionHooks`、`p7Rewrite` 与 `l2English` 节点。
2. **Obsidian 旧版或特殊路径分隔符**：所有路径经 `normalizePath` 处理；支持 Windows 反斜杠与首尾多余斜杠；设置页保存时自动 trim。
3. **跨文档表格列变化导致错位**：采用“表头关键词映射列号”而非写死下标，未来 `职业OS` 增减列也不会错读字段。
4. **Bank 表格在 `1024×768` 横向溢出**：`详答`/`急救` 徽标直接贴在 `ID` 或 `面试高频题` 单元格内换行展示，不额外增加宽列。
5. **非剧透与反注水边界**：`ProjectAmmoPanel` 在渲染 `A 级` 卡时固定展示“个人预研/实验（非商业交付）”，对 `hasUnverified` 卡固定展示琥珀色 `待核实` 标签，杜绝 UI 洗白。
6. **既有 Stage 0 E2E 兼容性**：`preview/fixture-vault.ts` 升级题号后，需确保 `progress.json` 保留 ≥20 条历史作答及 `red/yellow/green` 三色样本，同时同步验证 Stage 0 所有原有 E2E 断言继续全绿。

## 5. 测试与门禁策略

- **单元测试（`npm test`）**：新增 `tests/spokenGuideParser.test.mjs` 与 `tests/projectAmmoParser.test.mjs`（或在现有测试架构下使用 `esbuild`/`node --test`），全覆盖 [spec.md](./spec.md) §3.3 的 `DDT-01`～`DDT-12`。
- **E2E 回归（`npm run test:e2e`）**：扩展 `tests/e2e/preview.e2e.mjs` 覆盖 `GJ-01`～`GJ-04`、只读不变性（`DDT-13`）、Light/Dark、`1440×900` + `1024×768` 无水平溢出、`0 console.error` / `0 pageerror`、零外网请求。
- **Gate 1 必过命令**：`npm run typecheck`、`npm run build`、`npm run build:preview`、`npm test`、`npm run test:e2e`。
- **Gate 2**：移交 `adversarial-qa` 进行 6 维对抗质检，再由 `candidate-coach` 走查盲答防剧透与 S/A 弹药边界。

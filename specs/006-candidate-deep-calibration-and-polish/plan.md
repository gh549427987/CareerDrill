# Plan 006: 候选人深度校准、`SidebarApp` v4.0 双视图对齐与性能基准技术方案

- **对应 Spec**：[spec.md](./spec.md)
- **执行分支**：`feat/v4-studio`（严禁合并 `main`，严禁写入 `职业OS/`，本文件编写阶段严禁改动 `specs/CURRENT.md`）
- **最小改动原则**：最大化复用 Stage 1–4 既有组件与纯函数（`BlindHintCollapse`、`SmoothCollapse`、`useThemeSnapshot`、`normalizeUiThemePreset`、`computeTextDiff`），不引入任何新第三方依赖。

## 1. 文件改动边界

### 新增文件
| 文件 | 职责 | 依赖 |
| --- | --- | --- |
| `tests/stage5-perf.test.mjs` | 500 条作答 / 100 题合成基准（断言总计算 `< 100ms`）+ Observer/ECharts 清理静态契约测试 | Node 内置 `node:test` / `node:assert/strict` / `node:perf_hooks` |
| `tests/stage5-polish.test.mjs`（可选，或并入 `stage5-perf.test.mjs` / 既有测试） | 覆盖 `selectBestDiffPair`、`split` 文本还原不变式、`extractL2CueCards` 6v5 错位与 3v3 均衡、`SidebarApp` 辅助纯函数 DDT | Node `--test` |

### 最小化修改文件
| 文件 | 改动内容 |
| --- | --- |
| `src/ui/SidebarApp.tsx` | 接入 `data-theme={preset}`、`BlindHintCollapse`、精简 `SidebarTakeawayStrip`（`coreConclusion` + `pitfallGuard` + `nonBlindRevealed` 内联确认门禁）、`tabular-nums` 节奏徽章、完整 `aria-label` / `title`、可选 `onOpenWorkspace?: () => void` 回调（供预览沙盒无缝切回大屏） |
| `src/ui/shared.tsx` | 确保 `StopwatchPill` 内部时间带 `cd-tabular`，暂停/开始与重置按钮补齐 `aria-label` 与 `title` |
| `preview/boot.tsx` | 顶栏新增紧凑 `大屏主工作台 / 右侧精练快栏` 切换器（`role="group"`, `aria-pressed`）；在 `.preview-sidebar-frame` 内挂载 `<SidebarApp ctrl={plugin.controller} onOpenWorkspace={() => setViewMode("workspace")} />`；在 `__CAREER_DRILL_PREVIEW__` 暴露 `setViewMode` / `getViewMode` |
| `preview/preview.css` | 新增 `.preview-sidebar-frame` 窄栏预览壳样式（`width: 380px; max-width: 100%; height: 100%; margin: 0 auto;` 居中拟真 Obsidian 右侧栏） |
| `src/answerDiff.ts` | 新增纯函数 `selectBestDiffPair(attempts)`（红题基线 vs 历史最高分）并导出 |
| `src/ui/AnswerDiffPanel.tsx` | `split` 模式消费 `diff.textDiff.segments` 做安全 React 高亮（左列 `equal+del`，右列 `equal+add`）；新增「红题基线 vs 历史最高」按钮；补充精确对比说明微文案 |
| `src/englishL2Coach.ts` | `L2CueCardData` 新增 `zhHintsAligned: boolean` 与 `standaloneZhHooks?: { coreConclusion?: string; actionHooks: string[] }`；`extractL2CueCards` 在句数 `!==` 中文抓手总数时清空逐句错配 `zhHint` 并填充 `standaloneZhHooks` |
| `src/ui/EnglishL2Tab.tsx` | 在 `双语拆句对照` 区域内，当 `!cueData.zhHintsAligned && cueData.standaloneZhHooks` 时渲染独立对照条 `[data-testid="l2-standalone-zh-hooks"]`（跟随 `SmoothCollapse` 收起） |
| `styles.css` | 新增 `SidebarApp` 节奏徽章 / `SidebarTakeawayStrip` 精简样式、`.cd-diff-seg-del` / `.cd-diff-seg-add` 合并与对照间距微调、`.cd-l2-standalone-hooks` 对照条样式（全量复用 Stage 4 CSS 主题令牌，作用域收敛 `.cd-app`） |
| `tests/e2e/preview.e2e.mjs` | 新增 Stage 5 E2E 用例：双视图切换（`WorkspaceApp` ↔ `SidebarApp`）、`SidebarApp` 主题/盲答提示/非盲答门禁/窄栏零溢出、`AnswerDiffPanel` `split` 高亮与历史最高预设、`EnglishL2Tab` 独立抓手条、5 轮视图切换零残留 `<canvas>` 与零 `ResizeObserver loop` |
| `package.json` | 将 `tests/stage5-perf.test.mjs`（及 `tests/stage5-polish.test.mjs` 若独立）接入 `npm test` |

## 2. 关键技术设计决策

### 2.1 `SidebarApp` 复用而非复制
- **决策**：直接复用 `BlindHintCollapse`、`SmoothCollapse`、`StopwatchPill`、`EvalFeedbackCard`、`useThemeSnapshot`（与 Stage 4 同步，若合并顺序调整则提供轻量读取 `normalizeUiThemePreset(ctrl.plugin.settings.uiThemePreset)`），绝不复制另一套 Collapse 或主题逻辑。
- **`onOpenWorkspace` 适配**：`SidebarApp` 新增可选 prop `onOpenWorkspace?: () => void`，点击「大屏」按钮时优先调用 `onOpenWorkspace ? onOpenWorkspace() : ctrl.plugin.activateWorkspaceView()`。这样 Obsidian 生产环境依旧激活真实 Workspace Leaf，而 `preview/boot.tsx` 中点击「大屏」会即时切回 `WorkspaceApp` 视图。
- **`SidebarTakeawayStrip` 精简原则**：大屏 `PostAnswerGuidePanel` 包含完整追问防线、改写范文与项目弹药，在 `380px` 窄栏里过于冗长；因此 `SidebarApp` 只展示 `coreConclusion`（核心拍板）+ `pitfallGuard`（防坑边界）+ `nonBlindRevealed` 内联确认门禁，并保持与大屏共享 `slot.nonBlindRevealed` 状态。
- **节奏徽章计算**：从 `guide?.suggestedDuration` 解析或默认显示 `目标 30–60s`，结合 `ctrl.stopwatchSec` 输出带文字与 `tabular-nums` 的节奏提示：
  - `0 < sec < 30`：`冲刺`
  - `30 <= sec <= 60`：`黄金 30–60s`
  - `sec > 60`：`收口提醒`
  - `sec === 0`：显示目标时长（如 `目标 45–60s` / `目标 30–60s`）

### 2.2 `AnswerDiffPanel` 安全 `split` 高亮与历史最高配对
- **决策**：不重写 `computeTextDiff`，直接消费既有 `diff.textDiff.segments`：
  - `leftSegments = segments.filter(s => s.type !== "add")`
  - `rightSegments = segments.filter(s => s.type !== "del")`
  - 数学不变式：因 LCS/fallback 输出保证 `concat(equal | del) === before` 且 `concat(equal | add) === after`（截断后），两列均 100% 忠实还原原文且高亮精准对齐。
- **`selectBestDiffPair(attempts)` 复用基线逻辑**：抽取内部 helper `pickBaselineAttempt(attempts)` 同时供 `selectDefaultDiffPair` 与 `selectBestDiffPair` 复用，避免基线规则漂移；`after` 选除基线外 `score` 最高者（同分取最新时间）。

### 2.3 `EnglishL2Tab` 错位抓手判定策略
- **判定条件**：
  ```ts
  const rawHooks = [
    ...(guide?.coreConclusion ? [stripMarkdownLite(guide.coreConclusion)] : []),
    ...(Array.isArray(guide?.actionHooks)
      ? guide.actionHooks.map(stripMarkdownLite).filter(Boolean)
      : [])
  ];
  const sentences = splitL2Sentences(dedicatedEn);
  const zhHintsAligned = sentences.length > 0 && rawHooks.length === sentences.length;
  ```
- **防错配行为**：
  - `zhHintsAligned === true`：按原方式 1:1 渲染行内 `中文思路对应`；
  - `zhHintsAligned === false`：`buildSentencePairs(dedicatedEn, [])`（不传错位 `zhHints`），并附带 `standaloneZhHooks = { coreConclusion, actionHooks }`；UI 在 `双语拆句对照` 内渲染独立对照条，显式标注英文句数与抓手条数。
- **为什么不在 `preview/fixture-vault.ts` 里强改真源夹具**：保持 `fixture-vault.ts` 兼容既有 Stage 1–4 测试断言；在 `tests/stage5-perf.test.mjs` / `tests/stage5-polish.test.mjs` 中直接构造真实 `Q-087` 6v5 错位结构验证，并在 E2E 中验证 UI 分支（或临时覆盖内存态 `spokenGuideBundle` 中一条副本验证真实 DOM 渲染并在用例结束 resetVault，绝不动磁盘夹具与 `职业OS`）。

### 2.4 性能基准防抖与稳定性策略
- 合成数据使用确定性伪随机/取模（零 `Math.random()`），确保每次 CI 运行数据与复杂度完全一致。
- 在计算总耗时前先做 `1` 次 warm-up（排除 V8 JIT 首次编译抖动），再记录单轮完整执行时间（毫秒精确到 2 位小数），断言 `totalMs < 100`。
- 若实测发现某一项接近或超过预算（例如 `rankProjectAmmoForQuestion` 在 100 题 × 12 卡上反复编译正则），可在执行阶段仅做最小化热路径优化（如预编译正则或缓存小写文本），绝不改变函数外部契约与排序结果。

### 2.5 E2E 视图切换与 ECharts 清理校验
- 在 `tests/e2e/preview.e2e.mjs` 中利用 `setViewMode("workspace" | "sidebar")` 与顶栏按钮交替切换 5 轮：
  - 切入 `数据仪表盘` 后断言 `canvas` 数量 `>= 1`；
  - 切到 `刷题工作台` / `外企英语` / `右侧精练快栏` 后断言 `canvas` 数量 `=== 0`；
  - 监听 `page.on("pageerror")` 与 `page.on("console")` 严格断言零 `"ResizeObserver loop"`、零未捕获异常。

## 3. 风险与回滚预案
- **风险 1**：Stage 4 与 Stage 5 均触及 `styles.css`、`src/ui/shared.tsx` 与 `preview/boot.tsx`。
  - **缓解**：本 Stage 5 **必须在 Stage 4 合并进 `feat/v4-studio` 且 Gate 1/2 通过后再动代码**，避免并发冲突；`SidebarApp` 直接复用 Stage 4 最终导出的 `useThemeSnapshot` 与 CSS 令牌名称。
- **风险 2**：`preview/` 窄栏 `380px` 下 `EvalFeedbackCard` 内部某些横向按钮组溢出。
  - **缓解**：在 E2E 中对 `.preview-sidebar-frame` 执行严格 `scrollWidth <= clientWidth + 1` 断言，必要时为 `.cd-sidebar` 内按钮组补充 `flex-wrap: wrap`。
- **回滚**：所有开发仍在 `feat/v4-studio` 进行；`main` 锁定 `v3.0.0`，部署端随时可运行 `npm run rollback:v3`。

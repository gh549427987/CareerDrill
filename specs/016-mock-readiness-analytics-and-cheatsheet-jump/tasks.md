# Tasks 016: 软规则否定豁免修正、模拟面试就绪度看板与考前一页纸直达精练台（Wave 7）

- **对应 Spec**：[spec.md](./spec.md)
- **对应 Plan**：[plan.md](./plan.md)
- **执行分支**：`feat/v4-studio`（严禁合并 `main`，严禁写 `职业OS/`）
- **目标版本**：`4.6.0`

## Phase 1 · 修复 `checkSoftRuleLeakage` 否定豁免盲区
- [ ] **T-01**（`plugin-developer`）更新 `scripts/run-agy-benchmark.mjs` 中 `checkSoftRuleLeakage`：
  - 新增中英文否定豁免词库（`无需讲`、`不必背`、`无需背诵`、`不作为扣分项`、`不扣分`、`不必手算`、`无需展开`、`not required`、`no need to`、`don't need to`、`won't deduct`、`no penalty` 等）；
  - 按子句/括号边界切分判定，确保跨子句不误豁免、同条 `missing_point` 真扣分优先级高于豁免、单 `(rule, missing_point)` 去重；
  - 增量返回 `negatedExemptions` 与 `negatedExemptionCount`，兼容既有字段。
- [ ] **T-02**（`plugin-developer`）更新 `scripts/run-followup-chain-benchmark.mjs`：
  - `FOLLOWUP_BENCHMARK_VERSION` 升至 `"4.6.0"`；
  - `aggregateFollowUpReport` 增量汇总 `softRuleNegatedExemptionCount` 与 `negatedExemptions[]`；
  - `renderFollowUpMarkdown` 在总览表与 `## 5. softRules 误扣审计` 中展示否定豁免计数与明细表。
- [ ] **T-03**（`plugin-developer`）在 `tests/stage12-agy-benchmark.test.mjs` 补充单测：
  - `C2-Q-053-R1` 原文回归（`falseDeductionCount === 0`、`negatedExemptionCount === 1`）；
  - 反例真扣分、跨子句隔离、同规则双子句真扣分优先、中英文否定豁免变体（`EDGE-01`～`EDGE-05`）。

## Phase 2 · 模拟面试就绪度汇总看板（`Mock Readiness`）
- [ ] **T-04**（`plugin-developer`）新增纯函数模块 `src/mockAnalytics.ts`：
  - 基于真实类型 `MockInterviewReport` 实现 `computeMockReadiness`（总场次、通过/边缘/需加强分布、按模板均分与最高分、最近场次分值趋势 `delta`、每题平均耗时、归一化去重高频 `red flag` Top N）；
  - 完整空值/脏值防御（绝不产生 `NaN` / `Infinity`）。
- [ ] **T-05**（`plugin-developer`）更新 `src/ui/AnalyticsTab.tsx` 与 `src/ui/WorkspaceApp.tsx`：
  - 读取 `ctrl.plugin.mockReportStore?.reports ?? []`，渲染 `Mock Readiness` 汇总卡片（`data-testid="analytics-mock-readiness-card"`，数值用 `cd-mono cd-tabular`）；
  - 无模考记录时渲染空状态引导与可选 `onGoMock` 跳转按钮；严格遵循 `jhua-ui-ux` 令牌、无裸 `<select>`。

## Phase 3 · 考前一页纸弹窗体验打磨
- [ ] **T-06**（`plugin-developer`）更新 `src/cheatSheet.ts`：
  - `formatCheatSheetMarkdown` 在 `card.englishHook` 非空时安全输出 `- 英文开场：<sanitized>`，为空时不输出多余占位行。
- [ ] **T-07**（`plugin-developer`）更新 `src/ui/CheatSheetModal.tsx`、`src/ui/WorkspaceApp.tsx` 与 `styles.css`：
  - 卡片内渲染 `card.englishHook`（纯文本插值，零 HTML 注入）；
  - 每个红题避坑条目的 `Q-ID` 改为可点击按钮（`带入精练台`），补全 `data-testid`、`aria-label`、`title`、键盘聚焦轮廓；
  - `WorkspaceApp.tsx` 接线 `onJumpToQuestion`：关闭弹窗 → `ctrl.jumpToQuestionId(qid)` → 命中后切 `"studio"` 并滚回顶部（未命中则轻提示不崩）；
  - 补齐 `styles.css` 令牌样式，兼容三主题 × 亮暗模式。

## Phase 4 · 单测、升版、门禁与真实复测
- [ ] **T-08**（`plugin-developer`）新增 `tests/stage15.test.mjs` 并接入 `package.json` `npm test`：
  - 覆盖 `HP-02`～`HP-05` 及 `EDGE-06`～`EDGE-10` + 静态安全/A11y 检查。
- [ ] **T-09**（`plugin-developer`）将 `package.json` 与 `manifest.json` 版本号升至 `"4.6.0"`。
- [ ] **T-10**（`plugin-developer`）执行 Gate 1 全量验证：
  - `npm run typecheck`、`npm run build`、`npm run build:preview`、`npm test`、`npm run test:e2e` 全绿（核验新增看板卡片与一页纸跳转 E2E 断言）。
- [ ] **T-11**（`plugin-developer`）重跑真实 3 轮追问链深度基准：
  - `node scripts/run-followup-chain-benchmark.mjs --concurrency 2 --effort low --timeout-sec 120 --out "docs/exploration/2027-01-01-agy三轮追问链深度基准报告.md"`
  - 核验 `overallPass === true`（`12/12`、`0/12` false deduction、`tmpDirCleaned === true`）。
- [ ] **T-12**（`adversarial-qa` + `candidate-coach`）：
  - Gate 2 对抗质检：审校否定豁免防逃逸、空值防御、安全转义、键盘可访问性与 `职业OS/` 只读零漂移；
  - 候选人走查：确认 `Mock Readiness` 一眼能看懂强弱，考前一页纸点红题即开练且英文钩子顺口。

# Tasks 007: 今日 15 分钟冲刺包与模拟面试短板复刷闭环任务清单

- **对应 Spec**：[spec.md](./spec.md)
- **对应 Plan**：[plan.md](./plan.md)
- **执行分支**：`feat/v4-studio`（严禁合并 `main`，严禁写 `职业OS/`，协调者未指示前勿改 `specs/CURRENT.md`）

## Phase 1 · 纯逻辑编排器与安全剪贴板
- [ ] **T-01**（`plugin-developer`）新增 `src/dailySprint.ts`：
  - 实现 FNV-1a 日期播种哈希 `hashDateSeed(dateStr, id)`（零 `Math.random()`）；
  - 实现 `composeDailySprintPack`：去重生成 `4` 题冲刺包（`2` 逾期/最低红题、回退黄→未刷→绿；`1` Track B/D 核心题且**严格先过滤排除 `doNotCite === true` 的 S 级弹药**；`1` 外企 L2 `Q-086`～`Q-100`；题库 `< 4` 优雅收缩；按 `red` → `green` 节奏排序）；
  - 实现 `computeDailySprintProgress`：基于本地日期 `formatLocalDate` 安全校验 `lastPracticedAt` 与 `history[].timestamp` 及可选 `sessionCompletedIds`，畸形时间不抛错；
  - 实现 `copyTextSafely(text)`（`navigator.clipboard.writeText` → `execCommand` 兜底，全 `try/catch`，永不抛出未捕获拒绝）。

## Phase 2 · 控制器集成（`src/state.ts`）
- [ ] **T-02**（`plugin-developer`）扩展 `src/state.ts`：
  - 新增 `getDailySprintPack(today?)` 与 `getDailySprintProgress(pack, today?)`；
  - 新增 `startDailySprintSession(pack?)`：装入冲刺包题目（保持 `red` → `green` 顺序），设置 `sessionLabel`，定位第一道今日未完成槽位并重置秒表；
  - 新增 `loadQuestionsForRemediation(questionIds, label?)`：将短板题按顺序去重装入 Studio 问卷并切到最低分第 1 题，找不到题目时返回 `0` 并诚实 `Notice`。

## Phase 3 · UI 组件挂载（Studio / Analytics / MockInterviewTab）
- [ ] **T-03**（`plugin-developer`）新增 `src/ui/DailySprintCard.tsx` 并补充 `styles.css`：
  - Studio 版 `DailySprintCard`：显示 `YYYY-MM-DD`、`tabular-nums` 完成计数 `doneCount / totalCount`、进度条、4 题状态胶囊（含文字/读屏 `已完成` 状态、非 `doNotCite` S 级弹药标题）与 **`一键开练今日冲刺`**（空题库禁用并显示空态）；
  - Analytics 版 `DailySprintAnalyticsBanner`：紧凑显示 `"已完成 X/4"`（`cd-tabular`）+ 一键跳回 Studio 按钮。
- [ ] **T-04**（`plugin-developer`）更新 `src/ui/MockInterviewTab.tsx` 与 `styles.css`：
  - `MockInterviewTab` 与 `MockReportDetailPanel` 接受可选 `onJumpToStudio?: () => void`；
  - 在每条 `report.weaknesses` 与报告摘要区新增 **`带入精练台定向复刷`** 按钮（带含题号 `aria-label`）；无高危短板时隐藏/展示正向徽章；
  - 在报告操作栏新增 **`复制复盘 Markdown`** 按钮，复用 `formatMockReportMarkdown` + `copyTextSafely`，配合 `role="status"` / `role="alert"` 内联反馈（零 `alert/confirm`）与 `useEffect` `clearTimeout` 清理。
- [ ] **T-05**（`plugin-developer`）更新 `src/ui/WorkspaceApp.tsx`：
  - Studio Tab 挂载 `<DailySprintCard ctrl={ctrl} />`；
  - Analytics Tab 挂载 `<DailySprintAnalyticsBanner ctrl={ctrl} onGoStudio={() => setTab("studio")} />`；
  - 给 `<MockInterviewTab ctrl={ctrl} onJumpToStudio={...} />` 传入切 Tab 并平滑滚顶回调。

## Phase 4 · 单元测试、E2E 与双层门禁
- [ ] **T-06**（`plugin-developer`）新增 `tests/stage6-sprint-remediation.test.mjs` 并接入 `package.json` `npm test`：
  - 覆盖 `DDT-01`～`DDT-11`：空题库、1/2/3 题收缩、0 红题回退、全绿题库、候选高度重叠去重、`doNotCite: true` 严格排除、同日确定性与跨日轮换、畸形 `lastPracticedAt` 与本地时区边界、`copyTextSafely` 成功与双失败兜底。
- [ ] **T-07**（`plugin-developer`）扩展 `tests/e2e/preview.e2e.mjs`：
  - 验证 `GJ-01`～`GJ-05`（冲刺包同日刷新不漂移、`tabular-nums` `X / 4` 计数、一键开练、Analytics 提醒跳回 Studio、模考单条与批量弱项复刷跳 Studio 展示 Spoken Guide + Ammo、`复制复盘 Markdown` 成功与 reject 双态反馈、零 `<select>` / 零原生弹窗 / 零 `console.error` / 零水平溢出）。
- [ ] **T-08**（`plugin-developer`）执行 Gate 1：`npm run typecheck`、`npm run build`、`npm run build:preview`、`npm test`、`npm run test:e2e`。
- [ ] **T-09**（`adversarial-qa`）执行 Gate 2 六维对抗质检：重点复核 `doNotCite` 绝对排除、同日零漂移、UTC/本地跨日判定、剪贴板失败态无未捕获拒绝、及 `职业OS/` 100% 只读零漂移。
- [ ] **T-10**（`candidate-coach`）候选人体验走查：实际走一遍「打开工作台 → 一键开练今日 15 分钟冲刺 → 模拟面试交卷 → 点短板带入精练台复刷 → 一键复制复盘 Markdown」。

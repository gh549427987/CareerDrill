# Tasks 010: 口语流畅度与口头禅感知、连练打卡与红转绿统计、全局未提交草稿保险箱

- **对应 Spec**：[spec.md](./spec.md)
- **对应 Plan**：[plan.md](./plan.md)
- **执行分支**：`feat/v4-studio`（严禁合并 `main`，严禁写 `职业OS/`，协调者未指示前勿改 `specs/CURRENT.md`）
- **目标版本**：`4.1.0`

## Phase 1 · 纯逻辑分析器与统计器
- [ ] **T-01**（`plugin-developer`）新增 `src/fluencyAnalyzer.ts`（零 IO / 零 DOM）：
  - 实现中英文口头禅上下文检测（中文：`就是` / `然后` / `那个` / `其实吧` / `怎么说呢` / `呃` / `嗯`；英文：`um` / `uh` / `like` / `you know` / `basically` / `sort of`）；
  - 放行正当连接词/比较表达（`"like a proxy"`、`"I would like to"`、单次顺序 `"先...然后..."`、定义型 `"核心就是"`、常见名词前 `"那个项目"`）；
  - 仅在 `durationSec >= 10` 且 `effectiveUnits > 0` 时计算实测语速（`CPM` / `WPM`）并给出 `语速偏快` / `黄金口述语速` / `偏慢或停顿多`。
- [ ] **T-02**（`plugin-developer`）新增 `src/streakTracker.ts`（纯只读）：
  - 复用 `src/sm2.ts` 的 `formatLocalDate` 与 `addDays`，安全忽略畸形与未来时间戳；
  - 聚合 `currentStreakDays`、`bestStreakDays`、`activeDaysLast14`、`redToGreenCount`（`minScore <= 5 && max/best >= 8`）。

## Phase 2 · 全局未提交草稿保险箱（`src/types.ts` & `src/state.ts`）
- [ ] **T-03**（`plugin-developer`）扩展 `src/types.ts` 与 `src/state.ts`：
  - `SessionSlot` 新增可选 `draftAutoRestored?: boolean`；
  - 在 `DrillController` 新增 `unsavedDraftCache`（LRU `max = 100`）、`stashSlotsToDraftCache`、`hydrateSlotFromDraftCache` 与 `dismissDraftRestoredNotice`；
  - 接入全部 4 个批量替换方法（`startNewSession`、`startRedDrillSession`、`startDailySprintSession`、`loadQuestionsForRemediation`）及 `loadQuestion`；
  - 在 `submitSlot`、`resetSlotChain` 与空草稿编辑时正确清理缓存防僵尸草稿。

## Phase 3 · UI 挂载与版本升级
- [ ] **T-04**（`plugin-developer`）更新 `src/ui/OralScaffoldBar.tsx` 与 `src/ui/shared.tsx`（`EvalFeedbackCard`）：
  - `OralScaffoldBar` 展示轻量非阻塞口头禅提示胶囊与可选温和建议；
  - `EvalFeedbackCard` 展示口头禅统计与 `durationSec >= 10` 实测语速（`cd-tabular`）。
- [ ] **T-05**（`plugin-developer`）更新 `src/ui/DailySprintCard.tsx` 与 `src/ui/WorkspaceApp.tsx`：
  - `DailySprintCard` 展示紧凑连练/最长/红转绿徽章；
  - `Analytics` 视图展示连练 KPI 与 `activeDaysLast14` 14 天活跃小条（每日带 `aria-label`）；
  - Studio 输入框上方展示柔和 `已自动恢复未提交草稿` 提示横幅（`role="status"` + `知道了` 按钮）。
- [ ] **T-06**（`plugin-developer`）补充 `styles.css` 紧凑样式（全量复用主题令牌、作用域 `.cd-app`），并将 `package.json`、`manifest.json` 版本号升至 **`4.1.0`**。

## Phase 4 · 单测、E2E 与双层门禁
- [ ] **T-07**（`plugin-developer`）新增 `tests/stage9-fluency-streak-vault.test.mjs` 并接入 `npm test`：
  - 完整覆盖 `DDT-01`～`DDT-14`（正当 `"like"` / `"先...然后..."` 不误报、`durationSec < 10` 抑制、本地午夜边界、畸形与未来时间戳、红转绿口径、`100` 条 LRU 淘汰、清理防僵尸草稿、XSS 安全、5,000 字 `< 50ms` 无 ReDoS、`ProgressStore` 零突变）。
- [ ] **T-08**（`plugin-developer`）扩展 `tests/e2e/preview.e2e.mjs`：
  - 验证 `GJ-01`～`GJ-05`（非阻塞提示、实测语速 `tabular-nums`、连练徽章与 14 天活跃条 `aria-label`、跨批量替换草稿自动恢复横幅、零 `<select>` / 零原生弹窗 / 零水平溢出 / 6 主题对比度）。
- [ ] **T-09**（`plugin-developer`）执行 Gate 1：`npm run typecheck`、`npm run build`、`npm run build:preview`、`npm test`、`npm run test:e2e`。
- [ ] **T-10**（`adversarial-qa` + `candidate-coach`）：
  - Gate 2 六维对抗质检（重点核验误报边界、跨日时区、LRU 淘汰精确性、XSS 与 `职业OS/` 100% 只读零漂移）；
  - `candidate-coach` 从真实候选人视角走查开口提示语气、14 天连练视觉与切卷草稿恢复手感。

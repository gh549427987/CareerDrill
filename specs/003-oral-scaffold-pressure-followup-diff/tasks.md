# Tasks 003: 口述节奏脚手架、多轮压力追问与红转绿作答对比任务清单

- **对应 Spec**：[spec.md](./spec.md)
- **对应 Plan**：[plan.md](./plan.md)
- **执行分支**：`feat/v4-studio`（**严禁写 Obsidian Vault，严禁合并 `main`**）

## Phase 1 · 纯逻辑模块与 Prompt 引擎扩展
- [ ] **T-01**（`plugin-developer`）更新 `src/types.ts`：新增 `InterviewerPersona`、`PacingTargetSec`、`CareerDrillSettings` 可选/默认字段（`interviewerPersona: "friendly-lead"`、`defaultTargetDurationSec: 60`），以及 `DrillAttempt`/`SlotEvalRound`/`GradingTask` 可选字段（`persona`、`followUpRound`、`followUpContext.round/maxRounds/historyDigest`）。
- [ ] **T-02**（`plugin-developer`）新增 `src/oralScaffold.ts`（纯函数）：
  - `estimateSpeakingDuration(text, targetSec)`（中文 `200–240` 字/分、英文 `110–130` 词/分、混排加权、四档状态带）
  - `insertScaffoldNonDestructive(draft, lang, action)`（中/英三段骨架、防重复检测、保留 `prevDraft` 供撤销）
  - `evaluateSelfChecks(draft, manualOverrides)`（4 项自检 pill + `noBlame` 雷区词启发式警示）
- [ ] **T-03**（`plugin-developer`）新增 `src/answerDiff.ts`（纯函数）：
  - `selectDefaultDiffPair(attempts)`（默认最低/最早红题 vs 最新，兼容无红题/单条/同分边界）
  - `compareAttempts(before, after)`（分差、评级跃迁、耗时差、新增命中/已清雷区/已补与剩余缺口，兼容缺失字段）
  - `computeTextDiff(beforeText, afterText)`（安全文本 segment 数组、相同/空串快路径、20KB/LCS 复杂度上限退化护栏 `< 50ms`）
- [ ] **T-04**（`plugin-developer`）更新 `src/engine.ts`：导出 `INTERVIEWER_PERSONAS`、`normalizePersona()`、`MAX_ROUNDS_PER_SLOT = 3`，在 `buildDrillPrompt()` 中安全注入人格与多轮摘要，**锁死 `softRules` 仅了解不扣分与去教科书化铁律为最高优先级**。

## Phase 2 · 状态机与设置接入
- [ ] **T-05**（`plugin-developer`）更新 `src/state.ts`：
  - 新增 `setInterviewerPersona`、`setDefaultTargetDuration`、`getSlotReservedRoundCount`
  - `submitSlot` / `submitMockSlot` 强制 `MAX_ROUNDS_PER_SLOT = 3` 硬上限（计入 `queued`/`running`，防并发 Round 4）
  - 自动携带 `persona` 与精简 `historyDigest`，写入 `evalRound` 与 `attempt`
- [ ] **T-06**（`plugin-developer`）更新 `src/settings.ts`：增加「默认面试官人格」与「默认口述目标时长（60s / 90s / 120s）」自定义 button pill（严禁裸 `<select>`）。

## Phase 3 · 独立 UI 组件与轻量 `.cd-dock` 护栏
- [ ] **T-07**（`plugin-developer`）新增 `src/ui/OralScaffoldBar.tsx`：目标时长 pill、实时 `tabular-nums` 节奏进度条、非破坏性骨架按钮（非空走 `SmoothCollapse` 内联无损选择条 + 撤销，严禁 `confirm()`）、4 项自检 toggle pill（非阻塞）。
- [ ] **T-08**（`plugin-developer`）新增 `src/ui/FollowUpChainBar.tsx`：3 面试官人格 pill 切换器、`Round 1 / 3` → `Round 3 / 3` 可视化步进器、满 3 轮收官卡片（直通对比演进 / 切下一题）。
- [ ] **T-09**（`plugin-developer`）新增 `src/ui/AnswerDiffPanel.tsx`：`CustomSelect` 任选两次作答、重置为红题基线 vs 最新按钮、分差/跃迁/要点双栏、合并高亮与左右对照切换（`+/-` 符号 + `aria-label`，零 `dangerouslySetInnerHTML`）、相同态与空态。
- [ ] **T-10**（`plugin-developer`）轻量更新 `src/ui/TaskQueueDock.tsx`：补齐 `aria-label` / `aria-expanded`、多任务/追问展开态 `max-height` 防遮挡护栏（不越界重定位，留待 Stage 4）。
- [ ] **T-11**（`plugin-developer`）最小化更新 `src/ui/WorkspaceApp.tsx` 与 `styles.css`：
  - Studio 主作答与追问区挂载 `OralScaffoldBar`、`FollowUpChainBar`、`对比历史最佳/上次作答` 按钮与底部 `pb-24` 安全留白
  - History Tab 为多作答题目挂载 `对比演进` 按钮与 `AnswerDiffPanel`
  - 全程 `lucide-react` SVG、零裸 `<select>`、零 `alert/confirm/prompt`、Light/Dark 双模 Token、`tabular-nums`。

## Phase 4 · 测试与门禁验收
- [ ] **T-12**（`plugin-developer`）新增单元测试并接入 `npm test`（`oralScaffold` / `answerDiff` / `engine` persona+prompt / `state` 3-round cap），完整覆盖 [spec.md](./spec.md) §3.3 的 `DDT-01`～`DDT-16`。
- [ ] **T-13**（`plugin-developer`）扩展 `tests/e2e/preview.e2e.mjs` 覆盖 `GJ-01`～`GJ-04`、`1440×900` & `1024×768`、Light & Dark 无水平溢出、`0` 裸 `<select>`、`0` `dangerouslySetInnerHTML`、`0 console.error` / `0 pageerror`、零外网请求。
- [ ] **T-14**（`plugin-developer`）执行 Gate 1：`npm run typecheck`、`npm run build`、`npm run build:preview`、`npm test`、`npm run test:e2e`。
- [ ] **T-15**（`adversarial-qa`）执行 Gate 2 六维对抗质检（并发 Round 4 截断、`bar-raiser` 不覆盖 `softRules`、20KB & XSS Diff、非空骨架无损性与撤销）。
- [ ] **T-16**（`candidate-coach`）真实候选人视角走查 `Q-001`、`Q-007`、`Q-087` 的节奏脚手架、3 轮追问压迫感与红转绿对比可读性。

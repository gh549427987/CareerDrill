# Tasks 004: 广佛外企 L2 实用英语教练专页与口语评分校准任务清单

- **对应 Spec**：[spec.md](./spec.md)
- **对应 Plan**：[plan.md](./plan.md)
- **执行分支**：`feat/v4-studio`（**严禁写 Obsidian Vault，严禁合并 `main`**）

## Phase 1 · 纯逻辑模块与 L2 Prompt 校准
- [ ] **T-01**（`plugin-developer`）更新 `src/types.ts`：新增 `DrillLanguageMode`（`"zh" | "en-l2"`），在 `CareerDrillSettings`、`DrillAttempt`、`SlotEvalRound`、`GradingTask` 新增可选字段 `defaultLanguageMode` / `languageMode`（向后兼容旧版 `progress.json`）。
- [ ] **T-02**（`plugin-developer`）新增 `src/englishL2Coach.ts`（纯函数，零 IO / 零 DOM）：
  - 6 大分类 L2 句式框架库（优先同步 `SpokenGuideBundle.l2BufferLines`，空时回退逐字对齐 `07-详解` 的 5 行救命缓冲句常量；短句高频词、无未核实指标）
  - `splitL2Sentences(text)`（保护 `libUE4.so` / 版本号点号不被误切）
  - `extractL2CueCards(question, guide, linkedAmmo)`（真实字段 `l2English` + `l2Keywords`，安全兜底 Track B/D 无专属 L2 题，优先复用 `ProjectAmmoCard.englishHook`）
  - `estimateL2SpeakingDuration(text, targetSec)`（`110–130 wpm`，支持中英混排且无 `NaN`，复用/对齐 Stage 2 节奏带）
  - `insertL2PhraseNonDestructive(draft, phrase)`（无损追加、去重、返回 `prevDraft` 供撤销）
  - `normalizeLanguageMode(raw)`（白名单校验，脏值回退 `"zh"`）
- [ ] **T-03**（`plugin-developer`）最小化更新 `src/engine.ts`：在 `buildDrillPrompt()` 中接入可选 `languageMode?: DrillLanguageMode`（`"zh"` 零变化；`"en-l2"` 注入 L2 短句鼓励与简洁改写要求，并锁死 `softRules` 仅了解不扣分铁律为最高优先级）。

## Phase 2 · 状态机与设置透传
- [ ] **T-04**（`plugin-developer`）更新 `src/state.ts`：`submitSlot` / 队列任务构建支持显式传入 `languageMode`（默认读取设置 `defaultLanguageMode ?? "zh"`），写入 `GradingTask`、`SlotEvalRound` 与 `DrillAttempt` 并透传给 `buildDrillPrompt()`。
- [ ] **T-05**（`plugin-developer`）更新 `src/settings.ts`（可选轻量项）：提供默认语言模式切换 pill（`中文口述` / `L2 外企英语`，严禁裸 `<select>`）。

## Phase 3 · 独立 UI 专页 `"外企英语"`
- [ ] **T-06**（`plugin-developer`）新增 `src/ui/EnglishL2Tab.tsx`：
  - 可筛选卡池（`Q-086`～`Q-100` / Track B / Track D / 掌握度 pill / 关键词搜索，零裸 `<select>`）
  - 三步渐进口语模式：`双语拆句对照` → `关键词提示盲说 Cue-Cards` → `全盲自由作答`（全部使用 `SmoothCollapse` + `cubic-bezier(0.22, 1, 0.36, 1)`，带 `aria-expanded`）
  - 可折叠 `L2 句式库与救命缓冲句` 抽屉（6 分类 pill、`复制` / `插入草稿`、内联反馈徽标与单步 `撤销`，零 `alert/confirm/prompt`）
  - 英文作答框 + `tabular-nums` 词数与 `110–130 wpm` 时长进度条（`45s / 60s / 90s` 目标）+ `按 L2 标准评分` 按钮 + `EvalFeedbackCard` 复用 + 底部 `pb-24` 避让留白
- [ ] **T-07**（`plugin-developer`）最小化更新 `src/ui/WorkspaceApp.tsx` 与 `styles.css`：
  - `MainTab` 新增 `"english"`（标签：`外企英语`，`lucide-react` 图标）并渲染 `<EnglishL2Tab ctrl={ctrl} />`
  - 补齐 Light/Dark 双模 Token、`1024×768` 自适应布局与 `prefers-reduced-motion: reduce` 兼容。

## Phase 4 · 测试与门禁验收
- [ ] **T-08**（`plugin-developer`）新增单元测试并接入 `npm test`（`englishL2Coach` + `engine` `en-l2` 校准），完整覆盖 [spec.md](./spec.md) §3.3 的 `DDT-01`～`DDT-16`。
- [ ] **T-09**（`plugin-developer`）扩展 `tests/e2e/preview.e2e.mjs` 覆盖 `GJ-01`～`GJ-04`、`1440×900` & `1024×768`、Light & Dark 无水平溢出、`0` 裸 `<select>`、`0` `alert/confirm/prompt`、`0` `dangerouslySetInnerHTML`、`0 console.error` / `0 pageerror`、零外网请求。
- [ ] **T-10**（`plugin-developer`）执行 Gate 1：`npm run typecheck`、`npm run build`、`npm run build:preview`、`npm test`、`npm run test:e2e`。
- [ ] **T-11**（`adversarial-qa`）执行 Gate 2 六维对抗质检（Clipboard 失败态、Track B/D 无 L2 兜底、`en-l2 + bar-raiser + softRules` 优先级不反转、XSS 安全插入草稿、中英混排词数无 `NaN`、双视口防遮挡）。
- [ ] **T-12**（`candidate-coach`）真实候选人视角走查 `Q-086`、`Q-087`、`Q-095` 与一道无专属 L2 的 Track B/D 题，确认 L2 短句顺口、Cue-Cards 真能脱稿起提示作用。

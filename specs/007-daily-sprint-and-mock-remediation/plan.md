# Plan 007: 今日 15 分钟冲刺包与模拟面试短板复刷闭环技术方案

- **对应 Spec**：[spec.md](./spec.md)
- **执行分支**：`feat/v4-studio`（严禁合并 `main`，严禁写入 `职业OS/`，本阶段不修改 `specs/CURRENT.md`）
- **最小改动原则**：最大化复用 `sm2.ts`（`formatLocalDate` / `getMastery`）、`projectAmmoParser.ts`（`rankProjectAmmoForQuestion`）、`mockInterview.ts`（`formatMockReportMarkdown`）与 `state.ts`（`jumpToQuestionId` / `loadQuestion`），不引入任何新第三方依赖。

## 1. 文件改动边界

### 新增文件
| 文件 | 职责 | 依赖 |
| --- | --- | --- |
| `src/dailySprint.ts` | 纯确定性日期播种冲刺包编排器（`composeDailySprintPack`、`computeDailySprintProgress`、`hashDateSeed`）与安全剪贴板工具（或放 `src/ui/clipboard.ts`） | `./sm2`, `./projectAmmoParser`, `./types` |
| `src/ui/DailySprintCard.tsx` | Studio 紧凑「今日 15 分钟冲刺包」卡片 + Analytics 紧凑 `"已完成 X/4"` 提醒条组件（可导出 `DailySprintAnalyticsBanner`） | `./primitives`, `../dailySprint`, `../state` |
| `tests/stage6-sprint-remediation.test.mjs` | 覆盖 `composeDailySprintPack` / `computeDailySprintProgress` / `copyTextSafely` 的全部 `DDT-01`～`DDT-11` 与确定性回归 | Node 内置 `node:test` / `node:assert/strict` |

### 最小化修改文件
| 文件 | 改动内容 |
| --- | --- |
| `src/state.ts` | 新增 `startDailySprintSession(pack?: DailySprintPack)` 与 `loadQuestionsForRemediation(questionIds: string[], label?: string): number`；新增/复用 `getDailySprintPack(today?)` 与 `getDailySprintProgress(pack, today?)` 快捷方法（不改现有 `startNewSession` / `submitSlot` 契约） |
| `src/ui/MockInterviewTab.tsx` | `MockInterviewTab` 与 `MockReportDetailPanel` 新增可选 `onJumpToStudio?: () => void`；每条短板与报告摘要区添加 `带入精练台定向复刷` 按钮；添加 `复制复盘 Markdown` 按钮 + 安全剪贴板 + `role="status"` / `role="alert"` 内联反馈与 `clearTimeout` 清理 |
| `src/ui/WorkspaceApp.tsx` | Studio Tab 挂载 `<DailySprintCard ctrl={ctrl} />`；Analytics Tab 挂载 `<DailySprintAnalyticsBanner ctrl={ctrl} onGoStudio={() => setTab("studio")} />`；给 `<MockInterviewTab ctrl={ctrl} onJumpToStudio={handleJumpToStudio} />` 传入切 Tab 并滚顶回调 |
| `styles.css` | 新增 `.cd-sprint-card`、`.cd-sprint-pills`、`.cd-sprint-banner`、`.cd-copy-feedback` 紧凑样式（全量复用既有 `--card` / `--border` / `--primary` / `--muted-foreground` 与 `cd-tabular` 令牌，作用域收敛 `.cd-app`） |
| `tests/e2e/preview.e2e.mjs` | 新增 Stage 6 E2E 用例覆盖 `GJ-01`～`GJ-05` 与剪贴板成功/拒绝双态 |
| `package.json` | 将 `tests/stage6-sprint-remediation.test.mjs` 接入 `npm test` |

## 2. 关键技术设计决策

### 2.1 日期播种确定性算法（`src/dailySprint.ts`）
- `hashString(str: string): number`：使用无符号 32 位 FNV-1a（`0x811c9dc5` 初值，`0x01000193` 质数），完全纯同步、零随机、跨平台一致。
- 同优先级平局排序：当两个候选处于同一掌握度桶、相同 `lastScore` 且相同 `nextReviewDate` 时，用 `hashString(`${today}:${q.id}`)` 升序作为平局打破键（最后再用 `q.id` 兜底）。
- 好处：
  1. **当天 100% 稳定**：同一本地日期刷新多少次、切多少次 Tab，冲刺包 4 题与顺序分毫不差；
  2. **跨天自然轮换**：不同日期会对平局候选做确定性洗牌，避免每天都抽到 `Q-001` 和 `Q-002`。

### 2.2 `doNotCite` 绝对排除门禁
- 在筛选 Track B/D 的 S 级项目弹药前，**先执行严格白名单过滤**：
  ```ts
  const eligibleSCards = ammoCards.filter(
    (card) => card.tier === "S" && card.doNotCite !== true
  );
  ```
- 再调用 `rankProjectAmmoForQuestion(q, guidesById?.[q.id] ?? null, eligibleSCards, 1)`。
- 只有当返回数组非空且 `ranked[0].score > 0` 时，才认定该题「具备非 `doNotCite` S 级真实项目弹药」并写入 `linkedAmmo`。
- 这样从结构上保证 `doNotCite === true` 卡片绝不可能进入筛选条件或 UI 展示。

### 2.3 `red` → `green` 节奏排序与 `lastPracticedAt` 本地日期判定
- 编排顺序天然符合冲刺手感：
  1. Slot 1–2：`red-overdue`（最难/逾期优先）；
  2. Slot 3：`track-bd-ammo`（真实商单弹药核心题）；
  3. Slot 4：`foreign-l2`（外企 L2 收尾题）；
  4. 任何被 `green` 补位出来的题放到最后，形成平滑的 `red` → `green` 节奏。
- 今日完成判定 helper `isTimestampOnLocalDate(raw: string | undefined, targetDate: string): boolean`：
  - 空值返回 `false`；
  - `const dt = new Date(raw); if (Number.isNaN(dt.getTime())) return false;`
  - 返回 `formatLocalDate(dt) === targetDate`（严禁使用 `raw.slice(0, 10)`，防止 UTC ISO 字符串在东八区清晨误判跨日）。

### 2.4 模拟面试弱项复刷复用既有 `sessionSlots`
- 单条短板点击：直接调用既有 `ctrl.jumpToQuestionId(w.questionId)` + `onJumpToStudio?.()`；如果题库里找不到该题，返回 `false` 并用 `Notice` 诚实提示，不破坏当前问卷。
- 摘要区批量短板点击：调用新增 `ctrl.loadQuestionsForRemediation(report.weaknesses.map(w => w.questionId), "模考短板复刷")`：
  - 过滤出当前题库/缓存中存在的题目并按原顺序（已按分数升序）去重；
  - 装入 `ctrl.sessionSlots`，`activeSlotIndex = 0`（最低分题），重置秒表；
  - 跳转 `tab = "studio"`。

### 2.5 安全剪贴板（零 `alert()`/`confirm()`）
- 封装 `copyTextSafely(text: string): Promise<{ ok: boolean; method: "clipboard" | "execCommand" | "none" }>`：
  - 第 1 步：`navigator?.clipboard?.writeText` 存在则 `await`；成功返回 `{ ok: true, method: "clipboard" }`；
  - 第 2 步：若不可用或抛错，在 `typeof document !== "undefined"` 时创建临时只读 `<textarea>`（屏幕外定位）、`select()`、`document.execCommand("copy")`，在 `finally` 移除节点；
  - 全部包在 `try/catch` 中，永远 resolve，绝不抛出未捕获拒绝。
- `MockReportDetailPanel` 内用 `useRef<number | null>(null)` 管理反馈定时器，`useEffect` cleanup 保证卸载时 `clearTimeout`。

## 3. 风险与回滚预案
- **风险 1**：Studio 卡片过多挤压首屏题干高度。
  - **缓解**：`DailySprintCard` 设计为单行/双层极简胶囊卡片（无多余大段文字，桌面高度控制在 `~88–110px`），保持核心题干在 `1024×768` 下仍首屏可见。
- **风险 2**：`MockInterviewTab` 中历史报告展开后的 `MockReportDetailPanel` 与刚交卷的高亮报告共用同一组件，需确保两处都能正常复制 Markdown 和跳回 Studio，且各自反馈状态独立不串台。
  - **缓解**：将复制状态（`copyState` / `copyTimerRef`）保持在 `MockReportDetailPanel` 局部组件内。
- **风险 3**：`UTC` vs 本地时间导致的测试跨日抖动。
  - **缓解**：所有日期逻辑统一走 `formatLocalDate(new Date(ts))` 并在纯函数内接受显式 `today` 参数。
- **回滚**：仅涉及新增 `src/dailySprint.ts`、`src/ui/DailySprintCard.tsx` 与轻量 UI 挂载，若出现回归可直接回退对应 commit，不影响现有 Stage 0–5 功能或 `职业OS/`。

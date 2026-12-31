# Gate 2 对抗质检报告 — Stage 6 (`007-daily-sprint-and-mock-remediation`)

- **审计日期**：`2026-12-31`（UTC `2026-12-31T19:04Z`）
- **分支 / 基线**：`feat/v4-studio`（`main` 锁定 `v3.0.0`）
- **审计范围**：`src/dailySprint.ts`、`src/ui/DailySprintCard.tsx`、`src/ui/MockInterviewTab.tsx`、`src/ui/SidebarApp.tsx`（`F-01`）、`src/ui/primitives.tsx`（`F-02`）、`src/ui/AnswerDiffPanel.tsx`（`F-03`）、`src/state.ts`（`pinnedDailySprint` / `loadQuestionsForRemediation`）
- **新增对抗测试**：
  - `tests/stage6-adversarial.test.mjs`（12 项 DDT/契约对抗用例）
  - `tests/e2e/stage6-adversarial.e2e.mjs`（Headless Chrome 双视口双主题 + 剪贴板双态 + `F-01`/`F-02` 实测）
- **最终结论**：**0 BLOCKER / 0 MAJOR / 4 MINOR** → **`VERDICT: PASS`**

---

## 1. Build & Test Gate（构建与既有回归门禁）

| 检查项 | 命令 | 结果 | 备注 |
| --- | --- | --- | --- |
| TypeScript 校验 | `npm run typecheck` | **PASS** | `tsc --noEmit` 退出码 `0` |
| 插件构建 | `npm run build` | **PASS** | `esbuild.config.mjs` 退出码 `0` |
| 预览沙盒构建 | `npm run build:preview` | **PASS** | `preview/dist/bundle.js` (`1,190,982` bytes), `0 unresolved requires` |
| 单元测试基线 | `npm test` | **PASS** | **`167/167`** 通过（`0 fail / 0 cancelled / 0 skipped / 0 todo`, `668ms`） |
| E2E 回归套件 | `npm run test:e2e` | **PASS** | Stage 0–6 全部通过（`0 console.error / 0 pageerror / 0 external requests`） |
| 测试完整性核验 | `git diff tests/e2e/preview.e2e.mjs` | **PASS** | 零 `skip` / `only` / `todo` / 断言弱化 |

---

## 2. Adversarial DDT Unit/Contract Tests（`tests/stage6-adversarial.test.mjs`）

命令：`node --test tests/stage6-adversarial.test.mjs` → **12/12 PASS**（`189.99ms`）

| 用例 | 覆盖点 | 结果 |
| --- | --- | --- |
| `ADV-01` | 空题库 + 空白/重复 `question.id`（保留首条、严格去重、排除空 ID） | **PASS** |
| `ADV-02` | `1` / `2` / `3` 题极小题库优雅收缩且无重复 | **PASS** |
| `ADV-03` | 全绿 12 题库同日 FNV-1a 100% 确定性 + 跨 10 天轮换 + 源码零 `Math.random()` | **PASS** |
| `ADV-04` | 自定义恶意 `rankAmmoFn` 强行返回 `doNotCite === true` S 级卡仍被双重拦截（排序前白名单 + 排序后校验） | **PASS** |
| `ADV-05` | 非法 `today` 字符串（`""` / `"not-a-date"` / `"2026/12/31"` / `"2026-1-5"`）回退合法本地 `YYYY-MM-DD` | **PASS** |
| `ADV-06` | 本地零点边界（`00:00:00.001` / `23:59:59.999` vs 前后 1ms）、epoch `1970`、未来 `2099`、`""` / `"NaN"` / `null` / `undefined` / number 时间戳 | **PASS** |
| `ADV-07` | XSS（`<img src=x onerror=alert(1)>`）+ Emoji / Unicode + 500 字超长题干在编排与 `linkedAmmo` 中安全透传无异常 | **PASS** |
| `ADV-08` | `copyTextSafely` 全失败矩阵：`writeText` 抛错 + `execCommand` 缺失 / 抛错 / 返回 `false` + 无 `navigator`/`document`，均返回 `{ ok: false, method: "none" }`，临时 `<textarea>` 在 `finally` 100% 回收，零未捕获 rejection | **PASS** |
| `ADV-09` | 真实 `DrillController` 上验证 `pinnedDailySprint` 防漂移：红题变绿并写入今日时间戳后，4 个 `question.id` 严格保持不变，题面 `mastery` 实时更新为 `green`、`doneCount` `0 → 1`；跨日 / 题库长度变化 / `invalidateDailySprintPack()` 均干净失效 | **PASS** |
| `ADV-10` | `loadQuestionsForRemediation` 对重复 ID / 不存在 ID 的去重与 `0` 返回，`jumpToQuestionId("MISSING-999") === false` | **PASS** |
| `ADV-11` | `F-03` `formatAttemptScoreValue`：`undefined`→`"—"`、`null`→`"—"`、`""`→`"—"`、`NaN`→`"—"`、`Infinity`→`"—"`、`-Infinity`→`"—"`、`0`→`"0"`、`10`→`"10"`、`"8"`→`"8"`、`"bad"`→`"—"` | **PASS** |
| `ADV-12` | `formatMockReportMarkdown` 注入 `<img onerror>` / `<script>` 与 20KB 作答仍生成合法 frontmatter Markdown | **PASS** |

---

## 3. Playwright Headless Chrome Audit（`tests/e2e/stage6-adversarial.e2e.mjs`）

覆盖：`1440×900` & `1024×768` × `Light` / `Dark`（4 矩阵）

- **`DailySprintCard`**：`[data-testid="daily-sprint-counter"]` 实测计算样式含 `tabular-nums`；点击 `一键开练今日冲刺` 成功载入 `4` 个 Studio 槽位。
- **`DailySprintAnalyticsBanner`**：显示实时 `已完成 X/4`，点击按钮正确跳回 Studio。
- **`MockInterviewTab`**：
  - `复制复盘 Markdown` **成功态**：`window.__cdCopiedText` 以 `---\n` 开头，渲染 `.cd-copy-feedback.is-ok[role="status"]`。
  - `复制复盘 Markdown` **失败态**（`clipboard.writeText` reject 且 `execCommand` 返回 `false`）：渲染 `.cd-copy-feedback.is-error[role="alert"]`，文案含「打开 Markdown 报告」指引，零未捕获异常、零原生弹窗。
  - 单条高危短板 `带入精练台定向复刷` 具备包含题号的 `aria-label`，点击后跳回 Studio。
- **`F-01`（`SidebarApp` 持久错误提示实测）**：通过 `window.__CAREER_DRILL_PREVIEW__.setMockMode("error")` + `setViewMode("sidebar")` 触发真实批改失败，断言 `[data-testid="sidebar-app"] .cd-callout--red[role="alert"]` 出现（含 `上次批改失败`），等待 `3.5s` 仍持久可见且用户草稿完整保留。
- **`F-02`（`CustomSelect` ARIA 实测）**：`aria-haspopup="listbox"`，展开前后 `aria-expanded` 正确从 `"false"` → `"true"` → `Escape` 后 `"false"`。
- **全局卫生基线**：
  - `consoleErrors: 0`
  - `pageErrors: 0`
  - `externalRequests: 0`
  - `dialogTriggered: 0`
  - `scrollOverflow <= 1px`（全部视口×主题×Tab 通过）
  - `nestedButtons: 0`、`nakedSelects: 0`、`unlabeledIconButtons: 0`
- **实测捕获 1 项 MINOR ARIA 问题**：见下方 `QA6-01`。

---

## 4. `jhua-ui-ux` Compliance Scan（静态 + DOM）

静态扫描文件：`src/dailySprint.ts`、`src/ui/DailySprintCard.tsx`、`src/ui/MockInterviewTab.tsx`、`src/ui/SidebarApp.tsx`、`src/ui/primitives.tsx`、`src/ui/AnswerDiffPanel.tsx`

- 正则命中仅 3 处，**全部位于注释内**，可执行代码零违规：
  - `src/dailySprint.ts` 注释 `Strictly zero Math.random()`
  - `src/ui/primitives.tsx` 注释 `Replaces ugly native <select>`
  - `src/ui/AnswerDiffPanel.tsx` 注释 `ZERO dangerouslySetInnerHTML`
- 零真实 `<select>`、零 `alert(`/`confirm(`/`prompt(`、零 `dangerouslySetInnerHTML`、零 `innerHTML`。
- 状态文案均带文字/图标语义（不仅靠颜色表达）；`tabular-nums` 在冲刺计数、Analytics 横幅、侧栏徽章、模考短板徽章与 `AnswerDiffPanel` 均有应用（1 处遗漏见 `QA6-03`）。

---

## 5. Final Real `agy.exe` Live Smoke Check（隔离临时目录）

- 执行路径：`C:\Users\Administrator\AppData\Local\agy\bin\agy.exe`
- 工作目录：`os.tmpdir()`（通过 Node `child_process.spawn` 参数数组调用）
- 结果：**PASS**
  - `exitCode`: `0`
  - `elapsedMs`: `9258`（模型内部 `duration_seconds: 5.2511462`）
  - `stderrLen`: `0`
  - `stdout`: 完整合法 JSON Envelope，`status: "SUCCESS"`，`response: "{\"score\":8,\"verdict\":\"green\",\"summary\":\"smoke ok\"}\n"`
  - 无配额/限流暂停。

---

## 6. Obsidian Vault Read-Only Integrity Check

| 只读真源文件 | 基线长度 / UTC | 当前实测长度 / UTC | 结果 |
| --- | --- | --- | --- |
| `02-Areas/04-工作领域/01-工作参考/职业OS/_drill_data/progress.json` | `97166` / `2026-12-23T10:01:33.5309197Z` | `97166` / `2026-12-23T10:01:33.5309197Z` | **EXACT MATCH** |
| `02-Areas/04-工作领域/01-工作参考/职业OS/05-面试题库/00-高频面试刷题总表.md` | `32687` / `2026-12-21T15:14:44.0540641Z` | `32687` / `2026-12-21T15:14:44.0540641Z` | **EXACT MATCH** |

---

## 7. 发现项清单（非阻塞建议优化）

| 编号 | 严重度 | 位置 | 问题描述与复现 | 根因与修复建议 |
| --- | --- | --- | --- | --- |
| `QA6-01` | `MINOR` | `src/ui/DailySprintCard.tsx:103,118-121` | `<div role="list">` 内的 4 个可点击题号胶囊写成 `<button type="button" role="listitem">`，显式 `role="listitem"` 覆盖了 `<button>` 原生 `button` 语义；读屏软件会将其播报为列表项而非按钮。在 `stage6-adversarial.e2e.mjs` DOM 扫描中实测命中 4 处。 | 改为外层 `<div role="listitem">` 包裹普通 `<button type="button">`，或将外层改为 `role="group"` 并移除按钮上的 `role="listitem"`。 |
| `QA6-02` | `MINOR` | `src/state.ts:526-535` | `pinnedDailySprint` 的 `bankSig` 仅包含 `${qs.length}:${qs[0]?.id}:${qs[qs.length - 1]?.id}:${cards.length}`。若不经过 `reloadData()` 且题库长度、首尾 ID、弹药总数不变但中间题目被替换或某张 S 级卡 `doNotCite` 被翻转，会命中旧缓存。 | 生产流程 `reloadData()` 已调用 `invalidateDailySprintPack()`；建议后续为 `bankSig` 加入简易全量哈希或 `doNotCite` 计数以防内存态变更漏失效。 |
| `QA6-03` | `MINOR` | `src/ui/MockInterviewTab.tsx:222-246` | 报告详情 4 个主 KPI 数字（`.cd-mock-kpi-val`：总均分、过关判定、出分/总题、高危短板数）未加 `cd-tabular`（徽章与表格已加）。 | 给 `.cd-mock-kpi-val` 补 `cd-tabular`（或 CSS 加 `font-variant-numeric: tabular-nums`）。 |
| `QA6-04` | `MINOR` | `src/ui/SidebarApp.tsx:386` | `F-01` 条件为 `slot.status === "error" && slot.errorMessage`。若未来某异常路径仅设 `status = "error"` 而 `errorMessage` 为空串，则会静默隐藏横幅。 | 改为 `slot.status === "error"` 并渲染 `{slot.errorMessage \|\| "未知错误，请重试或查看控制台"}`。 |

> 补充观察：`preview.e2e.mjs` 第 1667 行虽标注 `F-01`，但仅检查了 `.cd-sb-sprint-badge`；本次已通过 `tests/e2e/stage6-adversarial.e2e.mjs` 补齐真实 `SidebarApp` `slot.status === "error"` 持久红框验证。

---

## 最终判定

**`VERDICT: PASS`**（0 `BLOCKER`, 0 `MAJOR`, 4 `MINOR` 建议优化项）

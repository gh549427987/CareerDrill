# Wave 3 候选人体验走查报告（Stage 11）

- **范围**：`012-workspace-modular-refactor-and-focus-trap`（`v4.2.5`，分支 `feat/v4-studio`）
- **视角**：7 年 Senior SDET 候选人（广佛外企 Track B XR/智能硬件 + Track D AI Agent 评测，L2 实用英语）
- **核查文件**：
  - `src/ui/WorkspaceApp.tsx`（888 行）、`src/ui/StudioTab.tsx`（761 行）、`src/ui/StudioFloatingControls.tsx`（146 行）
  - `src/ui/HistoryReviewTab.tsx`（331 行）、`src/ui/QuestionBankTab.tsx`（258 行）、`src/ui/AnalyticsTab.tsx`（298 行）、`src/ui/FactInboxTab.tsx`（238 行）
  - `src/ui/useDialogFocusTrap.ts`（209 行）、`src/ui/ShortcutCheatDialog.tsx`（96 行）、`src/ui/AnswerDiffPanel.tsx`（509 行）
  - `src/ui/primitives.tsx`（`CustomSelect`）、`src/ui/SidebarApp.tsx`、`src/state.ts`、`src/engine.ts`

---

## 结论

**`CANDIDATE VERDICT: PASS`**

`WorkspaceApp.tsx` 已清爽瘦身至 **888 行**（`< 1000` 目标达标），`package.json` 与 `manifest.json` 均为 `"4.2.5"`。JD 状态往返保真、`useDialogFocusTrap` 零焦点泄漏 + LIFO 分层、`今日冲刺 X/4` 跨栏直达 `studio`（幂等消费不回弹）、以及 `ideal_answer_en` 的 L2 短句字数红线都贴合真实冲刺刷题手感。无阻塞缺陷，记录 3 条轻量打磨建议供后续波次参考。

---

## 1. Tab 模块拆分体感 — **通过**

- **拆分干净、职责清晰**：刷题台、悬浮胶囊、作答记录、题库总览、仪表盘、经验校准池各自独立成强类型组件，后续改某个 Tab 不再怕误伤全局。
- **跨 Tab 状态不断链**：`jdPanelOpen` / `jdText` / `jdActivePresetId` 继续提升在 `WorkspaceApp.tsx` 内并透传给 `QuestionBankTab`，从题库贴完 JD 跳去刷题再切回来，内容和突击包稳稳保留。
- **统一跳转接线**：`openDiffForQuestion` 与 `jumpToStudio` 在 `StudioTab` / `HistoryReviewTab` / `MockInterviewTab` / `QuestionBankTab` / `AnalyticsTab` 均已打通。

---

## 2. `useDialogFocusTrap` 键盘流（`ShortcutCheatDialog` / `AnswerDiffPanel`）— **通过**

- **核心机制扎实**：
  - `activeDialogStack`（LIFO）确保弹窗叠加时只有最顶层响应 `Tab` / `Shift+Tab` / `Escape`；
  - 打开后自动聚焦 `closeBtnRef`（`initialFocusRef`），`Tab` / `Shift+Tab` 首尾循环、零泄漏到背景页面；
  - 已处理 `e.isComposing`（输入法组合态不误关）、`isConnected` 安全归还、以及打开态卸载兜底。
  - `ShortcutCheatDialog` 与 `AnswerDiffPanel` 均带 `tabIndex={-1}`、`role="dialog"`、`aria-modal="true"`，并移除了重复的手动 `Escape` 监听。

**轻量打磨建议（非阻塞）**
1. **`AnswerDiffPanel` 内 `CustomSelect` 的 `Escape` 层级冲突**：`useDialogFocusTrap` 在 `window` **捕获阶段**（`capture: true`）监听 `Escape` 并直接 `stopPropagation()` + `onClose()`；而 `CustomSelect`（`src/ui/primitives.tsx` L152）在 `document` **冒泡阶段**监听 `Escape`。候选人打开「基线作答 / 对比作答」下拉框后按 `Esc`，会直接关掉整个红转绿对比弹窗，而不是先收起下拉菜单。后续可让 `CustomSelect` 先在捕获阶段消费 `Escape` 或在 `useDialogFocusTrap` 中对打开的 `[role="listbox"]` 放行。
2. **用 `?` 快捷键打开 `ShortcutCheatDialog` 时的焦点归还**：若触发前焦点在 `document.body`，关闭后会归还给 `body`（`body.isConnected === true`）而非 `shortcutBtnRef`；从鼠标点击按钮打开则准确归还按钮。体感可接受，属于合理行为。

---

## 3. 跨视图 `今日冲刺 X/4` → `studio` 同步 — **通过**

- `src/state.ts` L190–L200：`requestWorkspaceTab` 先经 `isWorkspaceTab` 校验再 `notify()`；`consumeRequestedWorkspaceTab` 读取后立即清为 `null` 且不触发二次 `notify()`，避免渲染震荡。
- `src/ui/SidebarApp.tsx` L224–L227 / L296–L301：`.cd-sb-sprint-badge` 绑定 `handleOpenSprintWorkspace`，先发 `ctrl.requestWorkspaceTab("studio")` 再调用 `handleOpenWorkspace()`。
- `src/ui/WorkspaceApp.tsx` L106–L116：消费后切至目标 Tab，并在 `next === "studio"` 时通过 `requestAnimationFrame` 平滑滚回顶部（`top: 0`）。消费即清空，之后用户手动切去 `analytics`/`bank` 不会被强行拉回。

---

## 4. `src/engine.ts` 的 `ideal_answer_en` L2 简洁度提示词 — **通过（贴合脱口而出节奏）**

- `SYSTEM_RUBRIC_PROMPT` 第 5 条（L84）：
  - `每条短句严控 ≤ 18 词、总长 ≤ 100 词（方便 L2 直接脱口而出，禁止 25+ 词嵌套长难句）。第一行用 **Core takeaway.** 加粗总结，后面用 - **Point**: short spoken sentence. 列出 2–4 条。`
- `L2_ENGLISH_RUBRIC_DIRECTIVE` 第 3 条（L94）：
  - `corrections` 的 `improved` 同步约束 `单句 <= 18 词`，`ideal_answer_en` 分行短句输出，`follow_up_question` 用 L2 短英文并附中文提示。
- **实战体感**：`≤ 18 词/句、≤ 100 词总长` 刚好对应 CET-4 / L2 现场 30–45 秒能稳稳说完的口语量，不容易卡在长从句上。

**轻量打磨建议（非阻塞）**
3. **可补一句主语/语态提示**：L84 可视需要顺手加「prefer active voice and common verbs」，并注明首行 `**Core takeaway.**` 同样计入 `≤ 18` 词上限，减少模型把总结句写成 25 词长句的概率。

---

## 走查小结

- **重构行数与可维护性**：优（`WorkspaceApp.tsx` 888 行，JD 状态不丢）
- **Focus Trap & 跨栏同步**：优（LIFO + 零泄漏 + 幂等消费，仅 1 处 `CustomSelect` 捕获阶段 `Esc` 小瑕疵）
- **L2 英文简洁度 Prompt**：优（可直接开口跟读）
- **最终判定**：**`CANDIDATE VERDICT: PASS`**

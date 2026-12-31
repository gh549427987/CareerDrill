# Stage 4 候选人 UX 走查报告（`005-jhua-ui-ux-signature-upgrade`）

- **视角**：7 年资深 SDET 候选人（Track B XR/AI 眼镜 + Track D AI Agent eval & safety，L2 实用口语，连续高强度刷题 60 分钟实景）
- **日期**：`2026-12-31`
- **走查范围**：`src/ui/AiCoachOrb.tsx`、`src/ui/TaskQueueDock.tsx`、`src/ui/ShortcutCheatDialog.tsx`、`src/shortcuts.ts`、`src/ui/WorkspaceApp.tsx` 及对应 `styles.css`、`src/ui/dockTimer.ts`、`src/ui/aiCoachHelpers.ts`、`src/ui/SpokenGuidePanel.tsx`、`src/state.ts`
- **结论**：**`CANDIDATE VERDICT: PASS`**（核心痛点全部解决，6 项体验打磨建议顺滑并入 Stage 5 `006-candidate-deep-calibration-and-polish`）

---

## 1. 三主题预设（`Porcelain` / `Sage Paper` / `Azure Lab` · Light/Dark）

**体感：稳、克制、不刺眼，真的能连刷 60 分钟。**

- **`Sage Paper`（暖纸 · `#faf9f5` / `#1c241d` / `#0f766e`）** 是连读口语详答（如 `Creed v45→v70` 排障、`moss 37/38 eval`、`KrabAgent` 边界）和 L2 英文对照最舒服的一套：弱对比米白底色 + 偏暖焦橙破坏色（`#c2410c`），比传统荧光红柔和得多；暗色 `#121713` 也很干净，深夜复盘不晃眼。
- **`Porcelain`（瓷白）** 默认干净专业，适合白昼工作台；连续 60 分钟盯屏会稍微偏亮，所以顶栏一键切 `暖纸` 很必要。
- **`Azure Lab`（晴空）** 偏冷蓝（`#f8fbff` / `#0e1d36`），切换到「数据仪表盘 / 模拟面试」时状态区分度清楚，让人自然切进“模考专注模式”。
- **小挑刺**：`Porcelain Light` 下 `.cd-dock-ttl-bar.is-paused` 文字用 `var(--warning)`（`#d97706`）叠在浅琥珀底上，11px 字号偏淡（对比度约 ~3.0:1）；Stage 5 加深文字色会更易读。

## 2. 左下角 `TaskQueueDock` + 悬停暂停 TTL（15s / 30s）

**体感：彻底解放提交按钮，不再打断 30–60s 开口节奏。**

- 迁至左下角（`left: 16px; bottom: 16px; width: 308px; max-width: calc(100% - 96px)`）+ `.cd-workspace-scroll.has-dock-open { padding-bottom: 260px; }`（高于队列最大高度 `256px`），滚到底部时「仅提交留在本题」和「提交并下一题（Ctrl+Enter）」完全露在视线内，窄分屏也不会撞上右侧悬浮球。
- **TTL 设计非常懂考生心理**：全部成功 `15s` 自动收起成左下角小 pill 不占眼；含失败任务延长到 `30s`，并且 **`onMouseEnter` / `onFocusCapture` 立刻冻结倒计时**、显示 `已暂停自动收起`，移出才继续倒计时——终于不用怕鼠标刚准备点「重试」卡片就自己缩回去了。
- 顶部折叠用 `SmoothCollapse` + `aria-expanded`，等宽 `tabular-nums` 秒数不抖动。
- **发现两个小尾巴**：
  1. `ctrl.markTaskNoticesRead()` 在 `src/state.ts:323` 已实现，但 `TaskQueueDock` **从未调用**——看完完成队列后，右下角 AI 球上的未读数字角标不会消掉，直到你专门按 `Ctrl+K` 打开 AI 球。
  2. 队列项 `.cd-dock-item`（`TaskQueueDock.tsx:287`）是带 `onClick` 的 `<div>`，缺 `role="button"` / `tabIndex={0}`，纯键盘用户跳不进去。

## 3. 右下角 `AiCoachOrb`（`Ctrl+K` / `Esc`）

**体感：真正在“帮我想起来”，而不是“诱惑我偷看抄答案”。**

- **防剧透做得硬核**：`buildNonSpoilerHint`（`aiCoachHelpers.ts:28`）只暴露 `oneLiner` / `pitfallGuard` / `ammoHint` 与推荐时长 `30–60s`，绝不泄出完整 `ideal_answer` 或 `anchor`；切题时自动折叠（`useEffect([activeQuestion?.id])`），无专属详答时给出诚实通用三步骨架（`一句结论 → 一个真实项目动作 → 一个诚实边界`），关联弹药带未核实项时明确挂 `待核实` 标签。
- **L2 救命缓冲短句很实用**：`"Well, let me break that down..."` 一类短句支持一键复制或无损追加到草稿（复用去重），英语卡壳 3 秒时抓一句就能稳住气场。
- **零静默降级好评**：引擎健康卡片明确区分 `AGY CLI` / `LLM API` 与原因指引，不可用时红光晕 + 显式手动切换按钮，绝不会偷偷切引擎或编假分数。
- **小挑刺**：
  1. **绿灯任务也亮红角标**：`state.ts:1294` 完成成功任务也累加 `unreadTaskNoticeCount`，而 `.cd-orb-badge` 固定用 `background: var(--destructive)` 红色。连刷时猛一看像报错心跳漏一拍，实际只是“Q-003 得了 8/10”。建议成功态用绿/主色徽标，仅失败或引擎异常用红色。
  2. **非 Studio 页的上下文标签略有歧义**：在「数据仪表盘 / 作答记录」打开悬浮球时，仍展示 Studio 的当前题 `Q-xxx`，标成 `刷题台当前题` 会更清晰。
  3. **Studio 下「插入草稿」缺一键撤销**：在 `english` Tab 插入时会存 `setL2UndoDraft`，但在 `studio` Tab 直接追加进 `slot.draft` 没有 1-click Undo（点错得手动删）；`"已复制"` 行内反馈也可以 2.5s 后自动淡出。

## 4. 键盘快捷键（`?` / `Ctrl+K` / `Ctrl+Enter` / `Alt+N` / `Alt+H` / `Alt+1..7`）

**体感：焦点安全扎实，但发现了 2 个真实影响手感的对齐问题。**

- **做得好的地方**：
  - `?` 严格避开 `<input>` / `<textarea>` / `<select>` / `contentEditable` / `role="textbox"`，打 `Why? Really?` 绝对不误弹；
  - `Ctrl/Cmd+K` 即使光标在作答框内也能秒开 AI 教练球；
  - `Esc` 严格按顶层优先级单次只关一层（速查弹窗 → 演进对比 → AI 教练面板），并归还焦点；
  - 作用域用 `appRef.current.contains(targetNode)` 隔离，不会在 Obsidian 多窗格里误劫持旁边笔记。
- **发现 2 个真实手感/防剧透 bug**：
  1. **`Alt+2..7` 映射与顶栏 Tab 视觉顺序不一致**：
     - 顶栏 `TabsBar` 实际顺序（`WorkspaceApp.tsx:734–754`）：`1 刷题工作台 (studio)` → `2 外企英语 (english)` → `3 模拟面试 (mock)` → `4 作答记录 (history)` → `5 题库总览 (bank)` → `6 数据仪表盘 (analytics)` → `7 经验与校准 (inbox)`。
     - `ALT_TAB_ORDER`（`shortcuts.ts:10–18`）：`1 studio` → `2 mock` → `3 history` → `4 bank` → `5 analytics` → `6 inbox` → `7 english`（虽然与 Spec 005 表格一致，但与 Stage 3 加入的 `外企英语` 位置冲突！）。
     - 后果：疲劳时看着第 2 个 Tab 按 `Alt+2` 想去「外企英语」，结果跳进了「模拟面试」，`Alt+2..7` 全部错位。
  2. **`Alt+H` 的 `hintToggleSignal` 重挂载泄密隐患**：
     - `WorkspaceApp.tsx:591` 按 `Alt+H` 后递增 `hintToggleSignal`；`BlindHintCollapse`（`SpokenGuidePanel.tsx:115–119`）在挂载时也执行 `if (toggleSignal > 0) setHintOpen(v => !v)`。
     - 后果：在 Studio 按过一次 `Alt+H` → 切到「题库/记录」→ 再切回 Studio，组件重新挂载时会在 `useEffect([questionId])` 重置为 `false` 之后紧接着把它翻成 `true`，**无操作自动弹出破题提示**。

## 5. 并入 Stage 5（`006-candidate-deep-calibration-and-polish`）的打磨清单

按候选人真实刷题痛感排序：

| 优先级 | 项 | 位置 | 建议改法 |
| --- | --- | --- | --- |
| P1 | `Alt+2..7` 与顶栏视觉顺序对齐 | `src/shortcuts.ts` | 同步 `ALT_TAB_ORDER` 与 `SHORTCUT_DEFINITIONS` 为 `studio / english / mock / history / bank / analytics / inbox`（并同步修订对应单测与 Spec 006 说明） |
| P1 | 修复 `Alt+H` 切 Tab 返回自动展开提示 | `src/ui/SpokenGuidePanel.tsx` / `WorkspaceApp.tsx` | `BlindHintCollapse` 内用 `lastSignalRef` 仅响应递增变化，或在切离 `studio` / 切题时清零 `hintToggleSignal` |
| P2 | 未读角标颜色区分 + 联动队列已读 | `src/ui/AiCoachOrb.tsx`、`src/ui/TaskQueueDock.tsx`、`src/state.ts` | 仅存在失败/异常时角标用 `--destructive` 红色，纯完成用 `--success` 或 `--primary`；展开/点击 `TaskQueueDock` 时调用 `ctrl.markTaskNoticesRead()` |
| P2 | `Porcelain Light` 暂停条对比度微调 | `styles.css` | `.cd-dock-ttl-bar.is-paused` 文字改为 `color-mix(in srgb, var(--warning) 82%, var(--foreground))` |
| P3 | `AiCoachOrb` 跨 Tab 上下文标签 + 撤销 + 复制提示自动消失 | `src/ui/AiCoachOrb.tsx`、`src/ui/WorkspaceApp.tsx` | 非 `studio` 页标明 `刷题台当前题`；`studio` 下插入缓冲句补 1-click Undo；`已复制` 2.5s 自动清除 |
| P3 | 键盘可达性与文案对齐 | `src/ui/TaskQueueDock.tsx`、`src/ui/ShortcutCheatDialog.tsx`、`src/shortcuts.ts` | `.cd-dock-item` 改 `<button>` 或补 `role="button"` + `tabIndex={0}`；`ShortcutCheatDialog` 补简单 Tab 焦点环绕；明确 `Ctrl+Enter` 全局描述与追问框局部监听范围 |

---

## 最终判定

**`CANDIDATE VERDICT: PASS`**

Stage 4 真正把我从“被右下角队列挡住提交按钮、盯白屏眼睛发酸、卡壳不敢点提示怕剧透”的痛苦里救出来了。以上 6 项小修（尤其是 `Alt+2..7` 对齐与 `Alt+H` 重挂载小漏洞）非常适合打包进 Stage 5 深度校准阶段一并抛光收口。

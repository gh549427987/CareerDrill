# Stage 5 候选人 UX 走查报告（`006-candidate-deep-calibration-and-polish`）

- **走查视角**：7 年 Senior SDET 候选人（主攻 Track B：XR/AI 眼镜/智能硬件 + Track D：AI Agent Eval & Safety，L2 实用口语，广佛外企目标）
- **走查日期**：`2026-12-31`
- **走查方式**：代码级双视图与只读真源交叉核验（Main Tab Studio + Obsidian 右侧 `精练快栏` SidebarApp）
- **核验源码**：
  - [SidebarApp.tsx](../../src/ui/SidebarApp.tsx)
  - [AnswerDiffPanel.tsx](../../src/ui/AnswerDiffPanel.tsx) / [answerDiff.ts](../../src/answerDiff.ts)
  - [EnglishL2Tab.tsx](../../src/ui/EnglishL2Tab.tsx) / [englishL2Coach.ts](../../src/englishL2Coach.ts)
  - 辅助核对：[SpokenGuidePanel.tsx](../../src/ui/SpokenGuidePanel.tsx)、[shared.tsx](../../src/ui/shared.tsx)、[state.ts](../../src/state.ts)、[boot.tsx](../../preview/boot.tsx)、[styles.css](../../styles.css)
  - 只读真源核对：`职业OS/_staging_20261224/C-诊断与百题详答/07-详解-广佛外企Behavioral与L2英文快答(Q086-Q100).md`（`Q-087` 原文）
- **最终结论**：**`CANDIDATE VERDICT: PASS`**（零阻断性缺陷；含 4 条低成本微打磨建议，可按需折入 Stage 6 `007-daily-sprint-and-mock-remediation`）

---

## 1. 总览：Stage 5 是否真的解决了刷题痛点？

| 评估维度 | 结论 | 真实候选人体验判断 |
| --- | --- | --- |
| `SidebarApp` v4.0 双视图一致性 | **PASS** | 终于从 v3.0 裸快栏对齐到 v4.0：三主题联动、盲答纪律、精炼拍板、节奏徽章与 `nonBlindRevealed` 状态全部打通，边看 `职业OS` 笔记边刷题不再「精神分裂」。 |
| `AnswerDiffPanel` `split` 高亮 + 最高分预设 | **PASS** | 左右对照补回行内增删高亮后，一眼能看清自己到底补了哪句、删了哪句；「红题基线 vs 历史最高」在发挥回退时（如 `4 → 8 → 5`）不再误导复盘。 |
| `EnglishL2Tab` `standaloneZhHooks` 修复 `Q-087` | **PASS** | 与只读真源 `Q-087`（6 句英文 vs 5 条中文抓手）逐句对齐核验，彻底消除 `moss` 备选弹药错挂到第 5 句 PICO 真机验收下面的尴尬问题，且 Blind/Cue-Cards 下零剧透。 |
| Stage 6 可顺带收口的小打磨 | **4 项微调** | 均不阻断 Stage 5 验收，属于「能让每日 15 分钟冲刺更顺手」的小细节（见 §5）。 |

---

## 2. 维度一：`SidebarApp` 双视图协同体感

实际使用场景：左侧开着 `Creed v45→v70` 或 `moss` 复盘卡，右侧窄栏开着 `精练快栏` 做 30–60s 口述热身。

### 亮点（真实好用的点）
1. **主题与宿主隔离干净**：`rootRef` 挂在 `.cd-app.cd-sidebar` 上，优先取 `ctrl.plugin.settings.uiThemePreset` 并经过 `normalizeUiThemePreset` 安全归一化，回退到 `useThemeSnapshot(rootRef)`，切 `porcelain` / `sage` / `azure` × Light/Dark 时窄栏与大屏视觉完全统一。
2. **盲答纪律严密（无剧透）**：
   - 题卡内直接复用 `<BlindHintCollapse />`，默认折叠、切题自动重置；`Q-086~Q-100` 同步带 5 行 L2 救命缓冲句。
   - 提交前 `SidebarTakeawayStrip` 默认锁定为单行卡片「提交后解锁核心拍板」；卡壳想急救看稿时走内联 `<SmoothCollapse>` 二次确认（`再想一想` / `确认展开（非盲答）`），零 `window.confirm()`。
3. **`nonBlindRevealed` 双向状态真同步**：
   - 点击确认后调用 `ctrl.markSlotNonBlindRevealed(ctrl.activeSlotIndex)`，直接写入共享 `slot.nonBlindRevealed`；切回主工作台 `WorkspaceApp` 或提交任务（`nonBlind: Boolean(slot.nonBlindRevealed)`）完全一致，不会出现「侧边栏偷看了、大屏还算盲答」的作弊洞。
4. **窄栏拍板克制够用**：解锁后只显示 `coreConclusion`（核心拍板）+ `pitfallGuard`（防坑边界），不把大屏长追问防线硬塞进 `360px` 窄栏；若 `guide` 缺失，显示诚实空态文案 `暂无本题口语详答，先按结论→真实抓手→边界复述。`，零编造指标。
5. **节奏徽章清晰易扫**：`computeSidebarPacing` 紧贴 `<StopwatchPill />` 显示 `目标 30–60s`（或本题 `suggestedDuration`）→ `冲刺`（`<30s`）→ `黄金 30–60s`（`30–60s`）→ `收口提醒`（`>60s`），全部搭配中文语义 + `cd-tabular` 等宽数字，色盲也可读。
6. **无障碍与双提交路径到位**：`提交看拍板`（留在本页立刻核对拍板）与 `提交并下一题`（流水线快刷）分离很贴合真题热身；无裸 `<select>`，按钮和 `<textarea>` 均有清晰中文 `aria-label`。
7. **预览沙盒安全**：`SidebarApp` 未传 `onOpenDiff`，因此 `EvalFeedbackCard` 的 `canCompareDiff` 默认 `false`，不会在窄栏产生点不开的死按钮。

### 轻微小摩擦（不阻断）
- `SidebarApp.tsx` 的 `computeSidebarPacing` 在计时开始后用状态词替换掉了 `目标 ${target}`，做 L2 长句（如 `45–60s` 或 `60–90s`）时若忘了本题目标窗口，只能等重新看折叠口诀；给徽章加一个 `title` 保留目标区间会更贴心。
- `isPending`（后台批改中）时，`提交看拍板` / `提交并下一题` 按钮视觉上仍可点（依赖 `submitSlot` 里的 `Notice` 拦截重复提交），窄栏里如果同时显示 `disabled` 或 `批改中…` 会更干脆。

---

## 3. 维度二：`AnswerDiffPanel` 左右对照高亮与「红题基线 vs 历史最高」

实际使用场景：同一道红题反复练了 3 次（比如第 1 次 4 分缺机制、第 2 次 8 分讲清了 `64-byte libUE4.so`、第 3 次临场卡壳掉回 5 分）。

### 亮点
1. **「红题基线 vs 历史最高」直击真实复盘需求**：
   - `selectBestDiffPair` 与 `selectDefaultDiffPair` 共用 `pickBaselineAttempt`（红题/≤5 分最低分最早次为基线），目标取不同下标里的最高分（同分取最新），不会发生自比较，也兼容空数组/单条记录（返回 `null`）。
   - 按钮自带 `aria-pressed`，状态明确；配合原有的「重置为红题基线 vs 最新」，在分数波动时能同时看清「最近发挥掉了多少」和「我最好水平曾经做对了什么」。
2. **`split` 模式行内高亮安全且保真**：
   - 左列（`diff-split-before`）仅渲染 `equal` + `del`（`.cd-diff-seg-del` + `− ` 前缀 + `aria-label="删除：..."`）；右列（`diff-split-after`）仅渲染 `equal` + `add`（`.cd-diff-seg-add` + `+ ` 前缀 + `aria-label="新增：..."`）。
   - 两列文本拼接分别严格还原截断后的 `before.userAnswer` 与 `after.userAnswer`，全程纯 React 节点渲染，**零 `dangerouslySetInnerHTML`**，读屏与色盲友好。
3. **精确对比边界微文案**：
   - `基于模型原话与原文精确对比，近义表述可能同时出现在「已补漏点」与「新增漏点」中。` 这句非常接地气——真正刷题时 LLM 换了个近义词描述同一个考点，以前会疑惑「我到底补上没有」，现在一看就懂。

### 轻微小摩擦（不阻断）
- 当「最新一次恰好就是历史最高分」时，`defaultPair` 与 `bestPair` 指向同一对记录，点 `红题基线 vs 历史最高` 界面不会有任何可见变化，容易误以为按钮没响应；可以在已和默认配对一致时加个小提示（如 `(与最新相同)`）。

---

## 4. 维度三：`EnglishL2Tab` 独立对照条修复 `Q-087`（逐句核对只读真源）

已只读核对 `07-详解-广佛外企Behavioral与L2英文快答(Q086-Q100).md` 中 `Q-087 · Walk me through your proudest technical project`：

- **英文 `l2English` 实拆 = 6 句**（`libUE4.so` 的点被 `DOT_TOKEN` 正确保护，未误拆）：
  1. `My proudest project is moving a VR game from v45 to v70 for offline single-player use, with no source code.`
  2. `The app failed to start because of old online checks and platform calls.`
  3. `I worked on three layers: a 64-byte patch in libUE4.so, DEX code changes, and UMG UI fixes.`
  4. `To keep it safe, I only changed the minimum bytes and tested every step on real headsets.`
  5. `I ran full acceptance tests on two PICO devices with two different Android versions.`
  6. `The game ran smoothly offline, and I wrote clear notes so the team can repeat this work.`
- **中文思路实数 = 5 条**（1 条 `核心结论` + 4 条 `实战抓手`：硬核背景 / 三层拆解 / 真机验收 / 备选弹药 `moss`）。
- **修复结果验证**：
  - `extractL2CueCards` 准确判定 `zhHintsAligned = false`（`6 !== 5`），全部 6 句英文的 `bilingualLines[i].zhHint` 均置为 `undefined`，彻底消除第 5 句 PICO 验收下方错配 `moss`（`37/38`、`confirm_id TTL 600s`、`owner 403`）的乌龙。
  - `[data-testid="l2-standalone-zh-hooks"]` 独立渲染在 `[data-testid="l2-bilingual-lines"]` 下方，标题诚实标明 **`5 条 · 独立对照，英文共 6 句，避免按序错配`**（`cd-tabular`），完整保留 `核心结论` 与 4 条 `实战抓手`。
  - 该区块位于 `双语拆句对照` 的 `<SmoothCollapse>` 内，切到 `2. 关键词提示盲说 Cue-Cards` 或 `3. 全盲自由作答` 时自动收起，**零剧透**。
  - 数据真实度干净：只呈现真源已有事实（`Creed v45→v70`、`64-byte libUE4.so`、`moss 37/38 eval`、`confirm_id TTL 600s`、`owner 403`），无任何虚构数字。

### 轻微小摩擦（不阻断）
- 独立抓手条里 `stripMarkdownLite` 剥离了 `**` 加粗，`硬核背景：` / `备选弹药：` 这类短前缀变成普通字重。若只把中文冒号前的 2–6 字短标签轻轻加粗，L2 扫读效率会更高（依然保持纯 React 渲染、零 `dangerouslySetInnerHTML`）。

---

## 5. 可选顺手折入 Stage 6（`007-daily-sprint-and-mock-remediation`）的微打磨清单

均为低成本、低风险改动（不改 Stage 5 `PASS` 结论）：

1. **`SidebarApp.tsx` · Pacing Badge `title` + `isPending` 提交按钮防误触**：
   - 给 `[data-testid="sidebar-pacing-badge"]` 补 `title={`目标时长 ${qGuide?.suggestedDuration?.trim() || "30–60s"}`}`；
   - `isPending` 时将「提交看拍板 / 提交并下一题」设为 `disabled` 或提示 `批改中…`；顺手传 `onRetryQuestion={() => ctrl.resetSlotChain(q.id)}` 让窄栏 3/3 完成后也能原地重刷。
2. **`SidebarApp.tsx` · 极简「今日冲刺 X/4」入口（与 Stage 6 联动，可选）**：
   - Stage 6 上线 `dailySprint.ts` 后，可在窄栏顶栏或空态下方放一枚超紧凑 `今日冲刺 X/4` 只读徽章（点击切回大屏 `studio`），保持窄栏干净不拥挤。
3. **`AnswerDiffPanel.tsx` · `bestPair === defaultPair` 弱提示**：
   - 当 `bestPair` 与 `defaultPair` 指向同一对 `(beforeIndex, afterIndex)` 时，按钮旁/文案标注 `（与最新相同）` 或适当区分 `aria-pressed` 视觉，避免候选人以为点击无反应。
4. **`EnglishL2Tab.tsx` · 独立抓手短标签微加粗**：
   - 渲染 `standaloneZhHooks.actionHooks` 时，若匹配 `/^([^：:]{2,8}[：:])(.*)$/`，把标签前缀渲染为半粗体，扫读 `硬核背景` / `三层拆解` / `真机验收` / `备选弹药` 更快。

---

## 6. 结论

**`CANDIDATE VERDICT: PASS`**

Stage 5 三项核心候选人痛点（`SidebarApp` v4.0 双视图一致性、`AnswerDiffPanel` 左右高亮与历史最高对比、`Q-087` 英文 6 句 vs 中文 5 条抓手去错配）均已扎实落地，盲答纪律、诚实空态、真源事实边界与 L2 无障碍体验全部达标，可放心推进 Stage 6（`007-daily-sprint-and-mock-remediation`）。

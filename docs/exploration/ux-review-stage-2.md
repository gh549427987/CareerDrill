# UX 走查报告 · Stage 2（003-oral-scaffold-pressure-followup-diff）

- **视角**：7 年资深测开候选人（广佛外企 × Track B XR/智能硬件 + Track D AI Agent 评测与安全，L2 实用口语）
- **走查日期**：`2026-12-31`
- **走查范围**：`src/oralScaffold.ts`、`src/answerDiff.ts`、`src/ui/OralScaffoldBar.tsx`、`src/ui/FollowUpChainBar.tsx`、`src/ui/AnswerDiffPanel.tsx`、`src/engine.ts`（`INTERVIEWER_PERSONAS` & `buildDrillPrompt`），及集成点 `src/ui/WorkspaceApp.tsx`、`src/ui/shared.tsx`、`src/state.ts`、`src/ui/TaskQueueDock.tsx`
- **结论**：**`CANDIDATE VERDICT: PASS`**（主流程顺畅、痛点打得准；附 1 项 P1 交互缺陷与若干 Stage 3/4/5 打磨建议）

---

## 1. 口述节奏条（60s / 90s / 120s）与无损骨架插入 + 撤销

**做得很好的地方**：
- **不打断、不弹窗**：空框点「插入三段骨架」直接写入；非空框通过 `SmoothCollapse` 内联展开「追加到开头 / 追加到末尾 / 取消」，零 `window.confirm()`，原文一字不丢。
- **混排估算靠谱**：中文按 `220` 字/分钟、L2 英文按 `120` 词/分钟估算，`tabular-nums` + 进度条封顶 `100%` + 四档文字标签（色盲友好）。追问区切到 `compact` 模式只留节奏条和风险词提醒，很清爽不啰嗦。
- **痛点命中准**：诊断基线里 `Q-001`～`Q-012` 主问中位耗时只有 `24.4s`（0 绿 / 2 黄 / 10 红），节奏条直接把「偏短 · 易像抢答」摆在眼前，逼自己补完「结论 → 抓手 → 边界」。

**真实使用中的小摩擦（建议优化）**：
1. **（P2）`60s` 档位下 `24s` 就变绿，略偏宽松**：`ratio >= 0.4`（即 60s 目标约 24s / 88 个汉字）就算 `"sweet" 黄金节奏`。但候选人之前的中位耗时恰恰是 `24.4s`！如果进度条上能标出 **30–60s 目标刻度区间**，或把 `60s` 档的 `short` 上限微调到 `30s` 左右，更能练出稳稳的 30–60s 肌肉记忆。
2. **（P2）`撤销` 按钮不会随继续输入而失效 + 切语言可重复插两套骨架**：
   - `OralScaffoldBar.tsx` 只在 `draft === ""` 时清除 `undoDraft`。如果我插入骨架后又敲了 120 字，手滑点到「撤销」会把新写的内容全抹掉。
   - `hasScaffoldMarker(draft, scaffoldLang)` 只检查当前选中语言：先插中文 `【核心结论】`，再点「中/EN」切到 `EN`，按钮会重新可点，容易误插两套骨架。
3. **（P2）自检 pill 启发式子串误判**：`oralScaffold.ts` 的 `findMatchedTokens()` 用纯 `.includes()` 匹配：
   - `"ms"` 会误命中 `"systems"` / `"items"` / `"params"` / `"sms"`，说一句 *"I checked the systems"* 就误亮「量化或诚实边界」绿灯；`"limit"` 会误命中 `"unlimited"`。
   - `"优先"` 没带数字也没讲取舍也会亮绿；`"比如"` 即使举的不是真实项目（`Creed` / `moss` / `KrabAgent`）也会亮「真实项目抓手」。建议给英文短词加词边界正则（如 `/\bms\b/i`）。
4. **（P3）追问默认 `90s` 偏长**：`getSuggestedTargetDuration()` 在 `round >= 2` 时强制返回 `90` 并忽略 `defaultTargetSec`。实战里追问往往是 **30–60s 精准接招**，后续可允许记忆或提供更轻的 `60s` 追问默认档。

---

## 2. 三种面试官人格（`friendly-lead` / `deep-architect` / `bar-raiser`）

**做得很好的地方**：
- **锋利但不教科书**：
  - `friendly-lead`：先肯定亮点再给 1 个落地引导追问，但不放过概念硬伤。
  - `deep-architect`：沿候选人提到的组件/指标往下追 1–2 层原理、并发/边界与验证方法，明确禁止强迫背冷门名词。
  - `bar-raiser`：专抓逻辑漏洞、无依据数字、甩锅表述和个人贡献边界，明确不人身攻击、不编造标准。
- **`softRules` 最高优先级锁死**：Prompt 在人格区块再次显式声明「无论何种人格，均必须遵守去教科书化评分铁律和 `个人评分校准清单（仅了解 · 绝对不扣分 · 禁入 missing_points）`」，`normalizePersona()` 也有白名单回退，不怕脏值注入。

**真实使用中的小问题（建议优化）**：
1. **（P2）OpenAI 兼容模式双倍发送 `SYSTEM_RUBRIC_PROMPT`**：`src/engine.ts` 第 555–560 行在 `role: "system"` 塞了 `SYSTEM_RUBRIC_PROMPT`，而 `buildDrillPrompt()` 开头又拼了一遍同样的 `SYSTEM_RUBRIC_PROMPT` 放进 `role: "user"`。会白白浪费 token 且可能稀释权重，建议 Stage 3 顺手拆开 `buildDrillUserPrompt()`。
2. **（P2）评价卡上看不出这一轮是哪个人格评的**：`SlotEvalRound` 已经存了 `persona?: InterviewerPersona`，但 `EvalFeedbackCard` 顶部徽章没显示。练「温和 → 高压」脱敏时，每轮卡片标出「高压质疑」徽章会直观很多。
3. **（P3）L2 外企题追问双语化**：针对 `Q-086`～`Q-100` 等英文题，后续可让 Prompt 可选吐出 1 句短英文追问（例如 *"What if the tool call times out? What's your fallback?"*），脱敏效果更好。

---

## 3. 三轮追问链 & `FollowUpCompleteCard`

**做得很好的地方**：
- `R1 主问 → R2 追问 → R3 收官` 步进器配 inline 分数和 `Round X / 3` 计数，节奏很像真实的 3 轮小模拟。
- `state.ts` 的 `getSlotReservedRoundCount()` 对 `studio` 和 `mock` 都把「已完成 + 排队/运行中」算进上限 3，连点防抖不会出现并发 Round 4 追问。
- `historyDigest` 会把前序轮次的得分、摘要、未闭环缺口压缩后喂给下一轮，防止面试官车轱辘话重复问同一句。

**真实使用中的缺陷（建议优先修）**：
1. **（P1）`FollowUpCompleteCard` 的「重新练本题」没有重置 `slot.evalRounds`**：
   - 在 `src/ui/WorkspaceApp.tsx` 第 1020–1024 行，`onRetryQuestion` 只清空了 `draft` 和 `followUpDraft` 并滚回输入框，`slot.evalRounds` 仍然是 3 条。
   - 紧接着如果在 Composer 重新输入并提交（`isFollowUp = false`），`submitSlot()` 只拦 `isFollowUp && reservedCount >= 3`，结果 **`evalRounds` 悄悄变成 4 轮**（`task.round = 4`），而顶部步进器只有 `R1 / R2 / R3` 三个节点、还显示 `Round 3 / 3`！
   - **修复方向**：在「重新练本题」时新增 `ctrl.resetSlotRounds(q.id)`（仅清当前内存会话 `slot.evalRounds` / `conversationId` / `draft`，**保留 `progressStore` 历史记录不动**），或者如果不想清掉刚打完的 3 轮，就干脆重命名为「再补交 1 版主答」并让步进器正确显示新会话轮次。
2. **（P3）收官卡加一条分数轨迹更好爽**：比如 `本轮演进：4 → 6 → 8`（`tabular-nums`），配合「查看红转绿对比」按钮，情绪价值和复盘动力拉满。
3. **（P3）中途无追问的提示**：如果 R1/R2 模型返回了空的 `follow_up_question`，当前追问区直接隐藏，步进器停在 `Round 1 / 3`。补一句轻量提示（如「本轮已无额外追问，可切下一题或直接重练」）会更完整。

---

## 4. 红转绿作答演进对比（`AnswerDiffPanel`）

**做得很好的地方**：
- **默认配对策略太懂候选人了**：自动挑「最低分红题（同分取最早）vs 最新作答」，一打开就能看到自己从抢答翻车到结构完整的变化；KPI 条把分差、评级跃迁（`红 → 绿`）、新增命中、已补漏点、已清雷区、剩余缺口（区分「新增漏点 / 仍缺」）一次摆清。
- **工程安全性满分**：纯 React `<span>` 渲染零 `dangerouslySetInnerHTML`，`−` / `+` 前缀 + `aria-label` 对色盲和读屏友好，20KB 超长文本有 O(N) 前后缀降级护栏，兼容缺少 `hitPoints` / `durationSec` 的旧记录，Studio + History 双入口都打通。
- **队列避让到位**：`TaskQueueDock` 补齐了 `aria-expanded` / `aria-label`、多任务时 `max-height: 196px` 限高与「一键收起」提示，`.cd-workspace-scroll` 底部预留 `96px`，实操中主操作区清爽不挤。

**真实使用中的小摩擦（建议优化）**：
1. **（P2）「左右对照」视图丢失了差异高亮**：`AnswerDiffPanel.tsx` 切到 `split` 模式后，左右两列只是分别吐出整段纯文本 `userAnswer`，没有任何增删标记。候选人切左右对照就是为了对齐看改了哪几句，建议后续按 `textDiff.segments` 分别渲染左列（`equal + del`）与右列（`equal + add`）。
2. **（P2）精确字符串对比遇到模型近义改写会误报**：例如上一轮缺 `"缺超时预算"`，下一轮写成 `"缺少超时预算机制"`，`compareAttempts` 会同时显示「已补漏点：缺超时预算」和「新增漏点：缺少超时预算机制」。在卡片角落加一句微提示（*「基于模型原话精确对比，近义表述可能同时出现」*）即可避免误解。
3. **（P3）合并视图内联间距 & 「对比历史最高分」快捷按钮**：中文 `− 原句+ 新句` 紧挨时加一点 `margin` / `padding` 更透气；如果最新一次发挥回退（如 `8 → 5`），除「重置为红题基线 vs 最新」外再给一个「红题基线 vs 历史最高」快捷按钮会更实用。

---

## 5. Stage 3 / 4 / 5 改进清单（按优先级）

| 优先级 | 归属建议 | 问题 | 建议改法 |
| --- | --- | --- | --- |
| **P1** | Stage 2 尾项 / Stage 3 前 | `重新练本题` 未重置 `slot.evalRounds`，再提交会悄悄产生 Round 4（`WorkspaceApp.tsx:1020` / `state.ts`） | 提供 `resetSlotRounds()`（仅清内存轮次、不动 `progressStore` 历史），或明确提示重开新一轮 3/3 链 |
| **P2** | Stage 3 | `evaluateWithLlmApi()` OpenAI 路径重复发送 `SYSTEM_RUBRIC_PROMPT` | 拆分 `buildDrillPrompt` / `buildDrillUserPrompt`，避免 system + user 双倍注入 |
| **P2** | Stage 3 | `oralScaffold.ts` 子串误命中（`ms` 命中 `systems`/`items`、`limit` 命中 `unlimited`） | 对英文短 token 改用 `\b...\b` 词边界正则；区分「真实项目名」与泛词 `"比如"` |
| **P2** | Stage 3 | `OralScaffoldBar` 继续编辑后点「撤销」会抹掉新输入；切中/EN 后可重复插双份骨架 | 用户大幅修改后失效/提示撤销风险；`hasScaffoldMarker` 同时检测中英标记或弹出提醒 |
| **P2** | Stage 3 | `AnswerDiffPanel`「左右对照」无差异高亮 & 近义改写双标提示 | split 模式消费 `segments` 高亮 `del`/`add`；加 1 句精确匹配说明 |
| **P2** | Stage 3 | `EvalFeedbackCard` 未展示本轮使用的面试官人格徽章 | 读取 `evalRound.persona` 展示轻量徽章（`温和引导` / `深挖底层` / `高压质疑`） |
| **P3** | Stage 3 / 4 | `60s` 档位 `24s` 即变绿（贴近旧抢答中位 `24.4s`） | 增加 `30–60s` 刻度标记或微调 `60s` 档 `short` 阈值；追问默认节奏可选 `60s` |
| **P3** | Stage 3 | `FollowUpCompleteCard` 分数轨迹 & R1/R2 空追问提示 | 展示 `4 → 6 → 8` 迷你轨迹；空追问时显式给出「已无追问，可切题或重练」 |
| **P3** | Stage 4 | `TaskQueueDock` 完整左下角重定位 + TTL 自动收起 + 右下角 `AiCoachOrb` | 按 Stage 4 Spec 统一交付（当前轻量 `is-capped` 避让已够用） |

---

## 最终判定

**`CANDIDATE VERDICT: PASS`**

Stage 2 把我刷 `Q-001`～`Q-012` 最痛的三个点（**抢答太短没骨架、一追问就崩盘、重练看不出进步**）全都做扎实了，而且守住了「零教科书八股、零覆盖原文、零 `window.confirm`、零泄露 `softRules`」四条底线。把上面 **P1 的「重新练本题」轮次重置** 顺手修掉，再在 Stage 3 捎带清掉几条 P2 打磨项，日常刷题手感就非常丝滑了！

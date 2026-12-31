# Spec 003: 口述节奏脚手架、多轮压力追问与红转绿作答对比（Oral Scaffold, Pressure Follow-up & Attempt Diff）

- **编号**：`003-oral-scaffold-pressure-followup-diff`
- **状态**：`Draft`（待 Stage 1 Gate 2 通过后由协调者切换 `specs/CURRENT.md` 生效）
- **创建日期**：`2026-12-31`
- **负责人**：`candidate-coach`（契约）/ `plugin-developer`（实现）/ `adversarial-qa`（Gate 2）
- **前置依赖**：`002-spoken-guides-and-project-ammo`（Stage 1）
- **目标版本**：CareerDrill v4.0 · Stage 2

## 1. 背景与目标

### 1.1 候选人真实痛点（来自 `职业OS` 只读诊断基线）
基于 Stage 1 直连的 `00-个人20次作答深度诊断与急救手册.md` 基线（`Q-001`～`Q-012` 共 12 题 / 20 次作答：**0 绿 / 2 黄 / 10 红**，全 20 次均分 **`3.15 / 10`**）：
1. **抢答过短、没有口述骨架**：主问中位耗时仅 **`24.4s`**（最短 **`15.2s`**），脑子想到什么就往外蹦，例如 `Q-001` 越练越短只剩“边界值”。缺乏一个能在敲字/口述前把节奏稳在 **60s / 90s / 120s** 并强制过一遍「结论 → 抓手 → 边界」的轻脚手架。
2. **一被追问就崩盘、缺乏不同风格面试官脱敏训练**：真实诊断里连环追问 **5/5 全红（均分 `3.6 / 10`）**。实际面试不会只有温和提示，往往需要连扛 2–3 轮来自 Tech Lead（引导）、架构师（深挖底层）、Bar Raiser（高压质疑）的连续追问。
3. **重练了却看不清自己到底有没有进步**：现在只有单次得分与长文本历史列表，难以一眼对比「最早/最低红题作答」与「最新作答」到底补齐了哪些漏点、清掉了哪些表达雷区、哪些关键句改顺了。
4. **队列悬浮区遮挡风险**：在 `1440×900` 视口下，多轮追问的慢请求叠加现有 `.cd-dock` 容易与 Studio 提交/追问操作区争抢视野，需要轻量避让保护。

### 1.2 本次明确做什么（In Scope）
1. **口述节奏训练器（`60s / 90s / 120s`）+ 非破坏性结构化骨架 + 提交前自检 pill**：
   - 实时 `tabular-nums` 节奏进度条（中文按 `200–240` 字/分钟估算，L2 英文按 `110–130` 词/分钟估算，中英混排自动加权）。
   - 一键非破坏性插入结构骨架（`【核心结论】` / `【实战抓手】` / `【边界/取舍】`；外企 L2 题可选英文短骨架 `[Takeaway]` / `[Real Example]` / `[Trade-off]`）。若输入框已有内容，**严禁 `window.confirm()`**，改用内联温柔提醒 + 追加/替换选择 + 单步撤销。
   - 提交前 4 项轻量自检 pill（非阻塞建议式，不卡死提交按钮）。
2. **多轮追问链（每槽位上限 3 轮）+ 3 种面试官人格**：
   - `friendly-lead`（`温和引导 · Tech Lead`）
   - `deep-architect`（`深挖底层 · 架构师`）
   - `bar-raiser`（`高压质疑 · Bar Raiser`）
   - 在 `buildDrillPrompt()` 中安全注入人格指令（**最高优先级保留去教科书化评分铁律与 `softRules` 仅了解不扣分规则**）。
   - 人格偏好持久化至 `settings.interviewerPersona`（使用 `CustomSelect` / 可访问按钮 pill，零裸露 `<select>`）。
   - 可视化轮次步进器（`Round 1 / 3` → `Round 2 / 3` → `Round 3 / 3`），硬性封顶 **3 轮** 并携带前序轮次精简上下文摘要。
3. **红转绿作答演进对比（`src/answerDiff.ts` + `src/ui/AnswerDiffPanel.tsx`）**：
   - 对比同一道题任意两次作答（默认：**最早/最低红题作答 vs 最新作答**）。
   - 展示分差（`tabular-nums`）、评级跃迁、新增命中点、已补齐漏点、已清除雷区、剩余缺口、安全词/句级文本 Diff（**零 `dangerouslySetInnerHTML`**，含超长文本保护）。
   - 同时可从 **Studio**（`对比历史最佳/上次作答`）与 **History Tab**（`对比演进`）打开。
4. **轻量 `.cd-dock` 避让保护**：
   - 在不越界抢做 Stage 4 完整左下角重定位的前提下，提供最小化防遮挡保护（折叠态胶囊 + 底部安全留白 + 追问提交时自动提示/可一键收起）。

### 1.3 明确不做清单（Out of Scope）
- **100% 禁止写入、修改或删除** `职业OS/` 下任何文件。
- 不实现 Stage 3（独立 L2 英文口语教练专页、多维度模拟面试报告升级）。
- 不实现 Stage 4（Porcelain/Sage/Azure 三主题切换、右下角 `AiCoachOrb`、`TaskQueueDock` 左下角完整重定位与 TTL 自动收起、`?` 快捷键弹窗）。
- 不实现浏览器麦克风实时录音/STT 语音转文字（避免引入权限与离线依赖风险；保持纯文本输入 + 口述时长估算）。
- 不强行阻塞用户提交短答案或未勾选自检 pill 的答案。

---

## 2. 功能与业务需求

### FR-001：口述节奏训练器（Spoken Pacing Trainer）
1. **目标档位切换**：
   - 提供 `60s`（默认，适配 30–60s 高频快答）/ `90s`（适配项目案例与追问）/ `120s`（适配架构/复盘深挖）三档可访问分段按钮 pill（`role="radiogroup"` 或 `aria-pressed`）。
   - 可选记住用户上次选择的档位（`settings.defaultTargetDurationSec?: 60 | 90 | 120`），若未设置则按题型智能初始建议（主问 `60s`，含 `项目/Walk me through` 或 `Round >= 2` 追问默认 `90s`）。
2. **语速估算纯函数（`estimateSpeakingDuration(text, mode)`，放入 `src/oralScaffold.ts`）**：
   - **中文字符数（`zhChars`）**：统计 CJK 统一表意文字（`[\u4e00-\u9fff]`）与数字/独立符号有效发声单元；按 **`200–240` 字/分钟**（默认中值 `220` 字/分钟，即约 `3.67` 字/秒）换算秒数。
   - **英文单词数（`enWords`）**：统计连续拉丁字母/缩写词（`[A-Za-z0-9]+(?:['’-][A-Za-z0-9]+)*`，排除纯数字重复计数）；按 **`110–130` 词/分钟**（默认中值 `120` 词/分钟，即 `2.0` 词/秒）换算秒数。
   - **混排自动估算**：总预估秒数 `estimatedSec = Math.round(zhChars / (220 / 60) + enWords / (120 / 60))`；并同时返回区间 `[minSec, maxSec]`（基于高语速 `240/130` 与稳语速 `200/110`）。
   - **空/纯空白/纯标点输入**：`estimatedSec = 0`，`zhChars = 0`，`enWords = 0`，不返回 `NaN` 或负数。
   - **展示语言模式**：主显示 `中文约 X 字 · 英文约 Y 词`（若某语言为 0 可精简显示）+ **`预计 ~XXs（目标 60s）`**，所有数字强制 `font-mono tabular-nums`。
3. **四档节奏状态带（语义色 + 中文文字标签，不单靠颜色区分）**：
   - `empty`（`0s`）：`等待开口`（中性灰）。
   - `short`（`< 40%` 目标时长，如 60s 目标 `< 24s`）：`偏短 · 易像抢答`（`warning` 琥珀，呼应诊断中位 `24.4s` 痛点）。
   - `sweet`（`40%`～`110%` 目标时长，如 60s 目标 `24s–66s`）：`黄金节奏 · 结构刚好`（`success` 绿）。
   - `long`（`> 110%`～`140%` 目标时长）：`略长 · 建议删减修饰词`（`warning` 琥珀）。
   - `over`（`> 140%` 目标时长）：`超长 · 易被面试官打断`（`destructive` 红）。
   - 进度条宽度封顶 `100%`（超过目标时用色带变化与文本标注 `145%`，严禁撑爆容器宽度）。
4. **复用范围**：主作答框与追问作答框均配备轻量节奏条（追问区默认紧凑单行模式，避免界面臃肿）。

### FR-002：非破坏性结构骨架插入与单步撤销（Structural Answer Scaffold）
1. **骨架模板定义（纯常量，在 `src/oralScaffold.ts`）**：
   - **中文三段式骨架**（默认）：
     ```text
     【核心结论】
     【实战抓手】
     【边界/取舍】
     ```
   - **外企 L2 英文短骨架**（当题目属于 `Q-086`–`Q-100` 或用户手动切到英文骨架模式时可用）：
     ```text
     [Takeaway] 
     [Real Example] 
     [Trade-off] 
     ```
   - **纯辅助不剧透**：骨架内绝不包含任何题目具体参考答案或虚构指标（严守反幻觉与盲答原则）。
2. **非破坏性插入交互（严禁 `window.confirm()` / `alert()`）**：
   - 若输入框为**空或仅空白**：点击「插入三段骨架」直接填入骨架，并显示轻量 inline 状态提示 `已插入骨架` + `撤销`。
   - 若输入框**已有内容**：
     - **严禁弹窗覆盖用户已写文字！**
     - 在按钮旁/下方通过 `SmoothCollapse` 展开轻量 **内联确认条**：温和提示 `输入框已有内容，选择无损操作方式：` 并提供三个按钮：
       1. `追加到开头`（默认推荐：保留原文放在骨架后，绝不丢字）
       2. `追加到末尾`（在末尾换行插入骨架）
       3. `取消`
     - 执行插入前保存最近一次快照 `prevDraft`，插入后提供 **`撤销`** 按钮（单步恢复至插入前内容；若用户已手工清空或切换题槽，撤销态自动重置）。
   - 若当前内容已包含 `【核心结论】`（或 `[Takeaway]`）：温和提示 `已包含结构骨架` 并禁用重复追加（避免反复点出三份重复标题）。

### FR-003：提交前轻量自检 Pill（Pre-submit Self-check Pills）
1. **4 项固定口述自检项**（每项为可手动勾选/系统轻量启发式预检的 toggle pill）：
   - `conclusion`：`结论先行`（启发式参考：首行/前 45 字含结论标记如 `【核心结论】`、`[Takeaway]`、`核心是`、`本质`、`先说结论`、`直接说`、`In short`、`First,`）
   - `example`：`真实项目抓手`（启发式参考：含真实项目关键词如 `Creed`、`moss`、`KrabAgent`、`勇拳`、`驼崽`、`RayNeo`、`智能体平台`、`Jenkins`、`A9210`、`A8110`、`logcat`、`Eval`、`MCP`、`比如`、`我在`、`项目中`、`for example`）
   - `bounded`：`量化或诚实边界`（启发式参考：含数字/指标 `%`、`ms`、`秒`、`字节`、`37/38`、`待核实` 或边界词 `边界`、`取舍`、`trade-off`、`局限`、`不吹`、`没测过`、`待核实`）
   - `noBlame`：`无甩锅/无自贬`（**反向雷区扫描**：若命中典型扣分表述如 `甩给`、`开发的问题`、`产品没说清`、`不是我的锅`、`我太菜`、`我记不清瞎猜`、`跟网关没关系` 等，该 pill 自动转为琥珀警告态 `检测到风险词` 并高亮具体命中词，点击可查看 1 句改写建议！）
2. **交互铁律**：
   - 用户可以手动点击任意 pill 切换自我确认状态（`aria-pressed`）。
   - **纯提示、非阻塞**：即使 0 项亮绿，提交按钮仍然可点击（真实练习允许先答错再改）。
   - 雷区提醒绝不调用 `alert()` 或修改用户输入内容。

### FR-004：多轮追问链（每槽位上限 3 轮）与 3 种面试官人格
1. **3 种面试官人格契约（`InterviewerPersona`）**：
   - 类型定义：`"friendly-lead" | "deep-architect" | "bar-raiser"`（默认值：`"friendly-lead"`）。
   - 展示信息与 Prompt 注入要点：

     | Persona ID | 显示名称 | 追问语气与考察重点 | Prompt 约束 |
     | --- | --- | --- | --- |
     | `friendly-lead` | `温和引导 · Tech Lead` | 务实友善，先肯定亮点，再围绕实际落地细节给 1 个引导性追问（帮候选人把话说完整） | 不因小口误打断；若概念真硬伤仍必须扣分并指出 |
     | `deep-architect` | `深挖底层 · 架构师` | 冷静直接，沿着候选人提到的组件/指标往下追问 1–2 层原理、并发/边界/权衡与根因验证方法 | 聚焦真实工程机制与取舍，不考冷门教科书背诵 |
     | `bar-raiser` | `高压质疑 · Bar Raiser` | 犀利挑剔，直接抓逻辑漏洞、无依据数字、甩锅或过度包装，追问反例、失败场景与个人真实贡献边界 | 语气严厉但客观公允；**绝不人身攻击，绝不编造标准** |

2. **`buildDrillPrompt()` 人格与多轮上下文安全注入（`src/engine.ts`）**：
   - 保持 `SYSTEM_RUBRIC_PROMPT` **逐字不被破坏**，在题目区块与校准清单之后插入可选 `=== 面试官人格（仅影响追问风格与反馈语气） ===` 区块。
   - **最高优先级铁律**（必须在注入文案与单测中双重锁死）：
     - 无论选择哪种人格（尤其是 `bar-raiser`），`个人评分校准清单（仅了解 · 绝对不扣分 · 禁入 missing_points · 放入 bonus_reminders）` 仍为最高优先级，**严禁被高压人格覆盖扣分**！
     - 去教科书化评分标准不变，不得因人格切换到 `deep-architect` 或 `bar-raiser` 就强迫背诵学术名词清单。
   - `followUpContext` 向后兼容升级：
     - 支持现有 `{ prevQuestion, prevSummary }`，同时新增可选 `round?: number`、`maxRounds?: number`、`historyDigest?: Array<{ round: number; question: string; score: number; summary: string; remainingGaps: string[] }>`。
     - 当进入 Round 2 或 Round 3 时，提示面试官结合前序轮次**仍未闭环的真实缺口**追问，不重复问同一句问题；当 `round >= maxRounds`（即 Round 3 完成）时，告知 `本轮为第 3/3 轮收官评价，follow_up_question 可留空字符串或给 1 条课后自查思考题`。
   - **安全边界**：`persona` 参数经白名单校验（`normalizePersona()`），若收到非法/脏值一律安全回退为 `"friendly-lead"`，绝不拼接原始外部字符串进 Prompt。
3. **设置与持久化**：
   - `CareerDrillSettings` 新增 `interviewerPersona: InterviewerPersona`（默认 `"friendly-lead"`）。
   - `DrillAttempt` 新增可选字段 `persona?: InterviewerPersona`、`followUpRound?: number`（向后兼容旧版 `progress.json`）。
   - `SlotEvalRound` 新增可选字段 `persona?: InterviewerPersona`。
   - 在 Studio 顶部/题目卡工具栏提供可视化人格选择器（**3 个可访问 button pill 或 `CustomSelect`，严禁裸露 `<select>`**），切换后持久化并即时生效于下一次提交或追问（不影响已出分轮次的历史记录）。
   - 在 `CareerDrillSettingTab` 同步提供默认面试官人格切换项（使用自定义按钮/受控选项，严禁原生 `<select>`）。
4. **上限 3 轮硬约束与轮次步进器（`Round 1 / 3` → `Round 3 / 3`）**：
   - 新增常量 `MAX_ROUNDS_PER_SLOT = 3`（定义：`Round 1` = 主问，`Round 2` = 第 1 次追问，`Round 3` = 第 2 次追问，即每个槽位最多 3 次作答/评价轮次）。
   - **状态机硬门禁（`src/state.ts`）**：
     - 在 `submitSlot(questionId, true, ...)` 与 `submitMockSlot(...)` 中，当 `slot.evalRounds.length >= MAX_ROUNDS_PER_SLOT` 时（或加上当前正在排队/运行中的任务已占满 3 轮），**拒绝再入队**，给出明确 `Notice("本题已完成 3/3 轮追问链，可查看对比演进或切换下一题")` 并直接 `return`（确保并发连点也不可能出现 Round 4！）。
     - 若队列中已存在当前槽位未完成的追问任务（`status === "queued" || status === "grading"`），防抖禁用追问提交按钮。
   - **可视化轮次步进器**：
     - 展示 3 个节点：`R1 主问` → `R2 追问` → `R3 收官`，高亮当前进度与每轮得分（`tabular-nums` + 语义圆点/文字标签），并清晰标注 `Round X / 3`。
     - 当 `evalRounds.length >= 3` 且无待批改任务时，隐藏/替换追问输入框为「**已完成本轮 3/3 追问链**」收官卡片，内含：`查看红转绿对比` 按钮（直接展开 `AnswerDiffPanel`）与 `切换下一题 / 重新练本题` 按钮。
   - **Mock 面试隔离提示**：`MockInterview` 若沿用 `submitMockSlot`，同样遵守 `MAX_ROUNDS_PER_SLOT = 3` 防止无限追问拖爆倒计时。

### FR-005：红转绿作答演进对比（`src/answerDiff.ts` + `src/ui/AnswerDiffPanel.tsx`）
1. **纯对比算法模块（`src/answerDiff.ts`，零 IO、零 React/DOM）**：
   - **默认对比对选择（`selectDefaultDiffPair(attempts: DrillAttempt[])`）**：
     - 输入按任意顺序传入的某题 `attempts[]`（内部按 `timestamp` 升序归一化，保留原始索引映射）。
     - 若 `< 2` 条：返回 `null`。
     - 基线 `before`：优先选 **所有 `red`（或 `score <= 5`）记录中分数最低者**；同分时选**最早**一条（最能体现“从当初翻车到现在的蜕变”）；若无 `red` 记录，则选全局最低分最早一条。
     - 对照 `after`：选**最新**一条（排除与 `before` 同一条；若 `before` 恰好就是最新一条，则回退 `after` = 次新或最高分条目，保证 `beforeIndex !== afterIndex`）。
   - **结构化要点与分差计算（`compareAttempts(before, after)`）**：
     - `scoreDelta = after.score - before.score`（支持正/零/负，`tabular-nums` 格式化如 `+5` / `0` / `-2`）。
     - `verdictTransition`: `{ from: before.verdict, to: after.verdict, label: "红 → 绿" | "红 → 黄" | ... }`。
     - 文本集合归一化（`trim` + 去空白重复 + 兼容缺失字段 `undefined -> []`）计算：
       - `newlyHitPoints`: 出现在 `after.hitPoints` 但不在 `before.hitPoints` 的点。
       - `resolvedMissingPoints`: 出现在 `before.missingPoints` 且未再出现在 `after.missingPoints` 的点。
       - `remainingMissingPoints`: 同时出现在 `before.missingPoints` 与 `after.missingPoints`，或仅 `after.missingPoints` 新增仍缺的点（区分 `persisting` vs `added` 可选徽标）。
       - `clearedRedFlags`: 出现在 `before.redFlags` 但不在 `after.redFlags` 的雷区。
       - `remainingRedFlags`: 仍存在于 `after.redFlags` 的雷区（标注是否新增）。
     - **耗时变化**：若两轮均有 `durationSec`（有限正数），计算 `durationDeltaSec`；否则置 `null`，不伪造。
   - **安全文本 Diff（`computeTextDiff(beforeText, afterText)`）**：
     - 返回 `{ segments: Array<{ type: "equal" | "add" | "del"; text: string }>; truncated: boolean; mode: "sentence" | "char" | "line" }`。
     - 规则：
       - **中文/混排友好分词**：按句号/问号/叹号/换行/分号/结构标题边界切分句段（若双方单句较短且无标点，可按词/字块切分）。
       - **完全相同**：直接返回单个 `equal` 片段 + `identical: true` 标记。
       - **任一为空**：直接返回单个 `add` 或 `del` 片段。
       - **性能安全护栏（防 20KB/超长文本卡死 UI）**：设定最大 LCS 矩阵单元预算（如 `maxTokensPerSide = 250` 或乘积 `<= 62500`）。超限时自动退化为前缀/后缀公共段 + 截断标记（或按段落/行切分并限制 `maxChars = 20000`、`truncated: true`），**确保 20KB 字符串 Diff 耗时 `< 50ms`，零主线程卡顿**。
     - **零 HTML 拼接**：严格输出纯字符串 segment 数组，由 UI 层渲染为 React `<span>` 文本节点，**XSS  payload 原样安全转义显示**。
2. **UI 组件（`src/ui/AnswerDiffPanel.tsx`）**：
   - 可嵌入模态/内联折叠面板（采用 `SmoothCollapse` 或受控无障碍 Dialog，`Esc` 关闭，**不用浏览器原生弹窗**）。
   - 顶部工具条：两个 `CustomSelect` 选择器允许任意切换 `基线作答` 与 `对比作答`（默认已选好 `selectDefaultDiffPair`），外加「重置为红题基线 vs 最新」按钮。
   - KPI 概要行（全 `tabular-nums`）：
     - 分数变化：`3 → 8`（`+5`）
     - 评级跃迁：`红 → 绿`
     - 指标小卡：`新增命中 X` · `已补漏点 Y` · `已清雷区 Z` · `剩余缺口 W`
   - 要点对比双栏（`1024×768` 下自动折行单栏无水平溢出）：
     - `已补齐漏点`（绿） / `已清除雷区`（绿）
     - `新增命中`（主色/绿） / `仍待补缺口与雷区`（琥珀/红）
   - 作答原文 Diff 视图：支持 `合并高亮` / `左右对照` 切换（窄屏自动上下堆叠）；`add` / `del` 同时使用背景色 + `+/-` 符号前缀 + `aria-label`（色盲友好）。
   - 若 `identical === true`：显示柔和提示「两次作答文本完全一致，建议补充新抓手或切换更高压人格重练」。
   - 若 `attempts.length < 2`：显示清晰空态「再完成 1 次作答即可解锁红转绿对比」。
3. **入口打通**：
   - **Studio 入口**：当前题历史总作答数（`progressStore.items[q.id].history` + 当前会话未重复同步轮次）`>= 2` 时，在题目/评分头部显示 `对比历史最佳/上次作答` 按钮（若 `evalRounds.length >= 3` 收官卡中突出展示该入口）。
   - **History Tab 入口**：在历史记录中对 `attemptsCount >= 2` 的题目行/卡片显示 `对比演进` 按钮，点击展开 `AnswerDiffPanel`（无须跳回 Studio）。
   - *注：去重规则*：Studio 拼接 `progressStore` 与当前 `slot.evalRounds` 时按 `timestamp` 或 `userAnswer+round` 去重，确保刚刚出分的那轮不会重复计成两条相同记录。

### FR-006：轻量 `.cd-dock` 避让保护（与 Stage 4 解耦）
1. 在 `src/ui/WorkspaceApp.tsx` 的 Studio 内容容器底部确保预留充足安全留白（`padding-bottom: 96px` / `pb-24`），防止 `TaskQueueDock` 展开时遮挡主提交按钮、追问输入框或 `AnswerDiffPanel`。
2. 在 `src/ui/TaskQueueDock.tsx` 增补轻量避让守卫：
   - 为折叠按钮补齐 `aria-label` 与 `aria-expanded`；
   - 当队列任务数 `>= 2` 且视口宽度 `<= 1440` 或存在 `running` 的追问任务（`isFollowUp === true`）且面板处于展开态时，限制 `.cd-dock-list` `max-height`（如 `220px` 可滚动），并在头部提供明显一键收起胶囊，避免向上顶高遮挡 Studio 主操作按钮；
   - 在追问提交触发时若队列展开且存在 `>= 2` 条任务，给出轻量收起引导（不强行劫持用户刚打开的面板，或允许在设置/按钮一键收起）。
3. **边界声明**：本 Stage 仅做最小化防遮挡护栏；**完整的左下角重定位、悬停暂停 TTL 自动收起与右下角 `AiCoachOrb` 由 Stage 4 Spec 统一交付**，避免重复返工。

---

## 3. 验收与测试契约（For TP / QA）

> 本区块是 `adversarial-qa`（Gate 2）、单元测试与 Playwright E2E 验收的唯一真源契约。

### 3.1 Golden Journeys（端到端关键旅程）
1. **GJ-01 · 节奏训练 + 非破坏性骨架 + 自检 pill → 提交**
   - 在 Studio 打开 `Q-001`（或 `Q-007`），目标档位选 `60s`。
   - 输入 10 个中文字 → 断言节奏条显示 `tabular-nums` 预估秒数与 `偏短 · 易像抢答` 状态标签。
   - 点击 `插入三段骨架` → 断言**不弹 `window.confirm()`**，显示内联无损选项（`追加到开头` / `追加到末尾` / `取消`）。
   - 点 `追加到开头` → 原先 10 个字完整保留在骨架后；点击 `撤销` → 精确恢复到原 10 个字。
   - 再次补充完整含「结论 + 项目例（`Creed` / `moss`）+ 指标（`37/38`）」的文本，输入一段含雷区词（如 `开发那边`）后断言 `无甩锅/无自贬` pill 转为风险提示态；删除雷区词后恢复正常。
   - 切换目标档位到 `90s`，断言节奏条百分比与目标文案实时重算。
2. **GJ-02 · 3 种面试官人格切换 + 3 轮追问链硬上限封顶**
   - 通过无裸 `<select>` 的人格选择器切换为 `高压质疑 · Bar Raiser`（断言持久化写入设置）。
   - 提交 `Round 1`（Mock `normal` 返回带 `follow_up_question`）→ 步进器显示 `Round 1 / 3` 已完成，进入 `Round 2` 追问区。
   - 连续提交 `Round 2`、`Round 3` → 断言第 3 轮评分返回后步进器显示 `Round 3 / 3` 全完成，出现「**已完成本轮 3/3 追问链**」收官卡片。
   - 断言界面不再允许发起第 4 轮追问（直接调控制器 `submitSlot(qId, true)` 也必须被拒绝，不会产生 `Round 4` 任务）。
3. **GJ-03 · 红转绿对比演进（Studio + History 双入口）**
   - 选中具备红→绿（或低分→高分）多条历史记录的题目（如夹具中预设的 `Q-001` 或 `Q-007` 补做一次高分 Mock 评分）。
   - 在 **Studio** 点击 `对比历史最佳/上次作答` → 断言默认选中「最早/最低红题作答 vs 最新作答」，展示分差（如 `+5`）、评级跃迁（`红 → 绿`）、`已补齐漏点`、`已清除雷区`、`新增命中` 与安全词/句 Diff。
   - 切换至 **History Tab**，点击同一题目的 `对比演进` → 断言展开同一套 `AnswerDiffPanel` 且可自由切换基线/对照作答。
4. **GJ-04 · 追问队列 `.cd-dock` 防遮挡与 `1440×900` / `1024×768` 视口安全**
   - 触发慢响应 Mock 追问队列（≥2 任务 `running/queued`）。
   - 断言 `.cd-dock` 展开态有高度上限且一键收起后化为紧凑胶囊，Studio 的主提交按钮、追问提交按钮与 `对比演进` 按钮在 **`1440×900`** 下均未被 `.cd-dock` 遮挡且可正常点击。

### 3.2 Mock & Stub 契约
- **纯单元测试**：直接导入并调用 `estimateSpeakingDuration`、`insertScaffoldNonDestructive`、`evaluateSelfChecks`、`normalizePersona`、`buildDrillPrompt`、`selectDefaultDiffPair`、`compareAttempts`、`computeTextDiff`（纯内存输入，零磁盘 IO、零 Vault 访问）。
- **Mock 评分队列**：E2E 使用现有 Preview Mock 评分模式（可注入延迟与自定义 `score`/`verdict`/`hit_points`/`missing_points`/`red_flags`/`follow_up_question`），零真实 `agy.exe` 调用、零外网请求。
- **Prompt 注入验证**：直接断言 `buildDrillPrompt()` 返回的字符串，检查 `bar-raiser` / `deep-architect` / `friendly-lead` 文案同时完整保留 `个人评分校准清单（仅了解 · 绝对不扣分` 与去教科书化铁律。
- **Vault 只读保证**：全程不触碰 `职业OS/`、`spokenGuideFolder` 与 `projectReviewFolders`。

### 3.3 DDT 数据驱动测试矩阵（Edge & Malformed Inputs）

| 用例 ID | 模块 | 输入场景 | 期望输出 / 断言 |
| --- | --- | --- | --- |
| `DDT-01` | Pacing | 空串 / 纯空格 / 纯标点 `""`、`   `、`。。。` | `estimatedSec === 0`, `band === "empty"`, 无 `NaN` |
| `DDT-02` | Pacing | 220 个纯汉字，目标 `60s` | `estimatedSec ≈ 60s`（区间 `55–66s`）, `band === "sweet"` |
| `DDT-03` | Pacing | 120 个纯英文单词（L2），目标 `60s` | `estimatedSec ≈ 60s`（区间 `55–65s`）, `band === "sweet"` |
| `DDT-04` | Pacing | 中英混排（110 汉字 + 60 英文词），目标 `60s` | `estimatedSec ≈ 60s`，分别统计 `zhChars` 与 `enWords` |
| `DDT-05` | Pacing | 600 汉字，目标 `60s` | `band === "over"`, 进度条视觉宽度封顶 `100%` |
| `DDT-06` | Scaffold | 空 draft 插入骨架 | 直接写入骨架，`mode === "direct"`，`prevDraft === ""` |
| `DDT-07` | Scaffold | 非空 draft 插入骨架（`prepend` / `append` / 重复点击） | 原文一字不丢；含标记时返回 `alreadyHasScaffold: true` 不重复插；`undo` 精确还原 |
| `DDT-08` | SelfCheck | 含雷区词 `甩给开发` / `跟网关没关系` | `noBlame.status === "warn"` 且返回命中词列表；不阻断提交 |
| `DDT-09` | Persona | `normalizePersona("unknown-hack")` / `""` / `undefined` | 安全回退 `"friendly-lead"`，无脏字符串注入 Prompt |
| `DDT-10` | Prompt | `bar-raiser` + `softRules`（如 `HTTP/3 细节`）+ `round=2` | Prompt 同时含高压质疑人格指令、**`绝对不扣分 · 禁入 missing_points`** 铁律及前序摘要 |
| `DDT-11` | RoundCap | 槽位已有 3 轮（或 2 完成 + 1 运行中）再调 `submitSlot(qId, true)` | 拒绝入队，不产生 `Round 4` 任务，`evalRounds.length <= 3` |
| `DDT-12` | Diff | 空数组 / 单条记录 / 两条完全相同作答 | 空与单条返回 `null`（UI 空态）；相同返回 `identical === true`、`scoreDelta === 0` |
| `DDT-13` | Diff | 旧版 `DrillAttempt` 缺 `hitPoints` / `durationSec`（`undefined`） | 无崩溃，`newlyHitPoints === []`, `durationDeltaSec === null` |
| `DDT-14` | Diff | 20KB 超长作答文本（前后局部差异） | 耗时 `< 50ms`，无主线程挂死，`truncated` 标记安全生效或段落级退化正常渲染 |
| `DDT-15` | Diff | 含 XSS 载荷 `<script>alert(1)</script><img src=x onerror=alert(2)>` | 纯文本转义显示，DOM 无 `<script>` 节点、`onerror` 未执行、`pageerror === 0` |
| `DDT-16` | Diff | 多条历史：第 1 次 `2分(red)`、第 2 次 `1分(red)`、第 3 次 `8分(green)` | 默认选中 `1分(red)`（最低红题）vs `8分(green)`（最新），`scoreDelta === +7`，`红 → 绿` |

### 3.4 视觉、交互与可访问性验收点
- **禁令检查**：新增与改动组件中 **裸露 `<select>` 为 0**、`alert(` / `confirm(` / `prompt(` 为 0、`dangerouslySetInnerHTML` 为 0、操作按钮 Emoji 图标为 0。
- **字体与数字**：估算时长、字数/词数、目标秒数、轮次 `Round X / 3`、分数与分差统一使用 `font-mono tabular-nums`。
- **语义与色盲友好**：节奏带、轮次状态、雷区 pill、`add`/`del` Diff 均必须附带中文文字标签或 `+`/`-` 符号前缀（不可只靠红绿区分）。
- **图标与无障碍**：全部操作图标使用 `lucide-react`；纯图标按钮补齐 `aria-label` 与 `title`；自检 pill 与档位/人格按钮带 `aria-pressed`；折叠面板带 `aria-expanded` 与 `SmoothCollapse`。
- **双模与双视口**：**Light & Dark** 双模、**`1440×900` 与 `1024×768`** 四组合下，Studio（含 3 轮追问展开与 `AnswerDiffPanel`）与 History Tab **无水平溢出滚动条**（`scrollWidth <= clientWidth`）。
- **零控制台错误**：E2E 全流程 `0 console.error`、`0 pageerror`、零非 `127.0.0.1` 网络请求。

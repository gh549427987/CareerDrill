# Spec 004: 广佛外企 L2 实用英语教练专页与口语评分校准（Foreign L2 English Coach）

- **编号**：`004-foreign-l2-english-coach`
- **状态**：`Draft`（待 Stage 2 Gate 2 通过后由协调者切换 `specs/CURRENT.md` 生效）
- **创建日期**：`2026-12-31`
- **负责人**：`candidate-coach`（契约）/ `plugin-developer`（实现）/ `adversarial-qa`（Gate 2）
- **前置依赖**：`002-spoken-guides-and-project-ammo`（Stage 1）、`003-oral-scaffold-pressure-followup-diff`（Stage 2）
- **目标版本**：CareerDrill v4.0 · Stage 3

## 1. 背景与目标

### 1.1 候选人真实痛点（来自 `职业OS` 只读基线）
根据 `职业OS/_staging_20261224/C-诊断与百题详答/07-详解-广佛外企Behavioral与L2英文快答(Q086-Q100).md` 真实定位：
1. **L2 实用口语而非雅思/GRE**：候选人已过 CET-4，读英文文档、写 Bug 单、对接海外渠道（PICO / Meta / PC）无障碍；现场口语严格按 **`L2` 实用短句**执行——主谓宾清晰、高频词、每句说完停半秒，宁短勿长。但普通背题界面缺少「中英拆句 → 关键词盲说 → 全盲作答」的渐进脱敏训练。
2. **卡壳缺救命缓冲句与即插即用短句骨架**：高压英文追问下最容易大脑空白、想不起高级词而僵住，需要把 5 行救命缓冲句与 6 类 STAR/技术/取舍短句框架做成 **一键复制/插入草稿** 的低摩擦工具条。
3. **Track B/D 技术题缺乏安全英文练习兜底**：目前只有 `Q-086`～`Q-100` 具备完整 `SpokenGuideEntry.l2English` 段落，但广佛外企同样会用英文追问 Track B（XR/硬件排障）与 Track D（AI Agent 评测与安全）核心题；若直接白屏或报空，练习体验会断裂。
4. **评分引擎需要 L2 英文校准模式**：若用中文高分模板或学术英语审美去批改 L2 短句，会误扣「词汇太简单 / 句式太短」——这与广佛外企资深工程面实际要求背道而驰，也容易稀释 `softRules` 仅了解不扣分铁律。

### 1.2 本次明确做什么（In Scope）
1. **L2 实用英语教练纯逻辑模块（`src/englishL2Coach.ts`）**：
   - 精选 **L2 句式框架库（Sentence Frame Bank）**：覆盖 6 大高频场景（`STAR 开场`、`技术行动`、`指标/结果`、`诚实边界/取舍`、`澄清追问`、`救命缓冲句`），全部采用短句高频词、零学术腔。
   - **Cue-Card 关键词抽取器**：从任意 `SpokenGuideEntry.l2English` + **`l2Keywords`**（注：仓库真实字段名为 `l2Keywords: string[]`，而非 `l2Vocab`；兼容读取）自动抽取核心动词、数字指标与高频短语，并为尚无专属 L2 段落的 Track B/D 技术题提供安全兜底（优先复用 `ProjectAmmoCard.englishHook` 与题干关键实体，绝不伪造指标）。
   - **L2 英语评分校准（`languageMode: "zh" | "en-l2"`）**：干净注入 `buildDrillPrompt()`，奖励清晰短句、结构完整与真实工程事实，**不惩罚简单高频词**，并绝对保留 `softRules`（仅了解·不扣分·禁入 `missing_points`）最高优先级。
2. **独立 `"外企英语"` Tab / 训练工作室（`src/ui/EnglishL2Tab.tsx`）**：
   - **三步渐进式口语模式**：`双语拆句对照` → `关键词提示盲说 Cue-Cards` → `全盲自由作答`（全部展开/收起使用 `SmoothCollapse` + `cubic-bezier(0.22, 1, 0.36, 1)`）。
   - **可筛选题卡池**：覆盖 `Q-086`～`Q-100`（15 道外企 L2 核心题）+ Track B / Track D 英文实战加练题。
   - **短句一键复制 / 快速插入作答草稿**：零 `alert()` / `confirm()` / `prompt()`，使用内联状态反馈徽标（如 `已复制` / `已插入草稿` + 单步撤销）。
   - **`tabular-nums` 英文词数与 L2 语速时长估算**：复用/对齐 Stage 2 的 `110–130 wpm` 语速区间，实时反馈目标节奏带。

### 1.3 明确不做清单（Out of Scope）
- **100% 禁止写入、修改或删除** `职业OS/` 下任何文件（`07-详解-广佛外企Behavioral与L2英文快答(Q086-Q100).md` 仅作只读源）。
- 不实现浏览器麦克风实时录音、STT/TTS 语音合成或发音频分（保持离线稳定、零权限弹窗）。
- 不为没有核实数据的 Track B/D 题目编造虚假英文指标或公司营收数字（未核实项必须留空或显式标 `待核实`）。
- 不实现 Stage 4 全局三主题切换、`AiCoachOrb` 右下角悬浮球、左下角 `TaskQueueDock` 完整重定位及 `?` 快捷键弹窗。

---

## 2. 功能与业务需求

### FR-001：精选 L2 句式框架库（Sentence Frame Bank，`src/englishL2Coach.ts`）
1. **6 大固定分类（`L2FrameCategory`）**：
   - `star-open`（`STAR 开场`）：如 `In this project, my role was to ...` / `The main problem was ...`
   - `tech-action`（`技术行动`）：如 `First, I checked ... with logs and real devices.` / `To keep it safe, I only changed ...`
   - `metrics-impact`（`指标/结果`）：如 `After that, the result was ...` / `We tested this on ... devices before launch.`
   - `honest-tradeoff`（`诚实边界/取舍`）：如 `I do not know the exact number right now.` / `Because time was tight, we tested the core flow first.`
   - `clarify`（`澄清追问`）：如 `Do you mean how I test it, or how I work with the team?` / `Should I share the high-level flow or the debug steps?`
   - `survival-buffer`（`救命缓冲句`）：**优先同步 `SpokenGuideBundle.l2BufferLines`**（来自只读 `07-详解` 前 5 行真源，含降速开场、请求复述、争取 3 秒思考、确认焦点、卡壳换简单词）；若 Vault 文件未加载或为空，则使用与只读文档逐字对齐的内建只读常量兜底，确保离线预览与单元测试永不空白。
2. **质量与风格约束**：
   - 每条框架含 `{ id, category, labelZh, en, zh, placeholders?: string[], source: "vault" | "builtin" }`。
   - **短句高频词铁律**：单句英文原则上 `<= 18` 词，零 GRE/书面长难词（禁止 `utilize`、`ameliorate`、`synergistic`、`paradigm` 等学术腔）。
   - **反幻觉铁律**：框架只提供可填空位（如 `[metric]`、`[device]`），绝不预置未经核实的业务指标。

### FR-002：Cue-Card 关键词与拆句抽取器（`src/englishL2Coach.ts`）
1. **双语拆句对照数据（`buildL2BilingualSentences(guide, fallbackText)`）**：
   - 从 `SpokenGuideEntry.l2English` 按句末标点（`.` / `?` / `!`）安全拆分为简洁短句列表，每句计算词数与 `110–130 wpm` 预计口述秒数。
   - 中文辅助对照优先按顺序对齐 `guide.coreConclusion` 与 `guide.actionHooks`（标注 `中文思路对应` 而非强行伪造逐字机翻，防止误导）。
2. **Cue-Card 抽取算法（`extractL2CueCards(question, guide, linkedAmmo)`）**：
   - 输出结构：`{ hasDedicatedL2: boolean, sourceLabel: string, keyVerbs: string[], keyMetrics: string[], keyPhrases: string[], bilingualLines: L2SentencePair[], fallbackNotice?: string }`。
   - **有专属 L2 段落时（如 `Q-086`～`Q-100`）**：
     - `keyPhrases`：优先直接使用 `guide.l2Keywords`（仓库真实字段名，去重清洗并保留顺序）。
     - `keyMetrics`：正则提取数字 + 单位/标识（如 `64-byte`、`37/38`、`600s`、`600-second`、`403`、`6GB`、`1GB+`、`1080p`、`100%`、`v45`、`v70`、`two PICO`、`seven years` 等，**仅抽取原文实际存在的 token，绝不凭空生成**）。
     - `keyVerbs`：从 `l2English` 匹配常见工程高频动词短语白名单（如 `led`、`built`、`tested`、`checked`、`changed`、`fixed`、`ran`、`focused`、`moved`、`split`、`isolated`、`tracked`、`wrote`、`keep safe`），去重上限 `8` 个。
   - **无专属 L2 段落的 Track B/D 技术题兜底（`hasDedicatedL2 === false`）**：
     - **严禁白屏或抛错！**
     - 显式返回 `fallbackNotice: "本题暂无专属 L2 英文范文，已自动提取关键词与参考句式兜底"`。
     - 若匹配到关联 `ProjectAmmoCard`（通过 Stage 1 `projectAmmoParser`），复用其 **`englishHook`** 拆解短句与数字/动词作为 `keyPhrases` / `keyMetrics`。
     - 否则安全退化为：从 `question.question`、`question.anchor` 与 `guide?.oneLiner` 提取真实项目/技术实体 token（如 `libUE4.so`、`moss`、`KrabAgent`、`Eval`、`logcat`、`MetricTool`、`pass^k`、`RAG`、`PICO`）并配齐 3 句通用 L2 作答起手句式（`Takeaway` / `Real Example` / `Trade-off`），`sourceLabel` 标明 `"fallback"`。
   - **畸形输入保护**：`guide` 为 `undefined`、`l2English` 为空串/纯空白/超长文本、`l2Keywords` 含空元素或重复项时，全部安全归一，不抛异常、不返回 `NaN`。

### FR-003：L2 英文评分校准（`languageMode: "zh" | "en-l2"`）
1. **类型与默认策略**：
   - `export type DrillLanguageMode = "zh" | "en-l2";`
   - `CareerDrillSettings` 可选/默认字段：`defaultLanguageMode?: DrillLanguageMode`（默认 `"zh"`，保持主工作室原有中文体验零突变）。
   - `"外企英语"` Tab 内提交评分默认使用 `languageMode: "en-l2"`；主 Studio 也可通过轻量切换 pill 在 `"zh"` 与 `"en-l2"` 间切换（不影响历史记录）。
2. **`buildDrillPrompt()` 安全注入（向后兼容 Stage 1 & Stage 2）**：
   - 保持 `SYSTEM_RUBRIC_PROMPT` 逐字不被破坏。
   - 接收可选参数 `languageMode?: DrillLanguageMode`（经白名单 `normalizeLanguageMode()` 校验，脏值安全回退 `"zh"`）。
   - 当 `languageMode === "zh"`（或未传）时：不附加任何 L2 额外约束，100% 兼容既有单测与中文评分提示词。
   - 当 `languageMode === "en-l2"` 时：在题干/软规则之后追加独立区块：
     `=== 作答语言模式：外企 L2 实用英语校准（languageMode: en-l2） ===`
     核心指令：
     - 候选人定位：CET-4 读写流畅、现场口语按 **L2 实用短句**（清晰主谓宾、高频词、短句停顿）执行；
     - **评分鼓励**：优先奖励「结论先行、结构清楚、真实项目/数据支撑、能听懂易跟上」，**严禁因为词汇简单、句子短或轻微非阻断语法小瑕疵而扣分**（不要求 GRE/学术词汇或母语级修辞）；
     - **反馈语言**：`summary` 用中文简洁点评、`hit_points`/`missing_points` 用中文、`corrections` 的 `improved` 给出更顺口的 **L2 短句改写**（单句 <= 18 词）、`ideal_answer_en` 严格用 L2 短句分行格式输出、`follow_up_question` 用简洁 L2 英文提问并可在括号内附简短中文提示（如 `Why did you pick those two devices?（为什么先选这两台设备？）`）；
     - **最高优先级锁死**：无论 `languageMode` 为 `"en-l2"` 还是搭配 `bar-raiser` 高压人格，**「个人评分校准清单（仅了解 · 绝对不扣分 · 禁入 missing_points · 放入 bonus_reminders）」仍为最高优先级，严禁被覆盖扣分！**
3. **持久化**：`DrillAttempt` 与 `SlotEvalRound`、`GradingTask` 新增可选字段 `languageMode?: DrillLanguageMode`，向后兼容旧版 `progress.json`。

### FR-004：独立 `"外企英语"` Tab / Studio 模式（`src/ui/EnglishL2Tab.tsx`）
1. **导航挂载**：
   - 在 `WorkspaceApp.tsx` 的 `MainTab` 中新增 `"english"`，标签显示 **`外企英语`**（使用 `lucide-react` `Languages` 或 `Globe` 图标，禁用 Emoji 图标）。
2. **三步渐进式口语模式（Progressive 3-Step Speaking Mode）**：
   - 顶部提供分段切换器（`role="tablist"` 或 `aria-pressed`）：
     1. **`双语拆句对照`**（默认初学步）：展开展示 L2 英文逐句拆解（每句附词数 + 秒数 `tabular-nums`）、对应中文思路抓手与 `l2Keywords` 词条。
     2. **`关键词提示盲说 Cue-Cards`**（脱稿过渡步）：使用 **`SmoothCollapse`**（`280ms`, `cubic-bezier(0.22, 1, 0.36, 1)`）平滑收起完整英文范文，仅保留动词/数字/高频短语 Cue-Cards 与中文要点提醒（触发器带 `aria-expanded`），支持单张点击临时偷看/收起提示。
     3. **`全盲自由作答`**（实战步）：平滑收起范文与 Cue-Cards，仅保留英文/中文题干、救命缓冲句快速抽屉（默认折叠）与作答框，贴近真实外企面试。
   - **动效铁律**：所有模式切换下的提示展开/折叠一律走 `SmoothCollapse` + `cubic-bezier(0.22, 1, 0.36, 1)`，尊重 `prefers-reduced-motion: reduce`。
3. **可筛选题卡池（Filterable Deck）**：
   - 筛选维度（全部使用可访问 pill 或 `CustomSelect`，**严禁裸露 `<select>`**）：
     - `全部 L2 训练池`（`Q-086`～`Q-100` + Track B/D 可用加练题）
     - `外企行为面 Q-086~Q-100`（严格匹配 `Q-086`～`Q-100` 或 `track === "外企英文"`）
     - `Track B · XR/硬件英文`（匹配 Track B）
     - `Track D · AI Agent 英文`（匹配 Track D）
     - `红/薄弱优先`（叠加 mastery 筛选：`all` / `red` / `yellow` / `unseen`）
   - 支持轻量关键词搜索框与 `上一题 / 下一题` 快速切卡。
   - 每张题卡清晰标注：`题号`、`掌握度语义徽标`（绿/黄/红/未练 + 中文文字）、`有专属 L2` / `兜底练习` 徽标、`建议口述时长`。
4. **L2 句式库抽屉 & 一键复制 / 快速插入草稿**：
   - 可折叠 `L2 句式库与救命缓冲句` 面板（使用 `SmoothCollapse` + 6 个分类 pill 切换）。
   - 每条短句提供两个纯 `lucide-react` 图标+短文案按钮：
     - **`复制`**：调用 `navigator.clipboard.writeText`（安全 `try/catch` 兜底，失败时不抛未捕获错误、不弹 `alert()`），就地显示内联反馈徽标 **`已复制`**（`1.8s` 自动复位）。
     - **`插入草稿`**：**无损追加**至当前题的英文作答草稿末尾（空格/换行自动衔接，若已包含该句不重复瞎堆），就地显示内联反馈徽标 **`已插入草稿`** + **`撤销`**（单步还原插入前草稿）。
   - **绝对禁令**：严禁调用 `alert()`、`confirm()`、`prompt()`。
5. **实时 `tabular-nums` 词数与 L2 口述时长统计（110–130 wpm）**：
   - 实时计算并展示：英文词数（`X words`）、**按 `110–130 wpm` 估算口述秒数区间（如 `42–50s`，中值 `~46s`）**、目标时长对比进度条（默认 `60s`，可切 `45s / 60s / 90s`）。
   - 复用或对齐 `src/oralScaffold.ts` 词数统计逻辑与四档节奏语义标签（`等待开口` / `偏短 · 易像抢答` / `黄金节奏 · L2 刚好` / `略长 · 建议拆短句` / `超长 · 易被打断`），全部数字强制 `font-mono tabular-nums`。
   - **双语混排友好**：若考生卡壳夹杂少量中文占位词（如 `I checked the 内存 issue with logcat`），照常安全统计英文词数与中文字符数并给出温柔提示，不崩溃不误判 `NaN`。
6. **提交 L2 评分与结果衔接**：
   - 点击 **`按 L2 标准评分`** 按钮（复用 `ctrl.submitSlot` 队列并显式传入 `languageMode: "en-l2"`），评分返回后就地复用 `EvalFeedbackCard` 展示 L2 短句改写、得分、追问与 `bonus_reminders`（`softRules` 保护可见）。
   - 底部预留 `pb-24` 安全留白，防止被 `.cd-dock` 遮挡。

---

## 3. 验收与测试契约（For TP / QA）

> 本区块是 `adversarial-qa`（Gate 2）、单元测试与 Playwright E2E 验收的唯一真源契约。

### 3.1 Golden Journeys（端到端关键旅程）
1. **GJ-01 · 外企英语 Tab 三步渐进盲说训练（Q-087）**
   - 切换至 `外企英语` Tab → 筛选 `外企行为面 Q-086~Q-100` → 选中 `Q-087`（Creed `v45→v70`）。
   - 默认处于 `双语拆句对照`：断言展示拆句后的英文短句、`64-byte` / `PICO` 等真实关键词、中文思路抓手与每句 `tabular-nums` 秒数。
   - 切至 `关键词提示盲说 Cue-Cards`：断言完整英文范文通过 `SmoothCollapse` 收起（`aria-expanded="false"`），仅保留 `keyVerbs` / `keyMetrics` / `keyPhrases` Cue-Cards。
   - 切至 `全盲自由作答`：断言范文与 Cue-Cards 均收起，作答框与计时统计立即可用。
2. **GJ-02 · 救命缓冲句 / 句式库复制与无损插入草稿**
   - 展开 `L2 句式库与救命缓冲句`，切换至 `救命缓冲句` 分类，断言展示来自 `07-详解` 的 5 行缓冲句。
   - 点击某句 `复制` → 断言出现内联徽标 `已复制`（无 `alert()`、无控制台报错）。
   - 点击某句 `插入草稿` → 断言无损写入草稿框、显示内联 `已插入草稿` 与 `撤销`；再输入自定义句子并插入第二句，确认原文完整保留；点击 `撤销` 精确还原。
3. **GJ-03 · Track B/D 无专属 L2 段落题安全兜底**
   - 筛选 `Track B · XR/硬件英文` 或 `Track D · AI Agent 英文`，选中一道不含专属 `l2English` 的题目（如 `Q-001` / `Q-007`）。
   - 断言页面**不白屏、不报错**，展示温柔兜底提示 `本题暂无专属 L2 英文范文` + 从 `ProjectAmmoCard.englishHook` 或题干/锚点抽取的可用关键词与通用 3 句 L2 起手框架。
4. **GJ-04 · 词数/L2 时长估算（110–130 wpm）+ `en-l2` 校准评分提交**
   - 在作答框输入约 120 个英文单词 → 断言 `tabular-nums` 词数显示 `120 words`、预估口述区间约 `55–65s`（中值 `~60s`）、状态带为 `黄金节奏`。
   - 点击 `按 L2 标准评分` → Mock 评分返回结果，断言请求携带 `languageMode: "en-l2"`，并正常渲染 `EvalFeedbackCard` 与 `softRules` 不扣分 `bonus_reminders`。

### 3.2 Mock & Stub 契约
- **纯单元测试**：直接导入 `src/englishL2Coach.ts` 与 `src/engine.ts`（`buildDrillPrompt` / `normalizeLanguageMode`）纯函数，零磁盘 IO、零 Vault 访问、零 DOM 依赖。
- **Vault 只读夹具**：Preview E2E 仅读取 `preview/` 沙盒夹具（含只读抽取自 `07-详解` 的 `Q-086`～`Q-100` 子集、5 行缓冲句与若干 Track B/D 题），绝不触碰真实 `职业OS/`。
- **Clipboard Stub**：E2E 中模拟/拦截 `navigator.clipboard.writeText` 验证成功态与拒绝（权限失败）态均走内联反馈、零未捕获异常。
- **Mock 评分引擎**：使用 Preview Mock 模式验证 `languageMode: "en-l2"` 透传与评分渲染，零真实 `agy.exe` 调用、零外网请求。

### 3.3 DDT 数据驱动测试矩阵（Edge & Malformed Inputs）

| 用例 ID | 模块 | 输入场景 | 期望输出 / 断言 |
| --- | --- | --- | --- |
| `DDT-01` | FrameBank | `l2BufferLines` 为空数组 `[]` | 自动回退 5 行内建缓冲句（与 `07-详解` 逐字对齐），`source === "builtin"` |
| `DDT-02` | FrameBank | `l2BufferLines` 含正常 5 行 Vault 数据 | 优先使用 Vault 数据，`source === "vault"`，6 大分类无空数组 |
| `DDT-03` | FrameBank | 校验所有框架句长度与词风 | 单句不超长（无学术生僻词黑名单命中），无未核实业务指标 |
| `DDT-04` | CueCard | `Q-087` 完整 `SpokenGuideEntry`（含 `l2English` 与 `l2Keywords`） | `hasDedicatedL2 === true`；`keyMetrics` 含 `64-byte` / `v45` / `v70`；`keyPhrases` 对齐 `l2Keywords` |
| `DDT-05` | CueCard | `guide === undefined`（无详答的 Track B/D 题）+ 有 `linkedAmmo.englishHook` | 不崩溃；`hasDedicatedL2 === false`；复用 `englishHook` 提取词与指标，附 `fallbackNotice` |
| `DDT-06` | CueCard | `guide === undefined` 且 `linkedAmmo === undefined` | 不崩溃；返回安全实体词与 3 句通用 L2 起手框架，`sourceLabel === "fallback"` |
| `DDT-07` | CueCard | `l2English` 为空串 / 纯空白 / 含多余换行与重复标点 | `bilingualLines === []` 或自动降级兜底，无空句段、无异常 |
| `DDT-08` | CueCard | `l2Keywords` 含 `""`、`"  "`、重复项 `"bug tickets"` | 自动 trim 去重，无空 badge |
| `DDT-09` | WpmCalc | `""` / `"   "` / `".,?!"` | `enWords === 0`, `minSec === 0`, `maxSec === 0`, 无 `NaN` |
| `DDT-10` | WpmCalc | 120 个纯英文单词（目标 `60s`） | `enWords === 120`, `minSec === 55`, `maxSec === 65`, `estimatedSec === 60`, `band === "sweet"` |
| `DDT-11` | WpmCalc | 中英混排 `"I checked 内存 with logcat and 64-byte patch"` | 正确统计英文词与中文字符，不返回 `NaN`，附混排提示标记 |
| `DDT-12` | WpmCalc | 400 个英文词（目标 `60s`） | `band === "over"`，进度条宽度封顶 `100%` |
| `DDT-13` | Prompt | `normalizeLanguageMode("fr")` / `""` / `undefined` | 安全回退 `"zh"`，无脏字符串拼入 Prompt |
| `DDT-14` | Prompt | `languageMode: "zh"`（省略或显式传） | 不包含 `en-l2` 校准块，100% 兼容 Stage 1/2 既有断言 |
| `DDT-15` | Prompt | `languageMode: "en-l2"` + `softRules` + `persona: "bar-raiser"` | 同时包含 L2 短句鼓励（不罚简单词）、`bar-raiser` 追问语气与 **`绝对不扣分 · 禁入 missing_points`** 最高优先级铁律 |
| `DDT-16` | DraftInsert | 非空草稿点击「插入草稿」+ 重复点击同一句 + `撤销` | 原文无损保留；重复句不叠加两遍（提示已存在）；`撤销` 精确恢复；含 XSS `<script>` 字符串按纯文本安全转义 |

### 3.4 视觉、交互与可访问性验收点
- **禁令检查**：新增与改动代码中 **裸露 `<select>` 为 0**、`alert(` / `confirm(` / `prompt(` 为 0、`dangerouslySetInnerHTML` 为 0、操作按钮 Emoji 图标为 0。
- **动效规范**：`双语拆句对照` ↔ `Cue-Cards` ↔ `全盲自由作答` 与句式库抽屉全部使用 `SmoothCollapse`（`280ms`, `cubic-bezier(0.22, 1, 0.36, 1)`），触发器带 `aria-expanded`，并尊重 `prefers-reduced-motion: reduce`。
- **排版与语义**：词数、`110–130 wpm` 估算时长区间、目标秒数、题号与进度计数统一使用 `font-mono tabular-nums`；所有状态徽标（掌握度、节奏带、兜底提示）必须带中文文字标签，不单靠红绿颜色区分。
- **图标与无障碍**：全部操作图标使用 `lucide-react`；纯图标按钮补齐 `aria-label` 与 `title`；三步模式、筛选 pill、句式分类均带 `aria-pressed` / `aria-selected`。
- **双模与双视口**：**Light & Dark** 双模、**`1440×900` 与 `1024×768`** 四组合下，`外企英语` Tab（含句式库展开与拆句列表）**无水平溢出滚动条**（`scrollWidth <= clientWidth`），且底部 `pb-24` 不被 `.cd-dock` 遮挡。
- **零控制台错误**：E2E 全流程 `0 console.error`、`0 pageerror`、零非 `127.0.0.1` 网络请求。

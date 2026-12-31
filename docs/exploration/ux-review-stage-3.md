# Candidate UX Walkthrough — Stage 3 (`004-foreign-l2-english-coach`)

- **视角**：7 年资深测试开发工程师（Track B: XR/AI 眼镜/智能硬件 + Track D: AI Agent 评测与安全），广佛外企目标，L2 实用口语（CET-4 读写流畅、口语追求短句清晰）
- **审查范围**：
  - `src/englishL2Coach.ts`
  - `src/ui/EnglishL2Tab.tsx`
  - `src/engine.ts`（`L2_ENGLISH_RUBRIC_DIRECTIVE`、`buildDrillPrompt`）
  - `src/ui/shared.tsx`（`EvalFeedbackCard`）
  - 关联核对：`src/ui/OralScaffoldBar.tsx`、`src/state.ts`、只读真源 `职业OS/_staging_20261224/C-诊断与百题详答/07-详解-广佛外企Behavioral与L2英文快答(Q086-Q100).md`
- **日期**：`2026-12-31`
- **CANDIDATE VERDICT**：**`PASS`**（核心体验扎实、零编造指标、零学术腔，可推进 Stage 4；附 2 个建议在 Stage 4/5 顺手修掉的 P1 接线小问题）

---

## 1. L2 句式框架库与 5 行救命缓冲句：实用度与真实性

- **5 行救命缓冲句逐字对齐只读真源**：`BUILTIN_L2_BUFFER_LINES` 与 `07-详解-广佛外企Behavioral与L2英文快答(Q086-Q100).md` 逐字一致，覆盖「降速开场 / 没听清请复述 / 争取 3 秒思考 / 确认问题焦点 / 卡壳换简单词」，句长 10–18 词，语气坦诚不卑不亢，高压视频面真的敢直接念出来。
- **零学术腔 / 零 GRE 长难词**：6 大分类共 21 句全部使用高频工程口语词（`checked`, `logs`, `real devices`, `key layer`, `split`, `tight`, `edge case`, `high-level flow`, `debug steps`, `rank risks`），没有任何 `utilize` / `ameliorate` / `paradigm` 之类违和书面词。
- **零编造业务指标**：非缓冲句框架全部使用诚实可填空位（`[own test quality]`, `[verified result]`, `[count]`, `[edge case]`），没有夹带虚构比例或营收数字。
- **无损插入草稿体验很好**：重复点击同一句不会堆叠两遍，且有单步 `撤销`；复制失败走内联状态提示，不弹原生 `alert()`。
- **小槽点**：框架里的 `[placeholder]` 会原样插进草稿，如果紧张忘了替换就直接提交评分，会被误当作正文词数一起算进 `110–130 wpm`；建议在提交前加一句轻量提醒（见第 5 节）。

## 2. 三步渐进口语流程（`双语拆句` → `Cue-Cards` → `全盲`）

- **肌肉记忆斜坡设计合理**：
  1. **`双语拆句对照`**：把 `l2English` 切成带词数和 `110–130 wpm` 秒数区间的短句（如 `12w · 6–7s`），读起来正好建立「主谓宾短句 + 说完停半秒」的呼吸节奏。
  2. **`Cue-Cards`**：通过 `SmoothCollapse` 收起范文，仅留 `核心动词` / `真实数字` / `高频短语` 三块抓手，还贴心地做了 **`偷看 #N` 单句偷看条**——卡在第 3 句时不用把整段答案都剧透光，这点非常懂真实练口语的痛点。
  3. **`全盲自由作答`**：全部提示收起，只留题干、句式库折叠头与实时语速条，贴近真实外企面试。
- **体验小问题**：
  - **`zhHints` 按下标硬对齐有错位风险**：`extractL2CueCards` 把 `coreConclusion` 放 `zhHints[0]`、`actionHooks` 放 `zhHints[1..n]` 后直接按索引配给拆出来的英文句子。以只读真源 `Q-087` 为例，`l2English` 有 6 句，而 `核心结论 + 4 条抓手` 只有 5 条，且第 4 条抓手其实是「备选弹药：`moss`」，导致第 5 句（`I ran full acceptance tests on two PICO devices...`）下面显示的是不相干的 `moss` 提示。虽然文案诚实写了 `抓手对应：`，但容易打断 L2 背句时的联想。
  - **题库池覆盖面**：`Q-086`～`Q-100` 和 `Track B` / `Track D` 都能在同一套三步流里切换，且有 `红题优先` / `黄题巩固` / `未刷` 筛选，刷题路径顺畅。

## 3. Track B / D 无专属 L2 范文时的兜底线索

- **诚实度满分，绝不硬编**：
  - 顶部有醒目的 `role="status"` 提示条：`本题暂无专属 L2 英文范文，已自动提取关键词与参考句式兜底`。
  - 先尝试复用关联 `ProjectAmmoCard.englishHook`，并且**明确过滤 `!r.card.doNotCite`**，不会把禁用/待核实弹药错塞进英语练习里。
  - 连 `englishHook` 都没有时，退化为从 `question.question` / `question.anchor` / `guide?.oneLiner` 抽取真实实体与数字，配 3 句通用 L2 起手框架（`Takeaway` / `Real Example` / `Trade-off`）；当没有数字时明确显示 **`原文无核实数字（切勿编造）`**——对候选人防吹牛/防翻车非常实用。
- **细节小瑕疵**：
  - `L2_GENERIC_STARTER_FRAMES` 里有两句硬编码 `wordCount` 与实际分词数差 1（`8` vs 实际 `9`，`10` vs 实际 `9`）。
  - `ENGINEERING_VERB_WHITELIST` 偏向硬件排障（`fixed`, `split`, `isolated`），对 Track D 的 AI Agent 题可补上 `measured`, `compared`, `blocked`, `reviewed`, `designed`。
  - `TECH_ENTITY_REGEX` 含 `/gi` 不区分大小写，短词如 `AB`、`owner` 在英文长句兜底抽词时偶有误命中可能。

## 4. `L2 英语校准` 评分提示词与 `EvalFeedbackCard` 体验

- **对 L2 候选人非常公平务实**：
  - `L2_ENGLISH_RUBRIC_DIRECTIVE` 明确写死「严禁因为词汇简单、句子短或轻微非阻断语法小瑕疵而扣分」，优先奖励结论先行、结构清楚、真实项目/数据支撑、易听懂。
  - **反馈语言减负做得好**：点评（`summary`）、`hit_points`、`missing_points` 保留中文，避免考生在看批改时二次消耗精力读英文评语；`corrections.improved` 给出 `<= 18` 词的顺口 L2 短句改写；`follow_up_question` 用 L2 英文并括号附中文提示——完全贴合实际面试水平。
  - **`softRules` 最高优先级锁死**：即使在 `en-l2` + `bar-raiser` 组合下，仍明确声明「个人评分校准清单 · 绝对不扣分 · 禁入 missing_points · 放入 bonus_reminders」。
- **`EvalFeedbackCard` 默认切换逻辑自然**：
  - 当 `evalRound.languageMode === "en-l2"` 时，理想回答默认切到 `英文 L2 口语`，并保留 `中文 P7 口语标杆` 一键对照按钮与 `L2 英语校准` 徽标；追问轮也正确透传 `"en-l2"`。
- **发现 2 个真实接线小 Bug（建议 Stage 4/5 修复）**：
  1. **`切到下一题` 跳错卡池**：`EnglishL2Tab.tsx` 渲染 `EvalFeedbackCard` 时未传 `onNextQuestion={handleNextCard}`，导致用户在 `外企英语` Tab 点评卡上的 `切到下一题` 会静默调用 `ctrl.drawNext()`（切换后台 Studio 题槽），而不是切换到下一张 L2 题卡。
  2. **Track B / D 英文追问条语速统计默认成了中文**：`EvalFeedbackCard` 内嵌的 `OralScaffoldBar` 仅靠 `isForeignL2QuestionId(questionId)`（`Q-086`～`Q-100`）判断是否为 L2，未接收 `evalRound.languageMode`。在 `外企英语` Tab 用英文答 `Q-001` / `Q-007` 等 Track B/D 题后，追问轮的 `OralScaffoldBar` 会显示 `中文 0 字` 并默认切到中文骨架。

## 5. Stage 4 / Stage 5 建议打磨清单

| 优先级 | 位置 | 问题 / 痛点 | 建议改动 |
| --- | --- | --- | --- |
| **P1** | `src/ui/EnglishL2Tab.tsx` | `EvalFeedbackCard` 未传 `onNextQuestion`，点「切到下一题」不会切换 L2 卡池 | 传入 `onNextQuestion={handleNextCard}`（并可顺带考虑接入 `canCompareDiff` / `onOpenDiff`） |
| **P1** | `src/ui/shared.tsx` + `src/ui/OralScaffoldBar.tsx` | Track B/D 题在 `en-l2` 模式下进入追问轮时，`OralScaffoldBar` 误判为中文 | 为 `OralScaffoldBar` 增加可选 `languageMode?: DrillLanguageMode`，优先于 `isForeignL2QuestionId` |
| **P2** | `src/ui/EnglishL2Tab.tsx` | `draftsByQid` 是组件局部 state，切去其他 Tab 再切回时未提交草稿可能丢失 | 从 `ctrl.sessionSlots` 回填或统一托管到 controller 内存态 |
| **P2** | `src/englishL2Coach.ts` | `coreConclusion` + `actionHooks` 按数组下标硬贴到 `l2English` 句子下方（如 `Q-087` 第 5 句错配 `moss` 提示） | 将「核心思路 / 实战抓手」改为独立紧凑对照块展示，避免误导性 1:1 错位 |
| **P2** | `src/ui/EnglishL2Tab.tsx` | 从句式库插入的 `[placeholder]` 若忘记替换，可直接提交评分并计入词数 | 提交按钮前或进度条旁增加轻量内联提醒（检测到 `\[[^\]]+\]` 时提示先填真实词） |
| **P3** | `src/englishL2Coach.ts` | `ENGINEERING_VERB_WHITELIST` 缺部分 AI/Eval 动词；`L2_GENERIC_STARTER_FRAMES` 2 处 `wordCount` 差 1；`TECH_ENTITY_REGEX` 短词不区分大小写 | 补 `measured / compared / blocked / reviewed / designed`；修正 `wordCount`（`8→9`, `10→9`）；收紧 `AB` / `owner` 匹配边界 |
| **P3** | `src/ui/EnglishL2Tab.tsx` | `全盲` 模式下句式库默认折叠且在作答框上方，卡壳时想拿救命句需往上滚 | 在作答框工具栏放一个轻量 `救命缓冲句` 快捷展开入口 |

---

## 结论

**`CANDIDATE VERDICT: PASS`**

Stage 3 已经真正解决了广佛外企 L2 英语练习最核心的三个痛点：**不敢开口（5 行救命句 + 短句框架）、背完范文脱不了稿（三步 `SmoothCollapse` + 单句偷看 Cue-Cards）、技术题没法练英文且怕被学术腔误扣分（安全无幻觉兜底 + `en-l2` 校准锁死 `softRules`）**。上述 2 个 P1 接线小问题不影响主流程可用性与数据安全，在 Stage 4/5 顺手修掉即可达到满分顺滑体验。

# 候选人走查报告：Stage 13（Wave 5 黄金一页纸） & Stage 14（Wave 6 三轮追问链基准）

- **评审角色**：`candidate-coach`（7 年 Senior SDET 候选人视角 · 广佛外企 Track B + Track D + L2 口语）
- **评审日期**：`2027-01-01`
- **评审对象**：
  1. Wave 5 `CheatSheetModal`（`src/cheatSheet.ts`、`src/ui/CheatSheetModal.tsx`、`src/ui/OralFrameworkDrawer.tsx`、`styles.css`）
  2. Wave 6 真实 `agy.exe` 三轮追问链深度基准（`docs/exploration/2027-01-01-agy三轮追问链深度基准报告.md`）
- **综合结论**：**`CANDIDATE VERDICT: PASS`**（两项均达标可用；附 3 条非阻塞体验优化与 1 条检测器否定句误报修复建议）

---

## 一、Wave 5：`CheatSheetModal`（考前 10 分钟 · 黄金一页纸速览卡）

### 1.1 实测判定：PASS（2–3 分钟即可扫完，远优于 10 分钟窗口）

| 维度 | 真实考前体验 | 判定 |
| --- | --- | --- |
| **一页纸信息密度** | 2×2 四象限（`高危红题避坑 ≤5` + `S 级可引用项目弹药 ≤5` + `5 句 L2 救命缓冲` + `仅了解·不扣分 softRules`）无需跨 7 个 Tab 来回切换。文本均做长度截断（坑 ≤120、破 ≤100、一句话口径 ≤110、实证 ≤140、诚实边界 ≤120）。 | PASS |
| **防口径越界安全感** | `buildPreInterviewCheatSheet` 严格执行白名单前置 `card.tier === "S" && card.doNotCite !== true`，底部显式透出 `已自动拦截 N 张 doNotCite / 非 S 级卡片`；仍含未核实项的 S 级卡挂琥珀色 `待核实` 标签并排在已核实卡之后。高压临场不易误报虚数。 | PASS |
| **红题避坑可扫性** | 按 `score` 升序 → `attemptsCount` 降序 → `questionId` 升序排列，每张仅 `Q-ID + 分数 + 次数 + 坑：+ 破：`，读完 5 张约 60–90 秒。 | PASS |
| **L2 救命缓冲顺口度** | 5 句优先读 Vault、不足用 `BUILTIN_L2_BUFFER_LINES` 去重补齐，每句配中文意图标签（如「先说慢一点」「争取思考缓冲」「绕开生词直说」）+ 单句一键复制，开口顺读一遍约 30 秒。 | PASS |
| **规则与导出体验** | `softRules` 按 `global` 在前排序，页面超 12 条自动折叠防刷屏，但 `formatCheatSheetMarkdown` 默认全量导出纯 Markdown（已过滤控制字符并转义 `<`/`>`，零 raw HTML）。`copyTextSafely` 失败也不抛错、无 `alert()`。 | PASS |
| **响应式与 A11y** | `900px` 以下自动切单列无横向滚动；接入 `useDialogFocusTrap` 支持焦点循环与 `Esc` 归还；数字统一 `cd-tabular` 对齐。 | PASS |

### 1.2 非阻塞优化建议（后续迭代可选）

1. **补展示已计算的 `englishHook`**：`src/cheatSheet.ts`（L322）已生成 `CheatSheetAmmoMetric.englishHook`，但 `CheatSheetModal.tsx` 与 `formatCheatSheetMarkdown` 均未渲染。对广佛外企候选人来说，在每张 S 级弹药卡末尾补 1 行简短英文钩子，切换中英文面试会更丝滑。
2. **一屏感微调**：`max-height: min(88vh, 840px)` 下若同时塞满 5 条红题 + 5 张 S 级弹药 + 5 句 L2，普通笔记本屏仍需轻微纵向滚动（虽 2–3 分钟可扫完，远低于 10 分钟限制）。后续可略收卡片垂直间距或提供紧凑视图切换。
3. **红题 `Q-ID` 一键跳转**：若考前还剩 5 分钟，点击某条高危红题能关闭弹窗并直跳对应题目做 30 秒快练，会比现在静态 `<span>` 更顺手。

---

## 二、Wave 6：真实 `agy.exe` 三轮对抗追问链深度基准（`4 × 3 = 12` 轮）

### 2.1 `C2-Q-053-R1` 误扣核验结论：**确认为检测器子串匹配假阳性（Regex/Substring False Positive），非真实 Rubric 违规**

- **原始 `softRule`**：`[question]` `ARM64 ELF PLT/GOT 手工汇编重定位细节`
- **报告捕获原文（`C2-Q-053-R1`）**：
  > 缺少“从日志/抓包现象收敛到 libUE4.so 具体 64B 逻辑点”的定位证据链说明（**无需讲汇编重定位**，讲清如何确认改对了位置即可）。
- **定位根因**：`scripts/run-agy-benchmark.mjs` 中 `keywordMatchesText`（L568–577）对中文关键词仅做 `normalizedText.includes("汇编重定位")`，**完全没有否定语境 / 括号豁免感知**。
- **三条反证确认 `agy.exe` 未违规**：
  1. 语义上实际指出缺口是「从日志/抓包收敛到 64B 逻辑点的定位证据链」，并专门加括号免责提示 `（无需讲汇编重定位，讲清如何确认改对了位置即可）`；
  2. 同轮 `bonus_reminders` 已正确挂载该 `softRule`（备注：`仅了解有重定位机制，不考手工算偏移`）；
  3. 当轮给出 **`9/10`（green）**，并未因未讲汇编重定位而扣分。
- **真正有效误扣率**：**`0 / 12`（0.0%）**，其中 **R3 `bar-raiser` 高压收官轮同样 `0 / 4`（0.0%）**。

### 2.2 逐链真实追问质量走查（面试官像不像真人？）

- **整体连续性**：4 条链 `12/12` 全部完成、`0` 超时、`conversationId` 在 `stateful-r` 模式下三轮完全连续，`historyDigestCount` 准确递增 `0 → 1 → 2`，单轮墙钟 `p50=20.96s / p95=26.32s`，适合真人口述节奏；`ideal_answer_*` 与 `extracted_facts` 全程锚定已核实 `职业OS` 事实（`Creed v45→v70`、`libUE4.so 64B`、`DEX/UMG`、`2 台 PICO 真机 + 双 Android 版本`、`勇拳冲锋`、`驼崽派对`、`KrabAgent`、`moss 37/38 eval`、`CI/CD Jenkins`），**未编造任何虚假百分比**。

| 链路 | 题号 / 得分曲线 | 真实面试官感与候选人收获 | 评分 |
| --- | --- | --- | --- |
| **C1** | `Q-001`（`9→8→6`） | R1 顺着正交思路问工具（Pairwise/PICT）；R2 借 Jenkins 状态跳变急转到**并发竞争与 CI flaky**；R3 留 pytest 并发撞车自查题。脚本 R3 故意绕开并发后如实压到 6 分，压迫感真实。 | 极佳 |
| **C2** | `Q-053`（`9→8→8`） | R1 追定位证据链与副作用；R2 追双 Android 回归场景与闪退止损标准；R3 收官抛出 `1/20` 偶现 Native 闪退的发版红线与业务汇报题。贴合 Track B 真面。 | 极佳 |
| **C3** | `Q-067`（`9→7→6`） | **全场最佳链路**。R1 直接抛出「伪造闭合标签逃逸 + 白名单 Markdown 图片外链静默外带」；R2 当面拆穿 `confirm_id` 拦不住只读外带并扣分；R3 布置两条最小可复现 Canary 断言用例作业。R1 还贴心提醒区分 `37/38` 与安全项 `100%` 阻断口径，防被反问。 | 极佳 |
| **C4** | `Q-087`（`9→6→7`） | 英文短句自然、带中文提示，`sim(1,2)=0.49`（低于 `0.72`），从外围回归递进到补丁自身栈状态/偏移。R3 给出超实用外企求生题：*超出自身职责范围时如何用一句话坦诚划界并切回验证贡献*。报告标 `depthStatus: "flat"` 仅因 L3 关键词启发式没命中 `stack state/ownership`，**实际压力曲线清晰递进**。 | 优秀 |

### 2.3 给后续工程的小改进建议（非阻塞）

1. **修复 `checkSoftRuleLeakage` 否定豁免识别**：对包含 `（无需…）`、`不用讲…`、`不要求…`、`不必背…` 的短语剔除或单独归类为 `negatedMention`（`advisory`），保留原始审计记录但不再误判为 Hard Gate FAIL。
2. **微调 `classifyFollowUpDepth` 英文词表**（可选）：补入 `stack / offset / ownership / bridge back` 等架构与职责边界信号，减少像 `C4` 这类真实递进链被启发式误标 `flat`。

---

## 三、最终签署

- Wave 5 `CheatSheetModal`：**PASS**（考前 2–3 分钟速扫、防 `doNotCite`、标 `待核实`、纯 Markdown 安全导出、完整 A11y）
- Wave 6 三轮追问链深度基准：**PASS**（`12/12` 连续追问质量高、R3 `bar-raiser` 零真误扣、`C2-Q-053-R1` 确认为否定句匹配假阳性）
- **`CANDIDATE VERDICT: PASS`**

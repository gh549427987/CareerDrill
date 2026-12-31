# Wave 1 候选人体验走查报告（Stage 9）

- **范围**：`010-spoken-fluency-filler-and-streak`（`v4.1.0`）
- **视角**：7 年 Senior SDET 候选人（Track B XR/智能硬件 + Track D AI Agent 评测，L2 实用英语）
- **核查文件**：
  - `src/fluencyAnalyzer.ts`
  - `src/streakTracker.ts`
  - `src/ui/DailySprintCard.tsx`
  - `src/ui/OralScaffoldBar.tsx`
  - `src/state.ts`（`unsavedDraftCache` / `draftAutoRestored`）
  - `src/ui/WorkspaceApp.tsx`（草稿恢复横幅与连练卡片）

---

## 结论

**`CANDIDATE VERDICT: FIX_REQUESTED`**

整体体验很克制、温和，不抢答题心流；但走查发现 **2 个小而真实的状态/口径缺陷**（含 1 个僵尸追问草稿 + 空白框假横幅问题），修完即可稳过上线。

---

## 1. 口头禅检测（温柔度 & 低误报）— **基本通过（附 2 个轻度优化）**

**做得好的地方**
- `OralScaffoldBar.tsx` 提示完全非阻塞：折叠药丸显示 `口头禅 N 处（...）`，展开后明确写 `温和提示（不拦截提交）`；写得干净时还会给 `表达干净 · 0 口头禅` 正反馈。
- 中英文白名单扎实：
  - 英文 `like` 排除 `would/could/should/'d like`、`I/we/teams like to/using`、`tools/devices/features/models like`；`-` 边界跳过 `uh-oh`。
  - 中文 `那个` 搭配技术名词（`版本/接口/项目/指标/脚本/bug/eval/jenkins/pico/ue4/mcp`）且无停顿/犹豫前缀时不误报；`嗯哼` 已排除；`先/首先/第一步` 后的首个 `然后` 已豁免。
- 每次只展示排名第 1 的 `primaryFillerTip`，避免一口气弹三四条把人打懵。

**轻度误报 / 未接线点（建议顺手修或留 Wave 2）**
1. **`也就是说` 触发首击误报**（`src/fluencyAnalyzer.ts` `countChineseJustIsFillers`）：`/^说/.test(after)` 会让「也就是说，我们在 Creed v45→v70 做了基线对比」这种正常逻辑收束句立刻被计为口头禅 1 处（`就是`）。建议豁免前邻 `换句话`、`也就`、`严格来`、`简单来` 等总结表达。
2. **连续技术步骤中的 `然后` 偏敏感**（`src/fluencyAnalyzer.ts` `countChineseThenFillers`）：口述 Jenkins 流水线时若未先说 `先`，说两句 `然后` 会一次计 `2` 处（含首个过渡词）；语音转文字常见的 `然后，`（单次出现）也会直接标黄。仅提示不拦截问题不大，但若只从第 2 处或重复停顿开始计，更贴合真实面试口述。
3. **语速反馈未接线**（`src/ui/WorkspaceApp.tsx` 调用 `<OralScaffoldBar ... />` 未传 `elapsedSec`）：`fluencyAnalyzer.ts` 已算好 `zhCpm` / `enWpm` / `paceFeedback`，但工作台未传 `stopwatchSec`，候选人开着秒表练也看不到实时语速反馈。

---

## 2. 连练与「红转绿」激励（无焦虑感）— **发现 1 个口径 Bug**

**做得好的地方**
- **宽限机制很暖心**（`src/streakTracker.ts`）：昨天练过、今天还没开练时，`currentStreakDays` 不会清零，不会早上打开插件就被「0 天断签」吓到。
- **文案克制客观**（`src/ui/DailySprintCard.tsx`）：`连练 X 天 · 最长 Y 天 · 红转绿 Z 题` 与 `还差 X 题` / `今日已达标`，零内疚感话术。
- **未来时间戳与脏数据防护完整**：不篡改输入 `ProgressStore`，时钟偏差或坏日期不会虚增连练。

**必须修复（Must-Fix #2）**
- **`绿转红` 回退会被误算为「红转绿破局」**（`src/streakTracker.ts` 第 139–144 行）：
  当前判定仅比较 `minScore <= 5 && Math.max(validBest, maxHistoryScore) >= 8`，未校验**时间顺序**。若某题第 1 次拿 9 分、第 2 次状态差掉到 4 分（绿转红退步），`redToGreenCount` 反而 +1，对追踪 Q-001~Q-012 真实攻坚进度的候选人是假正反馈。
  - **建议改法**：按 `history` 时间顺序扫描，仅当**存在某次 `score <= 5` 且其后存在 `score >= 8`** 时才计入 `redToGreenIds`（`bestScore` 校准场景同样只需确认最近/更晚记录已 >= 8）。

**轻度体验备注（非阻塞）**
- `analytics` 页同时展示了 `analytics-streak-card` 的近 14 天活跃圆点和下方热力格（两套 14 天视图），后续可考虑合并或区分语义。

---

## 3. 草稿自动恢复（稳定性 & 僵尸草稿）— **发现 1 个状态 Bug**

**做得好的地方**
- `unsavedDraftCache` 纯内存 LRU（上限 100 题），绝不污染只读 Obsidian 题库。
- `submitSlot` 提交主问后立即清除缓存中的 `main`，`hasUnsubmittedMainDraft` 跳过与 `evalRounds` / 在途任务完全一致的已提交答案；批改报错失败后切走仍会暂存草稿防丢字。
- 恢复提示横幅（`已自动恢复未提交草稿` + `知道了`）位置醒目且不挡输入。

**必须修复（Must-Fix #1）**
- **跨会话恢复 `followUpDraft` 会制造「空白框假横幅 + 僵尸追问草稿」**（`src/state.ts` `hydrateSlotFromDraftCache` & `stashSlotsToDraftCache`）：
  1. 复现路径：在 Q-001 答完 Round 1 后，在追问框输入未提交草稿 `followUpDraft` → 切到「开启新问卷」（缓存保存 `{ draft: "", followUpDraft: "..." }`）→ 再把 Q-001 拉回新会话（此时是全新的 `SessionSlot`，`evalRounds = []`）。
  2. 实际后果：`hydrateSlotFromDraftCache` 会无条件把旧会话的 `followUpDraft` 塞回这个**尚无追问框**的新槽位，并把 `slot.draftAutoRestored` 设为 `true`——于是主作答框明明**一片空白**，上方却显示 **`已自动恢复未提交草稿`**；等候选人重新答完 Round 1，旧会话的僵尸追问草稿还会突然冒出来。
  3. 附加隐患：`stashSlotsToDraftCache` 中 `mergedDraft = main || existing?.draft || ""`，当旧缓存残留 `draft` 且当前槽位主问已提交时，旧值可能被继续保活。
  - **建议改法**：
    - `hydrateSlotFromDraftCache` 仅当 `slot.evalRounds.length > 0`（或当前确有追问语境）时才恢复 `followUpDraft`；仅因 `followUpDraft` 被恢复时，不要在空白主作答框上方展示通用 `已自动恢复未提交草稿` 横幅（或拆为 `followUpDraftAutoRestored` / 文案区分）。
    - 主作答提交成功后已调用 `clearDraftCacheField(qid, "main")`，同时核查 `stashSlotsToDraftCache` 在 `hasUnsubmittedMainDraft(s)` 为 `false` 但 `s.evalRounds.length > 0` 时不应沿用 `existing?.draft` 保活过期主草稿。

---

## 修复后验证清单（For Developer / QA）

1. **Must-Fix #1**：单测/E2E 覆盖「Q-001 留 `followUpDraft` → 开新问卷 → 重新加载 Q-001 到 `evalRounds=[]` 新槽位」，断言主框不出现空框 `draft-restored-banner`，且新槽位 Round 1 完成后不会冒出旧会话僵尸 `followUpDraft`。
2. **Must-Fix #2**：`streakTracker` 单测覆盖「先 9 分后 4 分」返回 `redToGreenCount === 0`；「先 4 分后 8 分」返回 `redToGreenCount === 1`。
3. （可选顺手修）`fluencyAnalyzer` 单测覆盖 `也就是说` 不误报 `就是`。

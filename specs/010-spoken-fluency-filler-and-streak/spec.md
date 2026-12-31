# Spec 010: 口语流畅度与口头禅感知、连练打卡与红转绿统计、全局未提交草稿保险箱

- **编号**：`010-spoken-fluency-filler-and-streak`
- **阶段**：Wave 1 / Stage 9（`v4.1.0` 首个日常高频提质迭代）
- **状态**：`Draft`（待协调者激活并更新 `specs/CURRENT.md`）
- **创建日期**：`2026-12-31`
- **执行分支**：`feat/v4-studio`（严禁合并 `main`，`main` 锁定 `v3.0.0`）
- **目标版本**：`4.1.0`（同步 `package.json` 与 `manifest.json`）
- **负责人**：`candidate-coach`（契约）/ `plugin-developer`（实现）/ `adversarial-qa`（Gate 2）
- **前置依赖**：`001`～`009`（复用 `src/oralScaffold.ts`、`src/sm2.ts`、`src/dailySprint.ts`、`src/state.ts`、`src/ui/OralScaffoldBar.tsx`、`src/ui/DailySprintCard.tsx`、`src/ui/shared.tsx`、`src/ui/WorkspaceApp.tsx`）

## 1. 背景与目标

### 1.1 真实候选人痛点（为什么做 Stage 9）
`v4.0.0` 已经把真库只读契约和刷题闭环跑通了，但从每天真实开口备考外企 Track B（XR/AI 眼镜）与 Track D（AI Agent 评测）的候选人视角看，还有三个实打实的小刺一直在拉低开口质感和坚持动力：
1. **口头禅盲区与语速无实测**：之前 `oralScaffold.ts` 只能用预设语速估算「写出来的字数大概要讲几秒」，却抓不到真实的口语水词（比如中文连用「就是 / 然后 / 那个 / 其实吧 / 怎么说呢 / 呃 / 嗯」，英文 L2 犹豫词 `um / uh / like / you know / basically / sort of`），也看不到实测耗时下的真实语速（`CPM` / `WPM`）。更烦的是，naive 正则会把正当连接词（`"先定位日志，然后做分桶复现"`）和正当比较表达（`"acts like a proxy"`）误判成水词，让人白焦虑。
2. **看不见连续手感与「红转绿」正反馈**：从 `0-green / 10-red` 一路往外爬的时候，光看静态当前掌握度很难感受到推进感。候选人需要一眼看到：**连练了几天（`currentStreakDays`）、历史最长连练（`bestStreakDays`）、近 14 天哪天没断档（`activeDaysLast14`）、以及亲手啃下几道 `红题 → 绿题`（`redToGreenCount`）**。
3. **切卷子丢草稿的挫败感**：现在 `startDailySprintSession` 和 `loadQuestionsForRemediation` 只在同批替换里保了部分草稿，但只要点一下「换一批新题」（`startNewSession`）或「红题攻坚专卷」（`startRedDrillSession`），刚敲了一半还没来得及提交的草稿（比如整理了一半的 `Creed v45→v70` 或 `moss 37/38 eval` 口述稿）就直接蒸发了，回来再练这题得重打。

### 1.2 本次明确做什么（In Scope）
1. **纯函数口语流畅度分析器 `src/fluencyAnalyzer.ts`**（零 IO / 零 DOM）：
   - 上下文感知的中英文口头禅检测（区分正当连接/比较表达与真犹豫水词）；
   - 仅当 `durationSec >= 10` 时计算实测语速（`CPM` / `WPM`，UI 使用 `tabular-nums`），输出温和节奏文案（`语速偏快` / `黄金口述语速` / `偏慢或停顿多`）；
   - 在 `OralScaffoldBar.tsx`（草稿输入期非阻塞提示）与 `EvalFeedbackCard`（`src/ui/shared.tsx`，提交出分后流畅度 + 实测语速复盘条）干净呈现。
2. **纯只读连练与红转绿统计器 `src/streakTracker.ts`**：
   - 基于 `ProgressStore` 纯只读聚合 `currentStreakDays`、`bestStreakDays`、`activeDaysLast14`、`redToGreenCount`；
   - 严格使用本地日期（复用 `src/sm2.ts` 的 `formatLocalDate`），畸形/空时间戳安全忽略不抛错；
   - 在 `DailySprintCard.tsx`（紧凑连练徽章条）与 `WorkspaceApp.tsx` Analytics 视图（连练 KPI 与 14 天活跃小条）呈现。
3. **全局内存级未提交草稿保险箱 `unsavedDraftCache`（`src/state.ts`）**：
   - 覆盖**全部 4 个批量替换 `sessionSlots` 的入口**（真实代码方法名：`startNewSession`（`drawBatch` 语义）、`startRedDrillSession`（`startRedDrill` 语义）、`startDailySprintSession`、`loadQuestionsForRemediation`）以及单题载入入口 `loadQuestion`；
   - 容量上限 **`100` 条**（LRU 淘汰）；
   - 当某个曾暂存草稿的 `questionId` 重新载入槽位时自动恢复其 `draft` / `followUpDraft`，并在输入框上方展示轻量提示 **`已自动恢复未提交草稿`**。
4. **版本目标**：在 `feat/v4-studio` 分支将 `package.json` 与 `manifest.json` 版本号升至 **`4.1.0`**。

### 1.3 明确不做清单（Out of Scope）
- **100% 只读铁律**：严禁修改、创建或删除 `D:\Syncthing-Kopia\JHUA-Obsidian-Vault\02-Areas\04-工作领域\01-工作参考\职业OS\` 下任何文件。
- **严禁编辑 `specs/CURRENT.md`**、已封版历史 Spec，或合并 `main`。
- **不把口头禅提示变成提交拦截**：流畅度提示永远是轻量非阻塞建议，绝不禁用提交按钮。
- **不持久化草稿保险箱到 Obsidian Vault 或 `progress.json`**：`unsavedDraftCache` 纯内存级，不新增磁盘 I/O，不污染 `_drill_data/`。
- **不虚构任何项目指标**：示例与验收夹具仅使用只读真源已有事实（`Creed v45→v70`、`moss 37/38 eval`、`KrabAgent`、`勇拳冲锋`、`驼崽派对`、`RayNeo`、`智能体平台`、`CI/CD Jenkins`），未核实项必须标 `待核实`。
- 不引入任何新第三方依赖；严禁裸 `<select>`、`window.alert/confirm/prompt` 与 `dangerouslySetInnerHTML`。

---

## 2. 功能与业务需求

### FR-001：纯函数口语流畅度分析器（`src/fluencyAnalyzer.ts`）

#### 1) 模块边界与契约
- 零 IO、零 DOM、零 `Math.random()`、零全局可变状态。
- 复用 `src/oralScaffold.ts` 的中英文计数口径（汉字 `[\u4e00-\u9fff]`、英文词 `[A-Za-z][A-Za-z0-9]*(?:['’-][A-Za-z0-9]+)*`）与基线语速假设（中文 `200–240 字/分`，外企 L2 英文 `110–130 WPM`），确保估算与实测口径一致。
- 建议导出类型与函数：
  ```ts
  export type SpokenPaceBand = "fast" | "golden" | "slow" | "unavailable";

  export interface FillerHit {
    token: string;
    lang: "zh" | "en";
    count: number;
    tip: string;
  }

  export interface FluencyAnalysis {
    totalFillers: number;
    fillerHits: FillerHit[];
    fillerDensityPer100: number; // 每 100 有效字/词口头禅频次，保留 1 位小数，0 分母返回 0
    zhChars: number;
    enWords: number;
    effectiveUnits: number; // zhChars + enWords
    durationSec: number | null;
    paceAvailable: boolean; // 仅当 durationSec 是有限数且 >= 10 且 effectiveUnits > 0
    zhCpm: number | null;
    enWpm: number | null;
    primaryPaceLabel: string; // 如 "218 字/分" / "118 WPM" / ""
    paceBand: SpokenPaceBand;
    paceFeedback: string; // "语速偏快" | "黄金口述语速" | "偏慢或停顿多" | ""
    paceTip: string;
  }

  export function analyzeSpokenFluency(
    text: string,
    durationSec?: number | null
  ): FluencyAnalysis;
  ```

#### 2) 监控词表与上下文防误报规则
目标监控口头禅集合：
- **中文（7 项）**：`就是`、`然后`、`那个`、`其实吧`、`怎么说呢`、`呃`、`嗯`
- **英文（6 项，大小写不敏感、整词边界匹配）**：`um`、`uh`、`like`、`you know`、`basically`、`sort of`

**防误报上下文规则（必须确定性、线性扫描、无 ReDoS）**：
1. **`like`（英文高频误报点）**：
   - 仅在典型犹豫/填充语境计入命中：
     - 前后被停顿标点包裹：`, like,` / `— like —` / `... like`；
     - 句首或紧接犹豫词后：`^like,`、`um like`、`uh like`、`well, like`、`so, like`；
     - 典型口语填充句式：`was like` / `were like` / `be like` / `is like` 后接停顿或引号/副词/形容词（如 `"it was, like, really slow"`、`"he was like super fast"`），或 `I, like, tested`。
   - **必须放行（不计数）的正当用法**：
     - 介词/比较表达：`"like a proxy"`、`"acts like a queue"`、`"works like a buffer"`、`"looks like a timeout"`、`"feels like"`、`"something like 30ms"`；
     - 动词偏好/礼貌表达：`"I like to"`、`"I would like to"`、`"I'd like to"`、`"we like using"`；
     - 作为名词修饰比较例举：`"tools like Jenkins"`、`"projects like RayNeo"`、`"metrics like P99"`。
2. **`然后`（中文顺序连接词防误报点）**：
   - **单次顺序连接放行（不计数）**：全文只出现 1 次 `然后`，且前文（同一句或前 40 字内）出现顺序引导词（`先` / `首先` / `第一步` / `第一` / `起初`），且 `然后` 后紧跟实义动词/内容而非 `就是` / `呢` / `呃` / 标点停顿（例：`"先看 logcat 报错，然后做分桶复现"` → `0` 次命中！）。
   - **计入命中的情况**：
     - 全文出现 `>= 2` 次 `然后`：第 2 次及后续 `然后` 计为口头禅（若出现 `>= 3` 次或无顺序引导词的单次 `"然后就是"` / `"然后呢"` / `"，然后，"`，按实际填充次数计入）；
     - 紧跟停顿/水词：`"然后，呃"`、`"然后就是"`、`"然后那个"`、`"然后呢"`。
3. **`那个`（中文指示代词防误报点）**：
   - 紧接常见实义名词/技术词且前面无犹豫词的指示用法放行（如 `"那个版本"`、`"那个接口"`、`"那个项目"`、`"那个指标"`、`"那个脚本"`、`"那个问题"`、`"那个场景"`、`"那个方案"`、`"那个模型"`、`"那个报错"`）；
   - 紧接犹豫词/标点停顿/复读（如 `"呃那个"`、`"嗯那个"`、`"就是那个"`、`"那个，"`、`"那个…"`、`"那个那个"`、`"那个怎么说"`）计为口头禅。
4. **`就是`（中文定义/结论连接防误报点）**：
   - 紧跟结论词的定义用法单次放行（如 `"核心就是"`、`"本质就是"`、`"总结就是"`、`"意思就是"`、`"关键就是"`）；
   - 犹豫填充（`"就是，"`、`"就是那个"`、`"呃就是"`、`"然后就是"`、`"就是说"` 在句首/停顿后）或全文无上述定义前缀的重复使用（`>= 2` 次）计为口头禅。
5. **强犹豫词（无歧义直接计入）**：
   - 中文：`呃`、`嗯`、`其实吧`、`怎么说呢`（`嗯` 忽略明显肯定回应词如 `"嗯哼"` 外单独出现或句首/停顿出现均计入）；
   - 英文：`um`、`uh`、`you know`、`basically`、`sort of`（严格单词边界，确保 `"sum"` / `"umbrella"` / `"summary"` / `"human"` 不误命中 `um`，`"duh"` / `"uh-oh"` 可忽略或仅匹配独立词 `uh`）。

**温和改写建议（L2 实用导向）**：
- 如命中 `呃 / 嗯 / um / uh`：`停顿代替水词——吸气 0.5s 再开口，显得更笃定`；
- 如命中 `就是 / 那个 / basically / sort of`：`删掉缓冲词，直接亮判断词（"The trade-off is..." / "核心结论是..."）`；
- 如命中 `然后`（重复）：`把「然后…然后…」换成结构词：第一/其次/最后，或 First / Next / Finally`；
- 如命中 `like / you know`：`用精确技术动词或 "for example" 替代，避免像日常闲聊`。

#### 3) 实测语速计算与分档（`durationSec >= 10`）
- **门槛**：仅当 `typeof durationSec === "number" && Number.isFinite(durationSec) && durationSec >= 10 && effectiveUnits > 0` 时，`paceAvailable = true`。
  - 若 `durationSec < 10`（如 `0`、`5`、`9.9`、`NaN`、负数、`null`/`undefined`），返回 `paceAvailable: false`、`zhCpm: null`、`enWpm: null`、`paceBand: "unavailable"`、`paceFeedback: ""`，避免刚打开就提交 2 秒算出「每分钟 3000 字」的假报警。
- **混合语言归一化速度（避免中英混讲失真）**：
  - 按 `src/oralScaffold.ts` 黄金中点 `ZH_MID = 220 CPM`、`EN_MID = 120 WPM`，计算等效标准时长 `expectedSec = zhChars / (220 / 60) + enWords / (120 / 60)`；
  - `paceRatio = expectedSec / durationSec`：
    - `paceRatio > 1.15` → `paceBand: "fast"`，`paceFeedback: "语速偏快"`，`paceTip: "稍微压半拍，结论句后停 1 秒让面试官记重点。"`；
    - `0.75 <= paceRatio <= 1.15` → `paceBand: "golden"`，`paceFeedback: "黄金口述语速"`，`paceTip: "节奏很稳，方便面试官跟上你的证据链。"`；
    - `paceRatio < 0.75` → `paceBand: "slow"`，`paceFeedback: "偏慢或停顿多"`，`paceTip: "如果是边打字边思考属正常；真口述时可先用三段骨架稳住前 10 秒。"`。
- **主展示单位**：
  - 若 `zhChars >= enWords * 2`（中文主导）：`primaryPaceLabel = "${Math.round(zhCpm)} 字/分"`（如 `"218 字/分"`）；
  - 若 `enWords > 0 && zhChars === 0`（纯英文 L2）：`primaryPaceLabel = "${Math.round(enWpm)} WPM"`（如 `"118 WPM"`）；
  - 中英混说：`zhCpm` 与 `enWpm` 均计算，主文案展示如 `"等效 ${Math.round(paceRatio * 100)}% 节奏"` 或 `"${Math.round((zhChars / durationSec) * 60)} 字 + ${Math.round((enWords / durationSec) * 60)} 词/分"`。
  - **数字全部启用 `cd-tabular` / `font-variant-numeric: tabular-nums`**。

#### 4) UI 挂载点
- **`src/ui/OralScaffoldBar.tsx`**：
  - 在非 `compact`（或 `compact` 时仅在 `totalFillers > 0`）区域轻量追加口头禅提示胶囊（`data-testid="fluency-filler-pill"`）：
    - `totalFillers === 0` 且草稿非空（`effectiveUnits >= 8`）：极简绿色小标 `表达干净 · 0 口头禅`（不抢视觉）；
    - `totalFillers > 0`：柔和琥珀色胶囊 `口头禅 ${totalFillers} 处（${topTokens}）`，点击展开/显示 1 行温和建议 `role="status"`；
    - 若传入可选 `elapsedSec?: number` 且 `elapsedSec >= 10`，可显示轻量实时语速胶囊（不强行打断输入）；若未传入则不在草稿期显示假语速。
- **`EvalFeedbackCard`（`src/ui/shared.tsx`）**：
  - 在耗时/下次复习元数据行下方渲染紧凑流畅度反馈条（`data-testid="eval-fluency-strip"`）：
    - 口头禅计数：`口头禅 0 处` / `口头禅 2 处（呃、就是）`；
    - 若 `evalRound.durationSec >= 10`：展示 `primaryPaceLabel`（`cd-tabular`）+ 语速分档徽章（`黄金口述语速` / `语速偏快` / `偏慢或停顿多`）；
    - 若 `durationSec < 10` 或缺失：展示 `耗时 < 10s，未计实测语速`（或隐藏语速徽章，绝不显示 `NaN` / 假高速度）。

---

### FR-002：纯只读连练与红转绿统计器（`src/streakTracker.ts`）

#### 1) 模块边界与契约
- **纯只读聚合**：严禁修改传入的 `ProgressStore`、`items` 或任何 `history` 数组。
- **本地时区日期**：统一调用 `src/sm2.ts` 的 `formatLocalDate(date)` 与 `addDays(dateStr, delta)`，严禁 `timestamp.slice(0, 10)`。
- **畸形时间戳防御**：解析 `attempt.timestamp` 与 `progress.lastPracticedAt` 时封装 `parseLocalDateSafe(raw)`：
  - 非字符串、空串、`Invalid Date`、`Number.isNaN(dt.getTime())` 一律返回 `null` 并跳过，零抛错、零 `NaN`；
  - 对明显超前于 `today` 的未来日期时间戳：不纳入 `currentStreakDays` / `activeDaysLast14`（避免系统时钟/脏数据伪造未来打卡）。
- 建议导出类型与函数：
  ```ts
  export interface ActiveDayEntry {
    date: string; // YYYY-MM-DD (本地时区)
    count: number; // 当天有效作答次数
    active: boolean; // count > 0
    isToday: boolean;
  }

  export interface StreakStats {
    currentStreakDays: number;
    bestStreakDays: number;
    activeDaysLast14: ActiveDayEntry[]; // 固定长度 14，按日期升序（index 13 为 today）
    activeDaysCountLast14: number; // activeDaysLast14 中 active === true 的天数
    redToGreenCount: number;
    redToGreenIds: string[]; // 排序后的去重题号，方便测试断言与后续扩展
  }

  export function computeStreakStats(
    store: Pick<ProgressStore, "items"> | Record<string, QuestionProgress> | null | undefined,
    today?: string | Date
  ): StreakStats;
  ```

#### 2) 精确口径
1. **活跃日期聚合**：
   - 遍历所有 `QuestionProgress`：收集每条 `history[i].timestamp` 解析出的合法本地日期（若 `history` 为空但 `lastPracticedAt` 合法，也可记入 `lastPracticedAt` 对应的本地日期 `1` 次，避免早期汇总记录丢失）；
   - 按日期累加作答次数 `dayCounts: Map<string, number>`，过滤掉 `date > todayStr` 的未来异常日期。
2. **`currentStreakDays`（连练不断档语义）**：
   - 若 `todayStr` 有作答（`count > 0`），从 `todayStr` 往前逐日连续计数；
   - 若 `todayStr` 尚未作答，但昨天 `addDays(todayStr, -1)` 有作答，从昨天往前逐日连续计数（早上刚打开 App 不会把昨晚辛苦攒的 5 天连练误清零！）；
   - 若昨天和今天都没作答，`currentStreakDays = 0`。
3. **`bestStreakDays`**：
   - 将所有合法活跃日期（`<= todayStr`）升序去重，用 `addDays(prevDate, 1) === curDate` 线性扫描求最长连续天数（空数据返回 `0`）。
4. **`activeDaysLast14`**：
   - 生成 `[addDays(todayStr, -13), ..., todayStr]` 共 14 项，每项含 `{ date, count, active: count > 0, isToday: date === todayStr }`。
5. **`redToGreenCount`（红转绿破局数）**：
   - 对每道题 `item`：
     - 收集所有有限数值分数：`history` 中每条合法 `attempt.score`（`typeof s === "number" && Number.isFinite(s)`）；
     - 若 `history` 为空或无有效分数，不计入红转绿（避免无法证实「曾经是红题」而虚报成就）；
     - **历史最低/起始红题判定**：`minScore <= 5`（等价于曾拿过红题判定，涵盖「首答红题」与「中途跌红后再拉回」）；
     - **当前/最佳绿题判定**：结合 `item.bestScore`（若为有限数）与历史最高分 `maxHistoryScore`，当 `Math.max(validBestScore, maxHistoryScore) >= 8` 时视为已达成绿题；
     - 同时满足两者 → 计入 `redToGreenIds` 并累加 `redToGreenCount`。
   - **去重**：按 `questionId`（`Object.keys(items)`）天然唯一，每题最多计 `1` 次。

#### 3) UI 挂载点
- **`src/ui/DailySprintCard.tsx`**：
  - 在冲刺包标题行或底部轻量元数据条展示紧凑连练与破局徽章（`data-testid="daily-sprint-streak-bar"`）：
    - `连练 ${currentStreakDays} 天`（`cd-tabular`）
    - `最长 ${bestStreakDays} 天`（`cd-tabular`）
    - `红转绿 ${redToGreenCount} 题`（`cd-tabular`）
  - 保持紧凑，桌面端不显著增加冲刺卡片高度。
- **`WorkspaceApp.tsx` Analytics 视图**：
  - 在 `DailySprintAnalyticsBanner` 下方、`cd-kpi-grid` 上方（或整合进简洁卡片 `data-testid="analytics-streak-card"`）展示：
    - 3 个 `tabular-nums` 核心数字（`当前连练` / `历史最长` / `红转绿破局`）；
    - `activeDaysLast14` 14 天小圆点/方格条：每日含 `role="img"` 或 `aria-label`（如 `"2026-12-31：3 次作答"` / `"2026-12-28：无作答"`）及 `title` 悬浮详情，绝不纯靠颜色传达是否活跃；今日格带轻微轮廓环标注。

---

### FR-003：全局内存级未提交草稿保险箱（`unsavedDraftCache` in `src/state.ts`）

#### 1) 真实代码方法映射与覆盖范围
经核查当前 `src/state.ts`，共有 **4 个**批量替换 `this.sessionSlots` 的入口（无独立名为 `drawBatch` / `startRedDrill` 的方法）：
1. `startNewSession(size = this.sessionSize, silent = false)`（即抽新批次 / `drawBatch` 语义）
2. `startRedDrillSession(maxCount = 10)`（即红题攻坚 / `startRedDrill` 语义）
3. `startDailySprintSession(packOrIds?: DailySprintPack | string[])`
4. `loadQuestionsForRemediation(questionIds: string[], label = "模考短板复刷")`

以及单题加载入口：
5. `loadQuestion(q: DrillQuestion)`（`jumpToQuestionId` 也会调用它）

以上 **全部 5 个入口** 都必须接入 `unsavedDraftCache` 的「替换前暂存 + 载入时自动恢复」统一链路！

#### 2) LRU 缓存结构与淘汰策略
- 在 `DrillController`（`src/state.ts`）新增：
  ```ts
  export interface CachedUnsavedDraft {
    draft: string;
    followUpDraft: string;
    updatedAt: number;
  }
  export const MAX_UNSAVED_DRAFT_CACHE = 100;
  ```
- 内部使用 `private unsavedDraftCache = new Map<string, CachedUnsavedDraft>();`（利用 JS `Map` 插入顺序实现 O(1) **LRU**）：
  - **写入 / 更新（`cacheUnsavedDraftFromSlot(slot)`）**：
    - 判定 `hasUnsubmittedMain`: `slot.draft.trim().length > 0` 且不等于该槽位最近一轮主问已提交的 `userAnswer`（即如果主问已提交且用户没再改草稿，不算「未提交草稿」）；
    - 判定 `hasUnsubmittedFollowUp`: `slot.followUpDraft.trim().length > 0`；
    - 两者都为空时不做写入（若之前缓存有旧记录，不以空值覆盖，除非用户显式清空/重置）；
    - 写入前先 `this.unsavedDraftCache.delete(id)` 再 `set(id, entry)`（移到队尾 = 最新）；
    - 若 `this.unsavedDraftCache.size > MAX_UNSAVED_DRAFT_CACHE`，删除 `this.unsavedDraftCache.keys().next().value`（淘汰最久未使用的队首条目），确保**严格 `size <= 100`**。
  - **读取并刷新 LRU 顺序（`peekOrRestoreDraft(slot)`）**：
    - 当 `this.unsavedDraftCache.get(qid)` 命中时，先 `delete` 再 `set` 刷新 LRU 热度；
    - 若目标槽位原本 `draft` / `followUpDraft` 为空，则自动填入缓存内容，并标记 `slot.draftAutoRestored = true`；
    - 同样兼容同批替换时 `prevById` 中被直接保留的未提交草稿（标记 `draftAutoRestored = true` 或在 Notice 中说明）。
  - **清理语义（防「僵尸草稿」复活）**：
    - `resetSlotChain(questionId)`：显式清空本轮作答链时，执行 `this.unsavedDraftCache.delete(questionId)` 并设 `slot.draftAutoRestored = false`；
    - `submitSlot(questionId, isFollowUp, ...)`：
      - 主问提交（`!isFollowUp`）：清除缓存中的 `draft`（若 `followUpDraft` 也为空则整条删除）；设 `slot.draftAutoRestored = false`；
      - 追问提交（`isFollowUp`）：清除缓存中的 `followUpDraft`（若 `draft` 也为空则整条删除）；
    - 用户编辑槽位草稿 `setSlotDraft` / `setSlotFollowUpDraft`：若用户将草稿完全删空（`draft.trim() === ""` 且 `followUpDraft.trim() === ""`），同步清理 `draftAutoRestored = false` 与缓存条目（避免刚删光换卷子又复活）。
- 对外暴露轻量只读/测试辅助（无副作用）：
  - `get unsavedDraftCacheSize(): number`
  - `dismissDraftRestoredNotice(questionId: string): void`
  - 在 `SessionSlot`（`src/types.ts`）增加可选字段：`draftAutoRestored?: boolean;`

#### 3) UI 提示（克制、非打断）
- 当 `currentSlot.draftAutoRestored === true` 时，在 Studio 主作答输入框上方显示一条柔和内联提示（`data-testid="draft-restored-banner"`，`role="status"`，`aria-live="polite"`）：
  - 文案：`已自动恢复未提交草稿`
  - 右侧提供极小 `知道了` 按钮（调用 `ctrl.dismissDraftRestoredNotice(q.id)`），零弹窗、零打断。
- 在批量替换方法的 `Notice` 中顺带简洁说明（如 `（已暂存 N 题未提交草稿）` / `（已恢复 M 题未提交草稿）`）。

---

## 3. 验收与测试契约（For TP / QA）

### 3.1 Golden Journeys（核心黄金路径 `GJ-01`～`GJ-05`）
- **`GJ-01` 口头禅检测零误报 + 真水词捕获**：
  - 输入包含正当比较/连接表达的中英文草稿（`"先查 logcat 报错，然后做分桶复现。KrabAgent works like a proxy."`）→ 断言 `totalFillers === 0`；
  - 输入真实口头禅草稿（`"呃那个，就是，然后呢，然后又查了日志，It was, like, um, really slow, you know."`）→ 断言准确检出中英文填充词，且 `OralScaffoldBar` 非阻塞呈现口头禅提示胶囊（提交按钮仍可点）。
- **`GJ-02` 实测语速展示（`>= 10s` 生效，`< 10s` 抑制）**：
  - 在 `EvalFeedbackCard` 渲染 `durationSec = 45` 的 `160` 字中文作答 → 断言展示 `字/分`（含 `tabular-nums`）与对应分档徽章（`黄金口述语速` / `语速偏快` / `偏慢或停顿多`）；
  - 渲染 `durationSec = 6` 的作答 → 断言不输出虚高 `CPM` / `WPM`，也不出现 `NaN`。
- **`GJ-03` 连练与红转绿统计渲染**：
  - 构造包含近 3 天连续作答记录及 2 道 `4 → 8`、`5 → 9` 题目的 `ProgressStore`；
  - 断言 `DailySprintCard` 显示 `连练 3 天`、`红转绿 2 题`（`tabular-nums`）；
  - 切到 `Analytics` 视图，断言连练卡片渲染 14 天活跃条（每格带 `aria-label`），数字一致。
- **`GJ-04` 全局未提交草稿保险箱跨全部批量替换自动恢复**：
  - 在 `Q-001` 输入未提交草稿（例如 `"我在 Creed v45→v70 里先锁帧率基线"`），点击 `换一批新题`（`startNewSession`）；
  - 再调用/触发 `startRedDrillSession`、`startDailySprintSession`、`loadQuestionsForRemediation` 后重新切回 `Q-001`；
  - 断言草稿全文原样恢复，且 UI 出现 **`已自动恢复未提交草稿`**（`role="status"`）。
- **`GJ-05` 版本升级一致性**：
  - 断言 `package.json` 与 `manifest.json` 的 `version` 均为 `"4.1.0"`。

### 3.2 Mock 契约
1. **日期固定化**：`computeStreakStats(store, "2026-12-31")` 支持显式传入 `today`，避免跨午夜运行 CI/单测抖动。
2. **只读隔离**：单测与 E2E 仅操作内存夹具与 `preview/` 沙盒，`职业OS/` 目录保持 0 修改 / 0 新增。
3. **无新外部依赖 / 无网络依赖**：`fluencyAnalyzer.ts` 与 `streakTracker.ts` 纯同步本地计算，无需 Mock API。

### 3.3 DDT（边界与畸形输入矩阵）
| 用例 | 输入 / 条件 | 预期结果 |
| --- | --- | --- |
| `DDT-01` | 英文正当 `"like"`：`"works like a proxy"`、`"I would like to explain"`、`"tools like Jenkins"` | `totalFillers === 0`，不误报 `like` |
| `DDT-02` | 英文真口头禅：`"It was, like, um, really flaky, uh, you know, basically sort of broken"` | 检出 `like`、`um`、`uh`、`you know`、`basically`、`sort of`；单词子串 `"summary"` / `"human"` / `"umbrella"` 不误触发 `um` |
| `DDT-03` | 中文单次顺序连接：`"先定位 A9210 报错，然后复现并核对指标"` | `totalFillers === 0`，不误报 `然后` |
| `DDT-04` | 中文连用/犹豫：`"然后呢，然后就是呃那个，其实吧怎么说呢，嗯"` | 检出 `然后`、`就是`、`呃`、`那个`、`其实吧`、`怎么说呢`、`嗯` |
| `DDT-05` | 语速下界 `durationSec`：`0`、`5`、`9.9`、`-3`、`NaN`、`Infinity`、`undefined`、`null` | `paceAvailable === false`、`zhCpm === null`、`enWpm === null`、`paceBand === "unavailable"`、零 `NaN` |
| `DDT-06` | 语速三档实测（中文 `220 CPM` 基准）：`durationSec = 60`，分别输入 `300` 字 / `220` 字 / `120` 字 | 依次返回 `fast`（`语速偏快`）、`golden`（`黄金口述语速`）、`slow`（`偏慢或停顿多`） |
| `DDT-07` | 空文本 / 纯标点 / 纯数字 + `durationSec = 30` | `effectiveUnits === 0`、`totalFillers === 0`、`paceAvailable === false`、`fillerDensityPer100 === 0` |
| `DDT-08` | 跨午夜本地日期边界：本地时间 `2026-12-30T23:59:59` 与 `2026-12-31T00:00:01`（以及东八区凌晨的 UTC `Z` 字符串） | 严格按 `formatLocalDate` 归属为连续两天，`currentStreakDays === 2`、`bestStreakDays === 2` |
| `DDT-09` | 畸形/未来时间戳：`""`、`"bad-date"`、`null`、`undefined`、`2099-01-01T00:00:00.000Z` | 零抛错、零 `NaN`，异常值被忽略，不虚增 `currentStreakDays` / `activeDaysLast14` |
| `DDT-10` | `today` 无作答但 `yesterday` 与前天有作答 vs 前天有作答但 `yesterday` 断档 | 前者 `currentStreakDays === 2`（不误清零）；后者 `currentStreakDays === 0`、`bestStreakDays === 1` |
| `DDT-11` | `redToGreenCount` 边界：`[4, 8]`、`[5, 9]`、`[8, 4, 8]`、`[6, 9]`、`[3, 7]`、`[]`（无 history）、含 `NaN` 分数 | 仅 `[4, 8]`、`[5, 9]`、`[8, 4, 8]` 计入（`redToGreenCount === 3`）；`[6, 9]` / `[3, 7]` / `[]` 不计入 |
| `DDT-12` | `unsavedDraftCache` 100 条 LRU 淘汰：依次缓存 `Q-001`～`Q-100`，重新读取 `Q-001` 刷新热度，再写入 `Q-101` | 缓存 `size === 100`；最久未用的 **`Q-002`** 被淘汰；`Q-001` 与 `Q-101` 仍可恢复 |
| `DDT-13` | 显式 `resetSlotChain(qid)` 与 `submitSlot(qid, false)` | 均清理对应缓存草稿；再重进该题不再出现僵尸草稿或误标 `已自动恢复未提交草稿` |
| `DDT-14` | XSS 与超长文本安全性：`<script>alert(1)</script> <img src=x onerror=alert(1)>` + 5,000 字重复混合字符串 | 零脚本执行、纯文本转义渲染、`analyzeSpokenFluency` 耗时 `< 50ms` 无 ReDoS、`ProgressStore` 深对比零突变 |

### 3.4 视觉与可访问性验收点
1. **`tabular-nums`**：实测语速（`CPM` / `WPM`）、口头禅计数、`currentStreakDays`、`bestStreakDays`、`activeDaysCountLast14`、`redToGreenCount` 均应用 `cd-tabular` / `font-variant-numeric: tabular-nums`。
2. **非纯色表达**：
   - `activeDaysLast14` 每一天必须具备包含日期与作答次数的 `aria-label`（与 `title`），不能只用颜色深浅表达是否打卡；
   - 口头禅提示与语速徽章必须有清晰中文文本标签；
   - `已自动恢复未提交草稿` 横幅带 `role="status"` 与 `aria-live="polite"`。
3. **零危险原语**：新增/修改组件零裸 `<select>`、零 `window.alert/confirm/prompt`、零 `dangerouslySetInnerHTML`。
4. **六套主题与双视口适配**：在 `porcelain` / `sage` / `azure` × Light/Dark 6 组组合下对比度清晰；在 `1024×768` 与 `1440×900` 视口下零水平溢出（`scrollWidth <= clientWidth + 1`），`DailySprintCard` 与 `OralScaffoldBar` 保持紧凑不将核心题干挤出首屏。

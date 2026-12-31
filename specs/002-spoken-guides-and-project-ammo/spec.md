# Spec 002: 口语详答直连与项目弹药库（Spoken Guides & Project Ammo）

- **编号**：`002-spoken-guides-and-project-ammo`
- **状态**：`Draft`（待 Stage 0 Gate 2 通过后由协调者切换 `specs/CURRENT.md` 生效）
- **创建日期**：`2026-12-31`
- **负责人**：`candidate-coach`（契约）/ `plugin-developer`（实现）/ `adversarial-qa`（Gate 2）
- **前置依赖**：`001-preview-sandbox-and-harness`（Stage 0）
- **目标版本**：CareerDrill v4.0 · Stage 1

## 1. 背景与目标

### 1.1 候选人真实痛点（来自 `职业OS` 只读诊断基线）
我在 `00-个人20次作答深度诊断与急救手册.md` 中的真实记录是 **`Q-001`～`Q-012` 共 12 题 / 20 次作答：0 绿 / 2 黄（`Q-003`、`Q-004`）/ 10 红**，全 20 次均分 `3.15 / 10`（最近 12 题均分 `3.2 / 10`），主问中位耗时仅 **`24.4s`**（最短 `15.2s`），连环追问 **5/5 全红（均分 `3.6 / 10`）**。主要病灶：
1. **抢答无骨架、概念硬伤多**：例如 `Q-001` 越练越短只剩“边界值”（`0/2/2` 分），`Q-007` 把 `502/504` 说成“跟网关没关系”（`2/1` 分），`Q-009` 把协程说成“协助的进程”（`0` 分），`Q-010` 把 `copy/deepcopy` 说反（`4` 分），`Q-012` SQL 直接交白卷（`0` 分）。
2. **有真实详答与强项目弹药，却与刷题台割裂**：`职业OS` 里已经沉淀好 `_staging_20261224/C-诊断与百题详答/00..07` 与 `03-项目复盘/`、`B-项目沉淀/`，但在刷题时看不到「非剧透破题口诀」「提交后 30–60s 四段式口语详答」「红题原话雷区→P7 急救改写」以及「按赛道关联的真实项目弹药卡」。
3. **跨层级项目边界风险**：个人预研/实验项目（如 `RayNeo` AI 眼镜、`智能体平台`）若与商业已实证 S 级王牌（`Creed v45→v70`、`moss`、`KrabAgent`、`勇拳冲锋`、`驼崽派对`）混排且丢掉 `待核实` 标识，容易在面试中吹过头穿帮。

### 1.2 本次明确做什么（In Scope）
1. 只读解析器 `src/spokenGuideParser.ts`：解析百题详答模块（`01`～`07`）的模块速览表、逐题四段式（+ `07-详解` L2 英文口语版/高频词汇/5 行救命缓冲句）与 `00-个人20次作答深度诊断与急救手册.md` 的逐题诊断警告及 P7 急救改写卡。
2. 只读解析器 `src/projectAmmoParser.ts`：聚合 `03-项目复盘/*.md` 与 `_staging_20261224/B-项目沉淀/*.md`，严格区分 **S 级商业/已实证王牌** 与 **A 级个人预研/实验**，保留 `待核实` / `待补-事实缺数` / `待落地` 标识，并按当前题目赛道与关键词做确定性关联排序（**零单题硬编码映射**）。
3. 配置项新增可配置的只读路径（`spokenGuideFolder`、`projectReviewFolders`），默认值指向真实 Vault 路径，兼容缺失目录与容错解析。
4. Studio 与 Bank UI 升级：新增 `SmoothCollapse`、`SpokenGuidePanel`、`ProjectAmmoPanel`，落实 **盲答防剧透** 折叠交互、`Q-001`–`Q-012` 红题急救横幅、题后 30–60s 口语详答与关联项目弹药卡、题库表格口诀/诊断/弹药指示徽标。
5. 升级 `preview/fixture-vault.ts`（并给 `preview/mock-obsidian.ts` 补齐 `adapter.list()`），精确对齐真实 `00-高频面试刷题总表.md` 题号与 `00..07`、`B-项目沉淀` 真实 Markdown 格式，使 E2E 校验真实 Schema。

### 1.3 明确不做清单（Out of Scope）
- **100% 禁止写入、修改或删除** `职业OS/` 下任何 Markdown 或 JSON 文件。
- 不实现 Stage 2（限时开口脚手架、压力追问、口述 Diff、追问挂机时长截断）。
- 不实现 Stage 3（L2 英文专项教练页、模拟面试评分聚合升级）。
- 不实现 Stage 4（三主题 Porcelain/Sage/Azure 切换、右下角 `AiCoachOrb`、左下角重定位 `TaskQueueDock`、快捷键 `?` 弹窗）。
- 不在 `src/` 内硬编码任何绝对盘符路径或单题静态参考答案。

---

## 2. 功能与业务需求

### FR-001：只读口语详答与诊断解析器（`src/spokenGuideParser.ts`）
必须为**纯函数模块**（解析函数零 IO 依赖，便于 Node 单测与浏览器沙盒复用；目录读取 loader 封装在独立异步函数中并通过 `app.vault.adapter` 只读访问）。

1. **支持扫描的真实文件布局（`_staging_20261224/C-诊断与百题详答/`）**：
   - `00-个人20次作答深度诊断与急救手册.md`：诊断总账与 `Q-001`～`Q-012` 急救改写手册。
   - `01-详解-*.md` ～ `07-详解-*.md`：各模块逐题口语详答（识别条件：文件名匹配 `/^0[1-7]-详解-.*\.md$/` 或正文含 `### Q-\d{3}` 标题，兼容未来重命名或迁入 `09-真实面试回答指南/`）。
2. **模块速览表容错解析**（覆盖真实文件的 4 种表头变体，不假定单一列名）：
   - `01-详解`：`## 模块速览与防踩雷表` → `| 题号 | 考点主题 | 一句话口诀 | 高频痛点防线 |` → 提取 `oneLiner`（一句话口诀）与 `pitfallGuard`（高频痛点防线）。
   - `05-详解`：`## 速查索引` → `| 题号 | 职级 | 标签 | 原题干 | 一句话核心判断 |` → 提取 `oneLiner`（一句话核心判断）与 `tags`。
   - `07-详解`：`## 题库总览` → `| 题号 | 类别 / 权重 | 题干 | 主力弹药 |` → 提取 `ammoHint`（主力弹药），同时解析 `## 外企 L2 开口救命缓冲句` 下的编号列表（5 行英文缓冲句 + 中文释义）。
   - `02-详解`（`## 万能 8 维口述骨架` 非逐题表）及 `04-详解`（无速览表）：不得报错、不得误把非 `Q-xxx` 行解析为题目；逐题 `### Q-xxx` 仍正常提取。
3. **逐题详答解析契约（`SpokenGuideEntry`）**：
   - 以 `/^###\s+(Q-\d{3})\s*[·・:：\-]\s*(.+)$/` 切分单题区块（同时兼容仅 `### Q-xxx`）。
   - 提取可选元信息行：`> 标签：...` 或斜体 `*Track D · P6*`（含 `建议时长` 如 `45–60 秒`）。
   - 提取固定 4 段结构（允许粗体标签间含空格、斜杠及全半角冒号）：
     - `coreConclusion`：`- **核心结论**：...`
     - `actionHooks`：`- **实战抓手**：` 下所有嵌套列表项（保留行内加粗/代码记号供安全渲染）
     - `followUpDefenses`：`- **高频追问与接招**：` 下所有追问与接招条目（兼容多行 `追问 1` + 子项 `接招防线` 及单行 `→` 箭头格式）
     - `pitfallBoundary`：`- **避坑 / 诚实边界**：` 或 `- **避坑与诚实边界**：`（兼容单段文本与嵌套列表）
   - 提取 `07-详解` 英文扩展字段（可选）：
     - `l2English`：`- **L2 英文口语版**（...）：` 后紧随的 `> ` 引用块全文
     - `l2Keywords`：`  - **高频词汇**：` 后以顿号/逗号分隔的反引号词条数组
   - `oneLiner` 兜底策略：若模块速览表缺该题 `oneLiner`，使用空字符串，**绝不从 `coreConclusion` 或 `actionHooks` 在盲答阶段自动剧透完整答案**（UI 可在盲答区只展示安全脱敏的 `oneLiner` / `pitfallGuard` / 建议时长）。
4. **个人诊断手册解析契约（`DiagnosticRescueEntry`）**：
   - 从 `00-个人20次作答深度诊断与急救手册.md` 解析两张表，按 `Q-\d{3}` 合并：
     - 表二（`## 二、...流水总账`）：`status`（`red`/`yellow`/`green`）、`attemptsCount`、`scoreTrail`、`statsSummary`（最佳/最近/均分）、`mainDuration`、`easeFactor`、`lossReason`（一句话失分主因）。
     - 表四（`## 四、...对照表`）：`originalQuoteIssue`（你的代表性原话与致命问题，拆分 `<br>`）、`p7Rewrite`（P7 急救改写话术，剥离首尾装饰引号，保留原文内容）。
   - 同时提取顶层诊断快照摘要（可选，如 `0 绿 / 2 黄 / 10 红`、均分 `3.15 / 10`、中位耗时 `24.4s`）与高危 `rubric-overrides.json` 提醒（仅展示提示文本，不修改规则）。
   - **概念硬伤标记**：若 `lossReason` 或 `originalQuoteIssue` 命中关键词（如 `说反`、`硬伤`、`交白卷`、`放弃`、`空白`、`同义反复`、`口误`、`跟网关没关系`），标记 `severity: "critical"` 以便 UI 突出提醒。
5. **100% 容错与安全底线**：
   - 目录不存在、文件缺失、权限失败、空文件、坏表格（缺列/未闭合管道符）、非法 YAML、重复题号：一律**不抛未捕获异常**，记录结构化 `warnings: string[]` 并返回可用子集（重复题号以先出现或后者确定性合并规则记录 warning）。
   - Markdown 内容渲染一律走 React 文本节点/受控安全解析，**严禁 `dangerouslySetInnerHTML`** 拼接未转义原文（防 XSS / 破环 DOM）。

### FR-002：只读项目弹药解析与关联排序器（`src/projectAmmoParser.ts`）
必须为**纯函数模块**（解析与排序逻辑零 IO 依赖）。

1. **多目录只读扫描**：
   - 按 `settings.projectReviewFolders` 顺序扫描所有目录中的 `.md` 文件。
   - **过滤非项目卡文档**：仅纳入满足以下任一条件的文件——文件名以 `项目复盘-` 开头，或 YAML frontmatter 含有效 `tier: S|A|B`。自动忽略 `00-项目沉淀总账.md`、`总账与回答指南合入建议.md` 等索引/建议文档（但可在 `warnings` / `ignoredFiles` 计数中透明记录）。
   - `tier: B`（明确过滤的行政/非求职资产）默认不进入弹药库推荐列表。
2. **Frontmatter 健壮解析**：
   - 必须**剥离行尾 YAML 注释**（例如真实文件 `RayNeo` 中存在 `tier: A  # 暂建议 A 级...`，`智能体平台` 中存在 `tier: A  # 建议维持 A 级...`）。
   - 解析 `title`、`date`、`updated`、`tier`（`"S" | "A" | "B"`）、`status`、`tracks`（字符串数组）、`tags`（字符串数组）、`l1_source`。
   - **S 级 vs A 级显式分级**：
     - `tier === "S"` → `tierCategory: "commercial-verified"`，展示标签 `S 级 · 商业/已实证`。
     - `tier === "A"` → `tierCategory: "personal-experiment"`，展示标签 `A 级 · 个人预研/实验`（当正文/路径含 `B-项目沉淀` 或 `预研`/`实验`/`开源审计` 时细分副标签 `个人预研` 或 `实验平台`）。
3. **正文结构化提取（`ProjectAmmoCard`）**：
   - `oneLinePitch`：提取 `> **一句话定位**：...`
   - `statusStatement`：提取 `> **状态声明**：...` 或 `> **状态与归属铁律声明**：` / `> **状态与项目性质铁律声明（严禁夸大！）**：`
   - `highlights`：从 `## 3. 已实现基线与实证口径表` 提取前 3–4 条精炼维度/指标摘要（如 Creed `64 字节`、`A9210`/`A8110` 14 项验收；`moss` `37/38`、`security_rate = 100.0%`；`RayNeo` `736` 个开源文件盘点）。
   - `honestBoundaries`：从 `## 5. ...诚实边界...` 或 `5.1 诚实边界` 提取 1–3 条防夸大要点。
   - `englishHook`：若正文含 `英文口述钩子`（如 `Creed` 第 6 节）则提取引用块英文短句。
   - **`待核实` 与开放项标记保留（反幻觉铁律）**：
     - 扫描正文与 frontmatter，检测 `待核实`、`待补-事实缺数`、`待落地`、`含待落地设计方案`、`待验收` 与 `📌` 标记，提取 `unverifiedFlags: string[]`（最多保留 5 条精简原句或关键词标签）并置 `hasUnverified: boolean`。
     - 在 `ProjectAmmoPanel` 中对 `hasUnverified === true` 强制显示琥珀色 `待核实` 徽标与可展开明细，**绝不隐匿或洗白为已实证指标**。
4. **按题动态关联排序（`rankProjectAmmoForQuestion`）——严禁单题硬编码**：
   - 输入：`(question: DrillQuestion, guide: SpokenGuideEntry | null, cards: ProjectAmmoCard[], limit = 3)`。
   - 打分因子（确定性可复现，透明返回 `matchReasons: string[]`）：
     1. **Track 匹配**：`question.track`（如 `Track B`、`Track D`、`Track C`）命中卡片 `tracks`（忽略括号说明与大小写）→ 加高权重。
     2. **关键词 / 实体命中**：从 `question.question`、`question.anchor`、`guide.actionHooks`、`guide.ammoHint` 提取关键英文/技术词与项目简称（如 `Creed`、`libUE4`、`moss`、`KrabAgent`、`RayNeo`、`勇拳`、`BB`、`驼崽`、`Jenkins`、`MCP`、`SQL`、`Eval`、`memory`、`logcat`）匹配卡片 `title`、`tags`、`oneLinePitch`、`highlights` → 每命中一项加分并记录原因。
     3. **层级优先权**：同等相关性下 **S 级优先于 A 级**（确保商业/已实证项目排在前面，A 级预研/实验作为补充而非喧宾夺主）。
     4. **零相关性兜底**：若当前基础题未命中任何特定项目（得分 = 0），返回空推荐数组 + `未强关联特定项目，可从右侧浏览全部弹药卡` 引导，**禁止硬塞无关项目或硬编码 `if (id === "Q-053") return Creed`**。

### FR-003：插件设置与只读路径配置（`src/types.ts` + `src/settings.ts`）
在 `CareerDrillSettings` 与 `DEFAULT_SETTINGS` 中新增：
- `spokenGuideFolder: string`
  - 默认值：`"02-Areas/04-工作领域/01-工作参考/职业OS/_staging_20261224/C-诊断与百题详答"`
- `projectReviewFolders: string[]`
  - 默认值：
    ```ts
    [
      "02-Areas/04-工作领域/01-工作参考/职业OS/03-项目复盘",
      "02-Areas/04-工作领域/01-工作参考/职业OS/_staging_20261224/B-项目沉淀"
    ]
    ```
- 在 `CareerDrillSettingTab` 中新增「口语详答与项目弹药库（只读）」分组：
  - 支持编辑 `spokenGuideFolder`（单行文本 + 重置默认按钮）。
  - 支持编辑 `projectReviewFolders`（多行 textarea，每行一个目录，保存时去空行与归一化斜杠 + 重置默认按钮）。
  - 新增「重新加载只读资料」按钮，刷新解析缓存并给出 `Notice` 反馈（显示加载成功的详答数、诊断卡数、S/A 项目卡数及 warning 数）。
  - 明确说明：“以上目录 100% 只读访问，插件绝不向其中写入任何文件。”

### FR-004：Studio 与 Bank UI 集成
1. **`SmoothCollapse` 组件（`src/ui/SmoothCollapse.tsx`）**：
   - 使用 CSS Grid `grid-template-rows: 0fr -> 1fr` + `opacity` 过渡，`280ms`、`cubic-bezier(0.22, 1, 0.36, 1)`，严格遵守 `@media (prefers-reduced-motion: reduce)`。
   - 配套触发器必须包含 `aria-expanded` 与 `aria-controls`，且折叠态下子元素对读屏与键盘焦点合理隔离（`aria-hidden` + `inert` 或内层 `overflow: hidden; visibility: hidden`）。
2. **Studio 盲答前 —— `Q-001`–`Q-012` 红题急救横幅（非剧透）**：
   - 当当前题目存在 `DiagnosticRescueEntry` 且 `status === "red"`（或 `severity === "critical"`）时，在题目卡片内显示轻量紧迫感横幅：
     - 展示等宽数字徽标：`红题急救 · 历史 {attemptsCount} 次 · 均分 {avg}` + 主问耗时提示（如 `上次 {mainDuration}`）+ 一句话避雷提示（不直接泄露 P7 改写答案全文！）。
     - 若为 `critical` 概念硬伤题，使用 `destructive` 语义色并带文字标签（如 `概念硬伤高危`）。
   - 若题目在 `rubric-overrides.json` 命中豁免规则且处于 `Q-001`–`Q-012`（如真实 `Q-006` 漏 DNS/TCP/TLS），在已校准规则提示旁附加轻量警告：`真面试仍可能扣分，建议仍覆盖该要点`。
3. **Studio 盲答前 —— 可折叠「破题口诀与防踩雷」（默认折叠，严禁剧透）**：
   - 位于题目卡片操作栏，点击切换 `SmoothCollapse`。
   - **未提交作答前**，展开区域仅允许展示：
     - `oneLiner`（一句话口诀）
     - `pitfallGuard`（高频痛点防线）
     - 建议时长（如 `45–60 秒`，`tabular-nums`）
     - （仅 `Q-086`–`Q-100`）可展开「外企 L2 开口救命缓冲句（5 行）」
   - **严禁**在未提交前默认展开或在此区域混入 `coreConclusion`、`actionHooks`、`p7Rewrite` 或完整 `l2English` 范文（避免假绿）。
   - 仍保留手动「急救展开完整详答」二次确认折叠按钮（普通内联切换，**严禁 `confirm()`**），供候选人彻底卡壳时主动看稿并标记“本轮非盲答”。
4. **Studio 提交/评分后 —— 「30–60s 口语标准详答」（`src/ui/SpokenGuidePanel.tsx`）**：
   - 当前槽位 `evalRounds.length > 0`（或用户手动触发「急救展开」）时自动展示在评分反馈区域旁/下方（使用 `SmoothCollapse` 平滑展开，默认展开一次）：
     - 分段渲染：**核心结论** → **实战抓手** → **高频追问与接招** → **避坑 / 诚实边界**。
     - 若存在 `l2English`：渲染独立 `L2 英文口语版` 引用卡 + `高频词汇` pill 列表 + 复制按钮（使用 `navigator.clipboard`，失败时优雅 `Notice` 提示，不用 `alert()`）。
     - 若存在 `DiagnosticRescueEntry.p7Rewrite`：渲染「我的原话雷区 vs P7 急救改写话术」对照子卡。
     - **缺失优雅空态**：若某题号（如自定义题）无对应详答文件，显示清晰空态「未找到该题号对应的口语详答，可在设置中检查只读详答目录」，不白屏、不编造答案。
5. **Studio 关联 —— 「个人项目弹药卡」（`src/ui/ProjectAmmoPanel.tsx`）**：
   - 自动展示当前题目 `rankProjectAmmoForQuestion()` 命中的 Top 3 关联弹药卡（若提交前折叠保护或仅展示标题+S/A徽标+`待核实`徽标，提交后允许展开完整指标与诚实边界；提供「浏览全部弹药库」筛选切换，含 `全部 / Track B / Track D / Track C / 仅 S 级 / 仅 A 级` 自定义 pill，**严禁原生 `<select>`**）。
   - 视觉边界铁律：
     - **S 级卡**：`S 级 · 商业/已实证`（主色或绿色语义徽标）。
     - **A 级卡**：`A 级 · 个人预研/实验`（中性/蓝色边框+明确副标题说明“非商业交付项目，防混淆”）。
     - **`待核实` 黄标**：任何 `hasUnverified === true` 的卡片必须显式展示琥珀色 `待核实` Badge（带数量，如 `待核实 2`），展开可查看具体待核项清单。
   - 若卡片含 `englishHook`，在 `Q-086`–`Q-100` 或展开态下展示 L2 英文口述钩子。
6. **Bank（题库总览）增强**：
   - 表格新增轻量标识列/行内徽标（不撑爆 `1024×768` 水平滚动）：
     - 存在详答时展示 `详答` 微型徽标；
     - 存在诊断红题/硬伤标记时展示 `急救`（`destructive`）徽标；
     - 筛选区增加快捷 pill：`有急救`、`有 L2`。
   - 保留现有 `CustomSelect`、`Search` 与点击跳转 Studio 行为，全部数值列保持 `cd-mono tabular-nums`。
7. **视觉与交互红线**：
   - 全程使用 `lucide-react` 图标，**禁用 Emoji 充当操作按钮图标**。
   - 严禁裸露 `<select>`、`alert()`、`confirm()`、`prompt()`。
   - 所有数字、分数、耗时、次数、计数统一使用 `tabular-nums`。
   - 兼容 Light / Dark 双模（仅复用 CSS Token 变量，不写死亮色/暗色十六进制色值）。

### FR-005：升级 `preview/fixture-vault.ts`（对齐真实 Schema）
1. 将夹具题库更新为对齐真实 `00-高频面试刷题总表.md` 的题号与题干（至少包含 `Q-001`～`Q-012` 真实映射、`Q-046`、`Q-053`、`Q-054`、`Q-055`、`Q-061`、`Q-070`、`Q-072`、`Q-073`、`Q-086`、`Q-087`、`Q-090`），并让默认进度快照真实反映痛点（如 `Q-001`、`Q-002`、`Q-006`、`Q-007`、`Q-009`、`Q-010`、`Q-012` 为红题，`Q-003`、`Q-004` 为黄题，另含 `Q-053`、`Q-070`、`Q-087` 演示绿/黄/已掌握态或保持可筛选覆盖）。
   - *注*：为保留 Stage 0 E2E 中对三色（green/yellow/red）及 20 条作答记录的断言，夹具保留 ≥20 条历史作答与三色覆盖，同时确保 `Q-001`～`Q-012` 的题干与红黄病灶完全对齐真实 `00-高频面试刷题总表.md` 与诊断手册！
2. 在 `FixtureVault` 中写入真实路径与真实格式的只读 Markdown 夹具：
   - `_staging_20261224/C-诊断与百题详答/00-个人20次作答深度诊断与急救手册.md`（真实表格格式，含 `Q-001`、`Q-002`、`Q-006`、`Q-007`、`Q-009`、`Q-010`、`Q-012` 等记录与 P7 改写）。
   - `_staging_20261224/C-诊断与百题详答/01-详解-测试基础与一面快答(Q001-Q015).md`（真实 `## 模块速览与防踩雷表` + `### Q-001`、`Q-006`、`Q-007`、`Q-009`、`Q-010`、`Q-012` 四段式）。
   - `_staging_20261224/C-诊断与百题详答/05-详解-TrackD-AI大模型与Agent评测工程(Q061-Q075).md`（真实 `## 速查索引` + `### Q-070`、`Q-073`）。
   - `_staging_20261224/C-诊断与百题详答/07-详解-广佛外企Behavioral与L2英文快答(Q086-Q100).md`（真实 `## 外企 L2 开口救命缓冲句` + `## 题库总览` + `### Q-086`、`Q-087` 含 `L2 英文口语版` + `高频词汇`）。
   - `03-项目复盘/00-项目沉淀总账.md`（验证索引文件被正确忽略不入卡片库）。
   - `03-项目复盘/项目复盘-Creed单机化修复.md`（`tier: S`，`64 字节`，`A9210/A8110` 14 项验收，含 `英文口述钩子`）。
   - `03-项目复盘/项目复盘-企业数据Agent(moss).md`（`tier: S`，`37/38`、`security_rate = 100.0%`，`confirm_id` TTL `600s`、`owner` `403`）。
   - `_staging_20261224/B-项目沉淀/项目复盘-RayNeo(AI眼镜).md`（`tier: A  # 暂建议 A 级...`，`736` 个开源文件，显式保留 `queqiao-rayneo` `待核实` 标记）。
   - `_staging_20261224/B-项目沉淀/项目复盘-智能体平台(控制平面与架构演进).md`（`tier: A  # 建议维持 A 级...`，个人单用户工程实验）。
   - 所有夹具数字严格限定为已核实事实；未核实细项一律标注 `待核实`。
3. 给 `preview/mock-obsidian.ts` 的 `FileSystemAdapter` 补齐 `async list(dir: string): Promise<{ files: string[]; folders: string[] }>` 方法（与 Obsidian `DataAdapter.list` 契约一致，目录不存在时抛出异常，由解析 loader 容错捕获）。

---

## 3. 验收与测试契约（For TP / QA）

> 本区块是 `adversarial-qa`（Gate 2）、单元测试与 Playwright E2E 验收的唯一真源契约。

### 3.1 Golden Journeys（端到端关键旅程）
1. **GJ-01 · 盲答防剧透 → 红题急救 → 提交后看四段式详答（`Q-001` / `Q-007`）**
   - 进入 Studio 加载 `Q-007`（真实题干：`HTTP 常见状态码：401 vs 403、409、429、502 vs 504？`）。
   - **提交前断言**：可见红题急救横幅（含 `概念硬伤高危` / 历史分数 / 耗时提示）；「破题口诀与防踩雷」默认处于折叠态（`aria-expanded="false"`），DOM 中不向盲答视图暴露 `coreConclusion` 与 `p7Rewrite` 剧透文本。
   - 点击展开「破题口诀与防踩雷」→ 断言 `aria-expanded="true"`，仅可见 `一句话口诀` 与 `高频痛点防线`。
   - 输入作答并触发 Mock `normal` 评分 → 评分返回后「30–60s 口语标准详答」平滑展开，可见四段内容（核心结论 / 实战抓手 / 高频追问与接招 / 避坑与诚实边界）以及「我的原话雷区 vs P7 急救改写」对照卡。
2. **GJ-02 · 外企 L2 英文题与救命缓冲句（`Q-087`）**
   - 加载 `Q-087`（`Walk me through your proudest technical project`）。
   - 提交前可展开 5 行「外企 L2 开口救命缓冲句」，且不默认剧透 `L2 英文口语版` 全文。
   - 提交评分后可见 `L2 英文口语版` 英文短句引用块与 `高频词汇` pill（含 `64-byte patch` 等词条）+ 关联项目弹药卡首位命中 `Creed`（`S 级 · 商业/已实证`）。
3. **GJ-03 · 项目弹药库 S/A 边界隔离与 `待核实` 黄标**
   - 加载 Track B 题目（如 `Q-053` 或切换弹药面板「浏览全部」筛选 `Track B`）。
   - 断言：`00-项目沉淀总账.md` **未**混入弹药卡片列表。
   - 断言：`Creed` 排在 `RayNeo` 之前（S 级优先）；`Creed` 显示 `S 级 · 商业/已实证`；`RayNeo` 显示 `A 级 · 个人预研/实验` 且显式带有琥珀色 `待核实` 徽标，展开可见 `queqiao-rayneo` 待核实提示。
   - 断言：Track D 题目（`Q-070` / `Q-073`）命中 `moss`（`37/38`）与 `KrabAgent`（若夹具包含），`智能体平台` 显式标 `A 级 · 个人预研/实验`。
4. **GJ-04 · 题库总览联动与缺失详答优雅空态**
   - 切换至 `题库总览`（`bank`），断言有详答/急救的题目展示对应徽标，点击 `有 L2` 筛选仅保留英文题，点击 `有急救` 筛选仅保留诊断红题/硬伤题。
   - 加载无详答对应文件的自定义题目（如选中练习或不存在的 `Q-999`），断言 Studio 不报错、不白屏，显示清晰空态文案，无编造参考答案。

### 3.2 Mock & Stub 契约
- **纯单元测试**：直接对 `parseSpokenGuideModule()`、`parseDiagnosticManual()`、`parseProjectAmmoFile()`、`rankProjectAmmoForQuestion()` 注入内存字符串与模拟 `DrillQuestion`，**零磁盘 IO、零真实 Vault 访问**。
- **Vault Loader 契约**：通过 `app.vault.adapter`（`exists` / `list` / `read`）读取；在 E2E 中仅使用 `FixtureVault` 内存适配器，验证 `window.__CAREER_DRILL_PREVIEW__` 无任何写回 `spokenGuideFolder` 或 `projectReviewFolders` 的操作（**前后快照完全一致**）。
- **网络与 CLI 隔离**：保持 `0` 条非 `127.0.0.1` 请求；禁调 `agy.exe`。

### 3.3 DDT 数据驱动测试矩阵（Edge & Malformed Inputs）

| 用例 ID | 输入场景 | 期望输出 / 断言 |
| --- | --- | --- |
| `DDT-01` | `01-详解` 含 `## 模块速览与防踩雷表` + `### Q-001 · ...` 四段式 | 正确抽出 `oneLiner`、`pitfallGuard`、`coreConclusion`、`actionHooks`、`followUpDefenses`、`pitfallBoundary`；`warnings.length === 0` |
| `DDT-02` | `02-详解` 含非逐题 `## 万能 8 维口述骨架` | 忽略 8 维表不误报；后续 `### Q-016` 等仍正常解析 |
| `DDT-03` | `04-详解` 无任何速览表 | `oneLiner` 为 `""`；`### Q-046` 等四段式正常解析 |
| `DDT-04` | `05-详解` 含 `## 速查索引`（5 列）+ 斜体 `*Track D · P6*` | 抽出 `oneLiner`（第 5 列）、标签/职级与四段式正文 |
| `DDT-05` | `07-详解` 含 5 行 L2 救命缓冲句 + `## 题库总览` + `> ` 英文引用块 + `高频词汇` | 抽出 5 条 `l2BufferLines`、`ammoHint`、`l2English` 与 `l2Keywords[]` |
| `DDT-06` | `00-诊断手册` 含 `<br>` 换行、`🔴 red`、硬伤原话 | 正确拆解 `lossReason`、`originalQuoteIssue`、`p7Rewrite` 并准确标 `severity: "critical"` |
| `DDT-07` | YAML `tier: A  # 暂建议 A 级（个人开源调研...）` | 正确剥离行尾注释解析为 `tier: "A"`，归入 `personal-experiment` |
| `DDT-08` | 含 `待核实` / `待补-事实缺数` / `📌` 的项目卡 | `hasUnverified === true` 且 `unverifiedFlags.length >= 1` |
| `DDT-09` | `00-项目沉淀总账.md`、`总账与回答指南合入建议.md`、`tier: B` 文件 | 均被排除出项目弹药推荐列表，不抛错 |
| `DDT-10` | 缺失目录 / `adapter.list` 抛错 / 空 `.md` / 缺列坏表格 / 未闭合 YAML | 返回空或部分可用结果 + `warnings.length >= 1`，**零未捕获异常** |
| `DDT-11` | `rankProjectAmmoForQuestion` 对无关基础题（如纯术语且零命中） | 返回空匹配数组（不硬塞无关 S 级卡） |
| `DDT-12` | Markdown 内含 `<script>alert(1)</script>` 或 `<img onerror=...>` | 纯文本安全渲染，DOM 中无 `<script>` / `onerror` 执行，`pageerror === 0` |
| `DDT-13` | `Vault` 只读不变性检验 | 加载/展开/切换/筛选全流程结束后，`FixtureVault` 中详答与项目复盘文件字节与初始完全一致 |

### 3.4 视觉、交互与可访问性验收点
- **动效与防闪烁**：所有 `SmoothCollapse` 折叠/展开具有 `aria-expanded` 属性，动画曲线 `cubic-bezier(0.22, 1, 0.36, 1)`，时长 `280ms`，且 `@media (prefers-reduced-motion: reduce)` 下关闭过渡。
- **禁令检查**：新增与改动组件中 **`<select` 数量为 0**、`alert(` / `confirm(` / `prompt(` 为 0、`dangerouslySetInnerHTML` 为 0、操作按钮 Emoji 图标为 0。
- **排版与双模**：所有数字指标、分数、耗时、徽标计数应用 `tabular-nums`；在 **`1440×900` 与 `1024×768`**、**Light 与 Dark** 四组合视口下，Studio 与 Bank **无水平溢出滚动条**（`scrollWidth <= clientWidth`）。
- **零控制台错误**：E2E 全流程 `0 console.error`、`0 pageerror`。

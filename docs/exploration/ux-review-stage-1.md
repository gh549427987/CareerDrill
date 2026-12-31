# Candidate UX Walkthrough · Stage 1（`002-spoken-guides-and-project-ammo`）

- **评审视角**：7 年 Senior SDET 候选人（广佛外企 · Track B XR/AI 眼镜/智能硬件 + Track D AI Agent 评测与安全 · L2 实用口语）
- **评审日期**：2026-12-31
- **走查对象**：
  - `src/ui/SpokenGuidePanel.tsx`
  - `src/ui/ProjectAmmoPanel.tsx`
  - `src/projectAmmoParser.ts`
  - `src/ui/WorkspaceApp.tsx`（挂载与盲答状态联动处）
  - 只读对照：`职业OS/03-项目复盘/00-项目沉淀总账.md`、`03-项目复盘/*.md`、`_staging_20261224/B-项目沉淀/*.md`、`01-详解-测试基础与一面快答(Q001-Q015).md`
- **结论**：**`CANDIDATE VERDICT: FIX_REQUESTED`**

> **总体评价**：骨架很对味——红题急救横幅、原话雷区 vs P7 急救改写、四段式 30–60s 口语详答、无弹窗内联急救展开都很戳 `Q-001`～`Q-012` 0 绿 10 红的痛点。但用真实 Vault 跑下来发现 **2 个高危语义/盲答缺陷**（把商业项目全打标成「个人预研/实验」、`"本轮非盲答"` 没真落库）和 **`运营数据中台` 禁用警报丢失**，修完再进 Stage 2 会稳很多。

---

## 1. 盲答防剧透纪律（Pre-answer Blind Discipline）

| 检查项 | 现状与证据 | 候选人体验结论 |
|---|---|---|
| 默认折叠 + 切题重置 | `BlindHintCollapse`（`SpokenGuidePanel.tsx:96-108`）与 `PostAnswerGuidePanel`（`:242-246`）均在 `useEffect([questionId])` 中强制收起并重置 `manualRevealed` | **PASS** — 连续刷题不会把上一题展开态带进来误剧透 |
| 手动急救展开摩擦度 | 无浏览器原生 `confirm()` 弹窗；采用两步内联确认条（`急救展开完整详答` → `再想一想` / `确认展开（非盲答）`） | **PASS** — 手滑不会误看答案，真卡壳 2 次点击即可救命 |
| **口诀本身是否剧透** | `01-详解-测试基础与一面快答(Q001-Q015).md` 速览表中的 `oneLiner` 对概念记忆题其实接近答案骨架（例：`Q-007` 直接写出 `"401 没验身、403 没资格、409 撞冲突、429 被限流、502/504 在网关"`；`Q-001` 直接报齐 6 类方法；`Q-012` 直接写出 `"WHERE 滤行 HAVING 滤组，LEFT JOIN 空值找孤儿，失效记'算转前左'"`）。但 UI 提示文案写的是 `"盲答防剧透提示 · 不含标准答案全文"`（`:168`） | **文案需调整** — 建议改为 `"轻量口诀提示（含关键骨架，看过建议重刷纯盲答）"`，别给候选人「看了还算纯盲答」的错觉 |
| **「本轮非盲答」未真持久化** | 点击 `确认展开（非盲答）`（`:295-300`）只改组件局部 state `manualRevealed`，渲染一个琥珀色徽标；未回传给 `WorkspaceApp` / `ctrl`，切题再切回即重置，作答记录不会真实标记非盲答 | **FIX_REQUESTED (P1)** — 既然文案承诺 `"本轮将标记为「非盲答」"`，至少应回传 `onManualReveal(questionId)` 并在本轮提交时带上 `usedGuideReveal: true` |
| 上方旁路零摩擦剧透 | `WorkspaceApp.tsx:739-759` 中 `打开详答笔记` 与 `查看得分锚点` 紧挨在 `BlindHintCollapse` 上方，一键直出、无任何盲答提醒 | **Stage 2 顺手优化** — 对红题可折叠进统一「作答前提示」条，或给 `查看得分锚点` 加轻量提示 |
| 题前 `ProjectAmmoPanel` 漏词 | 未提交时默认折叠（`defaultOpen={isPostSubmit && idx === 0}`），好评；但折叠态仍直接展示 `matchReasons`（如 `实战抓手命中 ...`），且题前可点开卡片正文和 `浏览全部弹药库` | **轻微** — 项目名本身有助于思考举哪颗弹药，但 `实战抓手命中` 建议仅在 `isPostSubmit` 后展示具体命中词 |

---

## 2. 题后闭环体验（Post-answer Flow：红题转绿）

| 环节 | 体验评价 |
|---|---|
| `RedRescueBanner`（`SpokenGuidePanel.tsx:42-93`） | 清晰展示 `概念硬伤高危` / `红题急救`、历史次数、主问时长、失分原因，以及豁免规则警示（`"真面试仍可能扣分"`）——精准治我抢答 24s、盲目跳题的老毛病 |
| 原话雷区 vs P7 急救改写 | 左右双栏红绿对照 + 复制按钮，**Stage 1 最能直接救命的模块**，对 `Q-001`～`Q-012` 纠偏价值极高 |
| 四段式 30–60s 口语详答 | `核心结论` → `实战抓手` → `高频追问与接招` → `避坑 / 诚实边界` → `L2 英文口语版`（含复制按钮与高频词汇 chip），完全贴合 7 年测开开口节奏 |
| 关联项目弹药卡 | 提交后默认只展开 Top 1 命中卡，不刷屏；保留 `待核实 N` 琥珀色折叠箱、诚实边界、英文口述钩子，防吹过头意识很强 |

---

## 3. 核心核查：真实 Vault 解析输出（`S: 3`, `A: 13`）vs `00-项目沉淀总账.md`

真实只读扫描范围：`03-项目复盘/`（14 张复盘卡）+ `_staging_20261224/B-项目沉淀/`（2 张复盘卡），共 **16 张**，与当前输出 **`S: 3, A: 13`** 完全吻合。

### 3.1 致命错位：代码把 `tier !== "S"` 全部硬编码打标为「个人预研/实验」

- `src/projectAmmoParser.ts:430-433`：
  - 缺 `tier:` 一律兜底成 `"A"`
  - `tierBadgeLabel` 硬编码为 `tier === "S" ? "S 级 · 商业/已实证" : "A 级 · 个人预研/实验"`
- `src/ui/ProjectAmmoPanel.tsx:81-86`：
  - 只要 `!isS`，无条件渲染红/醒目免责声明：**`"个人预研 / 实验项目（非商业交付项目，防混淆）"`**（完全忽略了 parser 已算出的 `subCategory`）

**直接后果**：7 年真实商业/公司交付项目，有 **10 张**在 UI 上被自己误标成「个人预研 / 实验（非商业交付）」，面试前看一眼极容易自我怀疑或口径混乱！

### 3.2 逐卡核对明细表（16 张全量）

| # | 文件名 | `00-项目沉淀总账.md` 归级 | 文件 Frontmatter (`tier` / `tracks` / `status`) | 解析器输出 | 差距与风险 |
|---|---|---|---|---|---|
| 1 | `项目复盘-KrabAgent.md` | **S1** | `tier: S` / `Track D, Track C` / `含待落地设计方案` | S · 商业/已实证 | 对齐 ✅ |
| 2 | `项目复盘-企业数据Agent(moss).md` | **S2** | `tier: S` / `Track D, Track C` / `已实证基线` | S · 商业/已实证 | 对齐 ✅ |
| 3 | `项目复盘-Creed单机化修复.md` | **S3** | `tier: S` / `Track B, Track A` / `已实证基线` | S · 商业/已实证 | 对齐 ✅ |
| 4 | `项目复盘-驼崽派对全流程QA.md` | **S4**（自研商业） | **缺 `tier:`、缺 `tracks:`** | A · **个人预研/实验** | **❌ 严重误降级 + 赛道过滤失明 + 性质误标** |
| 5 | `项目复盘-勇拳冲锋性能与线下赛保障.md` | **S4**（发行商业，总账列 S4） | `tier: A` / `Track B, Track A` / `已实证基线` | A · **个人预研/实验** | **❌ 商业发行项目被标成「非商业交付」；且与总账 S4 级别不一致（待确认以哪边为准）** |
| 6 | `项目复盘-测试工程化与CI-CD.md` | **S5** | **缺 `tier:`、缺 `tracks:`** | A · **个人预研/实验** | **❌ 严重误降级 + 赛道过滤失明 + 性质误标** |
| 7 | `项目复盘-影核大数据平台.md` | **S6** | **缺 `tier:`、缺 `tracks:`** | A · **个人预研/实验** | **❌ 严重误降级 + 赛道过滤失明 + 性质误标** |
| 8 | `项目复盘-运营数据中台.md` | **S6**（但 12-20 质疑归属） | **缺 `tier:`、缺 `tracks:`** / `status: 📌 待确认（用户自述「我觉得我没有做过运营数据中台」）` | A · **个人预研/实验**（仅折叠态 `待核实` 角标） | **🚨 高危误用风险**：正文明确写「**未澄清前：不引用本卡的任何内容上场**」，但 `extractQuoteField`（`:474-478`）没匹配该句式，卡片上完全丢了禁用警示！ |
| 9 | `项目复盘-Creed移植PICO一体机.md` | **S3 延续**（2022 商业移植） | **缺 `tier:`、缺 `tracks:`** | A · **个人预研/实验** | ❌ 性质误标 + Track B 过滤失明 |
| 10 | `项目复盘-VR游戏发行与合规QA.md` | **A（商业发行）** | **缺 `tier:`、缺 `tracks:`** | A · **个人预研/实验** | ❌ 性质误标 + 赛道过滤失明 |
| 11 | `项目复盘-影核平台质量保障.md` | **A（商业历史底座）** | **缺 `tier:`、缺 `tracks:`** | A · **个人预研/实验** | ❌ 性质误标 + 赛道过滤失明 |
| 12 | `项目复盘-自动化测试框架与Jenkins.md` | **A（并入 S5）** | **缺 `tier:`、缺 `tracks:`** | A · **个人预研/实验** | ❌ 性质误标 + 赛道过滤失明 |
| 13 | `项目复盘-Charge环境切换工具.md` | **A（公司工具）** | **缺 `tier:`、缺 `tracks:`** | A · **个人预研/实验** | ❌ 性质误标 + 赛道过滤失明 |
| 14 | `项目复盘-unittest批量执行器.md` | **A（公司早期演进）** | **缺 `tier:`、缺 `tracks:`** | A · **个人预研/实验** | ❌ 性质误标 + 赛道过滤失明 |
| 15 | `项目复盘-RayNeo(AI眼镜).md`（`B-项目沉淀`） | **S7**（总账标 `📌 待盘点，暂定 S/A 待审`） | `tier: A` / `Track B, Track C` / `含待落地设计方案` | A · 个人预研/实验 | 对齐 ✅（`B-项目沉淀` 明确建议 MVE 补齐前维持 A，与商业严格区分） |
| 16 | `项目复盘-智能体平台(控制平面与架构演进).md`（`B-项目沉淀`） | **A（个人实验）** | `tier: A` / `Track D, Track C` / `已实证基线` | A · 个人预研/实验 | 对齐 ✅ |

**统计汇总**：
- 真正被降级错标为「个人预研/实验」的 **总账 S 级商业项**：**3 张缺失 `tier:`（`驼崽派对`、`测试工程化与CI-CD`、`影核大数据平台`）+ 1 张需对齐（`勇拳冲锋` 文件写 `tier: A`、总账列 `S4`）+ 1 张归属待确认高危（`运营数据中台`）**。
- 真正应保留「个人预研 / 实验项目（非商业交付）」免责条的其实**只有 2 张**：`RayNeo(AI眼镜)` 和 `智能体平台(控制平面与架构演进)`（都在 `_staging_20261224/B-项目沉淀/`）！
- **缺失 `tracks:` Frontmatter 的文件高达 10 / 16**：导致在 `浏览全部弹药库` 点 `Track B` / `Track D` / `Track C` 筛选，或做题目相关性排序（`+6` 赛道分）时，这 10 个历史商业项目完全吃不到赛道加成。

> 说明：本评审严格遵守只读边界，**未修改 Obsidian Vault 任何文件**。建议后续由候选人本人决定是否给 `03-项目复盘/` 补齐 `tier:` / `tracks:` Frontmatter；同时在 **CareerDrill 插件侧** 也必须修掉硬编码分类假设（见第 4 节）。

---

## 4. 修复清单（区分：现在修 vs 顺带进 Stage 2）

### 必须现在修（Stage 1 `FIX_REQUESTED` 阻塞项）
1. **拆分「级别 `tier`（S/A）」与「项目性质 `isPersonalExperiment`」**（`src/projectAmmoParser.ts` + `src/ui/ProjectAmmoPanel.tsx`）：
   - 仅当卡片明确属于个人预研/实验（如来自 `B-项目沉淀/`、或 `tags` 含 `开源审计`/`个人实验`、或正文显式声明 `非商业交付`）时，才显示 `"个人预研 / 实验项目（非商业交付项目，防混淆）"` 与 `"A 级 · 个人预研/实验"`。
   - 对缺乏 `tier:` Frontmatter 的 `03-项目复盘/` 存量文件，显示 **`"未标注分级（存量商业/历史卡）"`**（或 `"A 级 · 存量/待分级"`）并给出轻量提示「缺 `tier`/`tracks` 元数据」，**严禁谎称为「个人预研/非商业」**。
   - 对显式 `tier: A` 但非个人预研的卡片（如 `勇拳冲锋`），显示 **`"A 级 · 专题支撑/商业"`**，不套用个人预研红字。
2. **保护 `📌 待确认` 禁用卡**（`src/projectAmmoParser.ts` + `src/ui/ProjectAmmoPanel.tsx`）：
   - 识别 `frontmatter.status` 含 `待确认` 或正文含 `不引用本卡` 的卡片（如 `运营数据中台`），强制在卡片顶部（即使折叠态）显示高醒目警示条（或降低推荐权重 / 不默认自动展开），避免面试误引。
3. **落真「非盲答」标记**（`src/ui/SpokenGuidePanel.tsx` + `src/ui/WorkspaceApp.tsx`）：
   - 将 `PostAnswerGuidePanel` 的 `manualRevealed` 状态上抬或通过 `onManualReveal(questionId)` 通知父级，切题再切回不丢失「本轮已看稿」状态，保证文案诚实。

### 顺带优化（可放 Stage 2 / 轻量打磨）
4. **防剧透文案更诚实**：`BlindHintCollapse` 内 `"盲答防剧透提示 · 不含标准答案全文"` 改为 `"轻量口诀提示（含核心骨架，看过建议重刷纯盲答）"`；`WorkspaceApp` 题前 `查看得分锚点` 可同步加轻量提醒；`ProjectAmmoPanel` 折叠态的 `实战抓手命中` 仅在 `isPostSubmit` 后展示。
5. **体验小细节**：
   - `ProjectAmmoPanel` 的 `englishHook` 补一个「复制」按钮（与 `PostAnswerGuidePanel` 的 L2 英文版一致）。
   - `SpokenGuidePanel.tsx:218` 与 `:481` 的 `copyTextSafely(..., " L2 缓冲句")` / `" L2 英文口语版"` 去掉开头多余空格，保持 Toast 整洁。
   - `03-项目复盘/` 10 张存量卡的 `tier:` / `tracks:` 缺失问题，可在项目弹药库头部加一个不占空间的只读汇总提示（例如 `未标赛道 10`），提醒候选人空闲时自行在 Vault 补齐（不强改、不编造）。

---

---

## 5. Verdict

**`CANDIDATE VERDICT: FIX_REQUESTED`**（初轮记录，已被下方 Fix Round 1 签收覆盖）

理由：UI 交互与口语急救结构已达标，但真实 Vault 走查暴露了 **商业项目被错误打标为「个人预研/非商业交付」**（影响 10+ 张真实履历卡）、**`运营数据中台` 禁用警示丢失**、以及 **「本轮非盲答」状态未持久化** 三个直接影响候选人真面试口径与盲练可信度的问题。修完上述 3 项必改项即可直接放行进入 Stage 2！

---

## Fix Round 1 Sign-Off（2026-12-31 复核签收）

已对照最新源码（`src/projectAmmoParser.ts`、`src/ui/ProjectAmmoPanel.tsx`、`src/ui/SpokenGuidePanel.tsx`、`src/state.ts`、`src/types.ts`、`src/ui/WorkspaceApp.tsx`）逐项核验 3 项阻塞问题：

1. **`tier` 与 `originKind` 解耦**：✅ PASS
   - `parseLedgerFallback` 只读解析 `00-项目沉淀总账.md` 为存量卡补齐 `tier`/`tracks` 兜底（零硬编码、零写 Vault）。
   - `detectOriginKind` 与 `tierBadgeLabel` 准确区分 `S 级 · 商业主力/王牌` / `A 级 · 商业实战/支撑` / `A 级 · 个人预研/实验`。
   - `ProjectAmmoPanel.tsx:114-118` 仅对 `isPersonal` 显示 `"个人预研 / 实验项目（非商业交付项目，防混淆）"`，商业 A 级不再背锅；真实 Vault 输出为 `8 S commercial` + `6 A commercial` + `2 A personal-experiment`，16 张全有非空 pitch。
2. **`doNotCite` 禁用卡保护（`项目复盘-运营数据中台.md`）**：✅ PASS
   - `detectDoNotCite` 同时识别 `status` 含 `待确认` 与正文含 `不引用本卡` / `未澄清前`。
   - `rankProjectAmmoForQuestion`（`:831`）已排除 `doNotCite` 卡片，避免误推上场。
   - 全部弹药库中折叠态即展示醒目红色 `role="alert"` 警告条（`待确认 · 严禁面试引用` + 原因）与红徽标。
3. **`nonBlindRevealed` 持久化与文案打磨**：✅ PASS
   - 状态已上抬至 `SessionSlot.nonBlindRevealed` → 评分任务 `task.nonBlind` → `DrillAttempt.nonBlind`（`state.ts:210-215, 844, 974, 1016`），切题往返不再丢失。
   - `BlindHintCollapse` 副标题已改为诚实的 `"轻量口诀提示（含核心骨架，看过建议重刷纯盲答）"`。
   - `copyTextSafely` Toast 文案已去除多余前导空格（`L2 缓冲句`、`L2 英文口语版`）。

> 顺带提示（不阻塞 Stage 1）：`englishHook` 复制按钮、题前 `实战抓手命中` chip 隐藏、以及上方 `查看得分锚点` 防误点提醒可留在 Stage 2 随限时脚手架一并打磨。

**最终签收结论：`CANDIDATE VERDICT: PASS`（准予进入 Stage 2）**

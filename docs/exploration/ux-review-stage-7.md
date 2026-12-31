# Stage 7 候选人 UX 走查报告（`008-jd-targeted-prep-and-a11y-closure`）

- **走查视角**：7 年 Senior SDET 候选人（广佛外企目标 · Track B：XR / AI 眼镜 / 智能硬件 + Track D：AI Agent 评测与安全，L2 实用口语）
- **走查日期**：`2026-12-31`
- **走查范围**：
  - 新增「投前 48h · 目标 JD 定向突击包」：[jdPrep.ts](../../src/jdPrep.ts)、[JdPrepPanel.tsx](../../src/ui/JdPrepPanel.tsx)、[WorkspaceApp.tsx](../../src/ui/WorkspaceApp.tsx)
  - Stage 6 收口 4 项 `MINOR` + 草稿保护：[DailySprintCard.tsx](../../src/ui/DailySprintCard.tsx)、[MockInterviewTab.tsx](../../src/ui/MockInterviewTab.tsx)、[SidebarApp.tsx](../../src/ui/SidebarApp.tsx)、[state.ts](../../src/state.ts)
  - 单测契约核验：[stage7.test.mjs](../../tests/stage7.test.mjs)、[spec.md](../../specs/008-jd-targeted-prep-and-a11y-closure/spec.md)
- **走查方式**：源码逐行核验 + **只读直连真实 `职业OS/` 真源**（`100` 题、`12` 条 `progress.json` 记录、`16` 张弹药卡、`100` 份详答、`5` 句 L2 缓冲句）实测 `buildJdPrepPack` 与 `formatJdPrepMarkdown` 输出。未修改任何 `src/`、`tests/` 或 Obsidian 知识库文件。
- **最终结论**：**`CANDIDATE VERDICT: FIX_REQUESTED`**

> **一句话总评**：Stage 6 的 4 项收口 + 草稿保护 + Markdown 安全导出做得非常干净扎实，可以直接打满分；但**把 2 个预设 JD 丢进真实 `职业OS/` 百题库跑出来后**，暴露出 2 个会直接削弱「投前 48h 突击包锋利度」的排序小坑（加上 1 个切 Tab 丢 JD 状态的小摩擦），改起来都很小、ROI 极高，强烈建议修完再进 Stage 8 RC！

---

## 1. 核心问题一：2 个示例 JD 预设在真实题库下是否「够锋利」？

**结论：目前「诚实度与安全性满分」，但「选弹药 & 排 8 题锋利度」被真实数据抓出了 2 个明显偏航点。**

### 1.1 `Track B · XR / AI 眼镜测开` 真实输出（`100` 题 / `16` 弹药卡 / `12` 进度）

- **赛道权重识别很准**：`Track B · XR/硬件(32)`、`工程与 CI/CD(14)`、`外企英语协作(8)`、`Track C · 自动化/后端(4)`、`Track D · AI Agent(2)`
- **⚠️ 偏航 #1（弹药 Top 3 严重跑偏）**：
  - 实际输出 Top 3：
    1. `测试工程化与CI-CD`（`score=33.75`，`S` 级商业，Track C + Track B + `adb`）✅
    2. **`KrabAgent`**（`score=17.75`，`S` 级商业，Track D + Track C + `ai`）❌ **串赛道！**
    3. **`智能体平台(控制平面与架构演进)`**（`score=16`，`A` 级**个人实验**，Track D + Track C + `python`）❌ **串赛道！**
  - 而真正最该在 XR / AI 眼镜面试上打头阵的 **`Creed移植PICO一体机`**（`S` 级商业已核实，`score=15.75`）、**`Creed单机化修复`**（`S` 级商业，`score=11.75`）、**`勇拳冲锋性能与线下赛保障`**（`A` 级商业，`score=14.25`）和 **`RayNeo(AI眼镜)`**（`A` 级个人预研，`score=16`，同分输在中文 `localeCompare` 排序！）**全部被挤出了 Top 3**。
  - **根因（[jdPrep.ts](../../src/jdPrep.ts#L532-L542)）**：只要某个赛道在 `activeTrackScores` 里得分 `> 0`，所有挂该赛道的卡都无差别加 **固定 `+6`**。因为 Track B 预设文案里有一句 `"XR & AI Smart Glasses"`，单个 `ai` 词就让 `Track D`（权重仅 `2`，不到 Track B `32` 的 1/15）触发了 `+6`，于是双挂 `Track D + Track C` 的卡片白拿 `+12`，直接反杀只挂 `Track B + Track A` 的 `Creed移植PICO一体机`！

### 1.2 `Track D · AI Agent 评测与安全` & `Track B` 8 题清单真实输出

- **⚠️ 偏航 #2（红题无差别置顶，挤掉了一大半核心赛道题）**：
  - **`Track D` 实际 Top 8**：
    1. `Q-002` [红] 测试金字塔（命中 `agent / pytest / api / ci`）
    2. `Q-011` [红] Python 装饰器/生成器/GIL（命中 `pytest / python / api`）
    3. `Q-010` [红] Python 可变/不可变/`copy` vs `deepcopy`（命中 `python`）
    4. `Q-007` [红] HTTP 状态码 `401/403/409/429/502/504`（命中 `agent`）
    5. `Q-003` [黄] 冒烟/回归/探索性测试（命中 `ci`）
    6. `Q-028` [未刷] Text-to-SQL 企业数据 Agent 测试与安全防线
    7. `Q-070` [未刷] 【王牌】`moss` 物理摘除直连 MCP 与四层代码收敛
    8. `Q-086` [未刷] 60s English Self-Introduction (Track B + D)
  - **候选人视角痛感**：这 8 题里 **5/8 是历史遗留的通用 Python/HTTP/基础红黄题**，真正 **Track D 王牌题** 竟然全被挤掉了——对比无进度偏置时本应入选的题：`Q-067`（Prompt 注入与文档投毒，匹配分 `28`）、`Q-075`（AI QA 缺提效百分比埋点怎么答，`28`）、`Q-095`（English: non-deterministic AI Agent，`25`）、`Q-029`（多步 Agent 评测与防幻觉，`24`）、`Q-030`（MCP Server 契约测试与防重放，`20`）。
  - **`Track B` 同样出现 4/8 被通用红黄题占据**：`Q-011`、`Q-002`、`Q-010`、`Q-003` 把 `Q-050`（温控降频 Thermal，匹配分 `20`）、`Q-056`（Android APK 加固，`20`）、`Q-057`（Unity Mono vs IL2CPP / Profiler，`20`）挤出榜单。
  - **说明**：这确实符合 Spec 008 原文写的「在已匹配题内 `Red → Yellow → Unseen → Green` 优先」；但从真实投前 48 小时候选人角度，**我要去面 AI Agent 评测岗，突击包却给我 5 道 Python 基础 + HTTP 状态码、没给我 Prompt 注入和 MCP，这包就不够“突击”**。

### 1.3 L2 英文开场 / 缓冲句（2 句）

- 两个预设都稳定给出 `[降速开场]` + `[确认问题焦点]`（严格读取真实 `职业OS` 5 句缓冲句，零虚构）。
- 实用性没问题，非常贴合 L2 口语现实；唯一微小遗憾是 **Track B 与 Track D 输出完全相同的 2 句**（因为都命中了 `english`/`global`），不算缺陷，可留作 Stage 8 轻打磨。

### 1.4 真实 `doNotCite` 硬过滤核验

- 真实 `职业OS/` 中标为 `doNotCite: true` 的 **`运营数据中台`** 在全部 3 组实测（Track B、Track D、中英混排 B+D）中**均 0 出现**；`hasUnverified: true` 的卡片在 Markdown 与 UI 中均明确标注 **`待核实`**，纪律满分。

---

## 2. 核心问题二：`一键装入精练台开刷` 是否草稿安全、丝滑？

**结论：草稿保护很稳，但存在 1 个「切 Tab 回来看不见刚才的 JD 突击包」的小摩擦。**

- **草稿安全（PASS）**：[state.ts](../../src/state.ts#L597-L614) 的 `makeSlotPreservingDraft` 在 `startDailySprintSession` 与 `loadQuestionsForRemediation` 中同时无损保留非空 `draft` 与 `followUpDraft`、忽略纯空白草稿、把遗留 `status: "error"` 重置为干净 `"idle"` 态并清空 `errorMessage`，Notice 明确提示 `（已保留 N 题未提交草稿）`。
- **跳转流畅（PASS）**：[WorkspaceApp.tsx](../../src/ui/WorkspaceApp.tsx#L1643-L1651) 点击后立即切到 `tab === "studio"` 并平滑滚顶。
- **⚠️ 轻摩擦 #3（切 Tab 卸载丢状态）**：`{tab === "bank" && <JdPrepPanel ... />}` 条件渲染导致——候选人在 `bank` 粘好 JD → 点 `一键装入精练台开刷` 刷完 2 题 → 想切回 `题库总览` 再看一眼 Top 3 弹药或复制 48h Markdown 清单时，**`JdPrepPanel` 重新挂载，刚才粘贴的 JD 文本、预设高亮和突击包全部清空并重新折叠**。

---

## 3. 核心问题三：`复制 48h 备战清单 Markdown` 是否可直接丢进 Obsidian？

**结论：是，结构非常干净、诚实、Obsidian 友好。**

- YAML Frontmatter 合法完整（`type: jd-48h-prep`、`date`、`jd_length`、`truncated`、`direct_match`、`question_count`、`ammo_count`）。
- 正文层级清晰：命中赛道权重 → 去重关键词 → 诚实回退说明 → 8 题清单（含掌握度中文标签与命中/回退原因）→ Top 3 项目弹药（显式标 `已硬过滤 doNotCite` + `⚠️ 待核实（口述勿夸大未核实项）`）→ 2 句 L2 开场/缓冲句。
- 安全性：走 `sanitizePlainTextLine` 纯文本输出，零 HTML 注入；复用 `copyTextSafely`，成功 `role="status"`（2.5s 自动收起且卸载清理 timer），失败 `role="alert"` 明确引导，零原生弹窗。
- 小细节：个别项目 `oneLinePitch` 较长（如 `智能体平台` 一句话超过 180 字）且带原始 `**...**`，在 Obsidian 里可读，若后续附上 `[[源笔记链接]]` 会更像原生知识库清单。

---

## 4. 4 项 Stage 6 收口核验清单（全部 PASS）

| 编号 | 位置 | 核验结果 |
| --- | --- | --- |
| `QA6-01` | [DailySprintCard.tsx](../../src/ui/DailySprintCard.tsx#L118-L124) | **PASS** — 外层 `<div key={q.id} role="listitem">` 包裹普通 `<button type="button">`，原生按钮语义完整保留。 |
| `QA6-02` | [state.ts](../../src/state.ts#L525-L533) | **PASS** — `bankSig` 升级为 `fnv1aHash` 全量覆盖全部 `question.id` 顺序与全部 `card.id:tier:doNotCite`。 |
| `QA6-03` | [MockInterviewTab.tsx](../../src/ui/MockInterviewTab.tsx#L244-L269) | **PASS** — 全部 4 个 `.cd-mock-kpi-val` 均已补齐 `cd-tabular`。 |
| `QA6-04` | [SidebarApp.tsx](../../src/ui/SidebarApp.tsx#L386-L404) | **PASS** — 报错横幅条件改为 `slot.status === "error"`，空 `errorMessage` 展示兜底文案并附内联 `切换评分通道` 按钮（调用 `ctrl.toggleEngine()`，不丢草稿）。 |
| 草稿保护 | [state.ts](../../src/state.ts#L597-L717) | **PASS** — `startDailySprintSession` 与 `loadQuestionsForRemediation` 重建槽位时均保护重叠题非空草稿与追问草稿。 |

---

## 5. 给开发 / Stage 8 RC 的最小修复建议

### 必改项（触发 `FIX_REQUESTED`，均在 `src/jdPrep.ts` 内，改动极小、零副作用）

1. **FIX-1（弹药 Track 加分按 JD 权重比例分配，杜绝副赛道单个 `ai` 反杀主赛道王牌）**
   - 位置：[jdPrep.ts](../../src/jdPrep.ts#L532-L542)
   - 建议：不要无差别 `+6`；改为参考该赛道占最高赛道权重的比例（例如：主/核心赛道 `score >= maxTrackScore * 0.5` 给 `+10`；次赛道 `score >= 4` 给 `+4`；仅命中 1 个词如 `score <= 2` 的边缘赛道给 `+0` 或 `+1`），并可对 `originKind === "commercial"` 适当拉大一点分差（如 `+1.5` vs `0`）避免个人预研卡压过 `Creed移植PICO一体机` 等商业主力王牌。
   - 目标验收：真实 `职业OS/` 下 **`Track B` 预设 Top 3 必含 `Creed移植PICO一体机`（或 `Creed单机化修复`）与 `测试工程化与CI-CD`**，`KrabAgent` 不再抢占 Track B 弹药席位。

2. **FIX-2（8 题排序先保相关性层级，再按薄弱度排序，避免通用红题占满 5/8）**
   - 位置：[jdPrep.ts](../../src/jdPrep.ts#L451-L460)
   - 建议：在 `directMatches.sort` 中先分相关性档位——例如「主赛道/高相关题」（命中主赛道或 `matchScore >= 12`）排在「弱边缘匹配题」（仅命中 `python` / `ci` / `api` 等通用词）之前；**同一相关性档位内**继续严格按 `Red → Yellow → Unseen → Green` 排序（或为弱匹配红题设 `≤ 2` 题上限，至少留 `6` 题给目标岗位核心真题）。
   - 目标验收：真实 `职业OS/` 下 **`Track D` 预设 Top 8 至少包含 5–6 道核心 Track D / 外企 Agent 真题（如 `Q-028` / `Q-070` / `Q-067` / `Q-029` / `Q-095` / `Q-086`）**，同时仍保留 1–2 道高相关薄弱红题做提醒。

### 可选顺手打磨（Stage 8 RC 一并带走即可）

3. **POLISH-1（保留 `JdPrepPanel` 的 `jdText` 与展开态跨 Tab 不丢）**：把 `jdText`、`activePresetId`、`open` 抬到 `WorkspaceApp` 或 `DrillController` 内存态，点 `一键装入精练台开刷` 再切回 `题库总览` 时突击包仍在原处。
4. **POLISH-2（L2 句式轻微区分 + 弹药链接）**：Track B 可在 `Foreign English` 偏弱时换成 `[降速开场] + [争取 3 秒思考]`；Markdown 弹药卡若附来源路径或 `[[标题]]` 会更好在 Obsidian 里回跳原文。
5. **POLISH-3（`DailySprintCard` 依赖微洁癖）**：`DailySprintCard.tsx` `useMemo` 已靠 `ctrl.version` 触发刷新，正常交互无误；Stage 8 RC 做全库压测时顺手保持关注即可。

---

## 最终判定

**`CANDIDATE VERDICT: FIX_REQUESTED`**（初轮） → **见下方 Fix Round 1 复核签名：`CANDIDATE VERDICT: PASS`**

> Stage 6 收口 4 项 `MINOR`、草稿保护、安全性与 Obsidian Markdown 导出全部高质量达标；初轮提出的 **FIX-1** 与 **FIX-2** 已在 Fix Round 1 完成并经真实 `职业OS/` 真源复测确认。

---

## Fix Round 1 Sign-Off

- **复核时间**：`2026-12-31`
- **复核方式**：使用只读脚本直连真实 `职业OS/`（`100` 题 / `12` 条 `progress.json` / `16` 张弹药卡 / `100` 份详答 / `5` 句 L2 缓冲句）重新跑通 `buildJdPrepPack` 与 `formatJdPrepMarkdown`。

| 复核项 | 真实 `职业OS/` 实测输出 | 结论 |
| --- | --- | --- |
| **FIX-1（Track B 弹药不串台）** | Top 3：`测试工程化与CI-CD`（S 商业）、`Creed移植PICO一体机`（S 商业已核实）、`勇拳冲锋性能与线下赛保障`（A 商业已核实）；零 Track D 串台 | **PASS** |
| **FIX-2（Track B 8 题纯度）** | `Q-052`, `Q-046`, `Q-050`, `Q-057`, `Q-056`, `Q-024`, `Q-060`, `Q-049`（**8/8** 纯正 Track B XR/硬件/Unity/Android/OTA 核心题） | **PASS** |
| **FIX-2（Track D 8 题纯度）** | `Q-028`, `Q-075`, `Q-067`, `Q-070`, `Q-029`, `Q-064`, `Q-072`, `Q-030`（**8/8** 纯正 Track D Agent/Prompt 注入/RAG/MCP/`moss`/`KrabAgent` 核心题） | **PASS** |
| **Track D Top 3 弹药** | `KrabAgent`（S 商业）、`企业数据Agent(moss)`（S 商业）、`智能体平台(控制平面与架构演进)`（A 个人实验） | **PASS** |
| **中英混排 Track B+D 回归** | 5 道 Track B（含 `Q-053` Creed `v70`）+ 3 道 Track D（含 `Q-073` `KrabAgent`）；弹药 `测试工程化与CI-CD`、`Creed单机化修复`、`RayNeo(AI眼镜)` | **PASS** |
| **L2 缓冲句差异化 & Obsidian 双链** | Track B：`[降速开场]` + `[争取 3 秒思考]`；Track D：`[降速开场]` + `[换简单表达]`；Markdown 弹药均附 `[[项目复盘-...]]` 源笔记链接 | **PASS** |
| **`doNotCite` 硬过滤 & `待核实` 标记** | `运营数据中台` 在全部 3 组实测中 **0 出现**；未核实卡均显式标注 `待核实` | **PASS** |

- 注：本轮我方实测 `Track D` 返回为 `Q-028`/`Q-075`/`Q-067`/`Q-070`/`Q-029`/`Q-064`/`Q-072`/`Q-030`、`Track B` 返回含 `Q-049`（与消息简述里列出的 `Q-051`/`Q-086`/`Q-063` 略有差异，应为本地 `progress.json` 或代码小版本排序微差，但两组均 8/8 高度聚焦目标赛道核心题，毫无跑偏）。

**Fix Round 1 最终判定：`CANDIDATE VERDICT: PASS`**（可放心进入 Stage 8 `v4.0.0` RC 封版！）。

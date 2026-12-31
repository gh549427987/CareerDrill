# Spec 008: 投前 48h · 目标 JD 定向突击包与 Stage 6 A11y / 健壮性收口

- **编号**：`008-jd-targeted-prep-and-a11y-closure`
- **状态**：`Active`
- **创建日期**：`2026-12-31`
- **负责人**：`candidate-coach`（契约）/ `plugin-developer`（实现）/ `adversarial-qa`（Gate 2）
- **前置依赖**：`001`～`007`（复用 `src/dailySprint.ts`、`src/projectAmmoParser.ts`、`src/englishL2Coach.ts`、`src/state.ts`、`src/ui/DailySprintCard.tsx`、`src/ui/MockInterviewTab.tsx`、`src/ui/SidebarApp.tsx`、`src/ui/WorkspaceApp.tsx`）
- **目标版本**：CareerDrill v4.0 · Stage 7（临场靶向突击与质量收口）

---

## 1. 背景与目标

### 1.1 真实候选人痛点（为什么做 Stage 7）
Stage 6 已经跑通了「日常 15 分钟冲刺包」和「模考短板回流」。从准备广佛外企面试（Track B：XR / AI 眼镜 / 智能硬件 + Track D：AI Agent 评测与安全，L2 实用口语）的真实候选人视角，临战还差两件事：
1. **收口 4 个小毛刺 + 草稿防丢**：Stage 6 Gate 2 发现的 4 项 `MINOR`（冲刺胶囊按钮被 `role="listitem"` 覆盖语义、`bankSig` 未覆盖中间题替换与 `doNotCite` 翻转、模考 KPI 数字缺 `cd-tabular`、侧栏报错空 `errorMessage` 静默隐藏且缺少一键切引擎按钮），外加候选人走查指出的真实痛点——从冲刺包或模考短板点进 Studio 时，如果刚才写了半截未提交草稿，会直接被清空。
2. **投前 48 小时靶向热身缺抓手**：平时刷 4 题微冲刺能保持手感，但一旦收到某家外企的真实 JD，临场 48 小时最想做的不是漫无目的翻 100 题，而是把 JD 粘进去，**0 LLM 调用、秒级、确定性**地拉出一套「8 道最匹配真题 + 3 张非 `doNotCite` 主推项目卡 + 2 句 L2 开场/缓冲句」，一键装入精练台或复制成 48h 备战清单 Markdown。

### 1.2 本次明确做什么（In Scope）
1. **关闭 Stage 6 全部 4 项 `MINOR` + 未提交草稿保护**：
   - `QA6-01`（`src/ui/DailySprintCard.tsx`）：将冲刺胶囊 `<button>` 包进 `<div role="listitem">` 中（或改容器为 `role="group"`），保留原生 `button` ARIA 语义。
   - `QA6-02`（`src/state.ts`）：`pinnedDailySprint` 的 `bankSig` 升级为**全量 FNV-1a 哈希**，覆盖全部 `question.id` 顺序与全部 `ammoCard.id` + `doNotCite` 标志（不再仅依赖长度与首尾 ID）。
   - `QA6-03`（`src/ui/MockInterviewTab.tsx`）：给报告详情全部 4 个 `.cd-mock-kpi-val` 补上 `cd-tabular`。
   - `QA6-04`（`src/ui/SidebarApp.tsx`）：当 `slot.status === "error"` 但 `errorMessage` 为空时展示兜底报错文案，并在报错横幅内提供内联快捷按钮 **`切换评分通道`**（调用 `ctrl.toggleEngine()`）。
   - **未提交草稿保护**（`src/state.ts`）：`startDailySprintSession` 与 `loadQuestionsForRemediation` 在重建 `sessionSlots` 时，若目标题已存在于当前 `sessionSlots` 且含非空 `draft` 或 `followUpDraft`，必须无损保留对应草稿内容。
2. **「投前 48h · 目标 JD 定向突击包」（`src/jdPrep.ts` + `src/ui/JdPrepPanel.tsx`）**：
   - 作为可折叠卡片面板挂载在 **`题库总览`（`bank`）** Tab 顶部（保持 `WorkspaceApp.tsx` 改动极小）。
   - 支持粘贴任意中/英/混排 JD，并提供 **2 个一键示例预设**：
     - `Track B · XR / AI 眼镜测开`
     - `Track D · AI Agent 评测与安全`
   - 纯确定性本地匹配器（**零 LLM 调用**）：计算赛道权重（`Track B` / `Track D` / `Track C` / `Foreign English` / `Engineering`）及去重命中技术关键词（短拉丁词如 `go` / `ai` / `vr` / `xr` / `ci` 严格走词边界匹配）。
   - 输出：**8 题定向突击包**（优先匹配题，按 `Red → Yellow → Unseen → Green` 排序）+ **Top 3 非 `doNotCite` 项目弹药卡** + **2 句匹配 L2 英语开场/缓冲句**。
   - 双动作闭环：**`一键装入精练台开刷 (N 题)`**（草稿安全）+ **`复制 48h 备战清单 Markdown`**（复用 `copyTextSafely`，内联 `role="status"` / `role="alert"` 反馈，零原生弹窗）。

### 1.3 明确不做清单（Out of Scope）
- **100% 禁止修改、创建或删除** Obsidian 知识库 `职业OS/` 下任何文件。
- **严禁虚构任何项目指标或公司经历**：示例 JD 预设仅描述通用岗位能力要求；弹药卡严格只读取只读真源解析结果（`Creed v45→v70`、`moss 37/38 eval`、`KrabAgent`、`勇拳冲锋`、`驼崽派对`、`RayNeo`、`智能体平台`、`CI/CD Jenkins` 等，未核实项保持 `待核实`）。
- 不调用 LLM / `agy.exe` 进行 JD 匹配（完全离线确定性）。
- 不引入新第三方依赖；严禁裸 `<select>`、`alert()`/`confirm()`/`prompt()`、`dangerouslySetInnerHTML`。
- 不改动已封版历史 Spec、SM-2 算法、`determineMockVerdict` 或 `main` 分支。

---

## 2. 功能与业务需求

### FR-001：关闭 Stage 6 全部 4 项 `MINOR`
1. **`QA6-01`（`src/ui/DailySprintCard.tsx`）**：
   - `<div className="cd-sprint-pills" role="list" aria-label="今日冲刺题目">` 内部每项改为 `<div role="listitem" key={q.id}><button type="button" className={...}>...</button></div>`（或等价 `role="group"` 结构）。
   - 断言：`<button>` 元素上**不再出现** `role="listitem"`，其可访问角色严格为 `button`。
2. **`QA6-02`（`src/state.ts`）**：
   - 新增/复用确定性 32 位 FNV-1a 哈希函数（可复用 `src/dailySprint.ts` 导出的通用 `fnv1aHash` 或保持纯函数实现）。
   - `bankSig` 必须对**全部** `questions` 的 `id` 序列、以及**全部** `projectAmmoBundle.cards` 的 `id + ":" + (doNotCite ? "1" : "0")`（加上 `tier`）计算完整签名，格式如 `${qs.length}:${cards.length}:${hash}`。
   - 只要中间任意一题的 ID 被替换、顺序变化，或任意一张弹药卡的 `doNotCite` / `tier` 状态翻转，下次调用 `getDailySprintPack()` 必须立即失效缓存并重新组卷。
3. **`QA6-03`（`src/ui/MockInterviewTab.tsx`）**：
   - 报告详情区 `.cd-mock-report-kpis` 下的全部 4 个 `.cd-mock-kpi-val`（总均分、过关判定、出分/总题、高危短板数）均须具备 `cd-tabular` 类（对应 `font-variant-numeric: tabular-nums`）。
4. **`QA6-04`（`src/ui/SidebarApp.tsx`）**：
   - 错误横幅渲染条件改为 `slot.status === "error"`（移除 `&& slot.errorMessage`）。
   - 报错正文为 `slot.errorMessage?.trim() || "批改遇到未知错误，请重试或切换评分通道"`。
   - 横幅内新增一枚内联快捷按钮 **`切换评分通道`**（`aria-label` 写明将切换至的目标通道，如 `切换评分通道为 API` / `切换评分通道为 AGY CLI`），点击调用 `ctrl.toggleEngine()`，不丢失用户草稿。

### FR-002：未提交草稿保护（`src/state.ts`）
1. 在 `DrillController` 内提取私有辅助函数（如 `makeSlotPreservingDraft(question, prevById)`）：
   - 当 `startDailySprintSession` 或 `loadQuestionsForRemediation` 重建 `this.sessionSlots` 前，建立旧槽位索引 `prevById = new Map(this.sessionSlots.map((s) => [s.question.id, s]))`。
   - 对新队列中的每一道 `q`，以 `makeSlot(q)` 为基底；若 `prevById.get(q.id)` 存在：
     - 若 `prev.draft.trim().length > 0`，保留 `slot.draft = prev.draft`；
     - 若 `prev.followUpDraft.trim().length > 0`，保留 `slot.followUpDraft = prev.followUpDraft`；
     - 不带入旧的 `status: "error"`（新开冲刺/复刷保持干净 `"idle"` 态）。
   - 当至少有 1 题保留了非空草稿时，在 `Notice` 文案末尾追加 `（已保留 N 题未提交草稿）`。

### FR-003：纯确定性 JD 匹配引擎（`src/jdPrep.ts`）
1. **核心常量与预设**：
   - `JD_MAX_LENGTH = 20000`（超长输入安全截断处理，防正则回溯与内存抖动）。
   - `JD_PRESETS`：2 条开箱即用预设（纯通用能力要求，零虚构公司与指标）：
     - `track-b-xr`：`Track B · XR / AI 眼镜测开`（涵盖 XR/VR/AR/MR、OpenXR、Unity/FPS/掉帧、BLE/Wi-Fi、固件/OTA、端侧延迟、真机自动化、Python/ADB、CI/CD Jenkins、English communication）
     - `track-d-agent`：`Track D · AI Agent 评测与安全`（涵盖 AI Agent、LLM Eval、RAG、Prompt Injection/幻觉/护栏/安全、Tool Calling/Function Calling、回归基准集、Python/pytest、CI/CD、English collaboration）
2. **复用既有模块（零重复造轮子）**：
   - 词边界匹配复用 `src/projectAmmoParser.ts` 的 `tokenMatchesText`（短拉丁词长度 ≤ 3 强制 ASCII 词边界，防止 `go` 误命中 `good`/`going`、`ai` 误命中 `main`/`detail`、`vr` 误命中 `every`/`overview`、`ci` 误命中 `decision`）与 `normalizeTrackCode`。
   - 剪贴板写入复用 `src/dailySprint.ts` 的 `copyTextSafely` 与 `hashDateSeed` / `formatLocalDate`。
   - L2 英文开场/缓冲句复用 `src/englishL2Coach.ts` 的 `BUILTIN_L2_BUFFER_LINES`（优先读取 Vault 解析到的 `l2BufferLines`，缺省回退内置列表）。
3. **输出数据结构（`JdPrepPack`）**：
   - `jdLength: number`、`wasTruncated: boolean`
   - `isEmptyInput: boolean`、`hasDirectMatch: boolean`
   - `trackWeights: JdTrackWeight[]`（赛道键：`Track B` / `Track D` / `Track C` / `Foreign English` / `Engineering`，含 `label`、`score`、`matchedKeywords: string[]`）
   - `matchedKeywords: string[]`（去重，展示序按命中权重/词表顺序稳定排序）
   - `questions: JdPrepQuestionItem[]`（上限 `8` 题，`targetCount = Math.min(8, uniqueQuestions.length)`，严格按 `question.id` 去重，含 `matchScore`、`matchedTerms`、`mastery`、`isFallback`）
   - `ammoCards: JdPrepAmmoItem[]`（上限 `3` 张，**严格排除 `tier === "B"` 与 `doNotCite === true`**，含 `card`、`score`、`matchReasons`）
   - `l2Lines: JdPrepL2Line[]`（固定最多 `2` 句，含 `en`、`zh`、`usageLabel`）
   - `fallbackNotes: string[]`（诚实说明回退原因，如空输入、超长截断、零直接命中、题库不足 8 题、无非 `doNotCite` 匹配弹药等）
4. **编排规则**：
   - **题库去重**：按 `question.id` 保留首条，跳过空 ID。
   - **空输入 / 空白输入**：不抛错，`isEmptyInput = true`，返回空推荐或引导提示（`questions: []`、`ammoCards: []`、`l2Lines: []`、`fallbackNotes: ["请先粘贴目标岗位 JD，或点击上方 Track B / Track D 示例预设生成突击包。"]`）。
   - **超长输入（> 20KB）**：按 `JD_MAX_LENGTH` 安全截断，`wasTruncated = true`，并在 `fallbackNotes` 追加提示。
   - **8 题筛选排序**：
     - 匹配题得分 = 赛道命中权重 + 去重关键词命中权重；
     - 在**已匹配题**内优先按弱项顺序 `Red → Yellow → Unseen → Green`（同掌握度桶内按 `matchScore` 降序 → `lastScore` 升序 → 稳定 ID 排序），确保「最相关且最痛的题」排最前。
     - 当匹配题不足 `8` 题（含 **0 命中**场景）时，按全局薄弱度 `Red → Yellow → Unseen → Green` 补足到 `targetCount`，标 `isFallback = true` 并写入诚实 `fallbackNotes`（如 `"JD 未直接命中题库关键词，已按当前薄弱题生成通用 8 题突击包。"`）。
   - **Top 3 项目弹药卡**：
     - **先硬过滤** `card.tier !== "B" && card.doNotCite !== true`；任何 `doNotCite === true` 卡片绝不可出现（即便标题/标签 100% 命中 JD）。
     - 按 Track 命中（`+6`）+ 词边界关键词命中（`+4`）+ `S` 级（`+1.5`）+ 商业项目微优先（`+0.25`）排序，仅保留 `score > 0` 的前 3 张（0 命中则诚实返回 `[]` 并写入 `fallbackNotes`）。
   - **2 句 L2 开场/缓冲句**：
     - 若命中 `Foreign English` 或含 `english` / `cross-team` / `global` / `stakeholder` / `clarify`，优先挑选「降速开场 + 复述/确认焦点」；若偏技术深挖（`Track B` / `Track D`），优先挑选「降速开场 + 争取 3 秒思考」。始终确定性返回最多 `2` 句。
5. **Markdown 导出函数（`formatJdPrepMarkdown(pack)`）**：
   - 纯文本输出，含 YAML-safe 元信息摘要（日期、命中赛道、关键词、是否回退）、8 题清单（题号、掌握度、命中原因）、Top 3 非 `doNotCite` 项目弹药（显式带 `待核实` 标记提示若 `card.hasUnverified`）、2 句 L2 英文开场/缓冲句。
   - 严禁将用户输入 JD 以原始 HTML 方式拼接或渲染；Markdown 导出中对潜在尖括号/控制字符安全保留为纯文本块（引用块/普通行，绝不注入可执行上下文）。

### FR-004：`JdPrepPanel.tsx` UI 与交互
- 挂载位置：`src/ui/WorkspaceApp.tsx` 的 `tab === "bank"`（题库总览）顶部，默认折叠（或轻量展开，点击标题条展开/收起，使用 `<SmoothCollapse>` 或一致折叠过渡）。
- 内容元素：
  - 2 个预设按钮：`Track B · XR / AI 眼镜测开`、`Track D · AI Agent 评测与安全`（一键填入 JD 文本并即时计算）；
  - JD `<textarea>`（带 `aria-label="目标岗位 JD 粘贴区"`、字符数 `cd-tabular` 提示与 `清空` 按钮）；
  - 匹配摘要：Track 权重胶囊（文字 + 数值 `cd-tabular`）+ 去重命中关键词标签；
  - 8 题预览列表（含题号 `cd-mono cd-tabular`、掌握度徽章、命中词/回退标识）；
  - Top 3 项目弹药卡（若为空展示诚实空态；含 `doNotCite` 已过滤说明提示；若有 `hasUnverified` 显示 `待核实` 提示）；
  - 2 句 L2 英文开场/缓冲句（EN + CN 对照）。
- 双操作按钮：
  - **`一键装入精练台开刷 (N 题)`**（`questions.length === 0` 时 `disabled`）：调用 `ctrl.loadQuestionsForRemediation(ids, "JD 定向突击")` 并调用 `onJumpToStudio()` 切到 `studio` Tab 滚顶；若当前槽位有未提交草稿，自动保留。
  - **`复制 48h 备战清单 Markdown`**（`questions.length === 0` 时 `disabled`）：调用 `copyTextSafely(formatJdPrepMarkdown(pack))`；成功渲染 `role="status" aria-live="polite"` 提示（`2.5s` 自动清理且卸载时 `clearTimeout`）；失败渲染 `role="alert"` 明确错误提示。
- 零裸 `<select>`、零 `alert/confirm/prompt`、零 `dangerouslySetInnerHTML`。

---

## 验收与测试契约（For TP / QA）

### A. Golden Journeys（端到端关键旅程）
1. **GJ-01（Track B 预设 → 突击包 → 草稿安全装入精练台）**：
   - 在 `studio` 先为某道目标题输入未提交草稿 `"my draft v1"`；
   - 切到 `bank` Tab → 展开「投前 48h · 目标 JD 定向突击包」→ 点击 `Track B · XR / AI 眼镜测开` 预设；
   - 断言：出现 `Track B` 权重胶囊、去重命中关键词、最多 `8` 题、最多 `3` 张非 `doNotCite` 项目弹药、`2` 句 L2 英文；
   - 点击 **`一键装入精练台开刷 (N 题)`** → 自动切回 `studio` Tab；若该题仍在原草稿集合中，其草稿仍为 `"my draft v1"`，零丢失。
2. **GJ-02（Track D 预设 → 复制 48h Markdown 成功/失败双态）**：
   - 点击 `Track D · AI Agent 评测与安全` 预设；
   - 正常剪贴板下点击 `复制 48h 备战清单 Markdown` → `role="status"` 成功反馈且复制内容含 8 题题号、非 `doNotCite` 弹药、L2 句；
   - 模拟剪贴板 `writeText` reject 且 `execCommand` 返回 `false` → `role="alert"` 失败反馈，零未捕获异常、零原生弹窗。
3. **GJ-03（Stage 6 4 项 `MINOR` 回归闭环）**：
   - `DailySprintCard` 中 4 个冲刺按钮的可访问角色均为 `button`（外层容器为 `role="listitem"`，按钮本身无 `role="listitem"`）；
   - `MockInterviewTab` 报告详情 4 个 `.cd-mock-kpi-val` 计算样式含 `tabular-nums`；
   - `SidebarApp` 在 `status === "error"` 且 `errorMessage === ""` 时仍显示 `role="alert"` 兜底红框与 `切换评分通道` 按钮，点击后确实切换 `engineMode` 并保留草稿。

### B. Mock 契约
- JD 匹配纯函数 `buildJdPrepPack` **绝对不调用** `fetch`、`spawn`、`agy.exe`、Obsidian `vault.write` 或 `Math.random()`。
- 预览与 E2E 全程在 `preview/` 沙盒执行，零外部网络请求，零修改真实 Obsidian 知识库。
- `copyTextSafely` 失败矩阵通过临时桩 `navigator.clipboard.writeText` 与 `document.execCommand` 注入，不修改生产分支逻辑。

### C. DDT（数据驱动边界与异常输入矩阵）
| 用例 | 输入 / 条件 | 预期结果 |
| --- | --- | --- |
| `DDT-01` | 空字符串 `""` 与纯空白 `"   \n\t  "` | `isEmptyInput === true`，`questions: []`、`ammoCards: []`、`l2Lines: []`，诚实提示，无报错 |
| `DDT-02` | `20KB+`（如 `25,000` 字符）混排重复 JD | `wasTruncated === true`，安全截断至 `20000` 字符，耗时 `< 100ms`，无崩溃/无卡死 |
| `DDT-03` | XSS 载荷 `<img src=x onerror=alert(1)> <script>alert(2)</script>` | 匹配器与 `formatJdPrepMarkdown` 纯文本处理；DOM 零脚本执行、零 `dialogTriggered` |
| `DDT-04` | `doNotCite === true` 且标题/标签 100% 匹配 JD 的 S 级卡 | **绝对不出现在** `ammoCards` 与 Markdown 清单中 |
| `DDT-05` | 0 命中垃圾文本 `"zzzzzz qwerty 123456"` | `hasDirectMatch === false`，8 题按全局薄弱度诚实回退（`isFallback: true`），`ammoCards: []`，写入 `fallbackNotes` |
| `DDT-06` | 短拉丁词边界测试：JD 含 `"good going main detail every overview decision"` | **不得**误命中 `go`、`ai`、`vr`、`ci` 关键词；而 `"go, ai, vr, ci/cd"` **必须**正确命中 |
| `DDT-07` | 极小题库（`0` / `3` / `5` 题）与重复题号 | `0` 题返回空列表；`3`/`5` 题优雅收缩为 `3`/`5` 题且严格去重 |
| `DDT-08` | 同日 `bankSig` 变更：仅替换题库中间一题 ID，或仅翻转某张弹药卡 `doNotCite`（长度与首尾 ID 不变） | `getDailySprintPack()` 签名变化并重算，不再命中旧缓存 |
| `DDT-09` | 草稿保护：`startDailySprintSession` / `loadQuestionsForRemediation` 重载含重叠题号的会话 | 有非空 `draft` / `followUpDraft` 的重叠题完整保留草稿；纯空白草稿不误标记保留 |
| `DDT-10` | `SidebarApp` `slot.status === "error"` 且 `errorMessage === ""` | 红框仍渲染且含兜底文案与可用 `切换评分通道` 按钮 |

### D. 视觉与可访问性验收点
- **ARIA 语义**：`DailySprintCard` 按钮保留原生 `button` 角色（`role="listitem"` 仅在外层包裹元素上）；`JdPrepPanel` 折叠控制带 `aria-expanded`；粘贴区带 `aria-label`；复制状态使用 `role="status"` / `role="alert"`。
- **排版与对齐**：`.cd-mock-kpi-val`、关键词计数、字符数、题号胶囊均使用 `tabular-nums`（`cd-tabular`）。
- **主题与响应式**：`1440×900` & `1024×768` × `Light` / `Dark` 下无横向溢出（`scrollOverflow <= 1px`），无嵌套按钮、无裸 `<select>`、无未标注图标按钮。
- **只读真源基线**：`职业OS/_drill_data/progress.json` 与 `职业OS/05-面试题库/00-高频面试刷题总表.md` 大小与修改时间戳与基线字节级一致。

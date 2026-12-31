# Spec 011: 用例设计 8 维矩阵与手撕代码教练模式（Case Matrix & Code-Tear Mode）

- **编号**：`011-case-matrix-and-code-tear-mode`
- **状态**：`Draft`（待协调者排期并在 Wave 2 / Stage 10 切换 `specs/CURRENT.md` 生效）
- **创建日期**：`2026-12-31`
- **负责人**：`candidate-coach`（契约）/ `plugin-developer`（实现）/ `adversarial-qa`（Gate 2）
- **所在分支**：`feat/v4-studio`
- **版本目标**：`4.2.0`（当前 `package.json` 为 `4.0.0`，按 Wave 2 / Stage 10 计划升至 `4.2.0`）
- **前置依赖**：`003-oral-scaffold-pressure-followup-diff`（`OralScaffoldBar` / `SmoothCollapse`）、`005-jhua-ui-ux-signature-upgrade`（三主题 Token）、`009-real-vault-contract-and-v4-release-candidate`（`v4.0.0` 基线）

---

## 1. 背景与目标

### 1.1 候选人真实痛点（基于 `00-高频面试刷题总表.md` 只读真源）
当前 Studio 的 `OralScaffoldBar` 只提供通用的三段式口述骨架（`【核心结论】 / 【实战抓手】 / 【边界/取舍】`），对一面 30s 快答很顺手，但在以下两类高区分度真题上明显不够用：
1. **经典现场测试用例设计（`Q-016`–`Q-030`）**：涵盖登录短信验证码（`Q-016`）、微信红包（`Q-017`）、AI 眼镜配对与 OTA 防变砖（`Q-024`）、Text-to-SQL 企业数据 Agent（`Q-028`）、多步协作 Agent 评测（`Q-029`）、MCP Server 契约测试（`Q-030`）等。临场最容易只说“功能 + 边界”就停住，漏掉**并发幂等、安全越权、兼容可观测、发版止损**等 P6/P7 必考维度。
2. **测开工程化与手撕代码（`Q-031`–`Q-045`）**：涵盖 `pytest` Fixture/xdist（`Q-031`）、`conftest.py` Hook（`Q-032`）、MySQL MVCC（`Q-037`）、LRU Cache 与 DAG 拓扑判环（`Q-044`）、嵌套 JSON 递归 Diff / 语义化版本号 / 流式 Top-10 IP（`Q-045`）等。纯比例字体 `textarea` 写缩进和伪代码很难看，更关键的是候选人容易“上来就闷头敲代码”，忘了边写边说的 4 步节奏。

### 1.2 本次明确做什么（In Scope）
1. **纯逻辑模块 `src/caseAndCodeScaffold.ts`**（零 IO、零 DOM、零 React）：
   - 题型自动识别（`"case-design"` / `"code-tear"` / `"general"`）与手动覆盖校验；
   - 用例设计 **8 维雷达覆盖引擎**（关键词辅助 + 手动勾选覆盖）+ **无损 8 维矩阵骨架插入**（含单步撤销与防重插）；
   - 手撕代码 **2 空格 `Tab` 缩进纯函数**（支持单行/多行/选区缩进，配合 `Esc` 立即退出缩进模式）+ **4 步边写边说自检清单**（含 L2 英文短提示句）。
2. **紧凑辅助组件 `src/ui/CaseCodeAssistBar.tsx`**：
   - 挂载于 Studio 作答框上方（紧贴 `OralScaffoldBar`）；
   - `"general"` 题型默认仅展示**超薄单行题型切换栏**，零打扰；
   - 切换或命中 `"case-design"` / `"code-tear"` 时通过 `SmoothCollapse` 平滑展开对应辅助区；
   - 遵守 `jhua-ui-ux` 规范：`tabular-nums`、零裸 `<select>`、零 `alert/confirm/prompt`、零 `dangerouslySetInnerHTML`、Light/Dark × 3 主题（`porcelain` / `sage` / `azure`）。
3. **Studio 作答框轻量联动（`src/ui/WorkspaceApp.tsx`）**：
   - 可选等宽字体模式（`font-mono` class 切换，仅影响当前题作答框）；
   - 可选 `Tab` 2 空格缩进开关（开启时按 `Tab` 插入 2 空格；**按 `Esc` 永远立即退出缩进模式并恢复原生焦点流转，严守 WCAG 2.1.2 No Keyboard Trap**）。

### 1.3 明确不做清单（Out of Scope）
- **100% 禁止写入、修改或删除** Obsidian 知识库 `职业OS/` 下任何文件。
- 不修改 `specs/CURRENT.md`（由协调者统一维护）。
- 不引入在线代码执行器 / 沙箱运行器 / 语法高亮重型编辑器（如 CodeMirror / Monaco），保持轻量纯文本 `textarea` + 极低包体积增量。
- 不改动 `SYSTEM_RUBRIC_PROMPT` 或 `buildDrillPrompt()` 评分口径；本工具纯粹服务于**开口前的结构辅助与练习习惯养成**。
- 不强行阻断用户提交（即使 `0 / 8 维已覆盖` 或 `0 / 4 步` 仍允许提交评分）。
- 不自动持久化到 `_drill_data/`（避免破坏现有 `progress.json` 契约；所有模式覆盖与勾选状态为当前题会话态，切题自动重置）。

---

## 2. 功能与业务需求

### FR-001：题型自动识别与手动覆盖（`detectQuestionArchetype`）
1. **类型定义（`src/caseAndCodeScaffold.ts`）**：
   ```ts
   export type QuestionArchetype = "general" | "case-design" | "code-tear";
   ```
2. **题号解析规则（大小写不敏感、容忍首尾空白）**：
   - 提取 `Q-(\d+)` 数字编号（例如 `Q-016` → `16`，`q-044` → `44`）。
   - `16 <= num && num <= 30` → 自动判为 **`"case-design"`**。
   - `31 <= num && num <= 45` → 自动判为 **`"code-tear"`**。
3. **关键词回退规则（仅当题号不在 `Q-016`–`Q-045` 区间时匹配 `questionText` + 可选 `track`）**：
   - 先匹配 `"case-design"`：`用例设计`、`怎么测`（精确子串匹配）。
   - 再匹配 `"code-tear"`：大小写不敏感正则匹配 `sql`、`python`、`pytest`、`算法`、`手撕`、`代码`（英文词使用非字母边界 `(?:^|[^a-z])(sql|python|pytest)(?:$|[^a-z])`，避免把 `mysqlite` 之外的普通英文单词误判，但仍能命中 `MySQL`? 注意：`MySQL` 含 `sql`，为覆盖 `Q-012` / `MySQL` SQL 题，使用 `/mysql|sql|python|pytest|算法|手撕|代码/i` 或对 `sql/python/pytest` 做词边界 + 显式含 `mysql`）。*收敛规则*：匹配 `/(?:^|[^a-z])(?:my)?sql(?:$|[^a-z])|(?:^|[^a-z])python(?:$|[^a-z])|(?:^|[^a-z])pytest(?:$|[^a-z])|算法|手撕|代码/i`。
   - 题号优先于关键词（例如 `Q-028` 标题含 `Text-to-SQL`，因题号在 `016–030`，**必须优先识别为 `"case-design"`**，避免被 `SQL` 误抢走！）。
   - 其他情况（空字符串、普通 `Q-001`–`Q-015` 且无关键词、`Q-046`–`Q-100` 且无关键词）→ **`"general"`**。
4. **手动覆盖 Pill（`resolveEffectiveArchetype`）**：
   - UI 提供 3 态紧凑分段按钮组（`role="group"`, `aria-label="作答辅助模式"`）：`通用` / `用例 8 维` / `手撕代码`。
   - 默认值跟随自动识别结果，并标注轻量来源标签（如 `自动` / `已手动切换`；手动切换后提供 `恢复自动` 小按钮或再次点击当前项保持清晰）。
   - 切换到新题目（`questionId` 变化）时自动清空手动覆盖，回到该题自动识别结果。
   - **例外校验**：`normalizeArchetype(raw)` 遇到非法脏值一律安全回退 `"general"`。

---

### FR-002：用例设计 8 维雷达芯片与无损矩阵骨架（`case-design`）
1. **固定 8 个维度（顺序与名称锁死）**：

   | # | ID | 展示名称 | 关键词辅助词典（大小写不敏感，命中 ≥1 即自动点亮） |
   | --- | --- | --- | --- |
   | 1 | `core-flow` | `功能主干` | `主干`, `主流程`, `正常流`, `核心流程`, `端到端`, `状态机`, `happy path`, `e2e` |
   | 2 | `boundary` | `边界等价` | `边界`, `等价类`, `临界`, `空值`, `null`, `0`, `负数`, `超长`, `最大`, `最小`, `溢出`, `浮点`, `decimal` |
   | 3 | `exception-net` | `异常弱网` | `异常`, `弱网`, `断网`, `丢包`, `超时`, `重试`, `重连`, `降级`, `熔断`, `崩溃`, `杀进程`, `断点续传`, `timeout` |
   | 4 | `concurrency` | `并发幂等` | `并发`, `幂等`, `重放`, `双击`, `连点`, `超卖`, `抢购`, `barrier`, `锁`, `死锁`, `事务`, `唯一索引`, `idempotency` |
   | 5 | `security` | `安全越权` | `安全`, `越权`, `idor`, `注入`, `sql注入`, `xss`, `prompt注入`, `鉴权`, `权限`, `401`, `403`, `频控`, `轰炸`, `加密`, `签名`, `脱敏`, `只读` |
   | 6 | `perf-capacity` | `性能容量` | `性能`, `压测`, `qps`, `tps`, `p95`, `p99`, `延迟`, `耗时`, `吞吐`, `内存`, `oom`, `cpu`, `耗电`, `续航`, `温控`, `容量`, `扩容` |
   | 7 | `compat-obs` | `兼容可观测` | `兼容`, `机型`, `版本`, `android`, `ios`, `分辨率`, `弱光`, `多音区`, `日志`, `logcat`, `监控`, `告警`, `埋点`, `链路追踪`, `trace`, `可观测`, `perfetto` |
   | 8 | `release-stop` | `发版止损` | `发版`, `止损`, `回滚`, `灰度`, `开关`, `feature flag`, `应急`, `预案`, `对账`, `补偿`, `门禁`, `no-go`, `ab分区`, `rollback` |

   - **防误判精修**：对于单字符数字词如 `"0"`，必须使用边界正则 `/(?:^|[\s,，;；:：(\[（])0(?=$|[\s,，;；:：)\]）bBkKmM秒分次个件%])/`，防止 `"200"`、`"Q-016"`、`"502"` 误点亮 `边界等价`！同样对 `e2e` / `oom` / `qps` / `tps` / `sql` 等短英文缩略词使用英文词边界。
2. **覆盖状态合成逻辑（`evaluateCaseDimensions(draft, manualOverrides)`）**：
   - 每个维度返回：`{ id, label, keywordMatched, matchedTerms, checked, source: "auto" | "manual-on" | "manual-off" | "none" }`。
   - 若用户未手动拨动该维度：`checked = keywordMatched`（`source = keywordMatched ? "auto" : "none"`）。
   - 若用户手动点击切换：
     - 当前已亮（含 `auto`）→ 置为 `manual-off`（`checked = false`）；
     - 当前未亮 → 置为 `manual-on`（`checked = true`）。
   - 统计汇总：`coveredCount`（`0`–`8`）、`totalCount = 8`、展示文案 **`X / 8 维已覆盖`**（`font-mono tabular-nums`）。
   - 每枚 chip 同时带语义状态图标（`Check` / 空圆）与文本标签（色盲友好），并带 `aria-pressed={checked}` 与 `title`（命中时展示命中的关键词；未命中提示常见思考角度）。
3. **无损 8 维矩阵骨架插入（`insertCaseMatrixNonDestructive`）**：
   - 骨架模板（纯结构，零答案剧透、零虚构指标）：
     ```text
     【8维用例矩阵】
     1. 功能主干：
     2. 边界等价：
     3. 异常弱网：
     4. 并发幂等：
     5. 安全越权：
     6. 性能容量：
     7. 兼容可观测：
     8. 发版止损：
     ```
   - 重复检测标记：`【8维用例矩阵】`。若 `draft` 已包含该标记，返回 `{ applied: false, reason: "already-present" }`，按钮禁用并显示 `已包含 8 维矩阵`。
   - 空草稿（`draft.trim() === ""`）：直接写入骨架，`mode = "direct"`，保留 `prevDraft = draft` 供单步撤销。
   - 非空草稿：**严禁调用 `window.confirm()` / `alert()`**！通过 `SmoothCollapse` 展开内联确认条，提供 `追加到开头` / `追加到末尾` / `取消`；插入后显示 **`撤销`** 按钮与 `role="status"` 状态提示。
   - 单步撤销：点击 `撤销` 精确恢复插入前的 `prevDraft`（哪怕含特殊换行或 Unicode 字符，逐字一致）。
   - 边界护栏：插入的骨架自带标题行与 8 个维度标签，用户填完内容即能精准联动上方 8 维雷达计数。*(注：若只插入空骨架，关键词词典不应仅靠空骨架标题把全部 8 维“假点亮”成 `8 / 8`！这是一个超重要的真实候选人防自欺规则！)*
   - **防假点亮铁律（Anti-Cheat Guard）**：`evaluateCaseDimensions()` 在做关键词扫描前，必须先剥离纯空骨架行（即匹配 `/^\s*\d+\.\s*(功能主干|边界等价|异常弱网|并发幂等|安全越权|性能容量|兼容可观测|发版止损)[：:]\s*$/gm` 以及 `【8维用例矩阵】` 标题行），确保**刚插入空骨架时覆盖率仍是 `0 / 8 维已覆盖`**，只有在候选人真实写下内容后才实时点亮！

---

### FR-003：手撕代码等宽模式、`Tab` 2 空格缩进与 4 步边写边说教练（`code-tear`）
1. **等宽字体切换（`monospaceEnabled`）**：
   - Toggle 按钮：`等宽字体`（`aria-pressed`），激活时为 Studio `textarea` 附加 `.cd-textarea--mono`（`font-mono`，关闭等宽时恢复正文阅读字体）。
   - 切到 `"code-tear"` 题型时**默认提供开关但不强制锁死**（用户可随时开/关；规范建议：初始跟随题型切换设为 `false` 还是 `true`？*收敛默认值*：当题型自动或手动进入 `"code-tear"` 时，默认开启 `monospaceEnabled = true`；回到 `"general"` / `"case-design"` 时自动恢复 `false`，用户随时可点击 toggle 反向覆盖）。
2. **`Tab` 2 空格缩进模式与无键盘陷阱铁律（WCAG 2.1.2）**：
   - 独立开关 Toggle 按钮：`Tab 2空格缩进`（`aria-pressed`），**默认 `false`**（默认不劫持浏览器原生 `Tab` 焦点切换，零惊喜！）。
   - **纯函数 `applyTwoSpaceTabIndent(text, selectionStart, selectionEnd, shiftKey = false)`**：
     - 边界归一化：将 `selectionStart`、`selectionEnd` clamp 到 `[0, text.length]` 且保证 `start <= end`。
     - **单光标或未跨行（`shiftKey = false`）**：在光标/选区处插入 `"  "`（2 个半角空格），新光标置于 `start + 2`。
     - **跨行选区（`text.slice(start, end).includes("\n")` 且 `shiftKey = false`）**：对选区覆盖的每一行行首加 `"  "`，并返回精确更新后的 `{ value, selectionStart, selectionEnd }`。
     - **反缩进（`shiftKey = true`）**：对当前行或选区覆盖的每一行行首移除最多 2 个空格（或 1 个 `\t`），更新 `{ value, selectionStart, selectionEnd }`；行首无空格时保持文本不变。
     - 绝不产生 `NaN`、负数索引或无限循环。
   - **`Esc` 立即退出铁律（WCAG 2.1.2 No Keyboard Trap）**：
     - 当 `tabIndentEnabled === true` 且焦点在作答 `textarea` 内时：
       1. 按 **`Tab`**（或 `Shift+Tab`）：调用 `e.preventDefault()` 并应用 `applyTwoSpaceTabIndent`，通过 `requestAnimationFrame` 精确还原选区光标；
       2. 按 **`Escape`**：**必须立即将 `tabIndentEnabled` 设为 `false`**，调用 `e.preventDefault()` 与 `e.stopPropagation()`（防止误关外层弹窗/悬浮球），并更新 `role="status"` 无障碍状态提示为 `已退出 Tab 缩进模式，Tab 已恢复焦点切换`；
       3. 下一次按 `Tab` 立即正常移出 `textarea` 焦点！
       4. 在 `tabIndentEnabled === true` 时，控件栏必须以可见文字提示 **`按 Esc 退出缩进`**（不能只靠 tooltip 或隐藏说明）。
     - **与全局快捷键协同**：`WorkspaceApp.tsx` 的全局 `keydown` 监听或 `textarea` 的 `onKeyDown` 中，先让 `Esc` 优先退出 `tabIndentEnabled`，再把后续 `Esc` 留给弹窗/悬浮球层级关闭。
3. **4 步边写边说 Think-Aloud 清单（固定顺序）**：

   | 步序 | ID | 展示文案 | 轻量口述提示（中文 + L2 短句） |
   | --- | --- | --- | --- |
   | 1 | `clarify` | `澄清输入输出与边界` | 先问空值/规模/异常契约 · `"Let me clarify the input constraints and edge cases first."` |
   | 2 | `approach` | `先报思路与复杂度` | 先讲数据结构+时空复杂度再动笔 · `"I will use a hash map plus doubly linked list for O(1) time."` |
   | 3 | `implement` | `核心实现` | 关键分支清晰命名，禁魔法数 · `"Let me write the core loop and handle boundary checks."` |
   | 4 | `dry-run` | `拿空值/临界 Dry-Run` | 主动带入空输入/单元素/上限走一遍 · `"Now let me dry-run this with an empty input and max limit."` |

   - 展示汇总：**`X / 4 步已完成`**（`font-mono tabular-nums`）。
   - 点击任意一步 pill 切换 `aria-pressed` 完成态，并可在紧凑 `SmoothCollapse` 提示条内看到该步对应的一句中英口述提示（L2 外企手撕直接照着稳节奏）。
   - **纯辅助、非阻塞**：不阻断提交按钮。
   - **防幻觉**：示例句仅表达通用算法/工程方法，绝不包含任何虚构项目指标。

---

### FR-004：`src/ui/CaseCodeAssistBar.tsx` 布局与主题契约
1. **组件 Props 接口**：
   ```ts
   export interface CaseCodeAssistBarProps {
     questionId: string;
     questionText: string;
     questionTrack?: string;
     draft: string;
     onChangeDraft: (next: string) => void;
     monospaceEnabled: boolean;
     onToggleMonospace: (next: boolean) => void;
     tabIndentEnabled: boolean;
     onToggleTabIndent: (next: boolean) => void;
     statusNotice?: string;
   }
   ```
2. **紧凑层级**：
   - 顶行（始终可见，单行紧凑高 ≤ 34px）：左侧题型 icon（`lucide-react`：`LayoutGrid` / `Code2` / `SlidersHorizontal`）+ `辅助模式` 分段 pill（`通用` / `用例 8 维` / `手撕代码`）+ 来源小标签（`自动` / `手动`，手动时附 `恢复自动` 按钮）；右侧根据当前模式显示核心计数（`X / 8 维已覆盖` 或 `X / 4 步已完成` 或空，`font-mono tabular-nums`）。
   - 主体区（`<SmoothCollapse open={effectiveArchetype !== "general"}>`）：
     - `"case-design"`：8 枚可折行雷达 chip + `插入 8 维矩阵` 按钮 + 条件 `撤销` 按钮 + `SmoothCollapse` 内联无损确认条 + `role="status"` 轻提示。
     - `"code-tear"`：等宽字体 toggle + `Tab 2空格缩进` toggle（开启时显式显示 `按 Esc 退出缩进` 徽标）+ 4 步边写边说 checklist pills + `SmoothCollapse` 单步 L2 口述提示条 + `role="status"` 轻提示。
3. **样式与主题兼容性**：
   - 新增语义样式全部使用现有 CSS 变量（`--cd-bg-card`, `--cd-bg-muted`, `--cd-border`, `--cd-text`, `--cd-text-muted`, `--cd-accent`, `--cd-accent-soft`, `--cd-success`, `--cd-warning`, `--cd-font-mono`），**严禁硬编码 `#fff` / `#000`**。
   - 在 Light / Dark × 3 主题预设（`porcelain` / `sage` / `azure`）下对比度均清晰可辨。
   - 在 `1024×768` 与 `1440×900` 视口下允许 chips 自然换行，**零水平溢出**。
4. **严格禁令**：
   - **零裸露 `<select>`**
   - **零 `alert(` / `confirm(` / `prompt(`**
   - **零 `dangerouslySetInnerHTML`**
   - **零 Emoji 充当操作按钮图标**（统一使用 `lucide-react`）

---

### FR-005：版本升级目标
- 分支：`feat/v4-studio`
- 目标版本号：**`4.2.0`**（同步 `package.json`、`manifest.json`、`versions.json` 若存在约定，实施时由 `plugin-developer` 对齐 `4.2.0`）。

---

## 3. 验收与测试契约（For TP / QA）

> 本区块是 `adversarial-qa`（Gate 2）、单元测试与 Playwright E2E 验收的唯一真源契约。

### 3.1 Golden Journeys（端到端关键旅程）
1. **GJ-01 · 用例设计题自动识别 + 8 维雷达实时联动 + 无损矩阵插入与撤销**
   - 在 Studio 打开 `Q-016`（登录与短信验证码）→ 断言辅助栏自动识别为 `用例 8 维`（来源标 `自动`），初始 `0 / 8 维已覆盖`。
   - 点击 `插入 8 维矩阵` → **断言不触发 `window.confirm()`**，直接写入 8 维空骨架；**关键防假点亮断言：插入空骨架后仍显示 `0 / 8 维已覆盖`**（绝不能变成 `8 / 8`！）。
   - 填写含 `主流程`、`60s 临界`、`断网重试`、`双击幂等`、`越权`、`QPS`、`Android 兼容`、`回滚` 的内容 → 断言计数实时升至 `8 / 8 维已覆盖`（`tabular-nums`）。
   - 选中非空草稿再点切换题到 `Q-024`（AI 眼镜），先手打 `先看 OTA 签名`，再点 `插入 8 维矩阵` → 断言展开 `SmoothCollapse` 内联确认条；点 `追加到开头` → 原文 `先看 OTA 签名` 一字不丢；点 `撤销` → 精确还原为 `先看 OTA 签名`。
2. **GJ-02 · 手撕代码自动识别 + 等宽模式 + `Tab` 2 空格缩进 + `Esc` 立即逃逸（WCAG 2.1.2）**
   - 在 Studio 打开 `Q-044`（LRU Cache / DAG 拓扑判环）→ 断言自动识别为 `手撕代码`，`等宽字体` 默认开启（作答框含 `.cd-textarea--mono`），`Tab 2空格缩进` 默认关闭（原生 `Tab` 可正常离开 textarea）。
   - 手动开启 `Tab 2空格缩进` → 断言可见 `按 Esc 退出缩进` 提示文字；在 textarea 内按 `Tab` → 断言插入 2 个空格且焦点留在 textarea 内；多行选中按 `Tab` → 断言每行行首缩进 2 空格；按 `Shift+Tab` → 断言反缩进 2 空格。
   - **键盘陷阱核心断言**：在 textarea 内按 `Escape` → 断言 `Tab 2空格缩进` 立即变为关闭态、`role="status"` 显示退出提示，且再次按 `Tab` 焦点立即移出 textarea（无键盘陷阱！）。
   - 依次点击 4 步边写边说 pills → 断言计数从 `0 / 4 步已完成` 实时更新为 `4 / 4 步已完成`，并显示 L2 英文口述提示句。
3. **GJ-03 · 手动覆盖 Pill 跨题型切换与切题重置**
   - 打开 `Q-001`（默认 `通用`，仅单行超薄切换栏）→ 手动切到 `用例 8 维` → 断言展开 8 维矩阵；再打开 `Q-012`（标题含 `SQL`）→ 断言自动识别为 `手撕代码` 并清空上一题手动覆盖。
   - 打开 `Q-028`（`Text-to-SQL 企业数据 Agent`，题号 `016–030` 且标题含 `SQL`）→ **断言优先识别为 `用例 8 维`**，而非被 `SQL` 抢成 `手撕代码`。
   - 切到 `Q-045` 手动切换为 `通用` → 断言来源标 `手动`，点击 `恢复自动` 立即回到 `手撕代码`。

### 3.2 Mock & Stub 契约
- **纯单元测试**：直接导入 `src/caseAndCodeScaffold.ts` 全部纯函数（`detectQuestionArchetype`、`normalizeArchetype`、`resolveEffectiveArchetype`、`evaluateCaseDimensions`、`insertCaseMatrixNonDestructive`、`applyTwoSpaceTabIndent`、`CODE_TEAR_STEPS`），纯内存执行，零磁盘 IO、零 DOM、零 Obsidian API。
- **E2E Preview 沙盒**：复用 `preview/serve.mjs` 与独立 Mock 题库夹具（覆盖 `Q-001`、`Q-012`、`Q-016`、`Q-024`、`Q-028`、`Q-044`、`Q-045` 及 XSS 测试文本），零真实 `agy.exe` 调用、零 Vault 访问、零外网请求。
- **Vault 只读保证**：全程严禁读写 `职业OS/` 目录。

### 3.3 DDT 数据驱动测试矩阵（Edge & Malformed Inputs）

| 用例 ID | 模块 | 输入场景 | 期望输出 / 断言 |
| --- | --- | --- | --- |
| `DDT-01` | Archetype | `Q-016` / `Q-024` / `Q-030`（含小写 `q-016`） | 返回 `"case-design"` |
| `DDT-02` | Archetype | `Q-028` 标题含 `Text-to-SQL 企业数据 Agent` | 题号优先，返回 `"case-design"` |
| `DDT-03` | Archetype | `Q-031` / `Q-037` / `Q-045` | 返回 `"code-tear"` |
| `DDT-04` | Archetype | `Q-001`（无关键词）、`Q-046`、`Q-086`、`""` | 返回 `"general"` |
| `DDT-05` | Archetype | `Q-012`（含 `SQL`）、`Q-099`（含 `pytest` / `算法` / `手撕` / `代码`） | 关键词命中，返回 `"code-tear"` |
| `DDT-06` | Archetype | `Q-099`（含 `用例设计` 或 `怎么测`） | 关键词命中，返回 `"case-design"` |
| `DDT-07` | Archetype | `normalizeArchetype("hack")` / `undefined` / `123` | 安全回退 `"general"` |
| `DDT-08` | Override | 自动 `"case-design"` + 手动覆盖 `"code-tear"` / `null` | 分别返回 `"code-tear"`（`isManual: true`）/ `"case-design"`（`isManual: false`） |
| `DDT-09` | 8D Keyword | 纯文本 `"HTTP 200 OK Q-016 502"`（含数字 `0` 但非独立边界 `0`） | `boundary.keywordMatched === false`（防误判） |
| `DDT-10` | 8D Keyword | 刚插入的空 8 维矩阵骨架（`【8维用例矩阵】\n1. 功能主干：\n...`） | **8 维全为 `false`，`coveredCount === 0`**（防假点亮） |
| `DDT-11` | 8D Keyword | 骨架第 4 行填入 `"双击幂等键防重放"` | 仅 `concurrency` 点亮（`coveredCount === 1`） |
| `DDT-12` | 8D Manual | 自动命中的维度手动点击一次 → 再点一次 | `auto` → `manual-off`（`false`）→ `manual-on`（`true`） |
| `DDT-13` | 8D Insert | 空草稿 / 非空 `prepend` / 非空 `append` / 含标记防重插 | 原文零丢失；重插返回 `applied: false`；`prevDraft` 单步精确撤销 |
| `DDT-14` | TabIndent | 单光标 `"abc"`, `start=1, end=1, shift=false` | `value="a  bc"`, `selectionStart=3, selectionEnd=3` |
| `DDT-15` | TabIndent | 多行选区 `"a\nb\nc"`, `start=0, end=5, shift=false` | `value="  a\n  b\n  c"`，选区覆盖三行；`shift=true` 精确还原 `"a\nb\nc"` |
| `DDT-16` | TabIndent | 越界/反转索引 `start=-5, end=999` 或 `start=4, end=1` | 安全 clamp 到 `[0, len]` 且 `start <= end`，零异常零 `NaN` |
| `DDT-17` | TabIndent | 缩进开启态在 `textarea` 内按 `Escape` | 立即关闭 `tabIndentEnabled`，下次按 `Tab` 正常移出焦点（WCAG 2.1.2） |
| `DDT-18` | XSS | 草稿与题目含 `<script>alert(1)</script><img src=x onerror=alert(2)>` | 仅作纯文本扫描与 React 文本渲染，`pageerror === 0`，DOM 无恶意节点 |
| `DDT-19` | Perf | 20KB 超长草稿实时触发 `evaluateCaseDimensions` | 单次执行 `< 10ms`，无正则回溯卡死（ReDoS 防护） |

### 3.4 视觉、交互与可访问性验收点
- **主题矩阵**：Light / Dark × 3 主题（`porcelain` / `sage` / `azure`），共 6 组合下chips、切换 pill、内联确认条与 `按 Esc 退出缩进` 徽标均无低对比或透明穿底。
- **数字排版**：`X / 8 维已覆盖`、`X / 4 步已完成` 统一使用 `font-mono tabular-nums`。
- **键盘无陷阱（WCAG 2.1.2）**：`Tab 2空格缩进` 开启时始终有可见文字 `按 Esc 退出缩进`，`Esc` 一次即退出，`role="status"` 实时播报状态变化。
- **语义与色盲友好**：所有覆盖 pill、4 步清单与状态标签必须同时具备图标/勾选态与清晰文字标签（不单靠红绿区分）。
- **零违禁 API**：新增/改动代码中裸 `<select>` = 0、`alert(` / `confirm(` / `prompt(` = 0、`dangerouslySetInnerHTML` = 0、Emoji 操作按钮 = 0。

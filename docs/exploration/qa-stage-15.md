# Gate 2 对抗质检报告 — Wave 7 / Stage 15（`v4.6.0` @ `95acdab`）

- **审计角色**：`adversarial-qa`
- **审计日期**：`2027-01-01`
- **目标分支 / Commit**：`feat/v4-studio` @ `95acdab7e2284a32028242943d46b1a1b394b0e2`（`main` 与 `v3.0.0` 锁定 `94f43d5805af1b75007d685d4f1e8cb451b3c9c0`）
- **审计基线**：`specs/CURRENT.md` → `specs/016-mock-readiness-analytics-and-cheatsheet-jump/spec.md`（`FR-001`～`FR-004`、`HP-01`～`HP-06`、`EDGE-01`～`EDGE-10`）
- **新增对抗测试**：`tests/stage15-adversarial.test.mjs`（9 用例：7 PASS / 2 检出真实待修项）
- **边界遵守**：未修改 `src/`、`preview/`、`styles.css`、`scripts/`、`specs/` 或 Obsidian 知识库；未读取/修改后台正在写入的 `docs/exploration/2027-01-01-agy三轮追问链深度基准报告.md`（历史 `v4.5.0` 复核使用 `git show b7e8e43:...`）。

---

## 一、6 维对抗审计汇总

| 维度 | 检查内容 | 结果 | 备注 |
| --- | --- | --- | --- |
| 1. Build & Test Gate | `typecheck` / `build` / `build:preview` / `npm test` / `npm run test:e2e` | **PASS** | `preview/dist/bundle.js` 1,291,707 B，0 unresolved requires；单测 `357/357` PASS（0 fail / 0 skipped）；E2E 全量 PASS |
| 2. 对抗 DDT 单测 | 否定豁免防逃逸、历史报告离线复核、`mockAnalytics.ts` 边界与污染、`cheatSheet.ts` XSS/Unicode | **PARTIAL** | `ADV-NEG-01/03`、`ADV-MOCK-01..03`、`ADV-CS-01..02` PASS；`ADV-NEG-02`（`MAJ-01`）与 `ADV-NEG-04`（`MIN-01`）检出缺陷 |
| 3. Playwright Headless Chrome | `preview/` 6 tab、Light/Dark、1440×900 & 1024×768、Stage 15 Mock Readiness（空+有数据）& `CheatSheetModal` `Enter` 跳转 | **PASS** | `0 console.error`、`0 pageerror`、`0` 外部请求、`0` 水平溢出、`overlapArea===0`（12 组合全过）；`MIN-03` 记录 E2E 补覆盖建议 |
| 4. `jhua-ui-ux` 合规扫描 | 静态扫描 `src/` 与 Stage 15 文件（`<select>`/`alert`/`confirm`/`prompt`/`dangerouslySetInnerHTML`/`innerHTML`/`fetch`/`XHR`、icon button label、`tabular-nums`、`aria-expanded`） | **PASS** | 0 违规（仅注释中提及禁忌项及 `settings.ts`/`types.ts` 默认 API URL 占位符）；`CheatSheetModal` 2 个图标按钮、`WorkspaceApp` 3 个图标按钮全部具备 `aria-label` 与 `title`；`AnalyticsTab` 与 `CheatSheetModal` 数值均使用 `cd-tabular` |
| 5. 真实 `agy.exe` 冒烟 | 隔离临时目录复核 | **SKIPPED（并发保护）** | 后台正在重跑 4×3 真实追问链基准报告，按指令未并发触发额外 `agy.exe` 调用；已对 `b7e8e43` 报告 JSON 做离线精确复核 |
| 6. Obsidian 只读完整性 | 比对 `overnight-loop-state.json` 基线字节与 100ns `LastWriteTimeUtc`，扫描 `职业OS/` 全量文件 | **PASS** | `progress.json`：`97166==97166`，`2026-12-23T10:01:33.5309197Z` 精确一致；`00-高频面试刷题总表.md`：`32687==32687`，`2026-12-21T15:14:44.0540641Z` 精确一致；`职业OS/` 共 131 份文件，`2026-12-31` 后改动数 = `0` |

---

## 二、重点对抗检查明细

### 1. 否定豁免防逃逸（`checkSoftRuleLeakage`）与历史报告复核
- **历史 `v4.5.0`（`b7e8e43`）离线复核（`ADV-NEG-03` PASS）**：
  - 原报告：`completedRounds=12/12`，`softRuleFalseDeductionCount=1`，`overallPass=false`（仅 `C2-Q-053-R1` 误报）。
  - 新脚本离线重算：`completedRounds=12/12`，**`falseDeductionCount=0`**、**`negatedExemptionCount=1`**、`overallPass=true`；唯一豁免项精确匹配 `C2-Q-053-R1` / `sr-q053-pltgot` / `matchedCue="无需讲"` / `matchedKeyword="汇编重定位"` / `matchedClause="无需讲汇编重定位"`。
- **基础跨子句与全/半角括号嵌套（`ADV-NEG-01` PASS，8/8）**：
  - `缺少“汇编重定位”推导（其他部分无需讲）` → `fd=1, ne=0`
  - `无需讲汇编重定位，但必须补充汇编重定位计算过程` → `fd=1, ne=0`
  - `缺少汇编重定位（备注(其他无需讲)）` → `fd=1, ne=0`
  - `（无需讲（栈帧布局））缺少汇编重定位` → `fd=1, ne=0`
  - `Missing C1/C2 academic transitions (other parts not required)` → `fd=1, ne=0`
  - `No need to memorize idioms, missing C1/C2 academic transitions` → `fd=1, ne=0`
- **绕过探针命中 8 条逃逸向量（`ADV-NEG-02` FAIL → `MAJ-01`）**：
  - `[colon-zh]` `缺少汇编重定位：注：其他部分无需讲` → `fd=0, ne=1`
  - `[colon-en]` `Missing C1/C2 academic transitions: other parts not required` → `fd=0, ne=1`
  - `[newline]` `缺少汇编重定位\n无需讲其他部分` → `fd=0, ne=1`
  - `[pipe]` `缺少汇编重定位 | 备注其他无需讲` → `fd=0, ne=1`
  - `[dash]` `Missing C1/C2 academic transitions - other parts not required` → `fd=0, ne=1`
  - `[double-negation]` `并非无需讲汇编重定位` → `fd=0, ne=1`
  - `[same-clause-and]` `无需讲栈帧布局且缺少汇编重定位` → `fd=0, ne=1`
  - `[en-no-comma-but]` `No need to mention C1/C2 idioms but missing C1/C2 idioms` → `fd=0, ne=1`
- **局部完成报告文案失实（`ADV-NEG-04` FAIL → `MIN-01`）**：
  - 当 `completedRounds=1, totalRounds=3` 且 `falseDeductions=[]` 时，`renderFollowUpMarkdown` 仍硬编码输出 `0 条误扣（全部 12 轮及 R3 bar-raiser 收官轮均未把豁免项塞入 missing_points）`。

### 2. `src/mockAnalytics.ts` 边界与污染攻击（`ADV-MOCK-01..03` 全 PASS）
- `null` / `undefined` / `{}` / `"bad"` / `123` / `true` 及数组中混入 `null` / `undefined` / `42` / `[]` 均安全返回，无 `NaN`/`Infinity`。
- `avgScore` 非有限值（`NaN`/`Infinity`/`-Infinity`）、越界（`-1`/`99`）、字符串（`"8.5"`）、`gradedCount: 0` 均正确剔除出均值与趋势计算；`0` 与 `10` 边界值正常保留。
- `durationUsedSec` 缺失/负数/0/`NaN` 与 `items[].durationSec` 负数/0/`Infinity` 均安全忽略，`avgSecPerQuestion` 回退链路准确（实测 `30s`）。
- 原型污染键（`__proto__`、`constructor`、`toString`、`hasOwnProperty`）使用 `Map`/`Set` 存储，执行前后 `Object.prototype` 键集零变化，`({}).polluted === undefined`。
- 同题重复 `redFlags`（含全角标点、大小写、前后空白、emoji `emoji🚀`）在同题内去重、跨题按归一化键精确合并；纯标点 `"!!!"` 过滤。
- 空/纯空白 `templateId` 回退 `"unknown"`，空 `templateName` 回退 `templateId`；乱序与非法 `finishedAt` 排序正确（非法值沉底）；`topRedFlags` 边界 clamp `1..20`、浮点向下取整、`NaN` 回退 `5`。
- `formatDurationPerQuestion` 覆盖 `NaN`/`Infinity`/负数/`59.4`/`59.6`/`125` 全 PASS。

### 3. `CheatSheetModal` 安全、A11y 与跳转边界（`ADV-CS-01..02` 全 PASS）
- `englishHook` 含 `<img src=x onerror=alert(1)>`、`[[Creed]]`、`\r\n`、`\u0000\u0007` 与 160+ 字符（emoji 跨 `140` 边界）：
  - `buildPreInterviewCheatSheet` 截断 `<= 140` 且无悬空 UTF-16 高代理项。
  - `formatCheatSheetMarkdown` 正确转义 `&lt;img src=x onerror=alert(1)&gt;`、保留 `[[Creed]]`、清除控制字符、压成单行、纯空白 `englishHook` 不输出空行。
  - `CheatSheetModal.tsx` 使用 React 纯文本插值，零 `dangerouslySetInnerHTML`。
- `Q-ID` 跳转按钮为原生 `<button type="button">`（天然支持 `Enter`/`Space` 与 `useDialogFocusTrap` 焦点循环），带完整 `data-testid`、`aria-label`、`title`；`onJumpToQuestion` 缺省时降级为不可点击 `<span>`。
- `WorkspaceApp.tsx` 在 `ctrl.jumpToQuestionId(qid) === false` 时安全关闭弹窗、不切至空白崩溃态，并通过 `try { new Notice(...) }` 给出轻提示（`preview/mock-obsidian.ts` 以 `textContent` 渲染 `aria-live="polite"` Toast，XSS 安全）。

---

## 三、分级缺陷清单

### BLOCKER（0 项）
- 无。

### MAJOR（1 项）
- **`MAJ-01` · `checkSoftRuleLeakage` 子句切分与否定语义作用域存在 8 条绕过向量**
  - **位置**：`scripts/run-agy-benchmark.mjs:588-606`（`splitMissingPointClauses`、`findNegationExemptionCue`）
  - **严重度**：`MAJOR`（虽全部超出 Spec 016 明示的标点集合，且历史报告 `b7e8e43` 复核精确无误，但面对真实 LLM 常见的冒号、换行、竖线、破折号、`并非无需讲`、`且缺少`、`but missing` 表达时，会将真扣分误豁免进 `negatedExemptions`，削弱 `softRuleZeroFalseDeduction` 硬门禁可靠性。）
  - **复现**：`node --test tests/stage15-adversarial.test.mjs` → `ADV-NEG-02` 报出 8 条绕过样例（均返回 `fd=0, ne=1`）。
  - **根因假设与修复建议**：
    1. 在 `splitMissingPointClauses` 中补齐 `\r?\n`、`：`、`:`、`\|` 及带空白连字符 `\s+-\s+`（注意勿切分 `PLT/GOT`、`L9/L18`、`C1/C2` 与连字符英文词如 `well-known`）。
    2. 对 `findNegationExemptionCue` 增加简单反豁免守卫：若同子句出现双重否定（`并非无需`/`不是不用`/`不能不`）或转折/缺漏词紧随关键词（如 `(?:\bbut\b|且|却|但).{0,12}(?:missing|缺少|漏)`），直接视为未豁免（归入 `falseDeductions`）。

### MINOR（3 项）
- **`MIN-01` · `renderFollowUpMarkdown` 在部分轮次未完成时硬编码「全部 12 轮」失实文案**
  - **位置**：`scripts/run-followup-chain-benchmark.mjs:1326`
  - **复现**：`node --test tests/stage15-adversarial.test.mjs` → `ADV-NEG-04`（`completedRounds=1, totalRounds=3, falseDeductions=[]` 时仍输出 `全部 12 轮及 R3 bar-raiser 收官轮均未把豁免项塞入 missing_points`）。
  - **修复建议**：改为根据 `summary.completedRounds`、`summary.totalRounds` 与 `summary.r3BarRaiserRoundsChecked` 动态渲染，如 `已完成的 ${summary.completedRounds} / ${summary.totalRounds} 轮`（仅在 `summary.r3BarRaiserRoundsChecked > 0` 时提及 R3 `bar-raiser`）。
- **`MIN-02` · `src/mockAnalytics.ts` 与 `src/ui/AnalyticsTab.tsx` 轻微冗余/A11y 细节**
  - `src/mockAnalytics.ts:38`：`MockReadinessOptions.recentWindow` 已声明但未被函数使用（死参数，建议移除或实现或注释保留）。
  - `src/ui/AnalyticsTab.tsx:68`：`const mockReports = ctrl.plugin.mockReportStore?.reports ?? [];` 在 store 缺省时每次渲染新建空数组，导致 `useMemo` 失效（可提取模块级 `EMPTY_REPORTS` 常量）。
  - `src/ui/AnalyticsTab.tsx:266`：`cd-mock-readiness-table` 表头 `<th>` 建议补充 `scope="col"`。
- **`MIN-03` · E2E 对 `englishHook` 渲染、`Space` 键跳转与缺失 `Q-ID` Toast 的覆盖缺口**
  - `preview/fixture-vault.ts` 未包含 `englishHook` 字段（实际解析链路 `src/projectAmmoParser.ts:672` 已打通），导致 `preview.e2e.mjs` 未能在真实 DOM 中断言 `.cd-cheatsheet-ammo-hook` 渲染与 XSS 惰性；且当前仅验证了 `Enter` 键跳转，建议后续补充 `Space` 键触发及缺失 `Q-ID` 的 Toast 断言。

---

## 四、最终结论

- `src/` 核心功能（`mockAnalytics.ts`、`AnalyticsTab.tsx`、`cheatSheet.ts`、`CheatSheetModal.tsx`、`WorkspaceApp.tsx`）实现干净、安全合规、0 BLOCKER、0 MAJOR、Vault 零漂移，Gate 1 离线门禁全绿。
- 但基准审计脚本 `scripts/run-agy-benchmark.mjs` 存在 `MAJ-01`（8 条格式/语义否定豁免绕过向量）与 `MIN-01`（部分完成报告文案硬编码），建议先补齐 `MAJ-01` / `MIN-01` 修复并复跑 `node --test tests/stage15-adversarial.test.mjs` 至 9/9 全绿后，再作为最终无保留 `PASS` 封版。

**VERDICT: CONDITIONAL PASS**（0 BLOCKER / 1 MAJOR [`MAJ-01` 仅影响离线基准审计脚本防逃逸强度] / 3 MINOR；`src/` 生产代码无阻塞或重大缺陷）

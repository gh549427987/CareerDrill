# Gate 2 对抗质检报告 — Stage 7 (`008-jd-targeted-prep-and-a11y-closure`)

- **审计日期**：`2026-12-31`（UTC `2026-12-31T19:14Z`）
- **分支 / 基线**：`feat/v4-studio`（`main` 锁定 `v3.0.0`）
- **审计范围**：
  - `src/jdPrep.ts`
  - `src/ui/JdPrepPanel.tsx`
  - `src/ui/DailySprintCard.tsx`（`QA6-01`）
  - `src/ui/MockInterviewTab.tsx`（`QA6-03`）
  - `src/ui/SidebarApp.tsx`（`QA6-04`）
  - `src/state.ts`（`QA6-02` `bankSig` 全量 FNV-1a + `makeSlotPreservingDraft` 草稿保护）
  - `src/dailySprint.ts` / `src/projectAmmoParser.ts` / `src/ui/WorkspaceApp.tsx`（增量导出与挂载）
- **新增对抗测试**：
  - `tests/stage7-adversarial.test.mjs`（12 项 DDT/契约对抗用例）
  - `tests/e2e/stage7-adversarial.e2e.mjs`（Headless Chrome 双视口双主题 + 浮层重叠 + 剪贴板双态 + `QA6-01/03/04` + 两步草稿存活实测）
- **最终结论**：**0 BLOCKER / 0 MAJOR / 3 MINOR** → **`VERDICT: PASS`**

---

## 1. Build & Test Gate（构建与既有回归门禁）

| 检查项 | 命令 | 结果 | 备注 |
| --- | --- | --- | --- |
| TypeScript 校验 | `npm run typecheck` | **PASS** | `tsc --noEmit` 退出码 `0` |
| 插件构建 | `npm run build` | **PASS** | `esbuild.config.mjs` 退出码 `0` |
| 预览沙盒构建 | `npm run build:preview` | **PASS** | `preview/dist/bundle.js` (`1,214,465` bytes), `0 unresolved requires` |
| 单元测试基线 | `npm test` | **PASS** | **`199/199`** 通过（`0 fail / 0 cancelled / 0 skipped / 0 todo`, `800.21ms`） |
| E2E 回归套件 | `npm run test:e2e` | **PASS** | Stage 0–7 全部通过（`0 console.error / 0 pageerror / 0 external requests`） |
| 测试完整性核验 | `git diff tests/e2e/preview.e2e.mjs` | **PASS** | 仅更新结尾日志行 `Stage 0–6` → `Stage 0–7`，零 `skip` / `only` / `todo` / 断言弱化 |

---

## 2. Adversarial DDT Unit/Contract Tests（`tests/stage7-adversarial.test.mjs`）

命令：`node --test tests/stage7-adversarial.test.mjs` → **12/12 PASS**（`190.41ms`）

| 用例 | 覆盖点 | 结果 |
| --- | --- | --- |
| `ADV7-01` | 空字符串、纯空白、全角空格/`NBSP`、`null` JD 安全返回 `isEmptyInput: true` 与诚实空包，无异常 | **PASS** |
| `ADV7-02` | `50KB`（`50,000` 字符）JD 安全截断至 `JD_MAX_LENGTH (20000)`，截断线后关键词 `kubernetes` 不会被误扫描，`fallbackNotes` 显式说明截断，耗时 `8.86ms`（远低于 `250ms`） | **PASS** |
| `ADV7-03` | ReDoS 类病态符号输入（大量嵌套括号/`a+`/反斜杠/正则元字符）+ 含 `C++ (XR) [v1.0]*?` 的弹药卡，耗时 `0.44ms`，零回溯卡死、零崩溃，准确命中 `xr` / `ci` / `cd` | **PASS** |
| `ADV7-04` | XSS 载荷 `<img src=x onerror=alert(1)> <script>alert("xss")</script>` + Unicode/Emoji + 含 `\r\n---\r\ninjected: true` 的题干与卡标题，`formatJdPrepMarkdown` 不泄露原始 `<script>` JD，frontmatter 严格仅 `2` 条 `---` 围栏，无 YAML 注入逃逸 | **PASS** |
| `ADV7-05` | 短拉丁词词边界严格拦截：`go`/`ai`/`vr`/`xr`/`ar`/`mr`/`ci`/`cd` 在 `good`/`going`/`main`/`detail`/`every`/`overview`/`decision`/`circle`/`code`/`decode`/`incident`/`organization`/`mark`/`clear`/`x_ray` 中全部 **0 误报**；独立词与 `ci/cd` 全部 **准确命中** | **PASS** |
| `ADV7-06` | `doNotCite === true` 的 100% 匹配 S 级卡与 `tier === "B"` 卡在排序前硬过滤，绝不出现在 `ammoCards` 或导出 Markdown 中 | **PASS** |
| `ADV7-07` | 零命中垃圾文本 `"zzzzzz qwerty 123456 !!! ???"`：`hasDirectMatch === false`、`trackWeights: []`、`matchedKeywords: []`，`8` 题全部 `isFallback: true` 且严格按 `Red → Yellow → Unseen → Green` 排序，`ammoCards: []`，写入诚实 `fallbackNotes` | **PASS** |
| `ADV7-08` | 空题库（`0` 题）、极小题库（`3` 题有效题 + 空 ID + 重复 ID `Q-DUP`）：排除空 ID、保留首条重复题、优雅收缩为 `3` 题并写入收缩说明 | **PASS** |
| `ADV7-09` | 确定性审计：重复调用结果 `deepEqual` 完全一致；源码正则确认 `src/jdPrep.ts` 零 `Math.random()`、零 `fetch()`、零 `child_process`/`spawn()` | **PASS** |
| `ADV7-10` | `QA6-02` `bankSig` 全量 FNV-1a 校验：题库长度与首尾 ID 不变时，中间题 ID 替换、ID 顺序对调、弹药卡 `doNotCite` 翻转、`tier` 变更 4 种场景均导致 `bankSig` 立即变化并失效缓存 | **PASS** |
| `ADV7-11` | `makeSlotPreservingDraft`：同时验证 `startDailySprintSession` 与 `loadQuestionsForRemediation`（含重复 ID）保留重叠题非空 `draft`/`followUpDraft`，忽略纯空白草稿，且将旧 `status: "error"` / `errorMessage` 干净重置为 `"idle"` | **PASS** |
| `ADV7-12` | `l2BufferLines` 仅含 1 条时安全返回 1–2 条不重复、不报错 | **PASS** |

补充探针（`tokenMatchesText` 4 字符边界行为）：
- `go in good`: `false`、`ai in main`: `false`、`vr in every`: `false`、`ci in decision`: `false`、`cd in code`: `false`
- **`eval in retrieval`: `true`**、**`eval in medieval`: `true`**（已记录为 `QA7-01` `MINOR`）

---

## 3. Playwright Headless Chrome Audit（`tests/e2e/stage7-adversarial.e2e.mjs`）

覆盖视口 × 主题：`1440×900` & `1024×768` × `Light` / `Dark`（4 矩阵）

实测结果 JSON：
```json
{
  "ok": true,
  "qa601": true,
  "qa603Checked": true,
  "qa604": true,
  "trackBCheck": {
    "qCount": 8,
    "ammoCount": 3,
    "allSafeAmmo": true,
    "l2Count": 2,
    "hasTrackBPill": true
  },
  "draftSeededInSession": true,
  "draftSurvived": true,
  "targetQid": "Q-090",
  "consoleErrors": 0,
  "pageErrors": 0,
  "externalRequests": 0,
  "dialogs": 0
}
```

逐项验证明细：
1. **`QA6-01` 关闭确认（Live）**：`DailySprintCard` `[role="list"]` 内全部冲刺项外层为 `<div role="listitem">`，内层 `<button>` 无 `role="listitem"` 覆盖，保持原生 `button` 可访问角色。
2. **`QA6-03` 关闭确认（Live）**：发起一场模考并提前交卷生成报告详情，全部 `4` 个 `.cd-mock-kpi-val` 同时具备 `cd-tabular` 类与计算样式 `tabular-nums`。
3. **`QA6-04` 关闭确认（Live）**：切至 `SidebarApp`，输入草稿 `"QA7 sidebar draft keep me"` 并注入 `forceCurrentSlotError("")`（空 `errorMessage`）；红框 `.cd-sb-error-banner[role="alert"]` 正常呈现兜底文案「批改遇到未知错误，请重试或切换评分通道」与内联按钮 **`切换评分通道`**；点击后引擎标签确已翻转且草稿无损保留。
4. **`JdPrepPanel` 双预设与交互**：
   - 折叠条 `aria-expanded` 正确在 `"false" ↔ "true"` 切换；
   - 点击 `Track B · XR / AI 眼镜测开` 自动展开，渲染 `Track B` 权重胶囊、`8` 题、`3` 张非 `doNotCite` 弹药（逐项断言 `data-ammo-donotcite="false"`）、`2` 句 L2 英语；
   - 点击 `Track D · AI Agent 评测与安全` 渲染 `Track D` 权重胶囊；
   - `复制 48h 备战清单 Markdown` **成功态**：`window.__cdCopiedText` 以 `---\ntype: jd-48h-prep` 开头，渲染 `.cd-copy-feedback.is-ok[role="status"]`；
   - `复制 48h 备战清单 Markdown` **失败态**（`clipboard.writeText` reject 且 `execCommand` 返回 `false`）：渲染 `.cd-copy-feedback.is-error[role="alert"]`，零未捕获异常、零弹窗；
   - **XSS JD 输入**：注入 `<img src=x onerror="window.__xssFired=true;alert(1)"> <script>window.__xssFired=true;</script>` 后 `window.__xssFired === false`、`dialogs: 0`；
   - **超长截断 DOM 提示**：粘贴 `27,000` 字符后 `[data-testid="jd-char-count"]` 显示 `（已截断）`；
   - **两步草稿保护实测**：将 `Track B` 突击包首题 `Q-090` 装入 Studio 并写入草稿 `"QA7 JD load draft survive!"`，返回 `题库总览` 重新点击 `Track B` 预设并再次点击 `一键装入精练台开刷`，确认 `Q-090` 草稿完整保留。
5. **4 矩阵布局与卫生**：`1440×900` / `1024×768` × `Light` / `Dark` 下均满足 `scrollOverflow <= 1px`、`nakedSelects: 0`、`nestedButtons: 0`、`unlabeledIconButtons: 0`、`overriddenButtonRoles: 0`，且 `.cd-coach-orb` / `.cd-dock` 与 `JdPrepPanel` 可见按钮零像素重叠（`overlap === 0`）。

---

## 4. `jhua-ui-ux` Compliance Scan（静态 + DOM）

扫描范围：`src/jdPrep.ts`、`src/ui/JdPrepPanel.tsx`、`src/ui/DailySprintCard.tsx`、`src/ui/SidebarApp.tsx`、`src/ui/MockInterviewTab.tsx`

- 正则静态扫描 `<select`、`alert(`、`confirm(`、`prompt(`、`dangerouslySetInnerHTML`、`innerHTML`、`Math.random(`、`fetch(`、`child_process`、`spawn(`：**0 命中**。
- 可访问性：折叠控件带 `aria-expanded` 与 `aria-controls`；JD `<textarea>` 带 `aria-label`；复制状态使用 `role="status" aria-live="polite"` / `role="alert"`；`DailySprintCard` 恢复原生 `button` 语义；`SidebarApp` 报错横幅使用 `role="alert"` 且内联切换按钮具备带目标通道的 `aria-label`。
- 数字排版：`.cd-mock-kpi-val`、字符计数、赛道权重值、命中词数、题号与按钮内题数均已应用 `cd-tabular` / `tabular-nums`。
- 颜色语义：回退/错误/已截断/待核实/已完成均同时搭配文本徽章或图标，不仅靠颜色传递状态。

---

## 5. Real `agy.exe` Smoke Check

- 按本阶段任务约定：**Deferred to Stage 8 / 独立窗口**（Stage 7 未改动 `src/engine.ts`；Stage 6 已完成真实 `agy.exe` 端到端冒烟验证）。

---

## 6. Obsidian Vault Read-Only Integrity Check

| 只读真源文件 | 基线长度 / UTC | 当前实测长度 / UTC | 结果 |
| --- | --- | --- | --- |
| `02-Areas/04-工作领域/01-工作参考/职业OS/_drill_data/progress.json` | `97166` / `2026-12-23T10:01:33.5309197Z` | `97166` / `2026-12-23T10:01:33.5309197Z` | **EXACT MATCH** |
| `02-Areas/04-工作领域/01-工作参考/职业OS/05-面试题库/00-高频面试刷题总表.md` | `32687` / `2026-12-21T15:14:44.0540641Z` | `32687` / `2026-12-21T15:14:44.0540641Z` | **EXACT MATCH** |

---

## 7. Stage 6 遗留项关闭状态 & 新发现项

### 7.1 Stage 6 `MINOR` 关闭核验
| 编号 | 状态 | 实测依据 |
| --- | --- | --- |
| `QA6-01` | **CLOSED** | `DailySprintCard` 按钮外包 `<div role="listitem">`，按钮无 `role="listitem"` 覆盖 |
| `QA6-02` | **CLOSED** | `ADV7-10` 实测中间题替换、顺序对调、`doNotCite` 翻转、`tier` 变更均刷新 `bankSig` |
| `QA6-03` | **CLOSED** | Playwright 实测 4 个 `.cd-mock-kpi-val` 计算样式均含 `tabular-nums` |
| `QA6-04` | **CLOSED** | Playwright 实测空 `errorMessage` 渲染兜底红框与 `切换评分通道` 按钮且保留草稿 |

### 7.2 Stage 7 新发现项（均为非阻塞 `MINOR`）
| 编号 | 严重度 | 位置 | 问题描述与复现 | 根因与修复建议 |
| --- | --- | --- | --- | --- |
| `QA7-01` | `MINOR` | `src/projectAmmoParser.ts:792` / `src/jdPrep.ts:172` | 4 字符英文关键词 `"eval"` 绕过 `length <= 3` 的词边界判断，回退为 `.includes("eval")`；实测 `tokenMatchesText("information retrieval system", "eval") === true`、`tokenMatchesText("medieval history", "eval") === true`。在含 `retrieval`（RAG 常见词）但无独立 `eval` 的 JD 中会多标一个 `eval` 关键词。 | `tokenMatchesText` 仅对 `length <= 3` 纯字母数字词施加 `(?<![a-z0-9_])...(?![a-z0-9_])`；建议在 `jdPrep.ts` 或词边界判断中将纯字母关键词阈值放宽或为 `"eval"` 增加独立词边界匹配（同时不影响 `"evaluate"`/`"evaluation"` 可单独保留 `"evaluation"`）。 |
| `QA7-02` | `MINOR` | `src/ui/JdPrepPanel.tsx:86-93` | `handleClear` 重置 `copyState` 为 `"idle"`，但未清理仍处于 2.5s 倒计时中的 `copyTimerRef.current`。由于 `handleCopyMarkdown` 与组件卸载均会清理该定时器，不会引发实际崩溃或错态，但属于可顺手收紧的定时器卫生细节。 | 在 `handleClear` 顶部补上 `if (copyTimerRef.current !== null) { window.clearTimeout(copyTimerRef.current); copyTimerRef.current = null; }`。 |
| `QA7-03` | `MINOR` | `src/ui/MockInterviewTab.tsx:552` | Stage 7 已按 `QA6-04` 修复 `SidebarApp.tsx` 的空 `errorMessage` 兜底展示；`MockInterviewTab.tsx` 模考作答区仍为 `slot.status === "error" && slot.errorMessage`（既有代码一致性观察，非 Stage 7 回归）。 | 后续打磨时可复用与侧栏一致的兜底报错文案，避免极端路径下模考区静默隐藏错误框。 |

---

## 最终判定

**`VERDICT: PASS`**（0 `BLOCKER`, 0 `MAJOR`, 3 `MINOR` 建议优化项）

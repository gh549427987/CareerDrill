# Gate 2 对抗质检报告 — Wave 5 / Stage 13 (`014-pre-interview-onepager-and-chaos-e2e`, `v4.4.0`)

- **审计日期**：`2027-01-01`
- **审计分支**：`feat/v4-studio`（基线 `0af1c04`，工作区含 Stage 13 未提交改动）
- **目标版本**：`package.json` = `4.4.0` / `manifest.json` = `4.4.0`（一致）
- **审计角色**：`adversarial-qa`（只读审查 + 独立测试脚本，未触碰 `src/` / `preview/` / `styles.css` / `scripts/` / `specs/` / Vault）
- **审查范围**：`src/cheatSheet.ts`、`src/ui/CheatSheetModal.tsx`、`src/shortcuts.ts`、`src/ui/OralFrameworkDrawer.tsx`、`src/ui/StudioTab.tsx`、`src/ui/WorkspaceApp.tsx`、`tests/e2e/chaos-monkey.e2e.mjs`、`styles.css`（overlay z-index 与 modal 布局）、`package.json`、`manifest.json`、`tests/stage11-adversarial.test.mjs` diff。

---

## 1. 六维审计结果总览

| 维度 | 检查项 | 结果 | 关键指标 / 证据 |
| --- | --- | --- | --- |
| 1. Build & Test Gate | `typecheck` / `build` / `build:preview` / `npm test` / `test:e2e` / `test:chaos` / `CHAOS_SEED=777` | **PASS** | `tsc` 0 error；`main.js` & `preview/dist/bundle.js` (1280504B, 0 unresolved)；`npm test` **`324/324`**（0 fail / 0 skip）；`test:e2e` 全绿；`chaos-monkey` 种子 `20261231` 与 `777` 全绿；`tests/stage11-adversarial.test.mjs` 仅将硬编码 `4.2.5` 改为 SemVer `>= 4.2.5` 且强制双文件一致，无跳过/削弱用例 |
| 2. Adversarial DDT 单测 | `tests/stage13-adversarial.test.mjs`（10 项红队用例） | **PASS (with 1 MINOR repro)** | 9/10 通过；`S13-ADV-09` 捕获 `clampText` 在 4 字节 emoji 边界切出孤立 UTF-16 高代理项（`MINOR` `QA13-01`）。XSS / `<img onerror>` / `<script>` / `<svg>` / `\r\n` 伪造标题 / 20KB 极值 (`1.16ms`) / 孤儿 `Q-999` / 空白 `softRules` / `doNotCite` 严格排除 / `待核实` 保留 / 16 态 `Escape` 真值表 + IME / 剪贴板 resolve & reject / 原型键 & 不可变性全部通过 |
| 3. Playwright Headless Chrome | `tests/e2e/qa-stage13-audit.mjs` + 双种子 `chaos-monkey.e2e.mjs` | **PASS** | 3 套主题（`porcelain` / `sage` / `azure`）× Light/Dark × 2 视口（`1440×900` / `1024×768`）= **12/12 矩阵零水平溢出**（document/dialog/body）；`0 console.error`、`0 pageerror`、`0 nativeDialogs`；`orbDockOverlap === 0`；剪贴板 resolve/reject + 单句 L2 复制 reject 内联反馈正常；`studio`/`drawer` 双入口焦点陷阱与焦点归还正常；3 层 `Esc` 栈（`ShortcutCheatDialog` → `CheatSheetModal` → `AiCoachOrb`）逐层关闭正常；`analytics` 最大 canvas = 4，退出后 `finalCanvasCount = 0` |
| 4. `jhua-ui-ux` 合规扫描 | 静态 + 运行时 DOM 审计 | **PASS (1 MINOR)** | 零裸 `<select>`、零 `alert(` / `confirm(` / `prompt(`、零 `dangerouslySetInnerHTML` / `innerHTML` / `outerHTML`、零嵌套 `<button>`、零未标注图标按钮；`.cd-tabular` 计算样式均为 `tabular-nums`；z-index 分层与 `shortcuts.ts` 严格一致（`90` > `88` > `80` > `60` > `50`）；发现 `StudioTab.tsx`「口语框架」切换按钮缺少 `aria-expanded`（`MINOR` `QA13-02`） |
| 5. Real `agy.exe` Smoke Check | 本轮未要求调用 | **N/A (NOT REQUESTED)** | Stage 13 仅涉及纯前端合成器、模态 UI 与隔离沙盒混沌 E2E，契约明确禁止在混沌测试中调用真实 `agy.exe` |
| 6. Obsidian Vault 只读完整性 | 基线 byte length & `LastWriteTimeUtc` + 30 文件 SHA-256 | **PASS** | `progress.json`：`97166` / `2026-12-23T10:01:33.5309197Z`（**0 漂移**）；`00-高频面试刷题总表.md`：`32687` / `2026-12-21T15:14:44.0540641Z`（**0 漂移**）；双种子 chaos-monkey 均报告 `PASS (30 files, 0 byte drift)` |

---

## 2. 执行命令与原始摘要

1. `npm run typecheck; npm run build; npm run build:preview` → Exit `0`（`preview/dist/bundle.js` = `1280504 bytes`, `0 unresolved requires`）。
2. `npm test` → Exit `0`（`tests 324 / pass 324 / fail 0 / skipped 0 / todo 0`, `1165.024ms`）。
3. `npm run test:e2e` → Exit `0`（`ALL Stage 0–10 checks PASSED (0 console.error, 0 pageerror, 0 external requests)`，含 Stage 11 Focus Trap & Cross-view Tab Sync）。
4. `npm run test:chaos`（默认种子 `20261231`）→ Exit `0`：
   ```json
   {
     "status": "PASS",
     "seed": 20261231,
     "totalActions": 107,
     "tabsVisited": 29,
     "themeVariantsChecked": 8,
     "viewSwitches": 12,
     "shortcutBursts": 50,
     "mockFlips": 3,
     "dialogsTested": 5,
     "analyticsMaxCanvases": 4,
     "finalCanvasCount": 0,
     "vaultCheck": "PASS (30 files, 0 byte drift)",
     "durationMs": 14626
   }
   ```
5. `$env:CHAOS_SEED = "777"; node tests/e2e/chaos-monkey.e2e.mjs` → Exit `0`：
   ```json
   {
     "status": "PASS",
     "seed": 777,
     "totalActions": 107,
     "tabsVisited": 25,
     "themeVariantsChecked": 14,
     "viewSwitches": 12,
     "shortcutBursts": 46,
     "mockFlips": 3,
     "dialogsTested": 5,
     "analyticsMaxCanvases": 4,
     "finalCanvasCount": 0,
     "vaultCheck": "PASS (30 files, 0 byte drift)",
     "durationMs": 13742
   }
   ```
6. `node tests/e2e/qa-stage13-audit.mjs` → Exit `0`（12/12 主题×视口矩阵、`clipboardResolve/Reject`、`l2SingleCopyReject`、`focusRestoreStudio/Drawer`、`threeLayerEscape`、`orbDockOverlap: 0`、`0 console.error`、`0 pageerror`、`0 nativeDialogs`）。
7. `node --test tests/stage13-adversarial.test.mjs` → Exit `1`（9 pass, 1 fail：`S13-ADV-09` 精确复现 `MINOR` `QA13-01`）。

---

## 3. 发现缺陷清单（0 BLOCKER / 0 MAJOR / 5 MINOR）

| ID | 级别 | 位置 | 描述与复现 | 根因与修复建议 |
| --- | --- | --- | --- | --- |
| `QA13-01` | `MINOR` | `src/cheatSheet.ts:154` | `clampText` 在 4 字节 emoji / 增补字符跨截断边界时产生孤立 UTF-16 高代理项（如 `"\ud83d…"`）。复现：`node --test tests/stage13-adversarial.test.mjs`（`S13-ADV-09`）。 | `String.prototype.slice` 按 UTF-16 code unit 截断。建议改用 `Array.from(normalized)` 按 Unicode code point 截断，或在末尾剥离 `/[\uD800-\uDBFF]$/`。 |
| `QA13-02` | `MINOR` | `src/ui/StudioTab.tsx:222-229` | 「口语框架」可折叠抽屉切换按钮缺失 `aria-expanded` 属性。复现：`node tests/e2e/qa-stage13-audit.mjs` 输出 `findings[0]`。 | 按钮仅切换 `showFrameworkDrawer` 样式与显隐，未声明展开状态语义。建议增加 `aria-expanded={showFrameworkDrawer}`。 |
| `QA13-03` | `MINOR` | `src/cheatSheet.ts:229-230` | 当调用方传入 `maxPitfalls: NaN` 或 `maxAmmo: NaN` 时，返回空数组 `[]` 而非回退默认值 `5`。 | `Math.floor(NaN)` 得 `NaN`，`.slice(0, NaN)` 等价 `.slice(0, 0)`。建议先判 `Number.isFinite(raw) ? raw : 5`。 |
| `QA13-04` | `MINOR` | `src/ui/CheatSheetModal.tsx:496` | 若多条无 `id` 的脏 `softRules` 具有相同 `scope` 与 `point`（不同 `questionId` 或 `note`），React `key` 会冲突。 | 兜底键 `rule.id \|\| "${rule.scope}-${rule.point}"` 缺少区分维度。建议拼上 `rule.questionId ?? ""` 与索引 `idx`。 |
| `QA13-05` | `MINOR` | `src/cheatSheet.ts:239, 441` | 若 `questions` 数组混入 `null` 或空 `id` 脏元素，`snapshotCounts.totalQuestions` 仍计入原数组长度，而 `redCount + yellowCount + greenCount` 与遍历计数会忽略脏元素。 | 直接使用 `questions.length`。建议改为统计有效题目数 `validQuestionCount`。 |

> **补充观察（INFO，非缺陷）**：
> - `CheatSheetModal.tsx` 在弹窗重新打开时已重置 `copyState`/`copyMsg`，若同时清理 `copyTimerRef`/`lineCopyTimerRef` 可避免极短时间内重开弹窗时旧定时器多触发一次空状态重置。
> - 本次新增的独立 QA 脚本为 `tests/stage13-adversarial.test.mjs` 与 `tests/e2e/qa-stage13-audit.mjs`；未修改 `package.json` 中的 `npm test` 脚本。

---

## 4. 最终判定

- `BLOCKER`：`0`
- `MAJOR`：`0`
- `MINOR`：`5`（均不阻断发布，建议下个小补丁顺手收口）

**VERDICT: PASS**

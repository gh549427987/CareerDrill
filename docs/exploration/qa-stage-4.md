# Gate 2 对抗质检报告 — Stage 4（`005-jhua-ui-ux-signature-upgrade`）

- **审计角色**：`adversarial-qa`（Gate 2 Red-Team QA）
- **审计时间**：`2026-12-31`（UTC+0）
- **目标分支 / 工作区**：`feat/v4-studio` @ `D:\deepseek-workspace\CareerDrill`
- **对照 Spec**：[specs/005-jhua-ui-ux-signature-upgrade/spec.md](../../specs/005-jhua-ui-ux-signature-upgrade/spec.md)
- **新增质检资产**：
  - [tests/stage4-adversarial.test.mjs](../../tests/stage4-adversarial.test.mjs)
  - [tests/e2e/stage4-qa-audit.mjs](../../tests/e2e/stage4-qa-audit.mjs)

---

## 一、6 维审计总览

| 维度 | 结论 | 核心指标 / 证据 |
| --- | --- | --- |
| 1. Build & Test Gate | `PASS` | `typecheck` / `build` / `build:preview` / `npm test`（`138/138`，0 skipped）/ `npm run test:e2e` 全绿；`tests/e2e/preview.e2e.mjs` 仅更新按钮文案 `"收起后台批改队列"` → `"收起任务队列"`，无削弱断言 |
| 2. Adversarial DDT Unit/Contract | `FAIL` | `9` 项红队单测：`6 pass / 3 fail`（命中 **`QA4-01`**、`QA4-02`、`QA4-05` 真实代码缺陷） |
| 3. Playwright 12-Matrix Audit | `PASS`（几何/图表/核心流） / `FAIL`（DOM 扫描 + 悬停 Bug） | `3 主题 × 2 模式 × 2 视口 = 12` 组合 **`0` 失败**（`overlapArea === 0`，`0` 溢出）；ECharts **`4/4` 独立像素哈希**；`0 console.error` / `0 pageerror` / `0` 外网请求 / `0` 原生弹窗；但 **实机复现 `QA4-01`** 与 **4 处缺失 `aria-label` + `.cd-tabs-badge` 缺 `tabular-nums`** |
| 4. `jhua-ui-ux` Compliance Scan | `WARN`（含 Minor 项） | `0` 裸 `<select>`、`0` 嵌套 `<button>`（含 `MockInterviewTab`）、`0` `alert/confirm/prompt`、`0` `dangerouslySetInnerHTML`、`0` Google Fonts CDN、`0` 缺失 `aria-expanded`、`0` Emoji 按钮、`prefers-reduced-motion` 收敛为 `1e-05s`；待补 4 处 `aria-label` 与 `.cd-tabs-badge` `tabular-nums` |
| 5. Real `agy.exe` Smoke Check | `SKIPPED（按指令）` | Stage 3 刚完成 `agy.exe` 实测（`SUCCESS` 23.31s）；Stage 4 未改动 `buildDrillPrompt()`，`inspectEngineHealth()` 为纯健康探测函数 |
| 6. Obsidian Vault Read-Only Check | `PASS` | `progress.json`：`97166` bytes / `2026-12-23T10:01:33.5309197Z`（零漂移）；`00-高频面试刷题总表.md`：`32687` bytes / `2026-12-21T15:14:44.0540641Z`（零漂移） |

---

## 二、已验证通过项（Evidence）

1. **Build & 基线测试**：
   - `npm run typecheck` (`tsc --noEmit`)：exit `0`
   - `npm run build` (`node esbuild.config.mjs`)：exit `0`
   - `npm run build:preview` (`node esbuild.preview.mjs`)：`1158931 bytes`，`0 unresolved requires`
   - `npm test`：**`138 pass / 0 fail / 0 skipped`**
   - `npm run test:e2e`：**ALL Stage 0 + Stage 1 + Stage 2 + Stage 3 + Stage 4 checks PASSED**
2. **12 组合全矩阵非重叠与精确令牌（`tests/e2e/stage4-qa-audit.mjs`）**：
   - 覆盖 `porcelain` / `sage` / `azure` × `light` / `dark` × `1440×900` / `1024×768` = **12 组合**，在 `刷题工作台`（展开 `.cd-dock` + 滚动到底部）及 `外企英语`（滚动到底部）：
     - `matrixFailuresCount: 0`
     - `overlapArea(dock, orb) === 0`，`overlapArea(dock, submitBtns) === 0`，`overlapArea(orb, submitBtns) === 0`
     - `dock.left <= 32`，`viewportWidth - orb.right <= 32`，`orb === 48×48`
     - 全部 6 组 CSS 变量（`--background` / `--primary` / `--card` / `--border`）逐项匹配 FR-001 令牌表
     - 零水平溢出（`docOverflow <= 1`, `paneOverflow <= 1`）
3. **ECharts 实时主题重绘（Canvas SHA-256 像素指纹）**：
   - `porcelain/light`: `7d11b8ccbbf4`（4 canvas）
   - `sage/dark`: `40fad21e8b87`（4 canvas）
   - `azure/light`: `2d0c4411c48c`（4 canvas）
   - `azure/dark`: `ab98c083614e`（4 canvas）
   - **`4/4` 哈希互异**，实时重绘真实生效。
4. **`AiCoachOrb`、`ShortcutCheatDialog` 与 Escape 分层**：
   - `Ctrl+K` 正确展开 `#cd-ai-coach-panel`，切换为 `agy-cli` 显示 `"预览沙盒禁调本地 agy.exe"` + `"严禁静默降级"`，engine 保持 `agy-cli`（**零静默降级**）。
   - 同时打开 `AiCoachOrb` 与 `ShortcutCheatDialog` 后：第 1 次 `Esc` 仅关 `ShortcutCheatDialog`（`{ shortcutOpen: false, orbOpen: true }`）；第 2 次 `Esc` 关 `AiCoachOrb` 并将焦点归还 `.jhua-fab-orb`（`activeElIsOrb: true`）。
   - 在作答 `<textarea>` 内输入 `"Why? Really?"` **不会**误触 `ShortcutCheatDialog`。
5. **`prefers-reduced-motion: reduce`**：
   - 实测 `getComputedStyle(.jhua-fab-orb).transitionDuration === "1e-05s"`，`getComputedStyle(.cd-app).transitionDuration === "1e-05s"`。
6. **对抗单测通过项（`tests/stage4-adversarial.test.mjs`）**：
   - `Adv-1`：`normalizeUiThemePreset()` 安全拦截 `"__proto__"`、`"constructor"`、`"prototype"`、`"toString"`、`Object.create(null)`、`Symbol(...)` 等全部恶意/脏值并回退 `"porcelain"`。
   - `Adv-2` & `Adv-3`：`DockTtlTimer` 对 double-pause、resume-without-pause、cancel-during-pause、`0/-1/NaN/Infinity` delay、clock-jump clamp、暂停态重启（15s→30s）均行为精确。
   - `Adv-4`：`shortcuts.ts` 对 `<input>/<textarea>/<select>/contenteditable/role="textbox"/closest()` 均正确防护，`Alt+0/8/9` 及越界 `availableTabs` 安全返回 `null`。
   - `Adv-6`：`buildNonSpoilerHint()` 严格防剧透（不泄露 `coreConclusion`/`actionHooks`/`followUpDefenses`/`pitfallBoundary`/`l2English`/`anchor`），20KB + Emoji + XSS 载荷安全截断且零覆盖追加。
   - `Adv-7`：`inspectEngineHealth()` 在 `agy-cli` 缺失/路径无效/沙盒、`llm-api` 全缺/空白字段下均显式报错并附 `"严禁静默降级"`。

---

## 三、缺陷清单（按严重度排序）

### `MAJOR` — `QA4-01`：`TaskQueueDock` 关闭时未重置 `hoverPausedRef`，导致后续任务 TTL 自动收起永久卡死
- **位置**：[src/ui/TaskQueueDock.tsx](../../src/ui/TaskQueueDock.tsx)（`hoverPausedRef` 第 41 行，`useEffect` 第 69–85 行，收起分支第 107–146 行）
- **根因**：鼠标悬停展开态 `.cd-dock` 时 `onMouseEnter` 将 `hoverPausedRef.current` 置为 `true`。此时点击 `×`（`收起任务队列`）或 `清空已完成任务`，组件卸载展开态 `<div>`（改为渲染 `.cd-dock-pill` 或 `null`），**浏览器不会触发 `onMouseLeave`**，`hoverPausedRef.current` 永久停留在 `true`。下次新任务入队自动展开并完成时，`useEffect` 执行 `timer.start(delayMs); if (hoverPausedRef.current) timer.pause();`，导致自动收起倒计时**在鼠标完全不在浮层上时也被立即永久暂停**。
- **复现步骤（已实机 Playwright 复现）**：
  1. 触发一次任务并等待完成（`data-ttl-active="true"`）。
  2. 悬停 `.cd-dock`（`data-ttl-paused="true"`）。
  3. 悬停状态下点击 `收起任务队列` (`×`)。
  4. 将鼠标移走至 `(900, 120)`。
  5. 再触发一次任务并等待完成 → 实测输出：
     `{"pausedWhileHover":"true","pausedWithoutHover":"true","reproduced":true}`
- **单测证据**：`tests/stage4-adversarial.test.mjs` → `Adv-9` FAIL。
- **建议修复**：在 `useEffect` 的 `if (!hasTasks || ctrl.dockCollapsed)` 分支中同步重置 `hoverPausedRef.current = false;`（并可在 `×` 按钮 `onClick` 中同样归零）。

### `MAJOR` — `QA4-02`：`hexToRgba()` 正则误放行 4/5 位十六进制色值，生成 `rgba(...,NaN,...)`
- **位置**：[src/chartOptions.ts](../../src/chartOptions.ts)（`hexToRgba` 第 174 行、`readChartThemeTokens` 第 155–158 行）
- **根因**：
  1. `hexToRgba` 使用 `/^[0-9a-fA-F]{3,6}$/`，会放行长度为 `4` 或 `5` 的色值（例如 CSS Color 4 合法短写 `#1234` / `#ffff` 或损坏的 `#12345`）。由于仅对 `length === 3` 做了展开，`full.slice(4, 6)` 为空串 → `parseInt("", 16)` 返回 **`NaN`**，最终向 ECharts `areaStyle.color` 注入非法色值 **`rgba(18,52,NaN,0.24)`**。
  2. `readChartThemeTokens` 的 `pick()` 仅判空，未拦截明显非法值（如 `"NaN"`、`"undefined"`、`"#zzzzzz"`）。
- **复现步骤**：`node --test tests/stage4-adversarial.test.mjs` → `Adv-8` FAIL（`radar4.includes("NaN") === true`）。
- **建议修复**：将正则收紧为 `/^(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/`（如需支持 4/8 位 hex 须显式解析 alpha 通道）；在 `pick()` 中增加基础色值合法性校验，异常时安全回退 `fallback`。

### `MINOR` — `QA4-03`：`刷题工作台` 4 个纯图标按钮缺失 `aria-label`（仅设 `title`）
- **位置**：
  - [src/ui/shared.tsx](../../src/ui/shared.tsx) 第 177–194 行（`StopwatchPill`：`开始计时`/`暂停计时`、`重置计时`）
  - [src/ui/WorkspaceApp.tsx](../../src/ui/WorkspaceApp.tsx) 第 2231–2237、2267–2273 行（MOC 胶囊：`回到顶部`、`直达底部`）
- **复现**：`node tests/e2e/stage4-qa-audit.mjs` DOM 扫描在 `刷题工作台` 命中 4 项 `unlabeledIconButtons`。
- **建议修复**：为上述 4 个 `<button>` 补齐与 `title` 一致的 `aria-label`。

### `MINOR` — `QA4-04`：`.cd-tabs-badge` 未启用 `tabular-nums`
- **位置**：[styles.css](../../styles.css) 第 936 行（`.cd-tabs-badge`）、[src/ui/primitives.tsx](../../src/ui/primitives.tsx) 第 115 行
- **复现**：Playwright 全 7 Tab 扫描均报告 `fontVariantNumeric: "normal"`。
- **建议修复**：为 `.cd-tabs-badge`（以及建议同步核查 `.cd-stopwatch-time` 等计时类）添加 `font-variant-numeric: tabular-nums;`。

### `MINOR` — `QA4-05`：快捷键分发未检查 `event.isComposing`（IME 输入法组合态）
- **位置**：[src/shortcuts.ts](../../src/shortcuts.ts) 第 116–123 / 189–192 行、[src/ui/WorkspaceApp.tsx](../../src/ui/WorkspaceApp.tsx) 第 480–507 行
- **复现**：`tests/stage4-adversarial.test.mjs` → `Adv-5` FAIL。
- **建议修复**：在 `ShortcutKeyInput` 增加 `isComposing?: boolean`，并在 `resolveShortcutAction()` 顶部及 `WorkspaceApp` 的 `onKeyDown` 中提前返回 `null` / `return`。

### `MINOR` — `QA4-06`：细节改进建议（非阻断）
1. [src/ui/AiCoachOrb.tsx](../../src/ui/AiCoachOrb.tsx) 第 117–121 行：`hasError` 为真时 `orbClasses` 重复包含两次 `"has-notice"`。
2. [src/ui/TaskQueueDock.tsx](../../src/ui/TaskQueueDock.tsx) 第 287 行：`.cd-dock-item` 为可点击 `<div>`，缺少 `role="button"` / `tabIndex={0}` / 键盘回车处理。
3. [src/ui/WorkspaceApp.tsx](../../src/ui/WorkspaceApp.tsx) 第 2310 行：在 `外企英语` Tab 下 `AiCoachOrb` 仍接收 Studio 的 `q`，而非 `EnglishL2Tab` 当前选中的 L2 题目。
4. [src/ui/MockInterviewTab.tsx](../../src/ui/MockInterviewTab.tsx) 第 660–664 行：模板卡片统计文本（非按钮 `<span>`）仍含 `🔴` / `🟡` / `⬜` Emoji，可考虑统一为语义小圆点。

---

## 四、修复复测入口

`plugin-developer` 完成 `QA4-01`、`QA4-02`（及可选 `QA4-03`～`QA4-05`）修复后，执行以下复测命令确认全绿：

```powershell
npm run typecheck; npm run build; npm run build:preview; npm test; node --test tests/stage4-adversarial.test.mjs; node tests/e2e/stage4-qa-audit.mjs; npm run test:e2e
```

---

**最终结论（0 BLOCKER / 2 MAJOR / 4 MINOR）**：

`VERDICT: FAIL`

---

## Fix Round 1 Re-Audit

- **复审时间**：`2026-12-31`（UTC+0）
- **复审角色**：`adversarial-qa`（Gate 2 Red-Team QA）

### 一、全量命令与门禁结果

| 检查项 | 结果 | 详情 |
| --- | --- | --- |
| `npm run typecheck` | `PASS` | `tsc --noEmit` exit `0` |
| `npm run build` | `PASS` | `esbuild.config.mjs` exit `0` |
| `npm run build:preview` | `PASS` | `1160163 bytes`，`0 unresolved requires` |
| `npm test` | `PASS` | **`138 pass / 0 fail / 0 skipped`** |
| `node --test tests/stage4-adversarial.test.mjs` | `PASS` | **`9 pass / 0 fail`**（含 `Adv-5`、`Adv-8`、`Adv-9` 全绿） |
| `node tests/e2e/stage4-qa-audit.mjs` | `PASS` | `domIssuesCount: 0`、`matrixFailuresCount: 0`、`hoverPausedStaleBug.reproduced: false`、`consoleErrors: []`、`pageErrors: []`、`externalReqs: []`、`dialogEvents: []`；ECharts `4/4` 独立像素哈希 |
| `npm run test:e2e` | `PASS` | **ALL Stage 0 + Stage 1 + Stage 2 + Stage 3 + Stage 4 checks PASSED** |
| Obsidian Vault 只读指纹校验 | `PASS` | `progress.json`：`97166` / `2026-12-23T10:01:33.5309197Z`；`00-高频面试刷题总表.md`：`32687` / `2026-12-21T15:14:44.0540641Z`（零漂移） |

### 二、缺陷闭环核验

| 编号 | 级别 | 状态 | 核验证据 |
| --- | --- | --- | --- |
| `QA4-01` | `MAJOR` | `CLOSED` | [src/ui/TaskQueueDock.tsx](../../src/ui/TaskQueueDock.tsx) 第 56/64/76/167 行在收起/卸载/清空时均重置 `hoverPausedRef.current = false`；`Adv-9` PASS；Playwright 实机复测 `{"pausedWhileHover":"true","pausedWithoutHover":"false","reproduced":false}` |
| `QA4-02` | `MAJOR` | `CLOSED` | [src/chartOptions.ts](../../src/chartOptions.ts) 收紧 `hexToRgba()` 正则为 `/^(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/` 并新增 `isValidCssColor()` 校验 `pick()`；`Adv-8` PASS，零 `NaN` 泄漏 |
| `QA4-03` | `MINOR` | `CLOSED` | Playwright 7-Tab DOM 扫描 `domIssuesCount: 0`（`unlabeledIconButtons: []`） |
| `QA4-04` | `MINOR` | `CLOSED` | Playwright 7-Tab DOM 扫描 `tabularCheck: []`（`.cd-tabs-badge` 已启用 `tabular-nums`） |
| `QA4-05` | `MINOR` | `CLOSED` | [src/shortcuts.ts](../../src/shortcuts.ts) 第 125/197 行与 [src/ui/WorkspaceApp.tsx](../../src/ui/WorkspaceApp.tsx) 第 535/556 行已防护 `isComposing`；`Adv-5` PASS |
| `QA4-06` | `MINOR` | `CLOSED` | [src/ui/AiCoachOrb.tsx](../../src/ui/AiCoachOrb.tsx) 第 118–123 行已去除重复 `"has-notice"`；[src/ui/TaskQueueDock.tsx](../../src/ui/TaskQueueDock.tsx) 第 292–308 行 `.cd-dock-item` 已补齐 `role="button"` / `tabIndex={0}` / `onKeyDown` |
| Coach P1：`ALT_TAB_ORDER` | `P1` | `CLOSED` | [src/shortcuts.ts](../../src/shortcuts.ts) 第 10–18 行与 `SHORTCUT_DEFINITIONS` 已对齐 7 Tab 实际渲染顺序（`studio → english → mock → history → bank → analytics → inbox`） |
| Coach P1：`BlindHintCollapse` remount | `P1` | `CLOSED` | [src/ui/SpokenGuidePanel.tsx](../../src/ui/SpokenGuidePanel.tsx) 第 108/117–123 行以 `prevToggleSignalRef = useRef(toggleSignal)` 初始化，重挂载不会误展开防剧透提示 |

**复审最终结论（0 BLOCKER / 0 MAJOR / 0 OPEN MINOR）**：

`VERDICT: PASS`

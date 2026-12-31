# Gate 2 对抗质检报告 — Stage 5（`006-candidate-deep-calibration-and-polish`）

- **审计角色**：`adversarial-qa`（Gate 2 Red-Team QA）
- **审计日期**：`2027-01-01`
- **审计目标**：`specs/006-candidate-deep-calibration-and-polish/spec.md`
- **分支 / 基线**：`feat/v4-studio`（`npm test` 基线 `147/147`）
- **改动范围约束确认**：仅新增 `tests/stage5-adversarial.test.mjs`、`tests/e2e/stage5-adversarial.e2e.mjs` 与本报告 `docs/exploration/qa-stage-5.md`；**未修改** `src/`、`preview/`、`styles.css`、`scripts/`、`specs/` 或 Obsidian 知识库任何文件。

---

## 一、6 维审计结果总览

| 维度 | 审计项 | 结果 | 关键证据 |
| --- | --- | --- | --- |
| 1 | Build & Test Gate | **PASS** | `typecheck` / `build` / `build:preview` (1,171,608B, 0 unresolved) / `npm test` **147/147** (0 skip/cancel/todo) / `npm run test:e2e` 全绿 |
| 2 | Adversarial DDT 单元与契约测试 | **PASS** | 新增 `tests/stage5-adversarial.test.mjs` **9/9 PASS**；独立 100Q/500A 压测 **`16.52ms`**（预算 `< 100ms`） |
| 3 | Playwright Headless Chrome 双视图审计 | **PASS** | 新增 `tests/e2e/stage5-adversarial.e2e.mjs` 全绿：12 组 `SidebarApp` 矩阵、XSS 惰性、6v5 隔离、5 轮切换 `0` 泄漏 `canvas`、`0` `console.error`、`0` `pageerror`、`0` 外网请求 |
| 4 | `jhua-ui-ux` 合规扫描（静态 + DOM） | **PASS**（含 3 项 `MINOR`） | `0` 裸 `<select>`、`0` `alert/confirm/prompt`、`0` `dangerouslySetInnerHTML`、`0` DOM 注入点、`tabular-nums` 计算样式生效、3 主题×双模令牌齐全 |
| 5 | Real `agy.exe` 冒烟 | **DEFERRED** | Stage 5 未改动 `src/engine.ts`；按协调约定延后至 Stage 6 终局里程碑统一执行 |
| 6 | Obsidian Vault 只读完整性校验 | **PASS** | 两份基线文件字节数与 UTC 时间戳**零漂移** |

---

## 二、分项核验明细

### 维度 1：Build & Test Gate
- `npm run typecheck`：退出码 `0`
- `npm run build`：退出码 `0`
- `npm run build:preview`：生成 `preview/dist/bundle.js`（`1171608 bytes`），`0 unresolved requires`
- `npm test`：`tests 147 | suites 7 | pass 147 | fail 0 | cancelled 0 | skipped 0 | todo 0`（`duration_ms 599.33ms`）
  - 其中 `tests/stage5-perf.test.mjs` 实测：`flatten=2.54ms | weekly=1.18ms | charts=0.83ms | diff(100Q)=3.04ms | ammo(100Q)=10.01ms | TOTAL=17.61ms`（远低于 `100ms` 预算）
- `npm run test:e2e`：Stage 0～5 全部检查项通过（`0 console.error`、`0 pageerror`、`0 external requests`、`0 ResizeObserver loop`）
- 确认 `package.json` 的 `test` 脚本仅追加了 `tests/stage5-perf.test.mjs`，未删除、跳过或弱化任何既有测试。

### 维度 2：Adversarial DDT 单元/契约测试（`tests/stage5-adversarial.test.mjs`）
运行命令：`node --test tests/stage5-adversarial.test.mjs` → **9/9 PASS（`222.00ms`）**

1. **`ADV-01` `selectBestDiffPair()` 畸形输入**：覆盖 `null`、`undefined`、字符串、对象、`[]`、单条 `[a]`、`[null, undefined]`、`[null, valid]` 及夹杂脏项时保留原始 `beforeIndex` / `afterIndex` 索引。全部通过。
2. **`ADV-02` 全相同记录**：`[same, same, same]` 返回 `beforeIndex=0, afterIndex=2`，无同下标自比较，`scoreDelta=0`、`textDiff.identical=true`。通过。
3. **`ADV-03` 同分决胜与乱序稳定性**：
   - 多条最低红题（同为 `3` 分）取最早 `red-early`；
   - 多条最高绿题（同为 `9` 分）取最新 `best-late`（而非回退的 `latest-regressed=5`）；
   - 无时间戳记录安全回退原下标顺序。通过。
4. **`ADV-04` 遗留缺省字段与极端分数**：覆盖负分 `-5/-1`、`0`、`10`、全 `10`、`score: NaN/Infinity/"10"`、非法日期 `"bad-date"`，无 `NaN` 泄漏。通过。
5. **`ADV-05` `computeTextDiff()` 左右重建不变式**：覆盖空串、纯空白、XSS（`<img src=x onerror=alert(1)>` / `<script>` / `javascript:`）、Emoji/ZWJ 组合字符（`🚀👨‍👩‍👧‍👦` / `𠮷野家`）及 `> 20KB` 超长文本截断。左右列拼接结果严格等于截断后的 `before`/`after`。通过。
6. **`ADV-06` `extractL2CueCards()` 6v5 错位（`Q-087`）**：含 `e.g.`、`libUE4.so` 缩写/文件名点号不误拆句；空白 `actionHooks` 被过滤；`zhHintsAligned === false`；所有 `bilingualLines[i].zhHint === undefined`；`standaloneZhHooks` 完整保留并剥离 Markdown 强调符（含第 4 条 `moss 37/38 eval`）。通过。
7. **`ADV-07` 1v0 / 0v5 / 3v3 均衡 / `standaloneZhHooks` XSS / `project-ammo` 兜底**：
   - `1v0`：`zhHintsAligned=false`、`standaloneZhHooks=undefined`（无空壳提示条）；
   - `0v5`（纯空白 `l2English`）：诚实走 `fallback`，无错误配对；
   - `3v3`：`zhHintsAligned=true`，保留 1:1 `zhHint`；
   - XSS 载荷以纯文本字符串安全保留，零 HTML 注入。通过。
8. **`ADV-08` 独立 100Q/500A 压测**：混入 XSS、Emoji、长重复中文与 12 张项目弹药卡，预热后单轮全管线（`flattenDrillHistory` + `buildWeeklyReport` + 4 个 ECharts option + 100 题 `default/best diff` + 100 题 `rankProjectAmmoForQuestion`）实测 **`16.52ms`**（`< 100ms`），零 `NaN`。通过。
9. **`ADV-09` 生命周期清理与静态安全契约**：核验 `EChartBox.tsx` cleanup 顺序调用 `themeObs.disconnect()` / `ro.disconnect()` / `chart.dispose()`；`shared.tsx` `useThemeSnapshot` 调用 `obs.disconnect()`；`EnglishL2Tab.tsx` 清理 `feedbackTimerRef` 与 `copyTimerRef`；`normalizeUiThemePreset` 对脏值 `"bogus"`/`""`/`null` 均回退 `"porcelain"`。通过。

### 维度 3：Playwright Headless Chrome 双视图对抗审计（`tests/e2e/stage5-adversarial.e2e.mjs`）
运行命令：`node tests/e2e/stage5-adversarial.e2e.mjs` → **ALL PASS（退出码 `0`）**

- **`SidebarApp` 12 组窄栏主题矩阵（`360px` & `380px` × `porcelain`/`sage`/`azure` × Light/Dark）**：全部 `scrollWidth <= clientWidth + 1`、`data-theme` 精确绑定、3 种主题 `--primary` 互异、零裸 `<select>`、零无标签图标按钮、`sidebar-pacing-badge` 与 `.cd-stopwatch-time` 计算样式含 `tabular-nums`。
- **`SidebarApp` `agy-cli` 不可用报错检查**：`engineMode` 保持 `"agy-cli"`（**无静默降级**），Mock 错误触发 `Notice` 报错提示；同时发现 1 项 `MINOR` 交互一致性改进点（见下方缺陷清单 `F-01`）。
- **`SidebarApp` 脏主题兜底 + 盲答折叠 + 非盲答同步**：`"invalid-neon"` 安全回退 `"porcelain"`；`BlindHintCollapse` 默认 `aria-expanded="false"`；急救门禁内联二次确认（零原生 `window.confirm`），确认后切回 `大屏主工作台` 可见 `非盲答` 同步状态。
- **`AnswerDiffPanel` `split` 模式 XSS 惰性 + 快捷按钮**：通过真实 UI 提交 `<img src=x onerror="window.__XSS_HIT__=true">` 后打开 `split` 左右对照：`window.__XSS_HIT__ === false`、面板内 `<img>` = `0`、`<script>` = `0`、左列无 `.cd-diff-seg-add`、右列无 `.cd-diff-seg-del`、`role="note"` 精确对比微文案存在、`红题基线 vs 历史最高` 按钮 `aria-pressed="true"` 生效。
- **`EnglishL2Tab` 6v5 `Q-087` XSS 惰性 + 独立对照条**：向 `coreConclusion` 与第 4 条 `actionHooks`（含 `moss 37/38 eval`）注入 `<img onerror>` 与 `<script>` 后验证：`window.__XSS_HIT__ === false`、`<img>`=`0`、`<script>`=`0`、英文行下 `inlineZhCount === 0`（零错配 `moss`）、`l2-standalone-zh-hooks` 以字面量安全呈现且保留 `moss 37/38 eval`。
- **5 轮双视图/Tab 切换压测**：`刷题工作台` ↔ `数据仪表盘` ↔ `外企英语` ↔ `右侧精练快栏` 连续 5 轮，离开仪表盘后 `<canvas>` 均为 `0`，`ResizeObserver loop` = `0`，`console.error` = `0`，`pageerror` = `0`，外网请求 = `0`，原生弹窗 = `0`。

### 维度 4：`jhua-ui-ux` 合规扫描（静态 + DOM）

| 文件 | `<select>` | `alert/confirm/prompt` | `dangerouslySetInnerHTML` | raw DOM sink | `tabular-nums` 引用 | `aria-expanded` | `aria-label` | `title` |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `src/ui/SidebarApp.tsx` | 0 | 0 | 0 | 0 | 3 | 2 | 10 | 9 |
| `src/ui/AnswerDiffPanel.tsx` | 0 | 0 | 0 | 0 | 6 | 0 | 8 | 2 |
| `src/ui/EnglishL2Tab.tsx` | 0 | 0 | 0 | 0 | 18 | 3 | 13 | 3 |
| `preview/boot.tsx` | 0 | 0 | 0 | 0 | 0 | 0 | 5 | 5 |
| `src/answerDiff.ts` | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| `src/englishL2Coach.ts` | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |

- `styles.css`：`.cd-tabular` 定义 `font-variant-numeric: tabular-nums`；`--warning`、`--primary`、`--background`、`--card`、`--border` 在 `porcelain` / `sage` / `azure` × Light/Dark 全部 6 组中均有完整定义；`.cd-sidebar` 含 `padding: 12px 12px 24px` 底部安全留白与 `overflow-x: hidden`。

### 维度 5：Real `agy.exe` 冒烟
- Stage 5 未触碰 `src/engine.ts` 与 `spawn` 逻辑，按本次审计要求延后至 Stage 6 终局里程碑统一执行真实 CLI 冒烟。

### 维度 6：Obsidian Vault 只读完整性校验

| 文件 | 基线 Byte | 实测 Byte | 基线 `LastWriteTimeUtc` | 实测 `LastWriteTimeUtc` | 判定 |
| --- | --- | --- | --- | --- | --- |
| `_drill_data\progress.json` | `97166` | `97166` | `2026-12-23T10:01:33.5309197Z` | `2026-12-23T10:01:33.5309197Z` | **MATCH** |
| `05-面试题库\00-高频面试刷题总表.md` | `32687` | `32687` | `2026-12-21T15:14:44.0540641Z` | `2026-12-21T15:14:44.0540641Z` | **MATCH** |

---

## 三、缺陷与改进清单（`0 BLOCKER`、`0 MAJOR`、`3 MINOR`）

### `F-01` [MINOR] `SidebarApp.tsx` 缺少持久内联错误条（Toast 消失后卡片内无失败原因）
- **位置**：[src/ui/SidebarApp.tsx](file:///D:/deepseek-workspace/CareerDrill/src/ui/SidebarApp.tsx#L353-L361)
- **复现步骤**：切换至 `右侧精练快栏` → 将引擎切到 `AGY`（或将 Mock 切到 `error`）→ 输入作答点击「提交看拍板」→ 等待 7s `Notice` Toast 自动消失。
- **实际现象**：无静默降级（`engineMode` 保持 `"agy-cli"`），且有 `Notice` 报错、顶栏也有 `AGY`/`API` 切换按钮；但与 `WorkspaceApp.tsx:1197` 和 `EnglishL2Tab.tsx:1076` 相比，`SidebarApp` 未渲染 `{slot.status === "error" && slot.errorMessage && <div className="cd-callout cd-callout--red">...</div>}`，Toast 消失后卡片内不再保留错误原因与一键切回 `LLM API` 提示。
- **根因假设**：Stage 5 升级 `SidebarApp` 时保留了原有仅渲染 `isPending` banner 的结构，未同步补齐错误态 callout。
- **建议修复**：在 Stage 6 打磨时镜像 `WorkspaceApp.tsx` 的 `.cd-callout--red` 并附带快捷切换按钮（`ctrl.setEngineModeExplicit("llm-api")`）。

### `F-02` [MINOR] `CustomSelect` 触发按钮缺少 `aria-expanded` / `aria-haspopup="listbox"`（存量）
- **位置**：[src/ui/primitives.tsx](file:///D:/deepseek-workspace/CareerDrill/src/ui/primitives.tsx#L166-L173)
- **影响**：读屏用户在 `AnswerDiffPanel` 选择基线/对比作答时无法获知下拉框展开状态。
- **建议修复**：在 `button.cd-select-trigger` 上补 `aria-expanded={open}` 与 `aria-haspopup="listbox"`。

### `F-03` [MINOR] `AnswerDiffPanel.tsx` 标题与 KPI 直接渲染原始 `diff.before.score` / `diff.after.score`
- **位置**：[src/ui/AnswerDiffPanel.tsx](file:///D:/deepseek-workspace/CareerDrill/src/ui/AnswerDiffPanel.tsx#L226-L231)、[src/ui/AnswerDiffPanel.tsx](file:///D:/deepseek-workspace/CareerDrill/src/ui/AnswerDiffPanel.tsx#L397-L403)
- **影响**：`compareAttempts()` 已对缺省或 `NaN` 分数归一化为 `0`，但若历史遗留脏数据缺 `score`，UI 会显示 `undefined → 8` 或 `NaN → 8`（`scoreDelta` 仍为有限值）。
- **建议修复**：在 `AnswerDiffPanel` 内复用归一化辅助函数渲染分值。

---

## 四、结论

Stage 5（`006-candidate-deep-calibration-and-polish`）全部 6 项 Golden Journeys、对抗 DDT 边界矩阵、100Q/500A `< 100ms` 性能基准（`16.52ms` / `17.61ms`）、双视图 12 组主题与窄栏无溢出验证、XSS 惰性与 5 轮零泄漏切换压测、以及 Obsidian 只读真源字节级完整性检查均已通过。仅发现 3 项不影响核心闭环与安全红线的 `MINOR` 改进点（`0 BLOCKER`、`0 MAJOR`）。

VERDICT: PASS

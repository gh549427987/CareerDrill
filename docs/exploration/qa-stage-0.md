# Gate 2 对抗质检报告 — Stage 0（`001-preview-sandbox-and-harness`）

- **审计角色**：`adversarial-qa`（Gate 2 Red-Team QA）
- **审计目标**：`D:\deepseek-workspace\CareerDrill`（分支 `feat/v4-studio`）
- **对应契约**：[specs/001-preview-sandbox-and-harness/spec.md](../../specs/001-preview-sandbox-and-harness/spec.md)
- **审计时间**：`2026-12-31`（UTC）
- **缺陷统计**：`BLOCKER = 0` | `MAJOR = 0` | `MINOR = 4`（含 1 项既有 v3.0 布局债移交 Stage 4）| `INFO = 2`

---

## 六维强制审计总览

| 维度 | 状态 | 关键证据 |
| --- | --- | --- |
| 1. Build & Test Gate | PASS | `typecheck` / `build` / `build:preview` / `npm test` (14/14) / `test:e2e` 全部退出码 `0`；`0` skipped/todo |
| 2. Adversarial DDT Unit/Contract Tests | PASS | 新增并运行 [tests/stage0-adversarial.test.mjs](../../tests/stage0-adversarial.test.mjs)：**15/15 PASS**（358ms） |
| 3. Playwright Headless Chrome Verification | PASS（含 v3.0 既有项移交） | 6 Tab × 2 视口 × 2 主题 = **24 组合** 零溢出、`0 console.error`、`0 pageerror`、`0` 外网请求；确认 `.cd-dock` 遮挡为既有 v3.0 问题，归入 Stage 4 |
| 4. `jhua-ui-ux` Compliance Scan | PASS | 零裸 `<select>`、零 `alert/confirm/prompt`、零 `dangerouslySetInnerHTML`、零 Google Fonts CDN、图标按钮与 `tabular-nums` 合规 |
| 5. Real `agy.exe` Smoke Check | PASS | `agy.exe v1.6.6`（`cwd: os.tmpdir()`）退出码 `0`、`status: "SUCCESS"`、`response: "OK"`、耗时 `8.25s`（无配额限制） |
| 6. Obsidian Vault Read-Only Integrity | PASS | `progress.json` 与 `00-高频面试刷题总表.md` 字节数及 `LastWriteTimeUtc` 与基线 **100% 一致** |

---

## 1. Build & Test Gate

执行命令序列（PowerShell 5.1 分号串联 + `$LASTEXITCODE` 检查）：
- `npm run typecheck` (`tsc --noEmit`) → **PASS**（exit `0`）
- `npm run build` (`node esbuild.config.mjs`) → **PASS**（exit `0`）
- `npm run build:preview` (`node esbuild.preview.mjs`) → **PASS**（`preview/dist/bundle.js` `957573` bytes，0 unresolved requires）
- `npm test` (`node --test tests/core.test.mjs`) → **PASS**（`tests 14 / pass 14 / fail 0 / skipped 0 / todo 0`）
- `npm run test:e2e` (`node tests/e2e/preview.e2e.mjs`) → **PASS**（Path traversal 403、GJ-01~GJ-05、DDT XSS + 5000 字、`0 console.error`、`0 pageerror`、`0 external requests`）

源码静态核查：
- `tests/core.test.mjs` 与 `tests/e2e/preview.e2e.mjs` 中 `.skip(` / `.todo(` / `test.skip` / `describe.skip` 命中数 = **`0`**。
- `main.js` Git blob SHA-1 比对：`HEAD:main.js` = `198627e95573c89e8fc08e2ca59f234601ee0795`，工作区 `main.js` = `198627e95573c89e8fc08e2ca59f234601ee0795`（字节数均为 `901463`），**100% 字节一致**（`git status` 显示 `modified` 仅因 `npm run build` 刷新了文件 mtime/stat cache）。

---

## 2. Adversarial DDT Unit/Contract Tests

新增持久化对抗测试文件：[tests/stage0-adversarial.test.mjs](../../tests/stage0-adversarial.test.mjs)（`node --test tests/stage0-adversarial.test.mjs` → **15/15 PASS**, `358.26ms`）。

覆盖矩阵：
1. **`preview/serve.mjs` 安全与 HTTP 契约（6/6 PASS）**：
   - 路径穿越全部拦截并返回 `403`：`/../../package.json`、`/../dist-fixture-secret/leak.txt`（兄弟目录前缀绕过防护）、`/%2e%2e/package.json`、`/%2E%2E/main.js`、`/%252e%252e/package.json`、`/%25252e%25252e/package.json`、`/..\..\package.json`、`/%2e%2e%5cmain.js`、`/%2e%2e%2fpackage.json`、`/index.html%00.js`、`/sub/../../package.json`、`/C:/Windows/win.ini` 及直调 `resolveSafeDistPath("/index.html\0.js")`。
   - 畸形百分号编码 `/%E0%A4%A` → `400`。
   - 不存在文件 `/does-not-exist.js` 与无 `index.html` 目录 `/empty-dir` → `404`。
   - 已知 MIME（`application/json`）、未知扩展名回退（`application/octet-stream`）、`Cache-Control: no-store`、`HEAD` 空响应体 → `200`。
   - 非 GET/HEAD 方法（`POST`, `PUT`, `DELETE`, `PATCH`, `OPTIONS`）→ `405`。
   - 严格绑定 `127.0.0.1`（非 `0.0.0.0`），`SIGTERM` 优雅退出。
2. **`preview/mock-node.ts` 显式抛错与安全垫片（2/2 PASS）**：
   - `spawn()` 始终抛出 `Error`，含 `"预览沙盒禁调本地 agy.exe"` 与 `"严禁静默降级"`，**零静默降级**。
   - `existsSync` 固定 `false`、`homedir` 固定 `"/preview-home"`、`join/normalize/resolve/dirname/basename` 确定性行为正确。
3. **`preview/mock-obsidian.ts` `FixtureVault` 隔离与 `requestUrl` 契约（6/6 PASS）**：
   - 双实例内存隔离；`reset()` 完整清除新增文件与父目录记录并恢复初始文件数。
   - `normalizePath` 反斜杠/多斜杠/首尾斜杠清洗正确。
   - 缺失文件 `exists() -> false`、`read()` 抛错；与 `src/store.ts` 联测：`progress.json` 损坏 JSON、`fact-inbox.json` 损坏文本、`rubric-overrides.json` 为 `null`、`mock-reports.json` 为数组 `[1,2,3]` 时均安全回退空 Store 不崩。
   - `requestUrl` 严格拒绝所有非 `http(s)://preview.mock/` URL（含 `https://api.openai.com`、`http://preview.mock.evil.com`、`http://preview.mock@evil.com`、`http://127.0.0.1:4179/`、`file:///C:/Windows/win.ini`、`javascript:alert(1)`、空串）。
   - 空作答、空白作答、Emoji/Unicode、XSS + 20KB 超长作答均返回合法 `EvalResult` JSON；`error` 模式返回 HTTP `500`；`setMockDelayMs` 边界值钳制正确（`-50 -> 0`、`999999 -> 10000`、`NaN -> 0`）。
   - 夹具题库通过 `src/parser.ts` `parseQuestionBank()` 解析数量合法（18–24 题，含全部必选 `Q-001..Q-005`、`Q-024/053/054/055`、`Q-028/029/070/072/073`、`Q-086/087/090`），且畸形 Markdown 表格不抛异常。
4. **`esbuild.preview.mjs` 打包隔离（1/1 PASS）**：
   - `preview/dist/bundle.js` 中零未解析 `require("obsidian" | "child_process" | "fs" | "os" | "path" | "node:*")`，零 `Syncthing-Kopia` / `JHUA-Obsidian-Vault` 路径泄露，零硬编码 API Key，零 Google Fonts CDN 引用。

---

## 3. Playwright Headless Chrome Verification（24 组合矩阵）

独立无头 Chrome 巡检脚本覆盖全部 **6 标签页**（`刷题工作台`、`模拟面试`、`作答记录`、`题库总览`、`数据仪表盘`、`经验与校准`）× **2 视口**（`1440×900`、`1024×768`）× **2 主题**（`light`、`dark`）= **24 组合**：

- `matrixOverflows`: **`[]`**（24/24 组合零水平溢出）
- `consoleErrors`: **`[]`**（`0`）
- `pageErrors`: **`[]`**（`0`）
- `externalReqs`: **`[]`**（`0` 非 `127.0.0.1` 请求）
- `nakedSelects`: **`[]`**（`0`）
- `iconBtnsMissingLabel`: **`[]`**（`0`）
- `collapsibleMissingAria`: **`[]`**（`0`）
- `tabularFoundMax`: **`5`**（数值元素计算样式已启用 `tabular-nums`）

### `.cd-dock` 重叠实测与归类
在 `刷题工作台` 触发 `slow` 模式展开右下角 `.cd-dock` 后实测包围盒：
- **`1440×900`**：`.cd-dock` (`x:1084, y:772, w:336, h:108`) 与两个提交按钮发生重叠：
  - `仅提交留在本题` (`x:1061, y:790, w:118, h:34`) → 重叠面积 **`3203 px²`**
  - `提交并下一题（Ctrl+Enter）` (`x:1186, y:790, w:211, h:34`) → 重叠面积 **`7167 px²`（完全遮挡）**
- **`1024×768`**：重叠 **`0`**（滚动表单按钮位置上移未落入右下角）。
- **缺陷归类**：**既有 v3.0 布局债（`MINOR` / 非 Stage 0 回归）**。根因位于 `styles.css:389-396`（`.cd-dock` 硬编码 `position: absolute; right: 20px; bottom: 20px; width: 336px; z-index: 40;`）及 `src/ui/TaskQueueDock.tsx`，不在 Stage 0 修改范围内（Spec 001 §1.3）。**移交 Stage 4（`005-jhua-ui-ux-signature-upgrade`）根治**（按 `jhua-ui-ux` 规范将实时任务悬浮窗迁至左下角，AI 悬浮球独占右下角）。

---

## 4. `jhua-ui-ux` Compliance Scan（`preview/` 静态 + DOM）

扫描范围：`preview/boot.tsx`、`preview/preview.css`、`preview/index.html`、`preview/mock-obsidian.ts`、`preview/mock-node.ts`、`preview/fixture-vault.ts`、`preview/serve.mjs`：

| 检查项 | 静态命中数 | DOM 命中数 | 结论 |
| --- | --- | --- | --- |
| 裸 `<select>` | `0` | `0` | PASS |
| `alert(` / `confirm(` / `prompt(` | `0` | `0`（零原生 dialog） | PASS |
| `dangerouslySetInnerHTML` | `0` | — | PASS |
| `innerHTML =` | `1`（`mock-obsidian.ts:362` `this.innerHTML = ""` 清空方法） | — | PASS（安全清空） |
| Google Fonts / 外部 CDN | `0` | `0` | PASS |
| 真实 Vault 绝对路径 / 疑似 API Key | `0` | — | PASS |
| `0.0.0.0` 监听 | `0` | — | PASS |
| `tabular-nums` | `2`（`preview.css:142,263`） | 生效（max `5` 元素） | PASS |
| 顶栏图标按钮 `aria-label` / `title` | `4` 处 `aria-label` | 明暗切换纯图标按钮含 `aria-label` 与 `title`；模式按钮组含 `aria-pressed` 与 `title` | PASS |

---

## 5. Real `agy.exe` Smoke Check（隔离临时目录）

- 执行路径：`C:\Users\Administrator\AppData\Local\agy\bin\agy.exe`（版本 `1.6.6`）
- 工作目录：`os.tmpdir()`（`[System.IO.Path]::GetTempPath()`，完全隔离项目与知识库）
- 参数：`--output-format json --disable-slash-commands --effort low --print "Reply strictly with the single word OK"`
- 结果：退出码 `0`，总耗时 `8.25s`（CLI 内部 `duration_seconds: 4.68`），`status: "SUCCESS"`，`response: "OK\n"`，无配额/限流异常。

---

## 6. Obsidian Vault Read-Only Integrity Check

对比基线（[docs/exploration/overnight-loop-state.json](./overnight-loop-state.json)）：

| 文件 | 基线 Byte / `LastWriteTimeUtc` | 实测 Byte / `LastWriteTimeUtc` | 漂移 |
| --- | --- | --- | --- |
| `职业OS/_drill_data/progress.json` | `97166` / `2026-12-23T10:01:33.5309197Z` | `97166` / `2026-12-23T10:01:33.5309197Z` | **无漂移** |
| `职业OS/05-面试题库/00-高频面试刷题总表.md` | `32687` / `2026-12-21T15:14:44.0540641Z` | `32687` / `2026-12-21T15:14:44.0540641Z` | **无漂移** |

---

## 发现明细（Defects & Carry-over Hygiene）

| ID | 级别 | 位置 | 描述与复现 | 根因假设与建议 |
| --- | --- | --- | --- | --- |
| QA0-01 | `MINOR`（既有 v3.0 · 移交 Stage 4） | `styles.css:389-396`、`src/ui/TaskQueueDock.tsx` | `1440×900` 刷题工作台展开 `.cd-dock` 后覆盖 `仅提交留在本题`（`3203 px²`）和 `提交并下一题（Ctrl+Enter）`（`7167 px²`） | `.cd-dock` 硬编码右下角定位；Stage 4 按 `jhua-ui-ux` 迁至左下角并由右下角 AI 悬浮球替代 |
| QA0-02 | `MINOR` | `preview/mock-obsidian.ts:600` | `requestUrl` 在 `slow` 模式调用 `window.setTimeout`，若在无 DOM 的 Node 单测中直接调用会抛 `ReferenceError: window is not defined` | 改为 `globalThis.setTimeout` 即可同时兼容浏览器与 Node |
| QA0-03 | `MINOR` | `preview/fixture-vault.ts:635-638` | `normalizeVaultPath()` 未折叠内存路径中的 `.` / `..` 段（零磁盘风险，但 `a/../b` 与 `b` 不等价） | 可按需复用 `mock-node.ts` 的 `normalize` 段折叠逻辑 |
| QA0-04 | `MINOR` | `preview/mock-obsidian.ts:342-348` | `Plugin.loadData()` / `saveData()` 仅浅拷贝 `{ ...data }`，外部修改嵌套对象会原地影响内存态 | 可改用 `structuredClone` 或 `JSON.parse(JSON.stringify(...))` |
| QA0-05 | `INFO` | `esbuild.preview.mjs:23` vs `spec.md` FR-001 | Spec 文案示例入口名为 `preview/entry.tsx`，实际实现入口为 `preview/boot.tsx` | 功能契约 100% 满足，文档后续同步名称即可 |
| QA0-06 | `INFO` | `main.js` | `git status` 提示 `modified: main.js`，但 Git blob hash 与 `HEAD:main.js` 完全一致（`198627e95573c89e8fc08e2ca59f234601ee0795`） | `npm run build` 刷新 mtime 导致；Stage 0 预览构建未篡改生产包 |

---

## 最终结论

本次 Stage 0 六维对抗审计未发现任何 `BLOCKER` 或 `MAJOR` 缺陷；所有构建门禁、14 项核心单测、15 项新增对抗 DDT 测试、24 组合无头 Chrome DOM 矩阵、真实 `agy.exe` 冒烟及 Obsidian 知识库只读校验均通过。既有 v3.0 `.cd-dock` 遮挡问题已量化记录并移交 Stage 4 根治。

VERDICT: PASS

# Gate 2 Final RC 对抗质检报告 — Stage 8 (`009-real-vault-contract-and-v4-release-candidate`)

- **审计日期**：`2026-12-31`（UTC `2026-12-31T19:21Z–19:23Z`）
- **发布候选版本**：**CareerDrill v4.0.0**（`Career Drill · 面试精练台`）
- **分支 / 基线**：`feat/v4-studio`（当前 HEAD `beaf70b` + Stage 8 工作区变更；`main` 锁定 `v3.0.0` / `94f43d5`）
- **审计范围**：
  - `tests/stage8-real-vault-contract.test.mjs`（新增 10 项真实 Vault 只读契约与快照防漂移测试）
  - `package.json` / `manifest.json`（版本升至 `4.0.0` 与 UTF-8 完整性）
  - Git 分支与 `v3.0.0` 回滚备份目录核验
  - 全量构建、单元/契约测试、离线跳过路径、Headless Chrome E2E、实时 `agy.exe` 探活、安全卫生扫描与 Obsidian Vault 只读基线核验
- **最终结论**：**0 BLOCKER / 0 MAJOR / 0 阻断性缺陷**（含 3 项非阻断性备忘） → **`VERDICT: PASS`**

---

## 1. Build & Full Test Gate（构建与全量回归门禁）

| 检查项 | 命令 | 结果 | 实测数据 |
| --- | --- | --- | --- |
| TypeScript 校验 | `npm run typecheck` | **PASS** | `tsc --noEmit` 退出码 `0` |
| 插件生产构建 | `npm run build` | **PASS** | `esbuild.config.mjs` 退出码 `0` |
| 预览沙盒构建 | `npm run build:preview` | **PASS** | `preview/dist/bundle.js` (`1,216,223` bytes)，`0 unresolved requires` |
| 全量单元测试 | `npm test` | **PASS** | **`224/224`** 通过（`7 suites`, `0 fail / 0 cancelled / 0 skipped / 0 todo`, `913.107ms`） |
| 离线优雅跳过验证 | `$env:CAREER_DRILL_REAL_VAULT_DIR='Z:\nonexistent-career-drill-vault'; node --test tests/stage8-real-vault-contract.test.mjs` | **PASS** | 退出码 `0`，`tests 10 / pass 0 / fail 0 / skipped 10`（`92.2672ms`），均输出明确原因 `real vault directory unavailable in offline environment` |
| Playwright E2E 回归 | `npm run test:e2e` | **PASS** | 退出码 `0`（`1m7s`），**ALL Stage 0–7 checks PASSED**（`0 console.error / 0 pageerror / 0 external requests`） |
| 既有测试防弱化检查 | `git diff package.json` + 全量 `tests/*.mjs` 扫描 | **PASS** | 既有 `16` 个测试文件完整保留并仅追加 `tests/stage8-real-vault-contract.test.mjs`；除 Stage 8 离线保护的 `10` 处 `t.skip(SKIP_REASON)` 外，零 `.skip(` / `.todo(` 标记 |

---

## 2. Version & Git Branch Discipline（版本、分支与回滚备份核验）

| 检查项 | 预期 | 实测 | 结果 |
| --- | --- | --- | --- |
| `package.json` | 有效 UTF-8 JSON、`version: "4.0.0"` | 无 BOM、无 `U+FFFD`、`version: "4.0.0"`、`name: "career-drill"` | **PASS** |
| `manifest.json` | 有效 UTF-8 JSON、`version: "4.0.0"`、清洁中文 `name` | 无 BOM、无 `U+FFFD`、`version: "4.0.0"`、`name: "Career Drill · 面试精练台"` | **PASS** |
| `main` 分支锁定 | 锁定 `v3.0.0`（`94f43d5`） | `main 94f43d5`；tag `v3.0.0` 指向 `94f43d5`；`feat/v3-mock-interview` 亦在 `94f43d5` | **PASS** |
| 当前工作分支 | `feat/v4-studio` | `* feat/v4-studio beaf70b`（工作区仅含 Stage 8 预期修改：`M docs/exploration/overnight-loop-state.json`, `M manifest.json`, `M package.json`, `?? tests/stage8-real-vault-contract.test.mjs`） | **PASS** |
| `v3.0.0` 回滚备份目录 | `D:\99_ToDelete_Pending\2027-01-01\OB_Backups\career_drill_v3_0_0` 含 4 个有效文件 | 4 个文件齐全且有效（见下表） | **PASS** |

`career_drill_v3_0_0` 备份清单：

| 文件名 | 大小（bytes） | `LastWriteTimeUtc` | 校验 |
| --- | --- | --- | --- |
| `drill-schema.json` | `2133` | `2026-12-22T15:13:50.3062665Z` | 有效 UTF-8 JSON（`keys=type,additionalProperties,properties,required`） |
| `main.js` | `901463` | `2026-12-24T16:08:01.7535781Z` | 存在且非空 |
| `manifest.json` | `393` | `2026-12-24T16:05:56.4151806Z` | 有效 UTF-8 JSON（`version: "3.0.0"`, `name: "Career Drill · 面试精练台"`） |
| `styles.css` | `49999` | `2026-12-24T16:07:54.5189557Z` | 存在且非空 |

---

## 3. Read-Only Real Vault Contract Sanity（真实 Vault 只读契约核验）

- **静态副作用审查**（`tests/stage8-real-vault-contract.test.mjs`）：
  - `node:fs` 仅导入只读方法：`existsSync`, `readdirSync`, `readFileSync`, `statSync`。
  - 正则扫描 `writeFile`/`writeFileSync`/`appendFile`/`unlink`/`rm`/`rmdir`/`mkdir`/`rename`/`copyFile`/`chmod`/`utimes`/`truncate`/`createWriteStream`：**`0` 命中**。
  - `esbuild.build` 配置 `write: false`，且 `obsidian-readonly-stub-stage8` 将 `requestUrl()` 与 `FileSystemAdapter.getBasePath()` 全部硬抛错，杜绝隐式网络/文件系统副作用。
- **真实 Vault 实测诊断输出（全部 `10/10 PASS`）**：
  - 题库解析：`questions=100, uniqueIds=100`（`Q-001..Q-100`）
  - 口语详答与诊断手册：`guides=100/100, diagnostics=12/12, l2Buffers=5/5, warnings=0`
  - 项目沉淀总账与弹药卡：`cards=16 (S-com=8, A-com=6, A-exp=2), ignored=3, doNotCite=1, totalRanked=272, leaks=0`
  - 真实进度与周报：`progress=12q/20a, mastery=0g/2y/10r/88u, weeklyAttempts=20, mdLen=2932`
  - ECharts 配置矩阵：`chartsChecked=48, moduleRows=7, trendPoints=15`（零 `NaN`/`Infinity`/`undefined`）
  - 每日冲刺包：`sprintIds=[Q-009,Q-012,Q-071,Q-088], fallbackNotes=0`
  - JD 48h 突击包：`track-b-xr(q=8,ammo=3,l2=2) | track-d-agent(q=8,ammo=3,l2=2) | negative-doNotCite-keywords(q=8,ammo=3,l2=2)`（零 `doNotCite` 泄露）
  - 答案对比配对：`singleAttempt=7, multiAttempt=5`
  - L2 英语提示卡：`cueCards=100, q086_q100_dedicated=15`
  - **前后只读快照校验**：`snapshotFiles=30, byteDrift=0, mtimeDrift=0`（`size + mtimeMs + sha256` 字节级一致）

---

## 4. Live `agy.exe` Check（实时 CLI 探活）

- 可执行文件：`C:\Users\Administrator\AppData\Local\agy\bin\agy.exe`（存在，`335,930,880` bytes，`LastWriteTimeUtc=2026-12-30T14:32:23.6524127Z`）
- 隔离临时目录探活（`cwd: os.tmpdir()`，参数数组 `['-p', 'Reply with exactly OK', '--output-format', 'json']`）：
  - `exit=0` | `duration=9.45s`
  - `status="SUCCESS"` | `response="OK\n"` | `num_turns=1` | `stderr=""`

---

## 5. Security & Hygiene Final Scan（安全、卫生与 `jhua-ui-ux` 终检）

扫描范围：`src/` 与 `preview/`（秘密扫描额外覆盖 `tests/`）。

| 扫描项 | 命中数 | 详情 |
| --- | --- | --- |
| 裸 `<select>` | `0`（代码） | 仅 `2` 条注释说明（`FollowUpChainBar.tsx:53`, `primitives.tsx:128`） |
| `alert(` / `confirm(` / `prompt(` | `0` / `0` / `0` | 全部清零 |
| `dangerouslySetInnerHTML` | `0`（代码） | 仅 `1` 条注释说明（`AnswerDiffPanel.tsx:362`） |
| `innerHTML=` | `1`（Mock 沙盒） | 仅 `preview/mock-obsidian.ts:415`：`this.innerHTML = "";`（清空容器，非 XSS 注入；`src/` 为 `0`） |
| `outerHTML=` / `document.write(` / `eval(` / `new Function` | `0` | 全部清零 |
| API Keys / Tokens 泄露（`sk-` / `AIza` / `ghp_` / `AKIA` / `xoxb-` / Private Key / long Bearer） | `0` | 跨 `src/`、`preview/`、`tests/` 全部清零 |
| 无障碍与数字排版标记 | PASS | `aria-label=` `78` 处、`aria-expanded=` `26` 处、`styles.css` `tabular-nums` `2` 处 + `src/ui/*.tsx` `cd-tabular` `88` 处 |

非阻断性备忘（均非缺陷）：
- `OBS-01`（INFO）：`preview/mock-obsidian.ts:415` 的 `this.innerHTML = "";` 仅用于预览沙盒 Mock DOM 的 `empty()` 清空逻辑，生产代码 `src/` 无此类写法。
- `OBS-02`（INFO）：`manifest.json` 与 `package.json` 工作副本为 CRLF 行尾（Git 提示下次触达将转 LF），不影响 UTF-8 JSON 解析与打包。
- `OBS-03`（INFO）：`tests/stage8-real-vault-contract.test.mjs` 含 `10` 处离线保护性 `t.skip(SKIP_REASON)`；在本机真实 Vault 挂载下全部实际执行并通过（`224/224`）。

---

## 6. Obsidian Vault Read-Only Integrity Check（只读铁律终检）

审计前与全部测试（含 E2E）完成后各执行一次采样，结果与 `docs/exploration/overnight-loop-state.json` 基线**完全一致**：

| 文件 | 基线 Byte Length | 实测 Byte Length | 基线 `LastWriteTimeUtc` | 实测 `LastWriteTimeUtc` | 结果 |
| --- | --- | --- | --- | --- | --- |
| `职业OS/_drill_data/progress.json` | `97166` | `97166` | `2026-12-23T10:01:33.5309197Z` | `2026-12-23T10:01:33.5309197Z` | **EXACT MATCH** |
| `职业OS/05-面试题库/00-高频面试刷题总表.md` | `32687` | `32687` | `2026-12-21T15:14:44.0540641Z` | `2026-12-21T15:14:44.0540641Z` | **EXACT MATCH** |

---

VERDICT: PASS

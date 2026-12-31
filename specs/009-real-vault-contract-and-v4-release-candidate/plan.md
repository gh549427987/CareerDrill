# Plan 009: 真实百题全库只读契约压测与 `v4.0.0` RC 封版方案

- **对应 Spec**：[spec.md](./spec.md)
- **执行分支**：`feat/v4-studio`（严禁合并 `main`，严禁写入 `职业OS/`）
- **前置门禁**：执行 Stage 8 前应确认 Stage 7（`008-jd-targeted-prep-and-a11y-closure`）已合入 `src/` 并导出 `buildJdPrepPack` 与两份示例 JD（Track B / Track D）；本方案不修改任何 Stage 0～7 业务逻辑（除非压测捕获真实 Bug）。

## 1. 文件改动边界

### 新增文件
| 文件 | 职责 |
| --- | --- |
| `tests/stage8-real-vault-contract.test.mjs` | 只读内存全库契约测试：加载真实 `职业OS/` 全量资产，运行快照校验 + 解析器 + 编排器 + 图表 + Diff + L2 提示卡全覆盖断言；离线目录缺失时 `t.skip()` |

### 最小化修改文件
| 文件 | 改动内容 |
| --- | --- |
| `package.json` | 将 `tests/stage8-real-vault-contract.test.mjs` 接入 `npm test` 脚本；将 `"version"` 从 `"3.0.0"` 升为 `"4.0.0"` |
| `manifest.json` | 将 `"version"` 从 `"3.0.0"` 升为 `"4.0.0"` |

> 严禁修改：`src/*`（除非压测发现真实 Bug 另作最小热修）、`specs/CURRENT.md`（由协调者统一维护）、`main` 分支与 `v3.0.0` 标签、`职业OS/*`。

## 2. 技术实现要点

### 2.1 `esbuild` 内存装载 + 只读守卫
- 复用 `tests/stage6.test.mjs` 的内存 `esbuild.build({ write: false, format: "esm", platform: "node" })` + `data:text/javascript;base64,...` 导入模式。
- `obsidian` stub 对任何潜在写入/网络函数（如 `requestUrl`）直接 `throw new Error("forbidden side-effect in read-only contract test")`。
- 一次加载并测试以下真实模块入口：
  - `src/parser.ts` → `parseQuestionBank`
  - `src/spokenGuideParser.ts` → `parseSpokenGuideModule`, `parseDiagnosticManual`, `mergeSpokenGuideBundle`
  - `src/projectAmmoParser.ts` → `parseProjectLedger`, `parseProjectAmmoFile`, `rankProjectAmmoForQuestion`
  - `src/weeklyReport.ts` → `buildWeeklyReport`, `formatWeeklyReportMarkdown`
  - `src/chartOptions.ts` → `FALLBACK_CHART_TOKENS`, `buildDonutOption`, `buildRadarOption`, `buildTrendOption`, `buildModuleStackedBarOption`, `buildActivityDays`, `collectRecentTrendPoints`
  - `src/dailySprint.ts` → `buildDailySprintPack`, `computeDailySprintProgress`
  - `src/answerDiff.ts` → `selectDefaultDiffPair`, `selectBestDiffPair`
  - `src/englishL2Coach.ts` → `extractL2CueCards`
  - Stage 7 导出模块（`src/jdPrep.ts` 或实际落点，`待合入`）→ `buildJdPrepPack` + 两份示例 JD

### 2.2 真库文件快照与字节/mtime 完整性校验
- 构造显式只读文件清单（基于 `fs.readdirSync` 发现 `01-详解-*.md`～`07-详解-*.md` 与 `项目复盘-*.md`，不硬编码易漂移文件数外路径）：
  - `05-面试题库/00-高频面试刷题总表.md`
  - `_staging_20261224/C-诊断与百题详答/*.md`（含 7 份详答 + 诊断手册）
  - `03-项目复盘/*.md`（含总账 + 14 张卡）
  - `_staging_20261224/B-项目沉淀/*.md`（含 2 张卡 + 2 份被忽略元文档）
  - `_drill_data/progress.json`
- 运行前采集 `{ relPath, size, mtimeMs, sha256 }`；`after()` 阶段重新采集并 `assert.deepStrictEqual(before, after)`。

### 2.3 通用坏值扫描器 `assertCleanPayload(value, label, forbiddenTitles)`
- 递归检查：
  - `number` 必须 `Number.isFinite(v)`（拦截 `NaN` / `Infinity`）；
  - `string` 不得包含 `"NaN"`、`"undefined"`、`"[object Object]"`（若真实题干原文偶发不含这些词，针对结构化输出字段与图表/报告 JSON 断言）；
  - 当传入 `forbiddenTitles`（即所有 `card.doNotCite === true` 的卡片标题，如 `运营数据中台`）时，断言自动推荐列表、冲刺包 `linkedAmmo` 与 JD 包推荐弹药中 **0 命中**。

### 2.4 `v4.0.0` RC 版本升级与部署校验流程
1. 修改 `package.json` 与 `manifest.json` `"version": "4.0.0"`。
2. 运行 Gate 1：`npm run typecheck` → `npm run build` → `npm run build:preview` → `npm test` → `npm run test:e2e`。
3. 交给 `adversarial-qa` 运行 Gate 2 终局 6 维对抗质检。
4. 仅在双门禁全绿后运行 `npm run deploy`。
5. 只读回读 `.obsidian/plugins/career-drill/manifest.json` 核验 `"version" === "4.0.0"`，确认 `D:\99_ToDelete_Pending\2027-01-01\OB_Backups\career_drill_v3_0_0` 完整。

## 3. 风险与缓解
- **风险 1**：Stage 7（`008`）尚未合入 `src/` 时，`buildJdPrepPack` 模块路径待定。
  - **缓解**：Stage 8 执行任务 `T-01` 明确依赖 Stage 7 合入后锁定实际模块路径与示例 JD 导出名，严禁提前臆造或用 fake 函数蒙混过关。
- **风险 2**：真库 `mtimeMs` 在某些文件系统或 Syncthing 后台同步瞬间发生变化。
  - **缓解**：校验报告中输出精确漂移文件与字节/sha256；若仅因外部同步软件触发，人工核对 sha256 并重跑确认，绝不关闭只读校验。
- **风险 3**：真实题干/详答 Markdown 原文若合法包含技术词 `"undefined"`（例如 JS 面试题讲 `typeof undefined`）会触发误报。
  - **缓解**：**不要**对题干/详答原始正文做裸子串 `"undefined"` 匹配；改为对**结构化解析/构建字段**（ID、title、score、delta、chart JSON、report 数值汇总、cue card 结构字段）做精确检查，避免误杀 JS 面试原题。
- **回滚**：参见 `spec.md` §3.5（`npm run rollback:v3` 一键恢复 `v3.0.0` 基线）。

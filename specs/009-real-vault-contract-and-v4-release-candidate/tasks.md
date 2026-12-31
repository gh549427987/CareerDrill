# Tasks 009: 真实百题全库只读契约压测与 `v4.0.0` RC 封版任务清单

- **对应 Spec**：[spec.md](./spec.md)
- **对应 Plan**：[plan.md](./plan.md)
- **执行分支**：`feat/v4-studio`（严禁合并 `main`，严禁写入 `职业OS/`，勿擅自改 `specs/CURRENT.md`）
- **前置条件**：Stage 7（`008-jd-targeted-prep-and-a11y-closure`）已合入并导出 `buildJdPrepPack` 与两份示例 JD

## Phase 1 · 只读真库契约压测套件
- [ ] **T-01**（`plugin-developer`）新增 `tests/stage8-real-vault-contract.test.mjs`：
  - 支持 `CAREER_DRILL_REAL_VAULT_DIR` 覆盖默认 `职业OS/` 路径；目录缺失时使用 `t.skip()` 优雅跳过（离线 CI 退出码 `0`）；
  - 实现 `before` / `after` 只读文件指纹快照（`size` + `mtimeMs` + `sha256`）并严格断言前后 100% 一致；
  - 断言 `parseQuestionBank` 返回 `100` 道唯一题（`Q-001`～`Q-100`）；
  - 断言 `parseSpokenGuideModule`（7 份）+ `parseDiagnosticManual` + `mergeSpokenGuideBundle` 产出 `100/100` 非空 `coreConclusion`、`12/12` 急救诊断、`5/5` L2 缓冲句、`0` warnings；
  - 断言 `parseProjectLedger` + `parseProjectAmmoFile` 产出 `16` 张有效卡（`8 S commercial / 6 A commercial / 2 A personal-experiment`），3 份元文档自动忽略，`rankProjectAmmoForQuestion` 遍历全 100 题 **0 次**返回 `doNotCite` 卡（如 `运营数据中台`）；
  - 断言 `buildWeeklyReport`（真实 12 题 / 20 次作答：`0` 绿 / `2` 黄 / `10` 红）、`chartOptions` 4 大构建器（6 套主题令牌）、`buildDailySprintPack`、`buildJdPrepPack`（Track B + Track D 两份示例 JD，待 Stage 7 合入）、`selectDefaultDiffPair` / `selectBestDiffPair`、`extractL2CueCards`（全 100 题）全部 `0` 抛错、`0` `NaN`/`Infinity`、`0` 结构化 `"undefined"` 泄漏、`0` `doNotCite` 泄漏。
- [ ] **T-02**（`plugin-developer`）将 `tests/stage8-real-vault-contract.test.mjs` 接入 `package.json` 的 `npm test` 脚本；同时验证一次 `CAREER_DRILL_REAL_VAULT_DIR=Z:\nonexistent` 确认离线 CI 优雅跳过。

## Phase 2 · `v4.0.0` RC 版本升级
- [ ] **T-03**（`plugin-developer`）在 `feat/v4-studio` 分支将 `package.json` 与 `manifest.json` 的 `"version"` 由 `"3.0.0"` 升级为 `"4.0.0"`（确认 `main` 分支与 `v3.0.0` 标签未被改动）。

## Phase 3 · 双层终检门禁与热部署
- [ ] **T-04**（`plugin-developer`）执行 **Gate 1**：`npm run typecheck`、`npm run build`、`npm run build:preview`、`npm test`（含 Stage 8 真库只读压测）、`npm run test:e2e`，全部退出码 `0`。
- [ ] **T-05**（`adversarial-qa`）执行 **Gate 2** 终局 6 维对抗质检：重点复核真库只读快照零漂移、`doNotCite` 零泄漏（含 `rankProjectAmmoForQuestion`、`buildDailySprintPack`、`buildJdPrepPack`）、离线跳过退出码、JS 原题不误报、以及 `package.json`/`manifest.json` 版本一致。
- [ ] **T-06**（`plugin-developer`）Gate 1 + Gate 2 双 PASS 后执行 `npm run deploy`：
  - 回读 `D:\Syncthing-Kopia\JHUA-Obsidian-Vault\.obsidian\plugins\career-drill\manifest.json`，确认 `"version" === "4.0.0"`；
  - 确认 4 份部署产物非空；
  - 确认 `D:\99_ToDelete_Pending\2027-01-01\OB_Backups\career_drill_v3_0_0` 回滚基线完整可用。
- [ ] **T-07**（`candidate-coach`）候选人终局走查：基于真实 100 题库走完「冲刺包 → L2 提示卡 → 项目弹药（确认无 `doNotCite` 混入）→ 模考复刷 → JD 突击包」全流程，出具 `v4.0.0` 上场可用性签收意见。

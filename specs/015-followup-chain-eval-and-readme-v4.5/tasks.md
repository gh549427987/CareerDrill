# Tasks 015: `agy.exe` 三轮对抗追问链深度基准与 `v4.5.0` 全景 README（Wave 6）

- **对应 Spec**：[spec.md](./spec.md)
- **对应 Plan**：[plan.md](./plan.md)
- **执行分支**：`feat/v4-studio`（严禁合并 `main`，严禁写 `职业OS/`，协调者未指示前勿改 `specs/CURRENT.md`）
- **目标版本**：`4.5.0`

## Phase 1 · 三轮对抗追问链深度基准脚本
- [ ] **T-01**（`plugin-developer`）创建 `scripts/run-followup-chain-benchmark.mjs` 夹具与复用层：
  - 复用 `scripts/run-agy-benchmark.mjs` 的 `assertSafeOutputPath`、`runWithConcurrency`、`computePercentile`、`checkSoftRuleLeakage`、`checkIdealAnswerBrevity`、`checkEnL2FeedbackObservation`、`loadProductionEngineBridge`、`resolveAgyBinaryForBenchmark`、`spawnAgyEvaluation`；
  - 定义 4 条原型追问链 `FOLLOWUP_CHAINS`（`Q-001` 基础 / `Q-053` Track B / `Q-067` Track D / `Q-087` Foreign L2），各含 `R1 → R2 → R3` 真实口语作答与人格递进（R3 全为 `bar-raiser`），附 `softRules` 全程锁死；严格只引用 `职业OS` 已核实事实，零虚构指标；
  - 实现 `validateCliArgs`（`--concurrency` `1..4` 默认 `2`、`--effort`、`--model`、`--timeout-sec` `15..300` 默认 `120`、`--stateless-rounds`、`--dry-run`、`--out`、`--json-out`、`--agy-path`）。
- [ ] **T-02**（`plugin-developer`）实现链式调用与非重复/深度评估逻辑：
  - 实现 `buildFollowUpHistoryDigest`（严格对齐 `src/state.ts` `buildFollowUpContext` 截断规则：`question<=100`、`summary<=120`、`remainingGaps<=3` 各 `<=80`）；
  - 实现 `buildFollowUpAgyArgs`（`-r <conversationId>` 位序在 `--print <prompt>` 之前，支持 `--stateless-rounds`）；
  - 实现 `normalizeFollowUpText`、`computeFollowUpSimilarity`（Bigram Dice + Token Jaccard 取 max）、`evaluateFollowUpDistinctness`（`similarity >= 0.72` 或全等判重，R3 允许空串收官）；
  - 实现 `classifyFollowUpDepth`（L1/L2/L3 信号检测与 `depthProgressed` 标记）；
  - 实现 `runSingleFollowUpChain`（链内严格串行 `R1 → R2 → R3`，前轮失败则后续标记 `skipped_due_to_prev_failure`，绝不静默降级）。
- [ ] **T-03**（`plugin-developer`）实现报告聚合与渲染：
  - 实现 `aggregateFollowUpReport`（汇总 12 轮完成率、4/4 非重复度、12 轮与 4 个 R3 `bar-raiser` 轮 `softRules` 误扣率、分轮次与全量 Nearest-Rank `p50`/`p95`、`historyDigest` 与 `conversationId` 审计）；
  - 实现 `renderFollowUpMarkdown`（表格转义 `|` 与换行，动态 JSON fence），默认输出 `docs/exploration/2027-01-01-agy三轮追问链深度基准报告.md`；
  - `os.tmpdir()` 隔离沙盒 + `finally` 必删 `careerdrill-followup-bench-*`。

## Phase 2 · 离线单测与 `README.md`
- [ ] **T-04**（`plugin-developer`）新增 `tests/stage14-followup-benchmark.test.mjs`：
  - 覆盖 `EDGE-01`～`EDGE-09`（缺失 `agy.exe` 不降级、R1 失败级联跳过 R2/R3、R2 复读判重拦截、R3 空串正常收官、R3 `bar-raiser` 误扣捕获、`historyDigest` 截断契约对齐、`--stateless-rounds` 无 `-r` 参数、非法 CLI 参数、`职业OS/` 路径拒绝）；
  - 断言链内严格串行时间戳顺序、链间并发上限 `<= 2` 且确实跑满 `2` 并发、`-r` 参数位序在 `--print` 之前。
- [ ] **T-05**（`plugin-developer`）编写根目录 `README.md`（`v4.5.0`）：
  - 完整涵盖 spec §FR-003 全部 9 个章节：产品简介、7 大 Tab + Sidebar Quick-Drill、3 套主题（`Porcelain`/`Sage`/`Azure`）、完整快捷键表（逐项对齐 `src/shortcuts.ts`）、架构与拓扑、预览沙盒（`127.0.0.1:4179`）、全量测试/混沌/基准命令、热部署与 `rollback:v3`、只读 Vault 与零 secrets 保证；
  - 静态正则校验零密钥/零 Token/零 `open_id` 泄露（`EDGE-10`）。
- [ ] **T-06**（`plugin-developer`）更新 `package.json` 与 `manifest.json`：
  - 新增 `"benchmark:followup": "node scripts/run-followup-chain-benchmark.mjs"`；
  - 将 `tests/stage14-followup-benchmark.test.mjs` 接入 `npm test`；
  - 将 `package.json` 与 `manifest.json` 的 `"version"` 对齐为 `"4.5.0"`。

## Phase 3 · 门禁验证与真实 4×3 追问链实跑
- [ ] **T-07**（`plugin-developer`）执行离线门禁 Gate 1：
  - `npm run typecheck`、`npm run build`、`npm run build:preview`、`npm test`、`npm run test:e2e` 全绿；
  - 运行 `npm run benchmark:followup -- --dry-run` 核验 4×3=12 步预览与参数位序。
- [ ] **T-08**（`plugin-developer`）执行真实 4×3=12 次链式 `agy.exe` 深度基准：
  - 运行 `npm run benchmark:followup`；
  - 核验产出 `docs/exploration/2027-01-01-agy三轮追问链深度基准报告.md`（12/12 轮次成功、4/4 非重复度 PASS、`softRules` 全程及 R3 `bar-raiser` 0% 误扣、`tmpDirCleaned === true`、`职业OS/` 零改动）。
- [ ] **T-09**（`adversarial-qa` + `candidate-coach`）：
  - Gate 2 质检：审计报告 JSON 合法性、真实链式 `-r` 调用证据、非重复度算法无漏检、`README.md` 与源码/脚本 100% 对齐且零敏感信息、`main` 锁定 `v3.0.0` 未改动；
  - `candidate-coach` 通读报告中 4 条链的 R1→R2→R3 真实追问原文，确认真像广佛外企二面/终面的连环压迫感而不是复读机。

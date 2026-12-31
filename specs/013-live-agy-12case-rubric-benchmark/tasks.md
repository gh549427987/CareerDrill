# Tasks 013: 真实 `agy.exe` 12 题多维评分校准基准（Wave 4）

- **对应 Spec**：[spec.md](./spec.md)
- **对应 Plan**：[plan.md](./plan.md)
- **执行分支**：`feat/v4-studio`（严禁合并 `main`，严禁写 `职业OS/`，协调者未指示前勿改 `specs/CURRENT.md`）
- **目标版本**：`4.3.0`

## Phase 1 · 基准脚本与隔离引擎桥
- [ ] **T-01**（`plugin-developer`）创建 `scripts/run-agy-benchmark.mjs` 核心纯逻辑与配置层：
  - 定义 6 组红绿对照矩阵 `BENCHMARK_CASES`（12 样本：`Q-008`、`Q-017`、`Q-012`、`Q-053`、`Q-067`、`Q-087`），覆盖 `friendly-lead` / `deep-architect` / `bar-raiser`、`softRules`（`question` + `global`）与 `en-l2`；严格只引用 `职业OS` 已核实事实，零虚构指标；
  - 实现 `validateCliArgs`（默认 `--concurrency 2`、`--effort low`、`--timeout-sec 90`、严格校验越界值）与 `assertSafeOutputPath`（拦截指向 `职业OS/` 的输出路径）；
  - 实现 `runWithConcurrency`（有界并发 `2` workers，保序返回结果）。
- [ ] **T-02**（`plugin-developer`）实现 `loadProductionEngineBridge(tmpDir)` 与隔离 `evaluateCaseWithAgy()`：
  - 用 `esbuild.build`（stub `obsidian`）将 `src/engine.ts` 打包至 `os.tmpdir()` 下沙盒目录，零 Prompt 拷贝漂移；
  - 将 `drill-schema.json` 复制到 `tmpDir`，所有 `spawn(bin, args, { cwd: tmpDir, windowsHide: true })` 严格使用参数数组、`--print <prompt>` 置尾，无 `shell: true`、无静默降级；
  - 支持 `--dry-run`，且 `finally` 必删 `tmpDir`。
- [ ] **T-03**（`plugin-developer`）实现指标聚合与报告渲染：
  - `checkSoftRuleLeakage`（NFKC + 大小写不敏感 + `matchKeywords` 精准检测 `missing_points` 误扣，另统计 `bonus_reminders` 命中率）；
  - `computePercentile`（Nearest-Rank，空数组返回 `null`）；
  - `checkIdealAnswerBrevity`（对齐 `220 CPM` / `120 WPM`，校验换行/加粗首行/抓手条目数/`en-l2` 单句词数）；
  - `aggregateBenchmarkReport` 与 `renderBenchmarkMarkdown`（转义表格 `|` 与动态 JSON fence，输出至 `docs/exploration/2027-01-01-agy评分引擎12题多维校准基准报告.md`）。

## Phase 2 · 离线单测与脚本接入
- [ ] **T-04**（`plugin-developer`）新增 `tests/stage12-agy-benchmark.test.mjs`：
  - 完整覆盖 `EDGE-01`～`EDGE-10`（缺失 `agy.exe` 不降级、非零退出/超时/畸形 JSON 记录错误且非零退出、平分/倒挂单调失败、`bar-raiser`/`en-l2` 误扣捕获、墙文本/超长句检出、非法参数与 `职业OS` 路径拦截、Nearest-Rank 边界）；
  - 验证 `runWithConcurrency` 并发度严格满足 `maxInFlight <= 2` 且确实并发（`maxInFlight === 2`）；
  - 验证临时目录清理与 Markdown/JSON 转义健壮性。
- [ ] **T-05**（`plugin-developer`）更新 `package.json`（与目标阶段 `manifest.json`）：
  - 添加 `"benchmark:agy": "node scripts/run-agy-benchmark.mjs"`；
  - 将 `tests/stage12-agy-benchmark.test.mjs` 接入 `npm test`；
  - Wave 4 交付时将版本号对齐为 `"4.3.0"`。

## Phase 3 · 门禁验证与真实 12 题校准执行
- [ ] **T-06**（`plugin-developer`）执行离线门禁 Gate 1：
  - `npm run typecheck`、`npm run build`、`npm run build:preview`、`npm test`、`npm run test:e2e` 全绿；
  - 执行 `npm run benchmark:agy -- --dry-run` 核验 12 用例清单与参数结构。
- [ ] **T-07**（`plugin-developer`）在具备可用 `agy.exe` 的桌面环境执行真实 12 题基准：
  - 运行 `npm run benchmark:agy`；
  - 核验产出 `docs/exploration/2027-01-01-agy评分引擎12题多维校准基准报告.md`（12/12 成功、`6/6` `Green > Red`、`softRules` 0% 误扣、延迟 `p50`/`p95` 与 `ideal_answer` 口述精炼度统计完整）；
  - 确认 `os.tmpdir()` 无残留 `careerdrill-agy-bench-*` 目录且 `职业OS/` 100% 零改动。
- [ ] **T-08**（`adversarial-qa` + `candidate-coach`）：
  - Gate 2 质检：审计报告 JSON 合法性、真实 `agy.exe` 零降级证据、误扣检测无漏检、Vault 只读零漂移；
  - `candidate-coach` 抽查报告中 `Q-053` / `Q-067` / `Q-087` 的 `ideal_answer` 是否真像 7 年资深测开 30–60 秒脱口而出的口语回答。

# Plan 015: `agy.exe` 三轮对抗追问链深度基准与 `v4.5.0` 全景 README（Wave 6）

- **对应 Spec**：[spec.md](./spec.md)
- **执行分支**：`feat/v4-studio`（严禁合并 `main`，`main` 锁定 `v3.0.0`）
- **目标版本**：`4.5.0`

---

## 1. 技术方案总览

本波次拆为两个低耦合、零业务破坏的交付面：
1. **多轮对抗追问链基准引擎**（`scripts/run-followup-chain-benchmark.mjs` + `tests/stage14-followup-benchmark.test.mjs`）——**最大化复用 Wave 4 `scripts/run-agy-benchmark.mjs` 已验证的纯函数与沙盒桥**，仅增量新增多轮链路编排、`historyDigest` 构造、`conversationId` `-r` 位序透传、追问非重复度相似度与深挖信号分类。
2. **全景仓库根 `README.md` 与 `4.5.0` 版本对齐**——纯文档更新 + `package.json` / `manifest.json` 升版，**零运行时业务代码侵入**。

```text
scripts/run-followup-chain-benchmark.mjs
 ├── 复用自 run-agy-benchmark.mjs:
 │    assertSafeOutputPath / runWithConcurrency / computePercentile
 │    checkSoftRuleLeakage / checkIdealAnswerBrevity / checkEnL2FeedbackObservation
 │    loadProductionEngineBridge / resolveAgyBinaryForBenchmark / spawnAgyEvaluation
 └── 新增多轮核心:
      FOLLOWUP_CHAINS (Q-001 / Q-053 / Q-067 / Q-087 × R1→R2→R3)
      buildFollowUpHistoryDigest (严格对齐 src/state.ts buildFollowUpContext)
      buildFollowUpAgyArgs (-r <cid> 置于 --print <prompt> 之前)
      normalizeFollowUpText / computeFollowUpSimilarity (Bigram Dice + Token Jaccard)
      classifyFollowUpDepth (L1 表层 / L2 工程机制 / L3 反例高压边界)
      runSingleFollowUpChain (严格串行 R1→R2→R3，前轮失败则后续标记 skipped)
      aggregateFollowUpReport / renderFollowUpMarkdown
```

---

## 2. 关键设计决策与复用策略

### 2.1 `historyDigest` 零漂移契约
- 检查确认：`src/state.ts` 内的 `buildFollowUpContext` 目前是 `private` 方法，裁剪规则为：
  - `question`: `.replace(/\s+/g, " ").trim().slice(0, 100)`
  - `summary`: `.replace(/\s+/g, " ").trim().slice(0, 120)`
  - `remainingGaps`: `(missing_points ?? []).slice(0, 3)` 各 `.replace(/\s+/g, " ").trim().slice(0, 80)` 过滤空串
- 方案：在 `scripts/run-followup-chain-benchmark.mjs` 中实现纯函数 `buildFollowUpHistoryDigest(priorRounds)`，并在 `tests/stage14-followup-benchmark.test.mjs` 中直接断言它与上述裁剪规则完全一致（**默认零侵入 `src/state.ts`**；若 `plugin-developer` 认为值得顺手抽出公共函数，也只允许提取纯函数并在 `src/state.ts` 原位调用，保持行为 100% 不变）。

### 2.2 链内串行 + 链间有界并发 `2`
- 为什么不能把 12 步直接丢给 `runWithConcurrency(12, 2)`？因为 R2 依赖 R1 的 `follow_up_question`、`summary`、`missing_points` 和 `conversationId`，R3 依赖 R1+R2。
- 因此采用**两层调度**：
  - 外层：`runWithConcurrency(FOLLOWUP_CHAINS, concurrency /* default 2 */, chainWorker)`
  - 内层：`for (round = 1..3)` 严格 `await` 串行；任一轮 `status !== "ok"` 立即将剩余轮次记录为 `skipped_due_to_prev_failure` 并结束该链。
- 耗时预估（基于 Wave 4 `docs/exploration/2027-01-01-agy评分引擎12题多维校准基准报告.md` 实测单轮 `p50=22.7s / p95=29.9s`）：
  - `4` 条链 × `concurrency=2` = `2` 批 × `3` 轮 × `~23–30s` ≈ **2.5–3.5 分钟**。默认 `--timeout-sec 120` 留足安全余量，且多轮上下文较长时不易误超时。

### 2.3 `-r <conversationId>` 位序与 `--stateless-rounds`
- 对齐 `src/engine.ts` 第 387–394 行已验证的参数顺序：
  ```text
  --output-format json --disable-slash-commands --effort <effort> --json-schema <tmpSchemaPath> [--model <m>] [-r <conversationId>] --print <prompt>
  ```
- 若 R1 返回了 `conversationId`，默认模式（`stateful-r`）在 R2 传 `-r cid1`，R3 传 `-r cid2 || cid1`；若用户传 `--stateless-rounds`，则不传 `-r`，仅靠 `historyDigest` 传递前序摘要，便于对比测试无会话续接时的重复率变化。

### 2.4 追问非重复度相似度算法（零外部依赖）
- 针对中英文混合场景（`Q-001/053/067` 中文 + `Q-087` 中英双语 L2 提问）：
  - 先做 `normalizeFollowUpText`（`NFKC`、小写、去除标点与多余空白；`en-l2` 同步提供英文主干去括号中文提示后的比对口径，两者取更严者或按主语言比对）；
  - 同时计算 **字符 Bigram Dice**（对中文极友好）与 **词/字 Token Jaccard**（对英文极友好），取 `max(dice, jaccard)`；
  - `normA === normB` 或 `similarity >= 0.72` 判为重复/高相似复读（FAIL）。
- R3 收官轮特殊契约：`src/engine.ts` 允许第 3 轮返回空 `follow_up_question`，故 R3 为空记 `r3ClosingEmpty: true`（PASS），而 R1/R2 为空必须 FAIL。

### 2.5 根目录 `README.md` 准确性核对清单
撰写 `README.md` 时逐项读取真源，**严禁凭记忆瞎写**：
- 7 个 Tab 名称与顺序 ← `src/shortcuts.ts` `ALT_TAB_ORDER` & `SHORTCUT_DEFINITIONS`
- 3 套主题预设 ← `src/types.ts` `UI_THEME_PRESETS`（`porcelain` / `sage` / `azure`）
- 快捷键表 ← `src/shortcuts.ts` `SHORTCUT_DEFINITIONS`
- 所有 `npm run` 命令 ← `package.json` `scripts`
- 部署与回滚产物/环境变量 ← `scripts/deploy-obsidian.mjs` & `scripts/rollback-v3.mjs`
- 预览地址 ← `preview/serve.mjs`（`127.0.0.1:4179`）
- 零 secrets 扫描：不写任何 API Key、Token、邮箱凭证、`open_id`。

---

## 3. 涉及文件清单

| 文件 | 变更类型 | 说明 |
| --- | --- | --- |
| `scripts/run-followup-chain-benchmark.mjs` | 新增 | 4×3=12 链式 `agy.exe` 深度基准脚本（复用 `run-agy-benchmark.mjs`） |
| `tests/stage14-followup-benchmark.test.mjs` | 新增 | 离线纯逻辑与边界单测（覆盖 `EDGE-01`～`EDGE-09`） |
| `README.md` | 新增 | `CareerDrill v4.5.0` 全景仓库根文档（含 `EDGE-10` 零密钥校验） |
| `package.json` | 修改 | 新增 `benchmark:followup`、接入 `stage14-followup-benchmark.test.mjs` 到 `test`、升版 `4.5.0` |
| `manifest.json` | 修改 | 升版 `4.5.0` |
| `docs/exploration/2027-01-01-agy三轮追问链深度基准报告.md` | 产出物 | 真实 `agy.exe` 4×3 基准运行生成 |

---

## 4. 风险与回滚策略
- **风险 1**：`agy.exe` `-r <conversationId>` 在多轮长上下文下出现会话锁定或延迟飙升 → 缓解：每次启动均在 `os.tmpdir()` 独立沙盒，默认 `concurrency=2`、`timeoutSec=120`，且提供 `--stateless-rounds` 诊断对比开关。
- **风险 2**：中文改写同义追问可能误触高相似度阈值或漏放 → 缓解：默认阈值 `0.72` 兼顾去复读与容忍正常领域术语重叠（如 `Creed v70` / `libUE4.so` / `Prompt 注入`），并在报告中逐链打印完整 R1/R2/R3 追问原文供 `candidate-coach` 人工复核。
- **风险 3**：`run-agy-benchmark.mjs` 若未安全暴露全部复用函数或被 `import` 时有副作用 → 核实 `run-agy-benchmark.mjs` 已有 `isMain` 守卫且导出所需全部纯函数，直接 `import` 安全零副作用。
- **回滚**：所有改动均在 `feat/v4-studio`，不触碰 `main` 与 `职业OS/`；实时 Obsidian 插件如需回退可执行 `npm run rollback:v3`。

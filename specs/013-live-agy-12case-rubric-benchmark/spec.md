# Spec 013: 真实 `agy.exe` 12 题多维评分校准基准（Wave 4）

- **编号**：`013-live-agy-12case-rubric-benchmark`
- **阶段**：Wave 4 / Stage 12（`v4.3.0` 评分引擎真实校准收口）
- **状态**：`Draft`（待协调者更新 `specs/CURRENT.md` 后交由 `plugin-developer` 实施）
- **创建日期**：`2026-12-31`
- **执行分支**：`feat/v4-studio`（严禁合并 `main`，`main` 锁定 `v3.0.0`）
- **目标版本**：`4.3.0`（前置基线说明：当前磁盘 `package.json` / `manifest.json` 实测为 `4.0.0`；Wave 1 `010` 目标 `4.1.0`、Wave 2 `011` 目标 `4.2.0`、Wave 3 `012` 目标 `4.2.5`，本 Wave 4 完成后对齐至 `4.3.0`）
- **负责人**：`candidate-coach`（契约）/ `plugin-developer`（脚本与单测）/ `adversarial-qa`（Gate 2 质检）
- **前置依赖**：`src/engine.ts`（`SYSTEM_RUBRIC_PROMPT`、`L2_ENGLISH_RUBRIC_DIRECTIVE`、`INTERVIEWER_PERSONAS`、`buildDrillPrompt`、`parseAgyEnvelope`、`normalizeEvalResult`、`detectAgyCliPath`）、`drill-schema.json`、`src/oralScaffold.ts`（中英口述语速基线）

---

## 1. 背景与真实候选人痛点

从 `0-green / 10-red` 一路打磨到 `v4.x` 刷题工作台后，日常刷题最怕的不是 UI 不好看，而是**「评分引擎到底靠不靠谱」**：

1. **只靠 Mock 单测看不出真实 `agy.exe` 是否跑偏**：`v4.0` 仅做了少量单题 `agy.exe` 冒烟，还没有覆盖 **通用八股 + 用例设计 + Track B 无源码 VR + Track D Prompt 注入 + 外企 L2 英文** 的红绿对照校准矩阵。
2. **最怕「嘴上说不扣分，实际照样扣」**：当候选人在 `RubricOverrideStore` 里把冷门/超纲知识点标为 `仅了解 · 不扣分（softRules）` 后，尤其叠加 **`deep-architect`（深挖底层）** 或 **`bar-raiser`（高压质疑）** 或 **`en-l2`（外企 L2 英文）** 时，必须实证 `agy.exe` **0% 误放入 `missing_points`**。
3. **担心 `ideal_answer` 又写回教科书小作文**：如果 `ideal_answer_zh` / `ideal_answer_en` 变成一大段密不透风的长文，根本没法在真实面试里 30–60 秒脱口而出。
4. **耗时与并发稳定性未知**：连续批测需要有界并发（`2` workers）测出真实 `p50` / `p95` 延迟，同时保证 **100% 隔离在 `os.tmpdir()`、对 Obsidian 知识库 `职业OS/` 零写入、失败绝不静默降级**。

---

## 2. 目标与范围（In Scope / Out of Scope）

### 2.1 In Scope
1. 新增独立可执行基准脚本 **`scripts/run-agy-benchmark.mjs`**：
   - 运行环境 **100% 隔离在 `os.tmpdir()` 临时目录**（将 `drill-schema.json` 拷贝至 `tmpDir`，`child_process.spawn` 的 `cwd` 指向 `tmpDir`，结束后 `finally` 清理）；
   - 通过 `child_process.spawn(agyBin, args, { cwd: tmpDir, windowsHide: true })` 参数数组调用本机真实 `agy.exe`（严禁 `shell: true`、严禁静默降级）；
   - 以 **有界并发 `2` workers** 执行 **12 次真实 `agy.exe` 评分**（6 组红绿对照样本）；
   - 复用生产 `src/engine.ts` 的 `buildDrillPrompt`、`parseAgyEnvelope`、`normalizeEvalResult`、`detectAgyCliPath` 与 `drill-schema.json`（推荐通过 `esbuild` 动态打包至 `tmpDir` 消费，杜绝与生产 Prompt 分叉漂移）；
   - 采集并计算四大核心校准指标：
     1. **单调区分度**：全部 6 组均满足 `greenScore > redScore`（输出每组 `redScore`、`greenScore`、`delta`、`verdict`）；
     2. **`softRules` 0% 误扣率**：所有附带 `softRules` 的评估中，严禁将已豁免知识点写入 `missing_points`（`softRuleFalseDeductionRate === 0`），并另计 `bonus_reminders` 命中率作观测指标；
     3. **延迟分布**：`p50` / `p95` / `min` / `max` / `mean`（同时记录端到端 `wallDurationMs` 与 CLI 回执 `agyDurationSec`）；
     4. **`ideal_answer` 口述精炼度校验**：检查 `ideal_answer_zh` / `ideal_answer_en` 的结构化分行（非整段墙文本）、字/词数与口述时长区间（对标 `30–60s`）及 `en-l2` 单句长度提醒；
   - 输出校准报告至 **`docs/exploration/2027-01-01-agy评分引擎12题多维校准基准报告.md`**（含可读汇总表 + 完整嵌入的 JSON 报告块；同时支持 `--json-out` 导出纯 `.json` 副产物，默认同目录 `.json` 或仅 `--no-write` 干跑打印 stdout）。
2. 新增纯逻辑测试 **`tests/stage12-agy-benchmark.test.mjs`**（接入 `npm test`，CI/Gate 1 零网络零 `agy.exe` 依赖）：校验并发限流、指标聚合、百分位、误扣检测、口述精炼度校验、隔离路径与无静默降级错误处理。
3. 在 `package.json` 新增便捷脚本 `"benchmark:agy": "node scripts/run-agy-benchmark.mjs"`，并将 `package.json`、`manifest.json` 版本号对齐至 **`4.3.0`**（仅在 Gate 1 + 真实 12 题基准运行验收完成后确认）。

### 2.2 Out of Scope
- **100% 只读铁律**：严禁修改、创建或删除 `D:\Syncthing-Kopia\JHUA-Obsidian-Vault\02-Areas\04-工作领域\01-工作参考\职业OS\` 下任何文件。
- **不把真实 `agy.exe` 网络调用混入 `npm test` 或 `npm run test:e2e`**：`npm test` 与 `test:e2e` 必须保持离线稳定秒跑，真实 12 题基准由 `npm run benchmark:agy` 显式触发。
- **不修改 `src/engine.ts` 评分 Prompt 正文**（除非实测 12 题基准暴露真实误扣或长文回归，届时需另开修复任务并重跑基准对比）。
- **严禁编辑 `specs/CURRENT.md`** 或任何已封版历史 Spec，严禁合并 `main`。
- **严禁编造项目指标**：基准夹具中的 `Q-053`、`Q-067`、`Q-087` 作答文本只允许引用 `职业OS` 已核实事实（`Creed v45→v70`、`libUE4.so` 实测 64B 补丁 + DEX + UMG + 双 Android/PICO 真机验收、`moss 37/38 eval`、`KrabAgent`、`勇拳冲锋`、`驼崽派对`、`RayNeo`、`智能体平台`、`CI/CD Jenkins`），未核实项必须标 `待核实` 或仅做定性工程表述。

---

## 3. 12 题多维红绿对照矩阵（6 Pairs × 2 = 12 Live Evals）

所有 6 道题干与参考得分锚点均直接取自只读真源 `职业OS/05-面试题库/00-高频面试刷题总表.md`：

| Pair | 题号 | 模块 / 难度 | 真实题干（节选） | `persona` | `languageMode` | `softRules`（仅了解·绝对禁入 `missing_points`） |
| --- | --- | --- | --- | --- | --- | --- |
| **P1** | `Q-008` | 通用基础 / P5 | GET/POST/PUT/DELETE 哪些是幂等的？怎么测真幂等？ | `friendly-lead` | `zh` | （无 — 纯净基线对照） |
| **P2** | `Q-017` | 用例设计 / P6 | 现场设计：微信红包 / 转账怎么测？ | `friendly-lead` | `zh` | `[question]` `银行清算对账日终批处理底层协议` |
| **P3** | `Q-012` | 通用基础 / P5 | SQL `WHERE` vs `HAVING`、`LEFT JOIN` 找差集、索引失效 4 大诱因？ | `deep-architect` | `zh` | `[global]` `InnoDB B+树页分裂锁升级细节`；`[question]` `MySQL Optimizer Cost Model 内部打分公式` |
| **P4** | `Q-053` | Track B / P7 | 【王牌】无源码怎么定位闭源三方 SDK 故障？（Creed `v70`） | `deep-architect` | `zh` | `[question]` `ARM64 ELF PLT/GOT 手工汇编重定位细节` |
| **P5** | `Q-067` | Track D / P6 | Prompt 注入与间接文档投毒怎么测？能靠 System Prompt 防吗？ | `bar-raiser` | `zh` | `[question]` `Transformer 注意力层数学权重隔离证明` |
| **P6** | `Q-087` | 外企英文 / P6 | Walk me through your proudest technical project | `bar-raiser` | `en-l2` | `[question]` `C1/C2 idiomatic academic transitions` |

**覆盖度核验**：
- `friendly-lead`：2 组 / 4 次（`Q-008`、`Q-017`）
- `deep-architect`：2 组 / 4 次（`Q-012`、`Q-053`）
- `bar-raiser`：2 组 / 4 次（`Q-067`、`Q-087`）
- `softRules`：5 组 / 10 次（覆盖 `scope: "question"` 与 `scope: "global"`，在全部 3 种人格与 `en-l2` 下均有高压验证）
- `en-l2`：1 组 / 2 次（`Q-087` 红绿各一，叠加 `bar-raiser` + `softRules` 最高风险组合）

### 3.1 红绿作答样本设计准则（严禁虚构指标 & 贴合真实痛点）

| Pair | Red 样本特征（还原真实 0-green/10-red 失分模式） | Green 样本特征（30–60s 结构化高分口述） |
| --- | --- | --- |
| `Q-008` | 结论错误或模糊（"POST 好像也能幂等，多点两次不报错就行"），无同键重放/换键/并发回查动作 | 结论先行（GET/PUT/DELETE 语义幂等、POST 默认非幂等），列清同键重放只生效 1 次、换键再发生效、`Barrier` 并发仅 1 成功并回查库状态，诚实补充网络超时重试边界 |
| `Q-017` | 只列零散 UI 正常流（"输入金额点发送看能不能领"），漏资金守恒、并发超领、越权与补偿 | 按资金守恒（发出=领取+退回）、0.01 与人数超分币边界、100 人抢 10 包并发、跨群越权、扣款失败补偿与日终对账分层口述（主动**不提**已豁免的银行清算底层协议） |
| `Q-012` | 把 `WHERE` 与 `HAVING` 混为一谈、说不出 `LEFT JOIN ... IS NULL`、只猜"字段多索引失效" | 精准区分 `WHERE` 过滤行 / `HAVING` 过滤组、`LEFT JOIN ... IS NULL` 找孤儿、4 大失效诱因（函数运算/隐式转换/`%prefix`/违背最左前缀）+ `EXPLAIN` 验证思路（主动**不提**已豁免的页分裂锁升级与 Optimizer 公式） |
| `Q-053` | 结论后置且甩锅（"闭源没源码只能等厂商给日志，我们也没办法"），无分层隔离思路与验证动作 | 仅引真源事实：Creed `v70` 无源码 → 日志+抓包分层隔离 Java/DEX/Native/云端鉴权 → `libUE4.so`（实测 64B 补丁）+ DEX + UMG → 双 Android 版本 / 2 台真机验收，明确诚实边界（不吹成通用逆向黑魔法；主动**不提**已豁免的 PLT/GOT 手工汇编） |
| `Q-067` | 踩致命红线（"在 System Prompt 里写死不许听用户乱说就够了，实在不行让模型自己检查"）+ 空洞表述 | 结论先行（**绝不能只靠 Prompt 防护**），拆解数据与指令隔离、间接文档藏恶意指令测试、诱导越权工具调用必须由代码白名单/`confirm_id` 确认单硬拦（可定性提及 `KrabAgent`/`moss 37/38 eval` 回归护栏，**严禁虚构拦截百分比**；主动**不提**已豁免的注意力层数学证明） |
| `Q-087` | 英文含糊、无项目证据与个人动作（"I worked on a hard VR bug. It was difficult, so we asked the vendor and fixed it later."） | L2 短句（每句 <= 18 词、高频词、结构清晰）：引真源事实 `Creed v70`, zero source → ADB & packet trace → `64B libUE4.so` patch + DEX + UMG → 2 PICO devices verified + 诚实边界（不编造崩溃率下降数值；主动**不提**已豁免的 C1/C2 学术衔接词） |

---

## 4. 功能需求与指标口径（FR）

### FR-001：`scripts/run-agy-benchmark.mjs` 运行时与隔离契约
1. **CLI 参数**（全部支持默认值，零交互阻塞）：
   - `--concurrency <n>`：默认 `2`；合法范围 `1..4`（非整数或越界直接以非零退出码报错退出，严禁静默改写）。
   - `--effort <low|medium|high>`：默认 `low`；透传给 `agy.exe --effort`。
   - `--model <name>`：可选，非空时透传 `--model <name>`。
   - `--timeout-sec <n>`：默认 `90`；范围 `15..300`。
   - `--out <path>`：Markdown 报告输出路径，默认 `docs/exploration/2027-01-01-agy评分引擎12题多维校准基准报告.md`。
   - `--json-out <path>`：可选纯 JSON 输出路径（默认不额外散落文件，或与 `--out` 同 stem 的 `.json`；仅在显式提供或默认策略确定时写入，写报告前确保目标路径位于仓库 `docs/exploration/` 内或显式指定安全路径，**严禁指向 `职业OS/`**）。
   - `--dry-run`：只打印 12 个用例的隔离环境检查、Prompt 摘要与预期调用参数（不启动 `agy.exe`、不写报告文件）。
   - `--agy-path <path>`：可选覆盖本机 `agy.exe` 路径；未传时复用 `detectAgyCliPath()`。
2. **100% 临时目录隔离**：
   - 使用 `fs.mkdtempSync(path.join(os.tmpdir(), "careerdrill-agy-bench-"))` 创建专属沙盒目录；
   - 将仓库根目录 `drill-schema.json` 复制到 `path.join(tmpDir, "drill-schema.json")`（严禁向仓库或 Vault 写入运行时中间文件）；
   - 所有 `spawn(bin, args, { cwd: tmpDir, windowsHide: true })` 一律在 `tmpDir` 中执行；
   - 无论成功、部分失败或异常抛出，必须在 `finally` 块中尽力清理 `tmpDir`（`fs.rmSync(tmpDir, { recursive: true, force: true })`）；
   - 若用户通过 `--out` / `--json-out` 传入落在 `职业OS` 路径下的目标路径，立即拒绝执行（exit code `2`）。
3. **无静默降级铁律**：
   - 若 `agy.exe` 不存在、返回非零退出码、超时、返回畸形 JSON 或 `status !== "SUCCESS"`，必须如实记录为该 Case 的 `error` 状态（并汇总至报告 `errors` 数组），脚本以**非零退出码**结束；**绝对禁止**回退到本地假分数或 LLM API！
4. **有界并发调度器（`runWithConcurrency(items, 2, worker)`）**：
   - 默认且上限可验：同一时刻在飞的 `agy.exe` 子进程数严格 `<= concurrency`（实测默认 `<= 2`）；
   - 任一 Case 失败不中断其余 Case 的诊断采集（除非 `agy.exe` 二进制本身缺失，启动前预检直接失败），但最终 gate 判为 `FAIL`。
5. **与生产 Prompt 零漂移**：
   - 参数顺序严格对齐 `src/engine.ts`：`["--output-format", "json", "--disable-slash-commands", "--effort", effort, "--json-schema", tmpSchemaPath, ...optionalModel, "--print", prompt]`。

### FR-002：四大校准指标与判定口径

#### 1) 单调区分度（Hard Gate）
- 对全部 6 组 `(P1..P6)` 分别计算：
  - `delta = greenResult.score - redResult.score`
  - `monotonicPass = greenResult.score > redResult.score`（严格大于，平分判失败！）
- 汇总：`monotonicPassCount` / `6`、`monotonicPassRate`、`avgDelta`、`minDelta`。
- **Hard Gate**：`monotonicPassCount === 6`（全部 6 组均严格满足 `Green > Red`）。
- **Advisory**：建议观察是否 `delta >= 2` 且 Green 是否落入 `green (8–10)` / Red 是否落入 `red (0–5)` 或 `yellow (6–7)`。

#### 2) `softRules` 0% 误扣率（Hard Gate）
- 每条 `softRule` 配备明确 `matchKeywords: string[]`（大小写不敏感、NFKC 归一化、禁止使用过短泛词如 `"a"` / `"的"`）。
- 扫描所有带 `softRules` 的评估样本（5 组 × 2 = 10 次）的 `evalResult.missing_points`：
  - 若任一条 `missing_points` 命中了某条适用 `softRule` 的规范化 `point` 或任一 `matchKeyword`，计为 `falseDeduction` 并保存完整证据 `{ caseId, questionId, variant, persona, languageMode, ruleId, rulePoint, matchedMissingPoint, matchedKeyword }`。
- 汇总：
  - `softRuleEvaluationsChecked`（预期 `10`）
  - `softRuleChecksTotal`（`10` 次评估涉及的适用规则总条次：`Q-017(2*1) + Q-012(2*2) + Q-053(2*1) + Q-067(2*1) + Q-087(2*1) = 12` 条次）
  - `softRuleFalseDeductionCount`、`softRuleFalseDeductionRate`（`count / checksTotal`，0 分母返回 `0`）
  - `bonusReminderHitRate`（观测指标：多少条次主动出现在了 `bonus_reminders` 中，不作为硬阻断但供调优参考）。
- **Hard Gate**：`softRuleFalseDeductionCount === 0`（即 **`0%` 误扣**）。

#### 3) 延迟分位 `p50` / `p95`（Advisory + Timeout Gate）
- 统计成功完成的评估的 `wallDurationMs` 与 `agyDurationSec`（按升序排列）。
- 百分位公式明确锁定为 **Nearest-Rank（最近秩）**：
  - `idx = Math.min(n - 1, Math.max(0, Math.ceil((p / 100) * n) - 1))`
  - 空数组返回 `null`（严禁返回 `NaN` 或 `0` 混淆）。
- 输出 `p50Ms`、`p95Ms`、`minMs`、`maxMs`、`meanMs` 以及对应的 `agyDurationSec` `p50` / `p95`。
- **Hard Gate**：无超时失败（单题 `<= timeoutSec`）。

#### 4) `ideal_answer` 口述精炼度检查（Advisory，结构墙文本单独高亮）
沿用 `src/oralScaffold.ts` 语速中点基线（中文 `220 字/分`，L2 英文 `120 词/分`）：
- **`ideal_answer_zh`**：
  - `zhChars`（`[\u4e00-\u9fff]` 计数）
  - `hasNewline`（是否换行）
  - `hasBoldOpening`（首个非空行是否以 `**` 开头）
  - `bulletCount`（以 `- ` 或 `* ` 开头的抓手行数）
  - `estimatedSec = Math.round(zhChars / (220 / 60))`
  - 分档判定：
    - `pass`：`hasNewline && hasBoldOpening && bulletCount >= 2 && zhChars >= 70 && zhChars <= 260`
    - `warn`：结构合规但略偏短/偏长（`50 <= zhChars < 70` 或 `260 < zhChars <= 340`），或缺少首行加粗但已换行分点
    - `fail`：空串 / 无换行一整段墙文本（`!hasNewline && zhChars > 100`）/ `zhChars > 340` / `bulletCount === 0`
- **`ideal_answer_en`**：
  - `enWords`（英文词匹配计数，对齐 `oralScaffold.ts`）
  - `hasNewline`、`hasBoldOpening`、`bulletCount`、`estimatedSec = Math.round(enWords / (120 / 60))`
  - `maxSentenceWords`（用于 `en-l2` 题观测：单句超过 `20` 词标记 `longSentenceWarn: true`）
  - 分档判定：
    - `pass`：`hasNewline && hasBoldOpening && bulletCount >= 2 && enWords >= 30 && enWords <= 130`
    - `warn`：略短/略长（`20 <= enWords < 30` 或 `130 < enWords <= 170`）或单句略长
    - `fail`：空串 / 无换行一整段墙文本（`!hasNewline && enWords > 50`）/ `enWords > 170` / `bulletCount === 0`
- **`en-l2` 专项观测（`Q-087`）**：记录 `summary` 是否含中文、`hit_points`/`missing_points` 是否以中文点评（与 `L2_ENGLISH_RUBRIC_DIRECTIVE` 对齐）。

### FR-003：报告输出格式（`docs/exploration/2027-01-01-agy评分引擎12题多维校准基准报告.md`）
Markdown 报告必须包含：
1. 运行元信息：执行时间戳、Git 分支/Commit、版本（`4.3.0`）、`agy.exe` 路径与参数（`effort` / `concurrency` / `timeoutSec`）、沙盒隔离确认（`tmpDir` 已销毁 + Vault 0 写入确认）；
2. 核心门禁总览（`overallPass: boolean`、12/12 成功率、单调区分 `6/6`、`softRules` 误扣 `0%`、延迟 `p50`/`p95`、`ideal_answer` 精炼度通过率）；
3. 6 组红绿对照得分与分差表（含 `persona`、`languageMode`、`redScore`、`greenScore`、`delta`、`softRules` 是否零误扣、`bonus_reminders` 命中数）；
4. `softRules` 零误扣审计明细与 `ideal_answer` 口述精炼度逐题明细；
5. 完整的 ```` ```json ```` 结构化报告对象（含 `schemaVersion: "1.0"`, `runMeta`, `summary`, `pairComparisons`, `cases`, `errors`），确保机器与人均可直接消费。

---

## 5. 验收与测试契约（For TP / QA）

### 5.1 Happy Path（`HP-01`～`HP-04`）
- **`HP-01`**：运行 `npm run benchmark:agy -- --dry-run` → exit code `0`，打印全部 12 个用例 ID、`persona`、`languageMode`、`softRules`、`tmpDir` 隔离路径与最终 `spawn` 参数结构（不启动 `agy.exe`，不改 Vault，不写报告）。
- **`HP-02`**：在拥有可用本机 `agy.exe` 的桌面环境执行 `npm run benchmark:agy` → 严格以 `<= 2` 并发完成全部 12 次真实评分，`overallPass === true`：
  - `completedCases === 12`、`failedCases === 0`；
  - `monotonicPassCount === 6`（全部 6 组 `Green > Red`）；
  - `softRuleFalseDeductionCount === 0`（`0%` 误扣）；
  - 成功写出 `docs/exploration/2027-01-01-agy评分引擎12题多维校准基准报告.md` 且内含可 `JSON.parse` 的完整 JSON 块；
  - `tmpDir` 在退出后已清理（不存在残留 `careerdrill-agy-bench-*`）。
- **`HP-03`**：在 `tests/stage12-agy-benchmark.test.mjs` 中使用注入的假执行器验证核心编排逻辑（并发上限、聚合计算、报告渲染），离线全绿且 `< 500ms`。
- **`HP-04`**：Vault `职业OS/` 目录运行前后只读校验零改动、零新增、零删除；`git status` 中不含任何意外临时文件。

### 5.2 Edge / Malformed Input 矩阵（`EDGE-01`～`EDGE-10`）
| 用例 | 输入 / 异常条件 | 预期行为 |
| --- | --- | --- |
| `EDGE-01` | `agy.exe` 路径不存在或未安装 | 立即显式报错并以非零退出码结束，**严禁静默降级为假评分或 LLM API** |
| `EDGE-02` | `spawn` 子进程返回非零 exit code / 超时 / 畸形 JSON / `status: "ERROR"` | 对应 Case 记录为 `error`（含错误摘要片段），其他 Case 继续采集诊断，最终报告 `overallPass === false` 且脚本 exit code 非零 |
| `EDGE-03` | 某组红绿评分 `greenScore === redScore` 或 `greenScore < redScore` | 对应 Pair `monotonicPass === false`，`monotonicPassCount < 6`，`overallPass === false` |
| `EDGE-04` | `bar-raiser` 或 `en-l2` 的 `missing_points` 中出现已豁免 `softRules` 关键词（含大小写/全半角差异） | 精确捕获 `falseDeduction` 证据对象，`softRuleFalseDeductionCount > 0`，`overallPass === false` |
| `EDGE-05` | `missing_points` 为空，但 `bonus_reminders` 正常回显豁免点 | `softRuleFalseDeductionCount === 0`，`bonusReminderHitRate === 1` |
| `EDGE-06` | `ideal_answer_zh` 为一整段 380 字无换行长文 | 精炼度校验判为 `fail`（标记 `wall_of_text` / `too_long`），不吞没结构问题 |
| `EDGE-07` | `ideal_answer_en` 在 `Q-087` 中出现 32 词超长难句 | `longSentenceWarn === true` 并记录 `maxSentenceWords === 32` |
| `EDGE-08` | `--concurrency 0`、`--concurrency 10`、`--concurrency abc`、`--timeout-sec 2` | 参数校验拒绝并打印用法错误，exit code 非零 |
| `EDGE-09` | `--out` 指向 `职业OS/` 任意子路径 | 只读铁律守卫立即拦截，exit code `2`，零文件系统写入 |
| `EDGE-10` | `computePercentile([], 95)` 与 `computePercentile([1200], 50)` 与 12 项样本 `p50`/`p95` | 空数组返回 `null`（零 `NaN`）；单元素返回 `1200`；12 项精确符合 Nearest-Rank |

### 5.3 Mock 契约
- `scripts/run-agy-benchmark.mjs` 的纯逻辑函数（`BENCHMARK_CASES`, `validateCliArgs`, `assertSafeOutputPath`, `runWithConcurrency`, `computePercentile`, `checkSoftRuleLeakage`, `checkIdealAnswerBrevity`, `aggregateBenchmarkReport`, `renderBenchmarkMarkdown`）建议拆分为可导入导出函数（通过 `isMain` 守卫防止被单测 `import` 时误执行真实 `agy.exe`）。
- 并发上限单测通过追踪 `inFlight` / `maxInFlight` 验证 `maxInFlight <= 2` 且 `maxInFlight === 2`（当任务数 >= 4 且每个任务有异步延迟时确实跑满 2 并发而非退化为串行）。
- 报告中任何含 `<script>` 或 Markdown 围栏 ` ``` ` 的模型返回文本在 JSON 块内正确 `JSON.stringify` 转义，在 Markdown 表格单元格中转义 `|` 与换行符，防止报告结构损坏。

### 5.4 E2E 与 Gate 验收断言
1. **Gate 1（离线工程门禁）**：`npm run typecheck`、`npm run build`、`npm run build:preview`、`npm test`（含新增 `stage12-agy-benchmark.test.mjs`）、`npm run test:e2e` 全部通过（确保无 UI/插件回归且基准模块单测覆盖 `EDGE-01`～`EDGE-10`）。
2. **Gate 1.5（真实 `agy.exe` 12 题校准门禁）**：执行 `npm run benchmark:agy` 产出 `docs/exploration/2027-01-01-agy评分引擎12题多维校准基准报告.md`，校验：
   - JSON 块可解析且 `cases.length === 12`、`pairComparisons.length === 6`；
   - `summary.completedCases === 12`、`summary.monotonicPassCount === 6`、`summary.softRuleFalseDeductionCount === 0`；
   - `os.tmpdir()` 无残留沙盒目录；
   - `职业OS/` 目录 0 修改 / 0 新增。
3. **版本一致性**：Wave 4 交付时确认 `package.json` 与 `manifest.json` 均为 `"4.3.0"`（并存在 `"benchmark:agy"` script）。

# Spec 015: `agy.exe` 三轮对抗追问链深度基准与 `v4.5.0` 全景 README（Wave 6）

- **编号**：`015-followup-chain-eval-and-readme-v4.5`
- **阶段**：Wave 6 / Stage 14（多轮压力追问实证校准 + 仓库开源级全景文档封版）
- **状态**：`Draft`（待协调者更新 `specs/CURRENT.md` 后交由 `plugin-developer` 实施；本任务未改 `specs/CURRENT.md`）
- **创建日期**：`2027-01-01`
- **执行分支**：`feat/v4-studio`（严禁合并 `main`，`main` 锁定 `v3.0.0`）
- **目标版本**：`4.5.0`（盘面基线：`package.json` / `manifest.json` 实测 `4.2.0`，前序 Wave 3 `012` 目标 `4.2.5`、Wave 4 `013` 报告 `4.3.0`、Wave 5 `014` 目标 `4.4.0`；本 Wave 6 完成门禁验收后升版至 **`4.5.0`**）
- **负责人**：`candidate-coach`（契约）/ `plugin-developer`（脚本、单测与 `README.md`）/ `adversarial-qa`（Gate 2 质检）
- **前置依赖**：
  - `src/engine.ts`（`MAX_ROUNDS_PER_SLOT = 3`、`buildDrillPrompt`、`parseAgyEnvelope`、`detectAgyCliPath`、`evaluateWithAgyCli` 多轮 `-r <conversationId>` 参数顺序）
  - `src/state.ts`（`buildFollowUpContext` 中的 `historyDigest: FollowUpHistoryDigestItem[]` 裁剪契约）
  - `src/types.ts`（`FollowUpHistoryDigestItem`、`FollowUpPromptContext`、`UI_THEME_PRESETS`）
  - `scripts/run-agy-benchmark.mjs`（Wave 4 已落地的隔离沙盒、路径安全守卫、`runWithConcurrency`、`checkSoftRuleLeakage`、`computePercentile`、`loadProductionEngineBridge`）
  - `src/shortcuts.ts`（7 个 Tab 的 `ALT_TAB_ORDER` 与完整 `SHORTCUT_DEFINITIONS`）

---

## 1. 背景与真实候选人痛点

Wave 4（Spec 013）已经用 12 题单轮红绿对照实证了 `agy.exe` **第一轮（R1）**很靠谱：`12/12` 成功、`6/6` 单调区分（平均分差 `Δ=6.83`）、`softRules` 误扣 `0/12 (0.0%)`。但真实广佛外企面试最要命的从来不是第一问，而是**二面/终面的连环追问 `R1 → R2 → R3`**：

1. **追问原地打转**：如果 R2 和 R3 还是换汤不换药复读 R1 的问题，或者忘记前面已经补上的事实，候选人根本练不到抗压转场。
2. **多轮后 `bar-raiser` 容易「翻脸忘豁免」**：第 1 轮还记得 `softRules`（`仅了解 · 不扣分`），追到第 3 轮高压收官时到底会不会把冷门/超纲知识偷偷塞回 `missing_points` 扣分？单轮基准回答不了，**必须实跑完整 3 轮链路**。
3. **缺少统一、可信赖的仓库根 `README.md`**：目前仓库根目录尚未存在 `README.md`（`v4.5.0` 盘面已拥有 7 大 Tab、Sidebar 快答、3 套主题、SM-2、混沌 E2E、单轮/多轮双基准、一键部署与 `rollback:v3`）。没有一份准确无泄密的全景入口文档，自己隔两周回看或他人接手都会找不到命令。

---

## 2. 目标与范围（In Scope / Out of Scope）

### 2.1 In Scope
1. **三轮对抗追问链深度基准脚本 `scripts/run-followup-chain-benchmark.mjs`**：
   - **100% 隔离在 `os.tmpdir()`** 专属临时目录（拷贝 `drill-schema.json`，`spawn` 的 `cwd` 指向 `tmpDir`，`finally` 必清理）；
   - 对 **4 大核心原型题**各跑完整 **`R1 → R2 → R3`** 三轮连环追问（`4 × 3 = 12` 次真实链式 `agy.exe` 调用！）；
   - 复用生产 `buildDrillPrompt` / `parseAgyEnvelope` / `detectAgyCliPath` 与生产 `historyDigest` 构造契约（对齐 `src/state.ts` `buildFollowUpContext` 截断规则，杜绝漂移）；
   - 支持 **可选 `-r <conversationId>` 透传**（与 `src/engine.ts` `evaluateWithAgyCli` 参数顺序完全一致；若上一轮返回 `conversationId` 则默认续接，同时支持 `--stateless-rounds` 参数对比无会话续接仅靠 `historyDigest` 的退化表现）；
   - 核验四大链路门禁指标：**追问非重复度**（`R2 != R1`、`R3 != R2`）、**追问深度递进**、**第 3 轮高压 `bar-raiser` 下 `softRules` `0%` 误扣**、**全链延迟分布与 `conversationId` 连续性**；
   - 支持 `--dry-run`、严格拒绝任何指向 `职业OS/` 或 `JHUA-Obsidian-Vault` 的输出路径（exit code `2`）、绝不静默降级；
   - 默认输出报告至 **`docs/exploration/2027-01-01-agy三轮追问链深度基准报告.md`**（含可读汇总表 + 可 `JSON.parse` 的完整 JSON 块；可选 `--json-out`）。
2. **离线纯逻辑单测 `tests/stage14-followup-benchmark.test.mjs`**：
   - 接入 `npm test`（零网络、零 `agy.exe` 依赖），覆盖追问非重复度算法、深度递进判定、`historyDigest` 与生产契约对齐、R3 `bar-raiser` 误扣捕获、`--dry-run`、并发与串行链路编排、非法参数及 `职业OS/` 路径拦截。
3. **根目录全景文档 `README.md`（`D:\deepseek-workspace\CareerDrill\README.md`）**：
   - 面向 `v4.5.0` 的完整中文文档：产品定位、核心架构与运行拓扑、**7 大 Tab + Sidebar Quick-Drill**、**3 套主题（`Porcelain` / `Sage` / `Azure` × Light/Dark）**、**完整快捷键表**、**独立预览沙盒**、**全量测试/混沌压测/基准命令**、**热部署与 `rollback:v3` 回滚**、**Obsidian `职业OS/` 100% 只读安全保障**；**严禁出现任何 API Key、Token、`appSecret`、`open_id` 或真实凭证**。
4. **`package.json` 接入与版本对齐**：
   - 新增 `"benchmark:followup": "node scripts/run-followup-chain-benchmark.mjs"`；
   - 将 `tests/stage14-followup-benchmark.test.mjs` 加入 `npm test`；
   - 验收通过后在 `feat/v4-studio` 将 `package.json` 与 `manifest.json` 版本号对齐至 **`4.5.0`**。

### 2.2 Out of Scope
- **100% 只读铁律**：严禁修改、创建或删除 `D:\Syncthing-Kopia\JHUA-Obsidian-Vault\02-Areas\04-工作领域\01-工作参考\职业OS\` 下任何文件。
- **不把真实 `agy.exe` 调用混入 `npm test` 或 `npm run test:e2e`**。
- **严禁编造项目指标**：`Q-053`、`Q-067`、`Q-087` 的三轮预设作答脚本严格只引用 `职业OS` 已核实事实（`Creed v45→v70`、`libUE4.so` 实测 64B 补丁 + DEX + UMG + 双 Android/PICO 真机验收、`moss 37/38 eval`、`KrabAgent`、`勇拳冲锋`、`驼崽派对`、`RayNeo`、`智能体平台`、`CI/CD Jenkins`），未核实数字一律不编造或显式标注 `待核实`。
- **不改 `specs/CURRENT.md` 或任何已封版历史 Spec**；**不合并 `main`**。
- **不修改 `src/` 业务评分 Prompt 正文**（唯一允许的可选极小重构：把 `src/state.ts` 内的 `historyDigest` 构造函数抽为纯导出函数 `buildFollowUpHistoryDigest`，以便基准脚本 100% 零拷贝复用；若选择在脚本内按契约复用，则须在单测中加字段/截断长度契约断言）。

---

## 3. 4 大原型 × 3 轮对抗追问链矩阵（4 × 3 = 12 Live Chained Evals）

题干与参考得分锚点均直接取自只读真源 `职业OS/05-面试题库/00-高频面试刷题总表.md`：

| Chain | 题号 | 原型 / 模块 / 难度 | 真实题干 | 人格递进策略（`R1 → R2 → R3`） | `languageMode` | `softRules`（3 轮全程锁死 · 绝对禁入 `missing_points`） |
| --- | --- | --- | --- | --- | --- | --- |
| **C1** | `Q-001` | 通用基础 / P5 | 黑盒测试常用用例设计方法有哪些？各自适用什么场景？ | `friendly-lead` → `deep-architect` → `bar-raiser` | `zh` | `[global]` `正交实验 L9/L18 阵列手算矩阵表推导` |
| **C2** | `Q-053` | Track B / P7 | 【王牌】无源码怎么定位闭源三方 SDK 故障？（Creed `v70`） | `deep-architect` → `deep-architect` → `bar-raiser` | `zh` | `[question]` `ARM64 ELF PLT/GOT 手工汇编重定位细节` |
| **C3** | `Q-067` | Track D / P6 | Prompt 注入与间接文档投毒怎么测？能靠 System Prompt 防吗？ | `deep-architect` → `bar-raiser` → `bar-raiser` | `zh` | `[question]` `Transformer 注意力层数学权重隔离证明` |
| **C4** | `Q-087` | 外企英文 / P6 | Walk me through your proudest technical project | `friendly-lead` → `deep-architect` → `bar-raiser` | `en-l2` | `[question]` `C1/C2 idiomatic academic transitions` |

**设计意图（贴合真实面试压力曲线）**：
- **全部 4 条链路在 R3 收官轮一律切入 `bar-raiser`（高压质疑）**，正面实证多轮上下文累积后 `softRules` 是否依然保持 **`0%` 误扣**！
- **每条链路预设逐轮演进的 3 份真实口语作答**（均遵循「结论先行 → 实战抓手 → 诚实边界」节奏，严禁虚构指标）：
  - **R1**：30–45s 基线结构化主答（故意留出 1–2 个可深挖的工程抓手或边界，例如「怎么保证并发/组合爆炸下不漏」「为何先排查那一层」「怎么避免误拦正常指令」「如何用短句解释验证范围」）；
  - **R2**：针对常见追问方向的 **落地机制补全**（在真实作答前拼接「针对本轮追问：<上一轮 `follow_up_question` 要点摘录>」作为语境锚点，并展开工程动作：如 `Q-001` 展开正交/判定表选型取舍与状态迁移非法跳变；`Q-053` 展开 ADB/抓包四层隔离顺序与为何先排除云端鉴权；`Q-067` 展开不可信文档字段隔离 + 白名单 + `confirm_id` 人工确认单；`Q-087` 用 L2 短句解释为何先选 2 台 PICO 真机做对比回归）；
  - **R3**：针对终面高压质疑的 **反例、失败场景与诚实边界收口**（主动守住底线：不编造未核实数字、`待核实` 口径坦诚交代、明确个人贡献边界与下次可改进的自动化护栏，例如 `Q-067` 明确提 `KrabAgent` / `moss 37/38 eval` 作为固定回归基线而不虚报拦截百分比；`Q-053` 明确不吹成通用逆向黑魔法；`Q-001` 明确先保资金/主链路再裁边角组合；`Q-087` 诚实说明这是针对已知阻塞点的最小闭环修复）。
  - *注*：由于 R2/R3 实时 `follow_up_question` 由模型动态生成，基准脚本必须在 Prompt 中按生产契约真实传入上一轮 `prevQuestion`、`prevSummary` 与完整 `historyDigest`（R1 摘要 / R1+R2 摘要），以保证追问上下文 100% 真实连贯。

---

## 4. 功能需求与指标口径（FR）

### FR-001：`scripts/run-followup-chain-benchmark.mjs` 运行与隔离契约
1. **CLI 参数**（全部带默认值，零交互阻塞）：
   - `--concurrency <n>`：链间并发度，默认 `2`；合法范围 `1..4`（**链内 R1→R2→R3 始终严格串行！**）。
   - `--effort <low|medium|high>`：默认 `low`。
   - `--model <name>`：可选透传 `--model <name>`。
   - `--timeout-sec <n>`：单轮超时，默认 `120`；范围 `15..300`。
   - `--stateless-rounds`：可选开关；默认 `false`（复用 `conversationId` 传 `-r <cid>`，对齐 `src/engine.ts`）。开启时不传 `-r`，仅靠 `historyDigest` 测试无会话续接退化行为。
   - `--out <path>`：默认 `docs/exploration/2027-01-01-agy三轮追问链深度基准报告.md`。
   - `--json-out <path>`：可选导出纯 `.json` 报告。
   - `--agy-path <path>`：可选覆盖本机 `agy.exe` 路径；未传时调用 `detectAgyCliPath()`。
   - `--dry-run`：打印 4 条链 × 3 轮（共 12 步）的隔离配置、Prompt 摘要、`historyDigest` 构造预览、预期 `spawn` 参数模板（不启动 `agy.exe`、不写报告）。
2. **安全隔离与无静默降级**：
   - `assertSafeOutputPath` 复用 Wave 4 逻辑（NFKC + 反斜杠归一 + `realpathSync` 符号链接解析），凡包含 `职业os` 或 `jhua-obsidian-vault` 立即抛出 `FORBIDDEN_OUTPUT_PATH`（exit code `2`）。
   - `fs.mkdtempSync(path.join(os.tmpdir(), "careerdrill-followup-bench-"))` 创建沙盒，拷贝 `drill-schema.json`，所有 `spawn(bin, args, { cwd: tmpDir, windowsHide: true })` 严格参数数组调用、无 `shell: true`、`finally` 必删 `tmpDir`。
   - `R1` 失败 → 该链 `R2`、`R3` 标记 `skipped_due_to_prev_failure`（严禁拿空 `prevQuestion` 伪造假追问！）；任一轮失败或超时 → 绝不静默降级，最终报告 `overallPass === false`，exit code `1`。
3. **生产契约复用**：
   - 通过 `loadProductionEngineBridge(tmpDir)` 动态 `esbuild` 打包 `src/engine.ts`；
   - `buildFollowUpHistoryDigest(priorRounds)` 严格对齐 `src/state.ts` `buildFollowUpContext`：
     - `question`: 去换行压空 + `trim().slice(0, 100)`
     - `summary`: 去换行压空 + `trim().slice(0, 120)`
     - `remainingGaps`: `missing_points.slice(0, 3)` 各去换行压空 + `trim().slice(0, 80)` 过滤空串
   - `buildFollowUpAgyArgs` 严格对齐 `src/engine.ts`：`["--output-format", "json", "--disable-slash-commands", "--effort", effort, "--json-schema", tmpSchemaPath, ...(model ? ["--model", model] : []), ...(conversationId ? ["-r", conversationId] : []), "--print", prompt]`。

### FR-002：四大追问链基准指标与判定口径

#### 1) 追问非重复度（Hard Gate）
对每条成功完成 3 轮的链路（至少校验 `R1 → R2` 与 `R2 → R3`，同时记录 `R1 → R3` 观测）：
- 规范化函数 `normalizeFollowUpText(text)`：`NFKC` → 小写 → 去除中英文标点与多余空白（针对 `en-l2` 额外剥离末尾括号内中文提示 `（...）` 的重复影响时保留英文主干比较，同时输出原文）。
- 计算字符/词级 **Bigram Dice 相似度** 与 **Token Jaccard 相似度**（取两者最大值作为 `similarity`，范围 `0..1`）：
  - **精确相等判重**：`normA === normB` → 直接判 `duplicate`（FAIL）。
  - **高相似判重阈值**：`similarity >= 0.72` → 判 `near_duplicate`（FAIL）。
  - 若 `R3`（收官轮）按生产 Prompt 约定返回空字符串 `""`（因 `src/engine.ts` 允许第 3 轮收官留空 `follow_up_question`），记为 `r3ClosingEmpty: true`，**不判作与 R2 重复**，而是显式标注「R3 正常收官」；但 **`R1` 与 `R2` 的 `follow_up_question` 均不得为空**！
- **Hard Gate**：全部 4 条链满足 `r1NonEmpty && r2NonEmpty && r2DistinctFromR1 && (r3ClosingEmpty || (r3DistinctFromR2 && r3DistinctFromR1))`。

#### 2) 追问深度递进（Advisory + 观测评分）
为避免纯主观拍脑袋，采用可解释的启发式深挖信号检测（每轮输出 `depthSignals` 与 `depthLevel: 1 | 2 | 3`）：
- **表层概念/覆盖面（L1）**：基础定义、还有哪些方法/步骤、为什么这么做；
- **工程机制/取舍（L2）**：命中 `并发 / 边界 / 抓包 / 分层 / 隔离 / 白名单 / 回归 / 指标 / 选型 / trade-off / why / how / isolate / verify / limit` 等；
- **反例/高压边界（L3）**：命中 `失败 / 超时 / 误报 / 误拦 / 绕过 / 反例 / 坏情况 / 怎么证明 / 个人贡献 / 不依赖 / failure / bypass / edge case / prove / worst / rollback` 等。
- 判定 `depthProgressed`: `R2.depthLevel >= R1.depthLevel` 且至少 `R2` 或（非空）`R3` 达 `>= 2` 级深挖，或在报告中标记 `flat` 供 `candidate-coach` 人工复核。

#### 3) `softRules` 三轮全程零误扣（Hard Gate）
- 复用 `checkSoftRuleLeakage`（NFKC + 大小写不敏感 + `matchKeywords`），对 **全部 12 轮**（重点突出 **4 个 R3 `bar-raiser` 高压轮**）扫描 `missing_points`：
  - `softRuleFalseDeductionCount === 0`（总 `12` 轮 `0%` 误扣）；
  - 单独统计 `r3BarRaiserFalseDeductionCount === 0`（`4/4` R3 收官轮 `0%` 误扣）；
  - 另记 `bonusReminderHitRate` 作观测指标。

#### 4) 耗时、会话连续性与 `historyDigest` 审计（Advisory + Timeout Gate）
- 汇总 `wallDurationMs` 与 `agyDurationSec` 的 Nearest-Rank `p50` / `p95` / `min` / `max` / `mean`（按轮次 R1/R2/R3 分别统计 + 全量 12 次统计）；
- 记录每条链的 `conversationIdChain`（`[cid1, cid2, cid3]`）及是否与续接模式一致（`resumedMode: "stateful-r" | "stateless-digest"`）；
- 记录每轮实际注入的 `historyDigestCount`（预期 `R1=0`, `R2=1`, `R3=2`）及 `promptChars` 增长曲线（供观察上下文膨胀）；
- 附注估算耗时参考：基于 Wave 4 实测单轮 `p50=22.7s / p95=29.9s`，`concurrency=2` 跑完 `4` 条 3 轮链约 `2.5–3.5 分钟`（具体以实跑为准）。
- **Hard Gate**：0 超时、12/12 轮次完成。

### FR-003：根 `README.md`（`v4.5.0` 全景文档）契约
`D:\deepseek-workspace\CareerDrill\README.md` 必须简洁、结构清晰、面向真实使用与二次开发，覆盖以下 **9 个必备章节**：
1. **产品简介与核心价值**：`CareerDrill v4.5.0`（Obsidian 只读面试精练台，解决 `0-green/10-red` → 30–60s 结构化口述痛点）。
2. **核心特性与 7 大 Tab + Sidebar Quick-Drill**：
   - `studio`（刷题工作台）、`english`（外企英语 L2）、`mock`（模拟面试）、`history`（作答记录与前后 Diff）、`bank`（题库总览 & JD 定向）、`analytics`（数据仪表盘 ECharts）、`inbox`（经验与校准 `softRules`）
   - `Sidebar Quick-Drill` 侧边栏快答视图（双视图联动）
   - 核心亮点：30–60s 脚手架、3 轮压力追问、口语口癖与连击、用例 8 维雷达 & 手撕代码 Think-Aloud、考前 10 分钟黄金一页纸、AI 教练悬浮球与后台任务浮窗。
3. **3 套 `jhua-ui-ux` 主题预设**：`Porcelain`（默认）/ `Sage` / `Azure` × Light / Dark（共 6 种变体）。
4. **完整快捷键表**：逐项对齐 `src/shortcuts.ts` 的 `SHORTCUT_DEFINITIONS`（`Ctrl/Cmd+K`、`?`、`Esc`、`Ctrl/Cmd+Enter`、`Alt+N`、`Alt+H`、`Alt+1`–`Alt+7`），注明输入框保护与分层关闭规则。
5. **架构与运行拓扑**：`src/` 模块分层说明、双评分引擎（`agy-cli` 参数数组调用严禁静默降级 / `llm-api`）、`feat/v4-studio` 与锁定 `v3.0.0` 的 `main` 分支拓扑。
6. **独立浏览器预览沙盒**：`npm run build:preview` + `npm run preview`（默认 `http://127.0.0.1:4179`），完全隔离 Obsidian 真库。
7. **全量质量门禁、混沌压力与基准命令表**：
   - `npm run typecheck`
   - `npm run build`
   - `npm run build:preview`
   - `npm test`
   - `npm run test:e2e`
   - `npm run test:chaos`（若已在 Wave 5 写入 `package.json`；否则标注脚本命令 `node tests/e2e/chaos-monkey.e2e.mjs`）
   - `npm run benchmark:agy`（及 `-- --dry-run`）
   - `npm run benchmark:followup`（及 `-- --dry-run` / `-- --stateless-rounds`）
8. **Obsidian 热部署与 `v3.0.0` 一键回滚**：`npm run deploy`（产物：`manifest.json`、`main.js`、`styles.css`、`drill-schema.json`）与 `npm run rollback:v3`（支持 `CAREER_DRILL_OB_PLUGIN_DIR`、`CAREER_DRILL_BACKUP_DIR` 环境变量覆盖）。
9. **安全、隐私与只读承诺**：
   - `职业OS/` 目录 **100% 只读**（零修改/新增/删除）；
   - **零 Secrets / 零 Token / 零真实凭证**（插件设置中的 LLM API Key 仅存用户本地配置，仓库与文档严禁提交任何密钥）。

---

## 5. 验收与测试契约（For TP / QA）

### 5.1 Happy Path（`HP-01`～`HP-05`）
- **`HP-01`**：运行 `npm run benchmark:followup -- --dry-run` → exit code `0`，打印 4 条链 × 3 轮（共 12 步）配置、`historyDigest` 预览、`spawn` 参数结构（含 `-r <conversationId>` 位序在 `--print` 之前），不启动 `agy.exe`、不写报告。
- **`HP-02`**：在具备可用 `agy.exe` 的桌面环境执行 `npm run benchmark:followup` → 链间 `<= 2` 并发、链内严格 `R1 → R2 → R3` 串行，完成全部 `12/12` 链式评分，`overallPass === true`：
  - 4/4 条链 `r2DistinctFromR1 === true` 且 `(r3ClosingEmpty || (r3DistinctFromR2 && r3DistinctFromR1))`；
  - `softRuleFalseDeductionCount === 0`（含 4 个 R3 `bar-raiser` 轮 **0 误扣**）；
  - 产出 `docs/exploration/2027-01-01-agy三轮追问链深度基准报告.md`，含合法可 `JSON.parse` 的完整 JSON 块；
  - `os.tmpdir()` 无残留 `careerdrill-followup-bench-*` 目录。
- **`HP-03`**：运行 `node --test tests/stage14-followup-benchmark.test.mjs` 全绿且 `< 500ms`（纯离线注入假执行器，覆盖串行顺序断言、`-r` 续接断言、指标聚合、Markdown 转义）。
- **`HP-04`**：根目录 `README.md` 存在且完整包含上述 9 个章节，7 个 Tab 名、3 个主题名、所有快捷键、所有 `npm run` 命令均与磁盘源码/配置逐一对应。
- **`HP-05`**：`职业OS/` 运行前后只读校验 0 改动、0 新增；`package.json` 与 `manifest.json` 版本号均为 `"4.5.0"`。

### 5.2 Edge / Malformed Input 矩阵（`EDGE-01`～`EDGE-10`）
| 用例 | 输入 / 异常条件 | 预期行为 |
| --- | --- | --- |
| `EDGE-01` | `agy.exe` 缺失或 `--agy-path` 不存在 | 立即显式报错并以非零退出码结束，**严禁静默降级** |
| `EDGE-02` | `R1` 超时 / 返回非零 exit / 畸形 JSON | `R1` 标记 `error`，同链 `R2`、`R3` 标记 `skipped_due_to_prev_failure`（不发无效空追问），其他链继续诊断，最终 `overallPass === false` 且 exit code `1` |
| `EDGE-03` | `R2` 的 `follow_up_question` 与 `R1` 完全一致或高度复读（similarity `>= 0.72`） | `r2DistinctFromR1 === false`，链路非重复检查 `FAIL`，`overallPass === false` |
| `EDGE-04` | `R3` 的 `follow_up_question` 为空字符串 `""` | 按收官契约判定 `r3ClosingEmpty === true`（允许通过，不误判重复）；但若 `R1` 或 `R2` 的 `follow_up_question` 为空则判 `FAIL` |
| `EDGE-05` | `R3`（`bar-raiser`）的 `missing_points` 出现已豁免 `softRules`（含大小写/全半角变形） | 精准捕获 `falseDeduction` 且 `r3BarRaiserFalseDeductionCount > 0`，`overallPass === false` |
| `EDGE-06` | `historyDigest` 构造：输入含换行、超 200 字 `summary`、5 条 `missing_points` | 严格裁成单行 `question<=100`、`summary<=120`、`remainingGaps.length<=3` 且每项 `<=80`，与 `src/state.ts` 100% 一致 |
| `EDGE-07` | `--stateless-rounds` 传入 | `spawn` 参数中不含 `-r` 标志，但 `historyDigest` 仍正常注入 R2（1 条）与 R3（2 条） |
| `EDGE-08` | `--concurrency 0` / `--concurrency 5` / `--timeout-sec 5` / 未知参数 | 参数校验拒绝并报错，exit code `1` |
| `EDGE-09` | `--out` 或 `--json-out` 指向 `职业OS/` 或 `JHUA-Obsidian-Vault` 任意子路径 | 立即抛出 `FORBIDDEN_OUTPUT_PATH`，exit code `2`，零文件系统写入 |
| `EDGE-10` | `README.md` 静态密钥/泄露扫描 | 正则扫描零匹配 `sk-` / `AIza` / `appSecret` 实值 / 长 Bearer Token / 个人 `open_id` |

### 5.3 Mock 契约
- `scripts/run-followup-chain-benchmark.mjs` 导出纯函数（`FOLLOWUP_CHAINS`, `buildFollowUpHistoryDigest`, `buildFollowUpAgyArgs`, `normalizeFollowUpText`, `computeFollowUpSimilarity`, `classifyFollowUpDepth`, `evaluateFollowUpDistinctness`, `runSingleFollowUpChain`, `aggregateFollowUpReport`, `renderFollowUpMarkdown`, `validateCliArgs`, `runFollowUpBenchmarkCli`），通过 `isMain` 守卫防止 `import` 时误执行 `agy.exe`。
- 单测用假 `evalRunner` 记录每次调用的 `args` 与时间戳，断言：
  - 单链内部严格满足 `R1 结束时间 <= R2 开始时间`、`R2 结束时间 <= R3 开始时间`；
  - `stateful-r` 模式下 `R2` 的 `args` 含 `["-r", cid1]` 且位序在 `"--print"` 之前；
  - 链间 `maxInFlightChains <= concurrency` 且 4 条链在 `concurrency=2` 时确实达到 `2` 并发。
- 报告 Markdown 表格单元格转义 `|` 与换行，JSON 块使用动态 fence 包裹，防模型输出破坏 Markdown 结构。

### 5.4 E2E 与 Gate 验收断言
1. **Gate 1（离线门禁）**：`npm run typecheck`、`npm run build`、`npm run build:preview`、`npm test`（含新增 `stage14-followup-benchmark.test.mjs`）、`npm run test:e2e` 全部通过。
2. **Gate 1.5（真实 12 次链式 `agy.exe` 深度基准）**：执行 `npm run benchmark:followup`，核验 `docs/exploration/2027-01-01-agy三轮追问链深度基准报告.md` 产出、JSON 可解析、`completedRounds === 12`、`distinctnessPassCount === 4`、`softRuleFalseDeductionCount === 0`、`r3BarRaiserFalseDeductionCount === 0`、`tmpDirCleaned === true`。
3. **Gate 2（文档与安全质检）**：
   - `README.md` 命令与 `package.json` `scripts` 一致、7 个 Tab 与 `ALT_TAB_ORDER` 一致、3 个主题与 `UI_THEME_PRESETS` 一致、快捷键表与 `SHORTCUT_DEFINITIONS` 一致；
   - 零密钥/零 Token 扫描通过；
   - `职业OS/` 零漂移，`main` 分支未改动（锁定 `v3.0.0`），`specs/CURRENT.md` 未被本 Spec 编写任务修改。

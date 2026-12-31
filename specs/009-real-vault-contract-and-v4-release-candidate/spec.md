# Spec 009: 真实百题全库只读契约压测与 `v4.0.0` RC 封版

- **编号**：`009-real-vault-contract-and-v4-release-candidate`
- **状态**：`Draft`（待 Stage 7 完成且协调者更新 `specs/CURRENT.md` 后执行）
- **创建日期**：`2026-12-31`
- **负责人**：`candidate-coach`（契约）/ `plugin-developer`（实现与封版）/ `adversarial-qa`（Gate 2 终检）
- **前置依赖**：`001`～`007`（已 `Done`）+ `008-jd-targeted-prep-and-a11y-closure`（Stage 7，`buildJdPrepPack` 与两份示例 JD `待合入`）
- **目标版本**：CareerDrill `v4.0.0` Release Candidate（分支：`feat/v4-studio`；`main` 锁定 `v3.0.0` 标签不动）

## 1. 背景与目标

### 1.1 候选人视角：为什么必须做 Stage 8
Stage 0～7 的单测和 E2E 跑在 `preview/` 沙盒与合成夹具上。但真正要上广佛外企（Track B: XR/AI 眼镜/智能硬件，Track D: AI Agent 评测与安全，L2 实用口语）面试前，候补人打开的是**真实的 `职业OS/` 百题知识库与 20 次血淋淋的真实作答记录（`0` 绿 / `2` 黄 / `10` 红）**。只要有一道真实题目里的 Markdown 表格转义、`doNotCite` 项目弹药、畸形字段或 `NaN` 图表在真库下炸掉，考前 48 小时就掉链子。

Stage 8 只干两件硬核收口事：
1. **真库零写入全量契约压测（`tests/stage8-real-vault-contract.test.mjs`）**：把真实 `职业OS/` 的 100 道题、7 份口语详答、12 条急救诊断、16 张项目弹药卡与总账、20 次真实作答记录 **100% 只读载入内存**，把所有核心解析器与业务编排器横扫一遍，证明「零抛错、零 `NaN`、零 `undefined` 泄漏、零 `doNotCite` 泄漏、真库字节与 mtime 纹丝不动」。
2. **`v4.0.0` Release Candidate 封版与热部署核验**：在 `feat/v4-studio` 将 `package.json` 与 `manifest.json` 的 `"version"` 升至 `"4.0.0"`，通过 Gate 1 + Gate 2 终检并热部署，验证 live 插件 `manifest.json` 版本为 `"4.0.0"` 且 `v3.0.0` 回滚备份完好可用。

### 1.2 真实知识库基线（已只读核验）
以下数字均在 `2026-12-31` 只读实测于 `D:\Syncthing-Kopia\JHUA-Obsidian-Vault\02-Areas\04-工作领域\01-工作参考\职业OS\`：

| 真实资产路径（相对 `职业OS/`） | 实测基线 | 关键说明 |
| --- | --- | --- |
| `05-面试题库/00-高频面试刷题总表.md` | `100` 题（`Q-001`～`Q-100`，`100` 唯一 ID） | 主刷题表 |
| `_staging_20261224/C-诊断与百题详答/01-详解-*.md` ～ `07-详解-*.md` | `7` 份详答 → `100/100` 条 `coreConclusion` 非空 | `0` warnings |
| `_staging_20261224/C-诊断与百题详答/00-个人20次作答深度诊断与急救手册.md` | `12/12` 诊断条目、`5/5` L2 救命缓冲句 | 对应真实 12 题 |
| `03-项目复盘/00-项目沉淀总账.md` | 项目 S/A/B 三级总账 | 仅用于 `parseProjectLedger` 回退映射，自身被自动排除出弹药卡 |
| `03-项目复盘/项目复盘-*.md`（14 份）+ `_staging_20261224/B-项目沉淀/项目复盘-*.md`（2 份） | 共 `16` 张卡：`8` × `S/commercial`、`6` × `A/commercial`、`2` × `A/personal-experiment` | 其中 `1` 张 `doNotCite: true`（`运营数据中台`）；2 张个人实验卡为 `RayNeo(AI眼镜)`、`智能体平台(控制平面与架构演进)`；另 3 份元文档（总账、验收报告、合入建议）自动忽略 |
| `_drill_data/progress.json` | `version: 1`，`12` 题 / `20` 次作答（`0` 绿 / `2` 黄 / `10` 红），`updatedAt: 2026-12-23T10:01:33.529Z` | 真实冷启动分布 |

> 注：未在 `职业OS/` 中核实的额外业务指标一律保持 `待核实`，测试脚本与验收报告严禁虚构项目数据。实盘项目锚点仅引用已核实对象（如 `Creed v45→v70`、`moss 37/38 eval`、`KrabAgent`、`勇拳冲锋`、`驼崽派对`、`RayNeo`、`智能体平台`、`CI/CD Jenkins`）。

### 1.3 明确不做清单（Out of Scope）
- **100% 禁止修改、创建或删除** `职业OS/` 下任何文件（包括 `_drill_data/*`、`_staging_20261224/*`、`03-项目复盘/*`、`05-面试题库/*`）。
- **严禁合并 `main` 分支**（`main` 锁定 `v3.0.0` 标签），严禁修改 `specs/CURRENT.md` 或已封版历史 Spec。
- 不引入任何新第三方运行时依赖，不改写 Stage 0～7 核心算法语义（若真库压测发现真实 Bug，另开最小热修并补充回归断言）。

---

## 2. 功能与业务需求

### FR-001：只读内存真库契约测试套件（`tests/stage8-real-vault-contract.test.mjs`）
1. **离线 CI 优雅跳过**：
   - 支持环境变量 `CAREER_DRILL_REAL_VAULT_DIR` 覆盖默认路径 `D:\Syncthing-Kopia\JHUA-Obsidian-Vault\02-Areas\04-工作领域\01-工作参考\职业OS`。
   - 若目录不存在（例如无私有 Vault 的离线 CI），使用 Node 内置 `t.skip("real vault directory unavailable in offline environment")` 优雅跳过，**不挂红灯、不伪造成功**。
2. **真库只读指纹快照（运行前 & 运行后）**：
   - 测试开始前递归扫描本测试读取的全部真实文件（题库 1 份 + 详答 7 份 + 诊断手册 1 份 + 总账 1 份 + 项目复盘 16 份 + `progress.json` 1 份 + 同目录 3 份被忽略元文档），记录每份文件的 `{ relPath, sizeBytes, mtimeMs, sha256 }`。
   - **严禁**对真库目录调用 `writeFileSync`/`appendFileSync`/`unlinkSync`/`renameSync`/`mkdirSync`/`utimesSync` 或 Obsidian 写盘 API。
   - 测试结束时（`after` 钩子）重新采样并逐文件断言 `sizeBytes`、`mtimeMs` 与 `sha256` **100% 字节级一致**。
3. **实际模块导出映射与逐项断言**（严格对齐 `src/` 现行真实导出符号）：
   - **题库解析**：`parseQuestionBank(qMd)`（`src/parser.ts`）
     - 断言返回 `100` 题，且 `new Set(questions.map(q => q.id)).size === 100`（覆盖 `Q-001`～`Q-100`）。
     - 每题 `id`、`question` 非空，无 `"undefined"` / `"NaN"` 字符串泄漏。
   - **口语详答与急救诊断解析**：`parseSpokenGuideModule(md, file)` + `parseDiagnosticManual(md, file)` + `mergeSpokenGuideBundle({ modules, diagnostic })`（`src/spokenGuideParser.ts`；对应需求口述里的 `parseSpokenGuideFiles` / `parseDiagnosticHandbook`）
     - 断言读取 `7` 份详答文件（`01-详解-*.md`～`07-详解-*.md`）。
     - 断言 `guidesById` 覆盖 **`100/100`** 道题，且每条 `coreConclusion.trim().length > 0`。
     - 断言 `diagnosticsById` 覆盖 **`12/12`** 条诊断急救卡。
     - 断言 `l2BufferLines.length === 5`（`5/5` L2 缓冲句）。
     - 断言 `warnings.length === 0`。
   - **项目弹药卡与总账解析**：`parseProjectLedger(ledgerMd)` + `parseProjectAmmoFile(md, relPath, ledger)` + `rankProjectAmmoForQuestion(q, guide, cards, limit)`（`src/projectAmmoParser.ts`；对应需求口述里的 `parseProjectAmmoCards`）
     - 注意参数顺序为 `(markdown, sourceFile, ledgerFallback)`。
     - 断言解析出 **`16`** 张有效卡：
       - `tier === "S" && originKind === "commercial"` === **`8`**
       - `tier === "A" && originKind === "commercial"` === **`6`**
       - `tier === "A" && originKind === "personal-experiment"` === **`2`**（`RayNeo(AI眼镜)`、`智能体平台(控制平面与架构演进)`）
     - 断言 3 份元文档（`00-项目沉淀总账.md`、`0-验收报告.md`、`总账与回答指南合入建议.md`）被自动排除不入卡。
     - 断言存在 `doNotCite === true` 卡片（至少含 `运营数据中台`），且遍历**全部 100 道真实题**调用 `rankProjectAmmoForQuestion(q, guide, cards, 5)` 时，返回列表中 **`doNotCite === true` 出现次数严格为 `0`**。
   - **周报构建**：`buildWeeklyReport(store, questions, fixedNow)`（`src/weeklyReport.ts`）
     - 使用真实 `progress.json`（含 `12` 题 / `20` 次作答，固定 `fixedNow = new Date("2026-12-23T12:00:00Z")` 贴近真实作答周）。
     - 断言 `totalQuestionsInBank === 100`、`coveredQuestionsTotal === 12`、`masteryNow` 满足 `green === 0 && yellow === 2 && red === 10 && unseen === 88`、0 抛错、无 `NaN`、无 `"undefined"`（同步校验 `formatWeeklyReportMarkdown(data)` 输出）。
   - **4 大 ECharts 配置构建器**：`src/chartOptions.ts`
     - `buildDonutOption(counts, isDark, tokens)`
     - `buildRadarOption(moduleRows, isDark, tokens)`
     - `buildTrendOption(trendPoints, isDark, tokens)`
     - `buildModuleStackedBarOption(moduleRows, isDark, tokens)`
     - 至少遍历 `porcelain/sage/azure × light/dark` 主题令牌（复用 `FALLBACK_CHART_TOKENS`），将生成对象 `JSON.stringify` 后断言：0 抛错、不含 `NaN`、`Infinity`、`null` 异常占位或 `":undefined"`/`"undefined"` 字符串泄漏。
     - 同步覆盖 `buildActivityDays(store, 14, fixedNow)` 与 `collectRecentTrendPoints` 无 `NaN`。
   - **今日 15 分钟冲刺包**：`buildDailySprintPack(input)`（`src/dailySprint.ts`，别名 `composeDailySprintPack`）
     - 注入真实 100 题、真实 `progress.json.items`、真实 16 张项目卡、真实 100 条 `guidesById`、固定 `today = "2026-12-31"`。
     - 断言返回 `4` 道去重题，同日二次调用 ID 与顺序 100% 一致；`items` 中任何 `linkedAmmo` 的源卡片均非 `doNotCite`（严格排除 `运营数据中台`）；0 抛错、0 `NaN`、0 `undefined` 泄漏。
   - **JD 定向突击包（依赖 Stage 7 `008` 合入）**：`buildJdPrepPack`（`待合入`）
     - 针对 Stage 7 提供的**两份示例 JD**（Track B XR/AI 眼镜/智能硬件 + Track D AI Agent 评测与安全），在真实 100 题 + 16 张项目卡上运行 `buildJdPrepPack`。
     - 断言 0 抛错、0 `NaN`、0 `undefined` 泄漏、且结果与弹药引用中 **`doNotCite === true` 出现次数严格为 `0`**。
     - 若在 Stage 7 合并前运行本测试脚本，对该 `test()` 分支应明确标明前置缺失（严禁静默伪造通过或跳过假装已测 `buildJdPrepPack`）。
   - **前后作答 Diff 选对**：`selectDefaultDiffPair(attempts)` / `selectBestDiffPair(attempts)`（`src/answerDiff.ts`）
     - 遍历真实 `progress.json.items` 中**全部 12 题**的历史记录（特别是作答 ≥2 次的 8 道左右题目，总计 20 次作答；具体多 attempt 题数由运行时统计），断言 0 抛错；返回非 `null` 时 `before`/`after` 对象完整、`scoreDelta` 为有限数（`Number.isFinite`）、无 `undefined` 字段泄漏。
   - **外企 L2 提示卡抽取**：`extractL2CueCards(q, guide, topAmmo)`（`src/englishL2Coach.ts`）
     - 遍历**全部 100 道真实题**（搭配对应真实 `guide` 与 `rankProjectAmmoForQuestion(..., 1)[0]?.card ?? null`）。
     - 断言 0 抛错、序列化后无 `NaN` / `"undefined"` 泄漏、每个返回的提示卡对象核心数组字段合法（`Array.isArray`）。
     - 特别校验 `Q-086`～`Q-100`（15 道外企 L2 题）均产出非空有效口语提示卡内容。
4. **全局断言辅助函数**：
   - `assertNoBadTokens(value, label)`：深度检查任意返回值（或 `JSON.stringify`）：
     - 无 `typeof x === "number" && !Number.isFinite(x)`（抓 `NaN` / `Infinity`）；
     - 无字面字符串 `"undefined"`、`"[object Object]"` 或 `"NaN"`；
     - 在弹药/冲刺/JD 输出中，无任何 `doNotCite === true` 的卡片标题或文件路径（如 `运营数据中台`）被当作可引用推荐弹药泄漏。

### FR-002：CareerDrill `v4.0.0` Release Candidate 版本号升级与热部署核验
1. **版本号升级（仅限 `feat/v4-studio` 分支）**：
   - `package.json`：`"version"` 从 `"3.0.0"` 改为 `"4.0.0"`。
   - `manifest.json`：`"version"` 从 `"3.0.0"` 改为 `"4.0.0"`。
   - `main` 分支与 `v3.0.0` Git 标签 **100% 保持不动**（严禁 merge）。
2. **双层终检门禁**：
   - **Gate 1**：`npm run typecheck` → `npm run build` → `npm run build:preview` → `npm test`（已接入 `tests/stage8-real-vault-contract.test.mjs`）→ `npm run test:e2e`。全部退出码 `0`。
   - **Gate 2**：`adversarial-qa` 终局 6 维对抗质检 PASS（核验版本一致性、真库零写入指纹、离线 CI skip 行为、`doNotCite` 零泄漏、以及回滚备份完整）。
3. **热部署与 Live 版本核验**：
   - 仅在 Gate 1 + Gate 2 双 PASS 后执行 `npm run deploy`。
   - 读取 `D:\Syncthing-Kopia\JHUA-Obsidian-Vault\.obsidian\plugins\career-drill\manifest.json`，断言 `"version" === "4.0.0"`；核验 `main.js`、`styles.css`、`drill-schema.json` 已同步部署且字节数 `> 0`。
   - 同步确认 `D:\99_ToDelete_Pending\2027-01-01\OB_Backups\career_drill_v3_0_0` 备份目录及 4 个基线文件（`manifest.json`/`main.js`/`styles.css`/`drill-schema.json`）完好无损。

---

## 3. 验收与测试契约（For TP / QA）

### 3.1 Golden Journeys（核心黄金路径）
- **`GJ-01` 真库全量只读解析契约**：在本机存在 `职业OS/` 的环境下运行 `node --test tests/stage8-real-vault-contract.test.mjs`，断言 `100` 题唯一、`7` 份详答 `100/100` `coreConclusion` 非空、`12/12` 急救诊断、`5/5` L2 缓冲句、`16` 张项目弹药卡（`8 S commercial / 6 A commercial / 2 A personal-experiment`）及真实 `progress.json`（`12` 题 / `20` 次作答：`0` 绿 / `2` 黄 / `10` 红）全部通过，零警告异常。
- **`GJ-02` 全链路编排器横扫 100 题零崩溃**：`buildWeeklyReport`、4 大 `chartOptions` 构建器（6 套主题令牌）、`buildDailySprintPack`、`buildJdPrepPack`（Track B + Track D 两份示例 JD，待 Stage 7 合入）、`selectDefaultDiffPair` / `selectBestDiffPair`、`extractL2CueCards`（全 100 题）全部 0 抛错、0 `NaN`、0 `undefined` 泄漏、0 `doNotCite` 泄漏。
- **`GJ-03` 离线 CI 优雅跳过**：将 `CAREER_DRILL_REAL_VAULT_DIR` 指向一个不存在的目录运行该测试文件，断言全部真库用例状态为 `skipped`（退出码 `0`），不报失败、不写文件。
- **`GJ-04` `v4.0.0` RC 封版与部署核验**：`feat/v4-studio` 下 `package.json`、`manifest.json`、热部署后 `.obsidian/plugins/career-drill/manifest.json` 三处 `"version"` 均为 `"4.0.0"`；`git tag -l v3.0.0` 与 `main` 分支未变更；Gate 1 + Gate 2 全绿。

### 3.2 DDT（边界、畸形输入与负向断言矩阵）
| 用例 | 输入 / 条件 | 预期结果 |
| --- | --- | --- |
| `DDT-01` | `CAREER_DRILL_REAL_VAULT_DIR` 指向不存在路径 | 所有依赖真库的测试以 `t.skip()` 优雅跳过，进程退出码 `0` |
| `DDT-02` | `rankProjectAmmoForQuestion` 遍历全 100 题（包含高度关键词重叠的后端/中台/数据题） | `运营数据中台`（`doNotCite: true`）**0 次**出现在自动推荐结果中 |
| `DDT-03` | `buildDailySprintPack` 使用真实 100 题 + `progress.json` + 16 张卡（含 `doNotCite`） | `4` 题严格去重；同日两次结果一致；`linkedAmmo` 绝不包含 `doNotCite` 卡片 |
| `DDT-04` | `buildJdPrepPack` 分别输入 Track B 与 Track D 示例 JD（含易误伤的关键词如“数据中台 / 运营看板”） | 0 抛错、0 `NaN`、0 `undefined`、`doNotCite` 卡片 **0 次**进入推荐或弹药摘要 |
| `DDT-05` | 真实 `progress.json` 中仅 `1` 次作答的题 vs `≥2` 次作答的题传入 `selectDefaultDiffPair` / `selectBestDiffPair` | 1 次作答返回 `null` 不抛错；≥2 次作答返回合法 pair 且 `scoreDelta` 为有限数字 |
| `DDT-06` | `buildDonutOption` / `buildRadarOption` / `buildTrendOption` / `buildModuleStackedBarOption` 在空/真实统计 × 6 主题下调用 | 均生成合法 ECharts 配置，JSON 中不含 `NaN`、`Infinity`、`undefined` 字符串 |
| `DDT-07` | `extractL2CueCards` 遍历全部 100 题（含无英文翻译或纯中文场景题与 `Q-086`～`Q-100`） | 0 抛错，核心字段类型正确，无 `"undefined"` 泄漏；`Q-086`～`Q-100` 均非空有效 |
| `DDT-08` | `职业OS/` 真实文件前后快照对比（`sizeBytes` + `mtimeMs` + `sha256`） | 测试前后 100% 一致，零新增临时文件、零修改痕迹 |

### 3.3 Read-Only Vault Guarantee（只读金库铁律）
1. 测试脚本仅允许使用 `fs.readFileSync`、`fs.readdirSync`、`fs.statSync` 与 `crypto.createHash`。
2. 禁止实例化会调用 `vault.modify` / `vault.create` / `adapter.write` 的任何插件写入路径。
3. `before` / `after` 哈希快照覆盖所有被读取的 `职业OS/` 真实文件，一旦出现 1 字节差异或 `mtimeMs` 漂移，测试立即红灯失败。
4. `npm run deploy` 写入目标仅限 `.obsidian/plugins/career-drill/`（插件二进制与样式产物），**严禁**触碰 `职业OS/` 内容目录。

### 3.4 Mock 契约
- `obsidian` 运行时模块通过 `esbuild` virtual plugin stub（与 `tests/stage6.test.mjs` 同模式，仅提供 `normalizePath` 等无副作用函数，写操作 stub 直接 `throw Error("unexpected write")`）。
- **真库数据零 Mock**：本套件刻意使用真实 `职业OS/` Markdown 与 `progress.json`，禁止用夹具冒充真库验收。
- **固定时钟**：`buildWeeklyReport`、`buildActivityDays`、`buildDailySprintPack` 传入显式日期（如 `2026-12-23T12:00:00Z` / `"2026-12-31"`）以消除跨日波动。

### 3.5 Rollback Plan（回滚预案）
若 `v4.0.0` 热部署后在 Obsidian 桌面端出现启动异常、布局错乱或用户主动要求回退：
1. 立即执行 `npm run rollback:v3`（从 `D:\99_ToDelete_Pending\2027-01-01\OB_Backups\career_drill_v3_0_0` 覆盖恢复 `manifest.json`、`main.js`、`styles.css`、`drill-schema.json`）。
2. 在 Obsidian 中重载插件，确认 `.obsidian/plugins/career-drill/manifest.json` 版本恢复 `"3.0.0"`。
3. Git 侧 `main` 分支与 `v3.0.0` 标签始终未动，可随时检出基线对比定位；`职业OS/` 全程只读零污染，无需任何数据修复。

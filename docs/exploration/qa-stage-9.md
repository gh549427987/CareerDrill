# Gate 2 对抗质检报告 — Wave 1 / Stage 9（`010-spoken-fluency-filler-and-streak`, `v4.1.0`）

- **审计日期**：`2026-12-31`
- **审计角色**：`adversarial-qa`（Gate 2 Red-Team）
- **目标版本**：`4.1.0`（`package.json` & `manifest.json` 均已核实为 `"4.1.0"`）
- **审查范围**：`src/fluencyAnalyzer.ts`、`src/streakTracker.ts`、`src/state.ts`（`unsavedDraftCache`）、`src/ui/OralScaffoldBar.tsx`、`src/ui/shared.tsx`、`src/ui/DailySprintCard.tsx`、`src/ui/WorkspaceApp.tsx`、`package.json`、`manifest.json`
- **新增对抗测试**：`tests/stage9-adversarial.test.mjs`（`13/13` PASS）
- **缺陷统计**：**BLOCKER: 0** | **MAJOR: 0** | **MINOR: 3**

---

## 1. Build & Test Gate（维度 1）

| 命令 | 结果 | 关键指标 |
| --- | --- | --- |
| `npm run typecheck` | PASS | 0 TypeScript 错误 |
| `npm run build` | PASS | exit 0 |
| `npm run build:preview` | PASS | `preview/dist/bundle.js` (`1234868` bytes, 0 unresolved requires) |
| `npm test` | PASS | **`239/239`** pass, 0 fail, 0 cancelled, 0 skipped, 0 todo |
| `npm run test:e2e` | PASS | Stage 0–9 全链路通过，`0 console.error`, `0 pageerror`, `0 external requests` |
| `node --test tests/stage9-adversarial.test.mjs` | PASS | **`13/13`** pass（196ms） |

> 核验结果：无跳过或弱化历史测试；版本一致性 `package.json === "4.1.0"`、`manifest.json === "4.1.0"`。

---

## 2. Adversarial DDT Unit / Contract Tests（维度 2）

已新增并执行 `tests/stage9-adversarial.test.mjs`（13 项对抗测试）：

1. **`fluencyAnalyzer.ts`**（`ADV-FLU-01` ~ `ADV-FLU-05`）：
   - **非误报放行**：`"like a proxy"`、`"acts like a proxy..."`、`"I would like to..."`、`"I'd like to..."`、`"tools like Jenkins"`、`"looks like a timeout"`、`"feels like something like 30ms"`、子串防误伤（`human`/`summary`/`umbrella`/`sum`/`uh-oh`/`um-um`）、单次顺序连接 `"先...然后..."` / `"首先...然后..."`、指示代词 `"那个项目"` / `"那个接口"`、定义句式 `"核心就是"` / `"本质就是"`、肯定词 `"嗯哼"` 均返回 `totalFillers === 0`。
   - **真水词捕获**：全部 7 个中文词（`呃`、`嗯`、`其实吧`、`怎么说呢`、`然后`、`就是`、`那个`）与全部 6 个英文词（`um`、`uh`、`like`、`you know`、`basically`、`sort of`）在叠堆语境下全部命中，且 `totalFillers` 与 `fillerHits` 求和严格一致。
   - **语速边界**：`durationSec` 为 `0`、`0.001`、`5`、`9.9`、`9.999`、`-1`、`-100`、`NaN`、`Infinity`、`-Infinity`、`null`、`undefined` 时均返回 `paceAvailable: false`、`zhCpm: null`、`enWpm: null`、`paceBand: "unavailable"`；精确边界 `10` 正常启用（`"测".repeat(37)` @ `10s` → `222 字/分` `golden`）。
   - **20KB ReDoS 压测**：7 组 `>= 20KB` 恶意重复输入（`a-`、`like, `、`um `、`然后`、`那个`、`就是`、`20KB XSS` 混合串）总耗时仅 **`14.5ms`**，单组均远低于 `50ms`。
   - **XSS & Emoji / 混合语速**：`<img src=x onerror=alert(1)> <script>alert("xss")</script> 🚀🔥🎉 嗯哼` 零异常、零 `NaN`；纯英文 `120 WPM`、中英混合 `100 字 + 60 词/分` 计算精确。
2. **`streakTracker.ts`**（`ADV-STR-01` ~ `ADV-STR-04`）：
   - 本地午夜边界（`23:59:59` → `00:00:00`）、跨年（`2026-12-31` → `2027-01-01`）、闰年（`2024-02-28` → `2024-02-29` → `2024-03-01`）准确识别为连续天。
   - 昨日活跃/今日待刷保留 `currentStreakDays`（`3`）；断档归零但保留 `bestStreakDays`（`1`）；仅今日+前天为 `1`。
   - 未来时间戳（次日、`2099`）与畸形时间戳（`""`、`"   "`、`null`、`undefined`、数字、`2026-02-29` 非闰年、`2026-02-30`、`2026-13-01`）及异常 store（`null`/`undefined`/`{}`/`{items:null}`/`{items:[]}`/`history:"not-an-array"`）安全忽略且零抛错。
   - `redToGreenCount` 精确边界：`5->8` 计入、`6->8` 不计入、`5->7` 不计入、`5->8->4->9` 去重计 `1`、`4->8->3` 计入、空 `history` / `NaN` / `Infinity` 不计入。
   - 对 `ProgressStore` 执行递归 `Object.freeze` + JSON 快照比对：**零突变**。
3. **`unsavedDraftCache`**（`ADV-LRU-01` ~ `ADV-LRU-03`）：
   - `100` 条 LRU 淘汰：依次缓存 `Q-001..Q-100`，重新载入 `Q-001` 刷新热度后写入 `Q-101`，精确淘汰最久未用 **`Q-002`**，保留 `Q-001` 与 `Q-101`；将草稿清空为空白串同步清除条目（`size` 降至 `99`）。
   - **在途已提交草稿不重存**：`status: "queued"` 与 `status: "running"` 时依次触发全部 4 个批量切卷入口（`startNewSession`、`startRedDrillSession`、`startDailySprintSession`、`loadQuestionsForRemediation`），缓存保持 `0`，无僵尸草稿复活；若在途期间用户修改为不同新草稿或任务失败（`status: "error"`），新草稿/失败草稿则正常暂存保留。
   - `resetSlotChain`、清空草稿、`setL2Draft("")`、`submitSlot(qid, true)` 追问提交均彻底清理对应缓存；`dismissDraftRestoredNotice` 仅关提示不删草稿。

---

## 3. Playwright Headless Chrome Verification（维度 3）

在独立沙盒 `preview/`（临时端口 `127.0.0.1:0`）中逐项核验全部 5 个 Wave 1 DOM 元素与交互流：

| DOM 标识 | 实测结果 | 关键断言 |
| --- | --- | --- |
| `daily-sprint-streak-bar` | PASS | 渲染 `连练 6 天 · 最长 6 天 · 红转绿 0 题`，3 处数字 `font-variant-numeric: tabular-nums` |
| `fluency-filler-pill` | PASS | 含水词草稿渲染 `口头禅 6 处（呃、就是、那个）`，`aria-expanded` `false -> true` 展开 `role="status"` 温和建议，提交按钮保持可点；干净草稿渲染 `表达干净 · 0 口头禅` |
| `eval-fluency-strip` | PASS | 渲染 `口头禅 0 处` 与 `耗时 < 10s，未计实测语速`，数字 `tabular-nums` |
| `analytics-streak-card` | PASS | 14 天活跃条 `14/14` 具备 `role="img"`、`aria-label`、`title`，4 处数字均为 `tabular-nums` |
| `draft-restored-banner` | PASS | 纯 UI 流程（填写草稿 → `开启新问卷` → 切题库搜回 `Q-009`）自动恢复原文并展示 `role="status"`、`aria-live="polite"` 的 `已自动恢复未提交草稿`，点击 `知道了` 即关闭 |

- **3 主题 × 2 模式 × 2 视口（`1440×900` & `1024×768`）共 12 组溢出矩阵**：`0` 处水平溢出（`overflowFailures: []`）。
- **悬浮球与任务坞重叠检查**：`orbDockOverlap: false`。
- **运行时错误**：`consoleErrors: []`，`pageErrors: []`。

---

## 4. `jhua-ui-ux` Compliance Scan（维度 4）

- **静态源码扫描（`src/`）**：
  - 裸 `<select>`：`0`（仅注释提及）
  - `dangerouslySetInnerHTML`：`0`（仅注释提及）
  - `alert(` / `confirm(` / `prompt(`：`0`（仅注释提及）
- **运行时 DOM 扫描**：
  - `<select>`：`0`
  - 无 `aria-label` 且无 `title` 的纯图标按钮：`0`
  - `fluency-filler-pill` 具备 `aria-expanded` + `aria-controls`
  - `analytics-streak-card` 14 格均具备非纯色 `aria-label` + `title` + `role="img"`
  - `draft-restored-banner` 具备 `role="status"` + `aria-live="polite"`
  - Wave 1 全部新增统计/语速/计数均使用 `cd-tabular`（实测 computed `tabular-nums`）
- **版本核查**：`package.json` = `"4.1.0"`，`manifest.json` = `"4.1.0"`。

---

## 5. Real `agy.exe` Smoke Check（维度 5）

- Stage 9（Wave 1）全部为纯本地确定性模块（口语流畅度扫描、连练聚合、内存草稿 LRU），未改动 `src/engine.ts` / CLI `spawn` / Prompt / Schema，且本轮未要求执行真机 CLI 冒烟。状态：**N/A（本阶段不涉及 CLI 变更）**。

---

## 6. Obsidian Vault Read-Only Integrity Check（维度 6）

| 只读基线文件 | 基线 Byte / UTC | 实测 Byte / UTC | 漂移 |
| --- | --- | --- | --- |
| `职业OS\_drill_data\progress.json` | `97166` / `2026-12-23T10:01:33.5309197Z` | `97166` / `2026-12-23T10:01:33.5309197Z` | **0（PASS）** |
| `职业OS\05-面试题库\00-高频面试刷题总表.md` | `32687` / `2026-12-21T15:14:44.0540641Z` | `32687` / `2026-12-21T15:14:44.0540641Z` | **0（PASS）** |

---

## 7. 发现项明细（非阻塞 MINOR）

1. **[MINOR] `src/fluencyAnalyzer.ts:249` 非字符串普通对象被强转为 `"[object Object]"`**
   - **复现**：JS/未类型化调用 `analyzeSpokenFluency({}, 20)`。
   - **现象**：`String(text ?? "")` 得到 `"[object Object]"`，被统计为 `enWords: 2`，在 `durationSec >= 10` 时返回 `paceAvailable: true`（`6 WPM`）。
   - **根因假设**：入参防御使用了 `String(text ?? "")` 而非 `typeof text === "string" ? text : ""`。TS 类型签名已限定 `text: string`，不影响正常调用，后续顺手收紧即可。
2. **[MINOR] `src/streakTracker.ts:113-122` 未来/畸形时间戳记录的有限分数仍参与 `redToGreenCount`**
   - **复现**：单条 `history` 记录同时包含 `timestamp: "2099-01-01T00:00:00.000Z"` 与 `score: 9`。
   - **现象**：该记录被 `dayCounts` 正确忽略，不污染连练天数和 14 天活跃条，但其 `score` 仍被推入 `validScores`。
   - **根因假设**：`validScores.push(attempt.score)` 未受 `if (d)` 门控（若希望完全隔离未来脏数据，可讨论是否要求 `d !== null`）。
3. **[MINOR] `src/state.ts:415-424` + `src/ui/WorkspaceApp.tsx:1221` 仅恢复 `followUpDraft` 时的横幅定位**
   - **复现**：仅在追问框填写 `followUpDraft` 后切卷，再切回该题（新槽位 `evalRounds.length === 0`）。
   - **现象**：数据完整恢复无丢失，但 `draft-restored-banner` 会显示在主作答框上方，而追问草稿要等首轮提交后才可见。
   - **建议**：后续可在横幅文案区分「已恢复追问草稿」或仅在对应输入区展示。
4. **[INFO] `package.json` `test` 脚本集成提示**：`tests/stage9-adversarial.test.mjs` 已新建并通过 `13/13`，按 QA 权限边界未修改 `package.json`，建议协调者/开发在后续合并脚本时将其纳入 `npm test`。

---

## 最终判定

- 6 维审计全部通过；0 BLOCKER，0 MAJOR，3 条非阻塞 MINOR 建议。
- Vault 只读基线 0 漂移；版本 `4.1.0` 一致；全部门禁与 Playwright 12 组矩阵 0 错误、0 溢出。

VERDICT: PASS

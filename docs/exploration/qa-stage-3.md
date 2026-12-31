# Gate 2 对抗质检报告 — Stage 3 (`004-foreign-l2-english-coach`)

- **审计角色**：`adversarial-qa`（Gate 2 Red-Team QA）
- **目标分支**：`feat/v4-studio`（基于 `294014a` 上 Stage 3 未提交工作区改动）
- **审计时间**：`2026-12-31`
- **参考契约**：`specs/CURRENT.md`、`specs/004-foreign-l2-english-coach/spec.md`
- **最终结论**：**`VERDICT: FAIL`**（`0 BLOCKER`, **`2 MAJOR`**, `6 MINOR`）

---

## 一、6 维审计总览

| 维度 | 检查项 | 结果 | 关键证据 |
| --- | --- | --- | --- |
| 1 | Build & Test Gate (`typecheck` / `build` / `build:preview` / `npm test` / `npm run test:e2e`) | `PASS` | `tsc --noEmit` 0 错；`esbuild` 成功（`preview/dist/bundle.js` `1124136 bytes`, 0 unresolved）；`npm test` **`80/80` 通过**（0 skipped/cancelled/todo）；`npm run test:e2e` 全量通过（0 console.error / 0 pageerror / 0 external request）；原有测试未删弱 |
| 2 | Adversarial DDT Unit/Contract Tests (`tests/stage3-adversarial.test.mjs`) | **`FAIL` (`1 MAJOR`)** | **`13/14` 通过，`1` 失败**：`ADV-S3-07` 实锤 `src/englishL2Coach.ts:319` 的 `METRIC_TOKEN_REGEX` 截断复合指标词（`37/38`、`100%`、`99.9%`、`200 ms`、`10 MB`） |
| 3 | Playwright Headless Chrome (`1440×900` & `1024×768`, Light & Dark) (`tests/e2e/stage3-adversarial.e2e.mjs`) | **`FAIL` (`1 MAJOR`)** | 三步渐进模式、`aria-expanded`/`aria-controls`、剪贴板成功/拒绝、无损插入+撤销、XSS 不触发、`L2 英语校准` 徽标与 `ideal` 默认 `"en"`、`MAX_ROUNDS_PER_SLOT = 3` 硬上限、4 矩阵零水平溢出、0 console/pageerror/外网请求全过；**但 `EvalFeedbackCard` 的「切到下一题」在 `外企英语` Tab 为死按钮**；另记录展开态 `.cd-dock` 遮挡底部卡片（`MINOR`） |
| 4 | `jhua-ui-ux` Compliance Scan（静态 + DOM） | `PASS`（附 `MINOR` 提示） | `EnglishL2Tab.tsx` / `englishL2Coach.ts` / `shared.tsx`：**0** 裸 `<select>`、**0** `alert/confirm/prompt`、**0** `dangerouslySetInnerHTML`、**0** Emoji 按钮图标、**0** 未标注图标按钮；`30/30` `.cd-tabular` 计算样式均为 `tabular-nums`；预存 `WorkspaceApp.tsx` 2 个 `size="icon"` 缺 `aria-label` 与 1 处筛选项 emoji（非 Stage 3 引入，记 `MINOR`） |
| 5 | Real `agy.exe` `en-l2` + `bar-raiser` Smoke Check (`cwd: os.tmpdir()`) | `PASS` | `23.31s`（模型耗时 `20.06s`）返回 `SUCCESS`，`score: 6 / yellow`，未因简单高频词扣分；`GRE/academic vocabulary` 精确保留在 `bonus_reminders`（未入 `missing_points`）；追问输出 L2 英文+括号中文提示；`ideal_answer_en` 为分段短句结构 |
| 6 | Obsidian Vault Read-Only Integrity Check | `PASS` | 开始与结束两次校验完全一致：`progress.json` `97166` / `2026-12-23T10:01:33.5309197Z`；`00-高频面试刷题总表.md` `32687` / `2026-12-21T15:14:44.0540641Z`（零漂移） |

---

## 二、缺陷明细（供 `plugin-developer` 修复）

### `[MAJOR-1]` `L2_NEXT_QUESTION_DEAD_BUTTON` — `外企英语` Tab 评分卡内「切到下一题」按钮无效
- **严重度**：`MAJOR`
- **位置**：`src/ui/EnglishL2Tab.tsx`（约 L1072–1091，`<EvalFeedbackCard />` 渲染处）
- **根因假设**：`EnglishL2Tab.tsx` 未向 `<EvalFeedbackCard />` 传入 `onNextQuestion` 属性；因此 `src/ui/shared.tsx` 中 `onNextQuestion ? onNextQuestion() : ctrl.drawNext()`（含 `FollowUpCompleteCard` 完成 3/3 轮后的「切换下一题」按钮）回退调用 `ctrl.drawNext()`，只修改主工作台 `ctrl.activeSlotIndex`，**未更新 `EnglishL2Tab` 的本地状态 `selectedQuestionId`**。
- **复现步骤**：
  1. 进入 `外企英语` Tab → 筛选 `外企行为面 Q-086~Q-100` → 选中 `Q-087`。
  2. 输入英文回答并点击 `按 L2 标准评分`，等待 Mock 评分完成。
  3. 点击 `EvalFeedbackCard` 内的 `切到下一题` 按钮（或 3/3 轮收官卡片内的 `切换下一题`）。
  4. **实际结果**：当前题目标题仍停留在 `"Walk me through your proudest technical project"`（`Q-087`）。
  5. **期望结果**：推进至左侧筛选池 `filteredDeck` 中的下一题（复用已有的 `handleNextCard`）。
- **修复建议**：在 `EnglishL2Tab.tsx` 的 `<EvalFeedbackCard />` 上传入 `onNextQuestion={handleNextCard}`（并可同步评估是否需要补齐 `onOpenDiff`）。

### `[MAJOR-2]` `METRIC_TOKEN_REGEX_TRUNCATION` — Cue-Card 指标提取正则截断复合数字/单位
- **严重度**：`MAJOR`
- **位置**：`src/englishL2Coach.ts`（约 L319，`METRIC_TOKEN_REGEX`）
- **根因假设**：`METRIC_TOKEN_REGEX` 的第一个分支是 `\b\d+(?:\.\d+)?(?:-byte|-second|-minute|-hour|-day|-step|-round|-level)?\b`。JavaScript 正则的 `|` 选择为左优先非最长匹配，且 `%`、`/`、空格均构成 `\b` 单词边界，导致以下复合指标在进入后续分支前即被提前截断：
  - `"37/38"` → 被切为 `"37"`, `"38"`（丢斜杠比例）
  - `"100%"` → 被切为 `"100"`（丢 `%`）
  - `"99.9%"` → 被切为 `"99.9"`（丢 `%`）
  - `"200 ms"` → 被切为 `"200"`（丢单位 `ms`）
  - `"10 MB"` → 被切为 `"10"`（丢单位 `MB`）
- **复现步骤**：运行 `node --test tests/stage3-adversarial.test.mjs`，查看 `ADV-S3-07` 输出：
  ```text
  keyMetrics = ["37","38","100","99.9","200","10","64-byte","600s"]
  missing    = ["37/38","100%","99.9%","200 ms","10 MB"]
  ```
- **契约依据**：`specs/004-foreign-l2-english-coach/spec.md` FR-002 明确要求正则完整提取 `64-byte`、`37/38`、`600s`、`6GB`、`1GB+`、`1080p`、`100%` 等原文真实指标 token。
- **修复建议**：将**更具体的复合分支排在最前**，纯数字分支放到最后：
  1. `\b\d+\/\d+\b`（分数/通过率如 `37/38`）
  2. `\b\d+(?:\.\d+)?\s*(?:%|ms|MB|GB\+|GB|KB|B|s|p|x)\b`（数值+单位/百分号如 `100%`、`99.9%`、`200 ms`、`10 MB`、`600s`、`1GB+`）
  3. `\b\d+(?:\.\d+)?(?:-byte|-second|-minute|-hour|-day|-step|-round|-level)\b`（连字符单位如 `64-byte`、`600-second`）
  4. `\bv\d+(?:\.\d+)?\b`（版本号如 `v45`、`v70.0`）
  5. 英文数词+名词短语（`two PICO`、`seven years` 等）
  6. 最后才是裸数字兜底（若仍需要；建议仅对带单位/语境的数字提取，避免把无意义裸数字放进 Cue-Card）。

### `[MINOR-1]` 展开态 `.cd-dock` 遮挡 `外企英语` Tab 底部第 3 轮评分卡
- **严重度**：`MINOR`（Stage 4 负责 `TaskQueueDock` 全局重构，且当前 `.cd-dock` 支持折叠）
- **位置**：`styles.css`（`.cd-l2-shell` 的 `padding-bottom: 96px` vs 展开态 `.cd-dock` 高度 `231px`）
- **实测证据**（`tests/e2e/stage3-adversarial.e2e.mjs`）：
  - `1440×900` Light/Dark：`composerSubmitOverlapsDock: false`，`dockRect.top: 649`，滚动到底后 `lastCardBottomCleared: false`。
  - `1024×768` Light/Dark：`composerSubmitOverlapsDock: false`，`dockRect.top: 517`，滚动到底后 `lastCardBottomCleared: false`。
- **说明**：作答区提交按钮未被遮挡；仅在 3 条任务均完成且 `.cd-dock` 保持展开时，其右下角面板覆盖最后一张 `EvalFeedbackCard` 局部区域。

### `[MINOR-2]` 左侧卡池「专属 L2」徽标与右侧标题「通用句式兜底」判定口径不一致
- **严重度**：`MINOR`
- **位置**：`src/ui/EnglishL2Tab.tsx`（约 L445）vs `src/englishL2Coach.ts`（`extractL2CueCards`）
- **原因**：左侧列表仅用 `g.l2English.trim().length > 0` 判断 `专属 L2`，而 `extractL2CueCards` 校验 `splitL2Sentences(dedicatedEn).length > 0`。若 `l2English` 为纯标点（如 `"..."` 或 `"!!!"`），两侧徽标会矛盾。
- **修复建议**：复用 `splitL2Sentences(g.l2English).length > 0`。

### `[MINOR-3]` `handleSubmitL2` 隐式修改主工作台 `activeSlotIndex` 并无条件展示已送评提示
- **严重度**：`MINOR`
- **位置**：`src/ui/EnglishL2Tab.tsx`（约 L328–330）
- **说明**：`ctrl.loadQuestion(activeQuestion)` 会跨 Tab 切换主工作台当前题并清零秒表；`setDraftNotice("已按 L2 实用英语标准送入后台评分")` 未判断 `submitSlot` 是否因竞态提前返回。

### `[MINOR-4]` `按 L2 标准评分` 在第 1 轮出分后仍允许以 `isFollowUp: false` 提交第 2/3 轮
- **严重度**：`MINOR`
- **位置**：`src/ui/EnglishL2Tab.tsx`（`handleSubmitL2`）
- **说明**：`MAX_ROUNDS_PER_SLOT = 3` **已严格生效**（第 3 轮完成后按钮禁用并显示 `已达 3 轮上限` 与 `3/3` 徽标），但第 1 轮后若用户直接再次点击上方 `按 L2 标准评分` 而非下方追问框，会产生 `isFollowUp: false` 的第 2 轮主问记录。

### `[MINOR-5]` `外企英语` Tab 未保存草稿在切走 Tab 后会丢失
- **严重度**：`MINOR`
- **位置**：`src/ui/EnglishL2Tab.tsx`（`draftsByQid` 为组件局部 `useState`）
- **说明**：切换到 `刷题工作台` 等其他 Tab 会卸载 `EnglishL2Tab`，返回后未提交的草稿和撤销栈重置。

### `[MINOR-6]` 预存 `WorkspaceApp.tsx` 可访问性/Emoji 提示（非 Stage 3 引入）
- **严重度**：`MINOR`
- **位置**：`src/ui/WorkspaceApp.tsx`
  - 2 个 `size="icon"` 按钮（`重载题库`、`打开插件设置`）有 `title` 但缺 `aria-label`。
  - L1191 筛选文案含 `["red", "🔴 错题 (0-5)"]`（预存文案，非按钮图标）。
- **备注**：Stage 3 新增的 `src/ui/EnglishL2Tab.tsx` 无任何此类问题。

---

## 三、维度 2 & 3 & 5 关键实测摘要

### 3.1 `tests/stage3-adversarial.test.mjs`（新增，14 用例：`13 PASS / 1 FAIL`）
- `PASS` `ADV-S3-01`：`splitL2Sentences` 保护 `libUE4.so`、`v45.0`、`e.g.`、`i.e.`、`99.9%`、`v70.0`。
- `PASS` `ADV-S3-02`：空串、`null`、`undefined`、纯标点、Emoji、日文混合不抛错。
- `PASS` `ADV-S3-03`：20KB 英文文本拆句耗时 `< 1000ms` 且数量准确。
- `PASS` `ADV-S3-04`：`getL2SentenceFrames` 抵御 `null` / 畸形元素并保持 XSS 文本字面量。
- `PASS` `ADV-S3-05`：`extractL2CueCards` 安全处理畸形 `l2English` / `l2Keywords` 与 XSS 去重。
- `PASS` `ADV-S3-06`：Track B/D 无专属 L2 且无弹药时兜底，**零编造指标**。
- **`FAIL` `ADV-S3-07`**：`METRIC_TOKEN_REGEX` 截断 `37/38`、`100%`、`99.9%`、`200 ms`、`10 MB`（详见 `MAJOR-2`）。
- `PASS` `ADV-S3-08`：20KB 英文、中英混排、Emoji、非法 `targetSec`（`NaN`/`Infinity`/`-60`/`0`）下 `barPercent` 稳锁 `0..100`、零 `NaN`/`Infinity`。
- `PASS` `ADV-S3-09`：`insertL2PhraseNonDestructive` 大小写不敏感去重、换行拼接、撤销快照、XSS 原样保留。
- `PASS` `ADV-S3-10`：`filterL2Deck` 空题库、正则元字符 `[.*+?^${}()|[]\`、XSS 搜索词、筛选切换全稳。
- `PASS` `ADV-S3-11`：`normalizeLanguageMode` 拒绝 `__proto__`、`constructor`、`Object.create(null)`、`toString` 欺骗对象、数组、布尔值、带空格/大写变体。
- `PASS` `ADV-S3-12`：`en-l2` + `bar-raiser` + `softRules` + `Round 3/3 followUpContext` 同时存在时最高优先级不扣分锁死完整保留。
- `PASS` `ADV-S3-13`：OpenAI 兼容路径仅剥离**头部** `SYSTEM_RUBRIC_PROMPT`（不误伤自定义 Prompt，也不剥离用户粘贴在作答中的引用文本）。
- `PASS` `ADV-S3-14`：不可用 `agy.exe` 路径显式报错拒绝，严禁静默降级。

### 3.2 Real `agy.exe` Smoke Check（Dimension 5）
- 环境：`C:\Users\Administrator\AppData\Local\agy\bin\agy.exe`，`cwd: os.tmpdir()`，`Q-087` + `en-l2` + `bar-raiser` + 1 `softRule`（`GRE/academic vocabulary`）。
- 结果：`status: "SUCCESS"`，`elapsedSec: 23.31s`（`durationSec: 20.06s`），`score: 6`，`verdict: "yellow"`。
- 校验点：
  - 未因 L2 简单高频词扣分；
  - `GRE/academic vocabulary` 完整回显于 `bonus_reminders`，未落入 `missing_points`；
  - `follow_up_question` 为简洁 L2 英文+括号中文提示；
  - `ideal_answer_en` 按加粗首行 + `- **Point**:` 分行短句输出。
- 观察备注：模型生成的示例 `ideal_answer_en` 中出现一句 `"The old v45 build crashed on new PICO firmware"`（属于 LLM 示例润色自由发挥而非代码缺陷；提示词层面后续可继续强调未提供根因时不臆造）。

### 3.3 新增测试文件清单（均在 `tests/` 与 `docs/exploration/` 允许边界内）
- `tests/stage3-adversarial.test.mjs`
- `tests/e2e/stage3-adversarial.e2e.mjs`
- `docs/exploration/qa-stage-3.md`（本报告）

未修改任何 `src/`、`preview/`、`styles.css`、`scripts/`、`specs/` 或 Obsidian Vault 文件。

---

## 四、最终裁定

**`VERDICT: FAIL`**

阻塞 Gate 2 放行的 2 个 `MAJOR` 缺陷：
1. **`MAJOR-1` (`L2_NEXT_QUESTION_DEAD_BUTTON`)**：`src/ui/EnglishL2Tab.tsx` 缺少 `onNextQuestion={handleNextCard}` 透传，导致评分卡/收官卡内「切到下一题 / 切换下一题」按钮无效。
2. **`MAJOR-2` (`METRIC_TOKEN_REGEX_TRUNCATION`)**：`src/englishL2Coach.ts:319` 正则分支顺序错误，将 `37/38`、`100%`、`99.9%`、`200 ms`、`10 MB` 截断为裸数字。

修复完成后重新执行 `npm run typecheck`, `npm run build`, `npm run build:preview`, `npm test`, `npm run test:e2e`, `node --test tests/stage3-adversarial.test.mjs`, `node tests/e2e/stage3-adversarial.e2e.mjs` 并复核即可转为 `PASS`。


---

## Fix Round 1 Re-Audit

- **复审时间**：`2026-12-31`
- **复审结论**：**`VERDICT: PASS`**（`0 BLOCKER`, `0 MAJOR`, 仅剩非阻塞 `MINOR-1`/`MINOR-3`/`MINOR-4`）

### 1. 门禁与测试复跑结果

| 检查项 | 结果 | 实测输出 |
| --- | --- | --- |
| `npm run typecheck` | `PASS` | `tsc --noEmit` 0 错误 |
| `npm run build` | `PASS` | `esbuild.config.mjs` 成功 |
| `npm run build:preview` | `PASS` | `preview/dist/bundle.js` `1125216 bytes`，0 unresolved requires |
| `npm test` | `PASS` | **`80/80`** 通过（0 fail / 0 cancelled / 0 skipped / 0 todo） |
| `node --test tests/stage3-adversarial.test.mjs` | `PASS` | **`14/14`** 通过（`ADV-S3-07` 已转绿） |
| `npm run test:e2e` | `PASS` | Stage 0 + Stage 1 + Stage 2 + Stage 3 全绿（0 console.error / 0 pageerror / 0 external request） |
| `node tests/e2e/stage3-adversarial.e2e.mjs` | `PASS` | `findings: []`、`globalUnlabeled: 0`、`consoleErrors: []`、`pageErrors: []`、`externalRequests: []`；`切到下一题` 实测从 `"Walk me through your proudest technical project"` (`Q-087`) 推进至 `"Tight deadline — how do you prioritize testing?"` (`Q-090`)；`MAX_ROUNDS_PER_SLOT = 3` 硬上限、`4` 矩阵零水平溢出全过 |

### 2. 缺陷关闭核验

| 编号 | 状态 | 验证证据 |
| --- | --- | --- |
| `MAJOR-1` (`L2_NEXT_QUESTION_DEAD_BUTTON`) | **CLOSED** | `src/ui/EnglishL2Tab.tsx` 已向 `<EvalFeedbackCard />` 传入 `onNextQuestion={handleNextCard}`；Playwright 实测点击「切到下一题」后题干由 `Q-087` 切换至 `Q-090` |
| `MAJOR-2` (`METRIC_TOKEN_REGEX_TRUNCATION`) | **CLOSED** | `src/englishL2Coach.ts` 已将复合分支（`\b\d+\/\d+\b`、连字符单位、`\b\d+(?:\.\d+)?\s*(?:%|ms|MB|GB\+|GB|KB|B|s|p|x)(?![A-Za-z])`、`v\d+`、英文数词名词短语）置于裸数字分支之前；`ADV-S3-07` 完整通过 |
| `MINOR-2` (`DECK_BADGE_VS_CUE_BADGE_MISMATCH`) | **CLOSED** | `src/ui/EnglishL2Tab.tsx` 左侧卡池徽标已统一采用 `splitL2Sentences(g.l2English).length > 0` |
| `MINOR-5` (`L2_LOCAL_DRAFT_EPHEMERAL`) | **CLOSED** | L2 草稿与单步撤销已提升至 `DrillController`（`src/state.ts:279-289` `setL2Draft` / `setL2UndoDraft`），跨 Tab 切换不再丢失 |
| `MINOR-6` (`PRE_EXISTING_WORKSPACE_ARIA_EMOJI`) | **CLOSED（图标按钮）** | `src/ui/WorkspaceApp.tsx` 已补齐 `aria-label="重载题库"` 与 `aria-label="打开插件设置"`，静态扫描 `size="icon"` 缺 `aria-label` 归零 |
| `MINOR-1` / `MINOR-3` / `MINOR-4` | 保留跟踪（非阻塞） | `.cd-dock` 展开态遮挡底部第 3 轮卡片将于 Stage 4 全局 `TaskQueueDock` 重构中统一解决 |

### 3. Obsidian Vault 只读完整性校验

- `progress.json`：`97166` | `2026-12-23T10:01:33.5309197Z`（**零漂移**）
- `00-高频面试刷题总表.md`：`32687` | `2026-12-21T15:14:44.0540641Z`（**零漂移**）

### 4. 复审最终裁定

**`VERDICT: PASS`**

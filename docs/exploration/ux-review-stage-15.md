# Wave 7 / Stage 15 候选人视角 UX 走查报告（`v4.6.0` @ `95acdab`）

- **走查角色**：`candidate-coach`（7 年 Senior SDET 候选人 · 广佛外企 Track B/D · L2 实用口语）
- **走查范围**：
  1. `src/mockAnalytics.ts` & `src/ui/AnalyticsTab.tsx`（`Mock Readiness` 汇总卡片）
  2. `src/cheatSheet.ts` & `src/ui/CheatSheetModal.tsx`（`englishHook` 展示/导出 + 红题 `Q-ID` 一键带入精练台）
  3. `scripts/run-followup-chain-benchmark.mjs`（联动核对 `scripts/run-agy-benchmark.mjs` 中 `negatedExemptions` 判定与 `renderFollowUpMarkdown` 文案）
- **隔离声明**：未读取正在后台重跑的 `docs/exploration/2027-01-01-agy三轮追问链深度基准报告.md`；仅写入 `docs/exploration/`，未改动任何源码、测试或 Vault。

## 总结论

**CANDIDATE VERDICT: CONDITIONAL PASS**

核心体验全部可用且直击面试痛点（考前一页纸 `englishHook` + 一键跳精练台非常顺手，空状态引导清晰且严守诚实边界）。唯一需要优先收口的是基准报告 Markdown 的一处 **P1 口径自相矛盾文案**；其余 2 项为 **P2 决策闭环打磨**。

---

## 分项走查

### 1. `Mock Readiness` 汇总卡片（`src/mockAnalytics.ts` / `src/ui/AnalyticsTab.tsx`）
- **亮点**：
  - **信息密度克制**：顶部 4 个 KPI（总场次 / 总均分·最高 / 最近趋势 Delta / 每题平均耗时）+ 底部双栏（按模板统计 + Top 5 Red Flag），`≤960px` 自动单栏堆叠，阅读负担低。
  - **空状态友好**：`totalSessions === 0` 时用虚线提示明确说明触发条件，配合 `onGoMock`（「去模拟面试」）按钮直达入口（`WorkspaceApp.tsx` 已接线 `setTab("mock")`）。
  - **口径安全**：`extractValidScore` 过滤了无效分数与 `gradedCount <= 0`；`avgSecPerQuestion` 有 `durationUsedSec` 主口径和 `items[].durationSec` 兜底口径；red flag 做了 `NFKC`、去尾标点、小写与单题内去重。
- **小摩擦**：
  - `topRedFlags` 中 `flag.questionIds.join("、")` 是静态灰字，不能点进去复刷，和 `CheatSheetModal` 刚做好的跳转体验脱节。
  - 标题写「高频重复 Red Flag（Top 5）」，但实际并未过滤 `count >= 2`；只跑 1 场时把 `1 次` 标成「高频重复」容易虚惊。
  - `recentTrendDelta` 实际仅对比最新两场有效分差（`MockReadinessOptions.recentWindow` 未被使用），标签写「最近趋势 Delta」略易误读为多场滚动趋势。
  - `byTemplate` 已算出 `passCount`，但表格未展示「稳过」场次数。

### 2. 考前一页纸 `englishHook` 与红题 `Q-ID` 跳转（`src/cheatSheet.ts` / `src/ui/CheatSheetModal.tsx`）
- **亮点**：
  - **`englishHook` 对 L2 考生很实用**：在 S 级弹药卡片底部用左侧主色竖线独立高亮「英文开场」，Markdown 导出也同步附带 `- 英文开场：...` 并经 `sanitizeMarkdownText` 清洗，没有破坏既有 `doNotCite` 白名单与 `待核实` 徽标警示。
  - **「带入精练台」动线闭环顺滑**：`Q-ID` 按钮自带 `带入精练台` 文字提示 + `ArrowUpRight` 图标、完整 `aria-label`/`title` 与 `:focus-visible` 焦点环；点击后自动关闭 Modal、切到 `studio` 并平滑滚回顶部，找不到题号时有明确 `Notice`。
- **可接受小点（不占 Top 3 建议）**：
  - `englishHook` 经 `clampText(..., 140)` 截断，且不像 L2 缓冲句那样带单句复制按钮；后续若出现长句被截断再按需微调即可。

### 3. `negatedExemptions` 与 `renderFollowUpMarkdown` 可信度（`scripts/run-followup-chain-benchmark.mjs`）
- **亮点**：
  - 豁免记录全部保留了 `豁免词` 与 `命中子句原文` 明细表，没有偷偷吞掉证据；`checkSoftRuleLeakage` 也按标点切分了子句，防止「前面说不扣分，后面逗号另起一句照扣」逃逸。
- **真实性问题**：
  - **自相矛盾文案（见下 P1）**：`renderFollowUpMarkdown` 第 1288 行在 `falseDeductions.length === 0` 时无条件输出：
    > `0 条误扣（全部 12 轮及 R3 bar-raiser 收官轮均未把豁免项塞入 missing_points）。`
    
    但紧接着第 1309 行又可能输出 `softRules 否定豁免提醒（不计误扣）：共 N 条`（而豁免记录本身**就是**在 `missing_points` 里命中的！）。同时第 1288 行硬编码了 `12 轮`，未用 `${summary.completedRounds}`。
  - **分母语义轻微失真**：`negatedExemptions` 按 `missing_points` 条目推入数组，而 `softRuleChecksTotal` 是按 `rules.length` 计数；单轮出现 2 条否定提及会让表格里的 `N / total` 比例有机会超过 100%。
  - **同子句软引导盲区提示**：如无逗号写成「不要求背诵但建议补全 L9/L18」，同子句命中 `不要求` 会被归为否定豁免，因此更需要把表头文案写诚实并引导人工扫一眼子句原文。

---

## 高价值打磨建议（Top 3）

1. **[P1] `scripts/run-followup-chain-benchmark.mjs`：修正 `renderFollowUpMarkdown` 零误扣断言文案，消除自相矛盾**
   - 当 `falseDeductions.length === 0` 且 `negatedExemptionCount > 0` 时，改写为：`0 条实质误扣；另有 ${negatedExemptionCount} 条在 missing_points 中以否定/豁免口径提及（详见下表供人工复核，留意“不要求但建议补全”类软提醒）。`
   - 仅当 `negatedExemptionCount === 0` 时才声明「未把豁免项塞入 `missing_points`」。
   - 将硬编码 `12 轮` 替换为 `${summary.completedRounds} 轮`，并在指标行补充说明 `negatedExemptionCount` 按命中条目计数（可能大于规则检查轮次 `softRuleChecksTotal`）。

2. **[P2] `src/ui/AnalyticsTab.tsx`：给 Top Red Flag 的 `Q-ID` 补齐一键「带入精练台」跳转并区分重复/偶发**
   - 为 `AnalyticsTab` 增加可选 `onJumpToQuestion?: (questionId: string) => void`，把 `flag.questionIds` 从纯静态灰字升级为可点击胶囊，和 `CheatSheetModal` 形成一致的「看到短板 → 一键复刷」动线。
   - 若 `topRedFlags` 中存在 `count === 1` 的项，将标题收敛为「高频失分 Red Flag（Top 5）」或用浅色徽标区分 `重复 ≥2 次` vs `单场 1 次`，提升复刷优先级判断的真实感。

3. **[P2] `src/ui/AnalyticsTab.tsx` + `src/mockAnalytics.ts`：校准 `最近趋势 Delta` 文案并展示模板 `稳过` 数**
   - 当前 `recentTrendDelta` 仅计算最新两场有效分差（`latestScore - previousScore`），建议把文案改为更诚实的 `较上一场变化`（或在副标注明 `vs 上一场`），避免考生误以为是多场滑动平均趋势。
   - 将 `mockAnalytics.ts` 已计算但未渲染的 `row.passCount` 补入「按模板统计」表（新增 `稳过` 列），让考生一眼分辨哪个 Track 模板已经真正稳定达标。

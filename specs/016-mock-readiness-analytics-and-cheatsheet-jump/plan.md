# Plan 016: 软规则否定豁免修正、模拟面试就绪度看板与考前一页纸直达精练台（Wave 7）

- **对应 Spec**：[spec.md](./spec.md)
- **执行分支**：`feat/v4-studio`（严禁合并 `main`，`main` 锁定 `v3.0.0`）
- **目标版本**：`4.6.0`

---

## 1. 技术方案总览

本波次拆为 4 个低耦合、向后兼容的最小改动单元：
1. **审计引擎精度修复**：`scripts/run-agy-benchmark.mjs` 的 `checkSoftRuleLeakage` 升级为子句/括号作用域否定豁免检测，`scripts/run-followup-chain-benchmark.mjs` 增量透传 `negatedExemptions` 展示与汇总。
2. **模考就绪度分析**：新增纯函数 `src/mockAnalytics.ts`（对齐真实类型 `MockInterviewReport` / `ctrl.plugin.mockReportStore.reports`），并在 `src/ui/AnalyticsTab.tsx` 挂载简洁的 `Mock Readiness` 汇总卡片。
3. **考前一页纸闭环打磨**：`src/cheatSheet.ts` `formatCheatSheetMarkdown` 补写 `englishHook`；`src/ui/CheatSheetModal.tsx` 渲染 `englishHook` + 红题 `Q-ID` 一键「带入精练台」按钮；`src/ui/WorkspaceApp.tsx` 接线 `onJumpToQuestion` 与 `onGoMock`。
4. **版本升版与实证复测**：`package.json`、`manifest.json`、`FOLLOWUP_BENCHMARK_VERSION` 同步至 `4.6.0`，重跑真实 4×3 追问链基准确认 `overallPass: PASS`。

---

## 2. 关键设计决策

### 2.1 `checkSoftRuleLeakage` 子句/括号切分策略（防跨子句漏放）
- 用正则切分器按 `[（()）\[\]【】；;。！!？?，,、———]+` 把每条 `missing_point` 拆成独立子句数组 `clauses`（同时保留非空 trim 后的原始文本）。
- 对每条 `rule` 与每条 `missing_point`：
  - 遍历 `clauses` 查找所有命中任意候选关键词（`rule.point` + `rule.matchKeywords`）的子句；
  - 对命中的每个子句检测是否匹配否定豁免词库（`NEGATION_EXEMPTION_CUES`：NFKC + 小写匹配）；
  - **严格保守判决**：
    - 只要存在 **>= 1** 个命中子句**不含**否定豁免词 → 判为 `falseDeductions`（宁严勿漏）；
    - 仅当所有命中子句**都含**否定豁免词 → 判为 `negatedExemptions`（记录 `matchedClause`、`matchedCue` 供审计复核）；
  - 同一 `(rule.id, missing_point)` 去重，防止多关键词重复计数虚高。
- 注意英文词边界保护：沿用已有 `keywordMatchesText`（ASCII 单词边界防 `a`/`ab` 误中），避免回归。
- 兼容性：`falseDeductions`、`falseDeductionCount`、`bonusHitCount`、`bonusHitRuleIds`、`checksTotal` 字段完全不变，仅新增 `negatedExemptions`、`negatedExemptionCount`。

### 2.2 `src/mockAnalytics.ts` 指标口径（零 `NaN`、零副作用）
- **时间排序**：对每份报告按 `Date.parse(report.finishedAt)` 降序排序（无法解析则排末尾），保证 `latestScore` 与 `recentTrendDelta` 稳定确定。
- **每题平均耗时 `avgSecPerQuestion`**：
  - 优先采用每场有效 `durationUsedSec > 0` 累加，除以对应场次的 `gradedCount > 0 ? gradedCount : answeredCount`；
  - 若所有场次 `durationUsedSec` 均缺失/为 0，则回退汇总 `items[].durationSec` 的有效正数均值；
  - 均无有效数据时返回 `null`。
- **高频 `red flag` 归一化去重**：
  - `normalizeRedFlagKey(raw)`: `NFKC` → trim → 连续空白压单空 → 去末尾标点 `[。！!.,，;；:：]+` → 转小写；
  - 单条 `report.items[]` 内部按 `normalizedKey` 使用 `Set` 去重（防止同一道题重复出现刷榜）；
  - `questionIds` 存去重后的排序数组，便于候选人定位哪几题反复踩同一个坑。
- **空值防御**：所有字符串、数组、数值字段全部做运行期类型守卫，严格通过 `Number.isFinite`。

### 2.3 `CheatSheetModal` 解耦与 A11y
- 复用既有 `onJumpToQuestion?: (questionId: string) => void` 命名模式（与 `TaskQueueDock` 保持一致）。
- `WorkspaceApp.tsx` 中统一处理：
  ```tsx
  onJumpToQuestion={(qid) => {
    setCheatSheetOpen(false);
    if (ctrl.jumpToQuestionId(qid)) {
      setTab("studio");
      window.requestAnimationFrame(() => {
        scrollRef.current?.scrollTo({ top: 0, behavior: "smooth" });
      });
    } else {
      new Notice(`未在当前题库中找到 ${qid}`);
    }
  }}
  ```
- 红题跳转按钮使用原生 `<button type="button" className="cd-cheatsheet-qid-btn cd-mono cd-tabular">`，确保焦点环清晰、`Enter`/`Space` 触发、不破坏 `useDialogFocusTrap` 的 Tab 循环与 `Esc` 退出。
- `styles.css` 增量新增极简样式类：`.cd-cheatsheet-qid-btn`、`.cd-cheatsheet-ammo-hook`、`.cd-mock-readiness-*`（全部使用现有 `--cd-*` 主题令牌，适配 `Porcelain` / `Sage` / `Azure` × Light/Dark 6 种变体）。

---

## 3. 涉及文件清单

| 文件 | 变更类型 | 说明 |
| --- | --- | --- |
| `scripts/run-agy-benchmark.mjs` | 修改 | `checkSoftRuleLeakage` 新增子句级否定豁免识别与 `negatedExemptions` |
| `scripts/run-followup-chain-benchmark.mjs` | 修改 | `softRuleAudit` 汇总/报告展示 `negatedExemptions` + `FOLLOWUP_BENCHMARK_VERSION = "4.6.0"` |
| `tests/stage12-agy-benchmark.test.mjs` | 修改 | 补充 `C2-Q-053-R1` 原文回归 + 反例真扣分 + 跨子句/双语豁免单测 |
| `src/mockAnalytics.ts` | 新增 | 纯函数模考就绪度分析模块 |
| `src/ui/AnalyticsTab.tsx` | 修改 | 新增 `Mock Readiness` 汇总卡片与空状态引导（可选 `onGoMock`） |
| `src/cheatSheet.ts` | 修改 | `formatCheatSheetMarkdown` 补充 `englishHook` 安全输出 |
| `src/ui/CheatSheetModal.tsx` | 修改 | 渲染 `englishHook` + 红题 `Q-ID` 一键「带入精练台」按钮与 A11y |
| `src/ui/WorkspaceApp.tsx` | 修改 | 接线 `CheatSheetModal.onJumpToQuestion` 与 `AnalyticsTab.onGoMock` |
| `styles.css` | 修改 | 增量补齐 `cd-mock-readiness-*`、`cd-cheatsheet-qid-btn`、`cd-cheatsheet-ammo-hook` 令牌样式 |
| `tests/stage15.test.mjs` | 新增 | Stage 15 纯函数、转义、空值防御与静态安全/A11y 单测 |
| `package.json` | 修改 | 升版 `4.6.0`，将 `tests/stage15.test.mjs` 加入 `npm test` |
| `manifest.json` | 修改 | 升版 `4.6.0` |
| `docs/exploration/2027-01-01-agy三轮追问链深度基准报告.md` | 重跑更新 | 验证 `overallPass: PASS`（`12/12`、`0/12` false deduction） |

---

## 4. 风险与回滚策略
- **风险 1**：否定豁免词范围过大导致放过真误扣 → 缓解：严格限制为同子句/同括号作用域，且同条 `missing_point` 只要有一处非豁免命中即判 `falseDeduction`，并在报告中完整打印 `negatedExemptions` 明细表供人工审计。
- **风险 2**：`stage13-adversarial.test.mjs` 静态安全扫描或版本号断言失败 → 缓解：零 `dangerouslySetInnerHTML` / `innerHTML` / `<select>` / `alert` / `confirm` / `prompt`，`package.json` 与 `manifest.json` 严格同版 `4.6.0`。
- **风险 3**：真实复测因模型随机波动出现新情况 → 缓解：若出现真实非豁免误扣，如实保留 FAIL 证据报告，不篡改脚本掩盖。
- **回滚**：全部改动位于 `feat/v4-studio`，不触碰 `main` 与 `职业OS/`；如需回退线上插件可随时执行 `npm run rollback:v3`。

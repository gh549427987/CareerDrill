# Stage 6 候选人终审 UX 走查报告 & CareerDrill v4.0 端到端体检

- **走查视角**：7 年 Senior SDET 候选人（广佛外企目标 · Track B：XR / AI 眼镜 / 智能硬件 + Track D：AI Agent Eval & Safety，L2 实用口语）
- **走查日期**：`2026-12-31`
- **走查范围**：Stage 6（`007-daily-sprint-and-mock-remediation`）+ CareerDrill v4.0（Stage 0～6）全链路日常刷题体验
- **核验源码**：
  - [dailySprint.ts](../../src/dailySprint.ts)
  - [DailySprintCard.tsx](../../src/ui/DailySprintCard.tsx)
  - [MockInterviewTab.tsx](../../src/ui/MockInterviewTab.tsx)
  - [SidebarApp.tsx](../../src/ui/SidebarApp.tsx)
  - 辅助核验：[state.ts](../../src/state.ts)（`getDailySprintPack` / `startDailySprintSession` / `loadQuestionsForRemediation` / `jumpToQuestionId`）、[WorkspaceApp.tsx](../../src/ui/WorkspaceApp.tsx)（接线位置）、[CURRENT.md](../../specs/CURRENT.md) 与 [Stage 5 走查报告](./ux-review-stage-5.md)
- **走查方式说明**：本次为源码级终审 UX 走查，未改动任何 `src/` 或 Obsidian 知识库；真机 Obsidian 长期实操手感仍待用户亲测后收集 v4.1 反馈。
- **最终结论**：**`CANDIDATE VERDICT: PASS`**

---

## 1. Stage 6 核心问题一：「今日 15 分钟冲刺包」是否真的消除了选择瘫痪？

**结论：是，而且设计得非常克制、诚实、适合每天坚持。**

从工作日下班只有 15 分钟的真实候选人视角来看，打开工作台最怕看到 100 道题不知道挑哪道，或者刷新一下页面刚才规划好的题单全乱了。Stage 6 的实现把这三个日常痛点都堵住了：

1. **配方精准且防跑偏（`2 红题 + 1 Track B/D S 级弹药 + 1 外企 L2 英语`）**：
   - `buildDailySprintPack` 先按 `question.id` 严格去重，再按固定配额组卷：2 道逾期/低分红题（不足依次回退黄题 → 未刷 → 绿题）+ 1 道 Track B/D 核心题 + 1 道 `Q-086`～`Q-100` 外企 L2 英文题（不足再退到其他外企英文题/补位题）。
   - **防雷意识很到位**：在调用 `rankProjectAmmoForQuestion` **之前**就硬过滤 `card.tier === "S" && card.doNotCite !== true`，绝不会把标了 `doNotCite` 的项目塞进今日弹药推荐。
   - **节奏友好**：最终按 `red → yellow → unseen → green` 排序（绿题回退一定垫底），顺练时先趁精力好啃硬骨头，最后用 L2 英文收口建立手感。
2. **同日不乱跳 + 跨天自然轮换 + 刷绿不移位**：
   - 使用 32 位确定性哈希 `hashDateSeed(dateStr, id)`（零 `Math.random()`），同日刷新完全一致，跨天同优先级平局自然轮换。
   - `state.ts` 里 `pinnedDailySprint` 把当天的 4 题锁在内存里——哪怕你刚把第 1 道红题练成绿题，刷新状态时**它也不会从你眼皮底下被换成另一道题**，而是原地变成「已完成」勾号，进度从 `0 / 4` 推进到 `1 / 4`，成就感非常真实。
   - `isTimestampOnLocalDate` 严格走 `formatLocalDate(dt)` 判断本地日期，避免 UTC+8 零点跨天误判（夜猫子刷题党福音）。
3. **诚实回退 & 清晰视觉反馈**：
   - 红题不足、没有非 `doNotCite` S 级弹药、或题库 `< 4` 题时，会诚实缩小并展示 `fallbackNotes`，不假装匹配。
   - `DailySprintCard` 用 `cd-tabular` 等宽数字展示 `doneCount / totalCount`，CTA 会随状态切换：`一键开练今日冲刺` → `继续今日冲刺` → `重刷今日冲刺`（空库 `disabled`）。点击主 CTA 会直接跳到**第一道今日未完成题**，开练零阻力。
   - **跨视图存在感刚好**：`DailySprintAnalyticsBanner`（数据仪表盘顶部 `"已完成 X/4"` + `还差 N 题` / `今日已达标` + `去刷今日冲刺`）与 `SidebarApp` 顶栏 `cd-sb-sprint-badge`（`今日冲刺 X/4`）形成轻提醒，不打扰却时刻拉你回来收尾。
4. **顺手核验了 Stage 5 遗留微打磨的落地情况**：
   - `SidebarApp.tsx` 中 `isPending` 态现已给两个提交按钮加上 `disabled={isPending}`，并显示 `批改中…`，防重复提交更干脆。
   - `SidebarApp.tsx` 报错横幅（`slot.status === "error" && slot.errorMessage`）使用 `role="alert"` 清晰展示 `上次批改失败：{slot.errorMessage}`，符合「不静默吞错、显式报错」铁律。

### 发现的 2 个轻微细节（不阻断 PASS）
- `state.ts` 的 `bankSig` 只编码了 `${qs.length}:${qs[0]?.id}:${qs[qs.length - 1]?.id}:${ammoCards.length}`：如果用户在同日只改了某张卡片的 `doNotCite` 标志而卡片总数不变，当前 `pinnedDailySprint` 不会自动重算（除非重载或次日）。
- `SidebarApp.tsx` 点击 `今日冲刺 X/4` 徽章调用的是 `handleOpenWorkspace()`：若大屏工作台之前停在 `analytics` 或 `mock` 页签，不会强制切到 `studio`；另外 `sidebar-pacing-badge` 仍可补一个 `title` 保留目标时长区间（例如 `45–60s`）。

---

## 2. Stage 6 核心问题二：模拟面试 → 精练台定向复刷 + Markdown 复制是否闭环？

**结论：闭环非常干净，真正把「Red → Green」最后一公里打通了。**

1. **双入口定向复刷（单题补漏 + 整场批量）**：
   - **单条高危短板（≤5 分）**：每条弱项右侧都有 `带入精练台定向复刷` 按钮（`aria-label` 精确包含题号），点击调 `ctrl.jumpToQuestionId(w.questionId)` + `onJumpToStudio()`（`setTab("studio")` 并滚顶），直接带着口语详答和项目弹药开刷。
   - **摘要区批量复刷**：当 `sortedWeaknesses.length > 0` 时，顶部出现 `复刷全部短板 (N)` 按钮，按**分数升序**（最痛的题排第 1）调用 `ctrl.loadQuestionsForRemediation(..., "模考短板复刷")`，直接装入 Studio 队列。
   - **边界与异常诚实**：无高危短板时不显示无效按钮，替换为绿色 `无高危短板` 徽章（`data-testid="mock-no-weakness-badge"`）；若极端情况下题库变更导致 `questionId` 查不到，弹出内联 `role="alert"` 报错提示，不静默失败、不弄坏当前会话。
2. **「复制复盘 Markdown」安全可靠、零原生弹窗**：
   - 复用 `formatMockReportMarkdown(report)` 与 `copyTextSafely`：优先 `navigator.clipboard.writeText`，失败自动降级隐藏 `<textarea>` + `document.execCommand("copy")`（全链路 `try/catch/finally` 清理 DOM），绝无未捕获 Rejection，零 `alert/confirm/prompt`。
   - 成功态展示 `role="status" aria-live="polite"` 绿色内联提示（2.5s 自动复原且卸载时 `clearTimeout`）；失败态展示 `role="alert"` 并明确引导点击旁边的 `打开 Markdown 报告` 手动复制。
3. **轻微注意点（不阻断 PASS）**：
   - `loadQuestionsForRemediation` 会直接替换当前 `ctrl.sessionSlots`，若用户在 Studio 里刚写了半截草稿没提交就跑去模考报告点「复刷全部短板」，那份未提交草稿会被清掉。日常低频，适合放到 v4.1 做保护。

---

## 3. CareerDrill v4.0 端到端综合就绪度评分（1–10）

> 基于 Stage 0～6 全链路走查记录与当前代码状态客观评估；「真机 Obsidian 长期使用手感」尚未实测，故预留合理扣分项，避免盲目打满分。

| 维度 | 评分 | 亮点摘要 | 现实留白（待真机验证 / v4.1 优化） |
| --- | :---: | --- | --- |
| **1. Spoken Guides（百题口语详答 & 盲答纪律）** | **9.0 / 10** | 默认折叠防剧透、内联急救确认（标非盲）、诚实空态，真正逼着先开口再看稿 | 真机阅读字号与 Obsidian 分屏密度待长期体感微调 |
| **2. Project Ammo（个人项目弹药联动）** | **9.0 / 10** | 围绕 `职业OS` 真实素材（`Creed v45→v70`、`moss 37/38 eval` 等）就地推荐，硬排除 `doNotCite` | `bankSig` 未哈希 `doNotCite` 状态变更 |
| **3. Oral Pacing / Personas / Diff** | **8.5 / 10** | 30–60s 黄金窗口、压力追问链、`split` 左右行内高亮 + 「红题基线 vs 历史最高」预设 | 若最新恰好就是最高分，按钮反馈可更明显；暂无真实语音口癖/停顿统计 |
| **4. L2 English Coach（外企 L2 英语特训）** | **8.8 / 10** | 三阶盲说 Cue-Cards、`Q-087` 独立中文抓手条彻底消除英文 6 句 vs 中文 5 条错配 | 仍以打字作答为主，外企口语最终还是要靠张嘴实说 |
| **5. `jhua-ui-ux` 主题 / 悬浮球 / Dock / 快捷键** | **9.0 / 10** | `porcelain`/`sage`/`azure` × 明暗 6 套统一视觉、零裸 `<select>`、零原生弹窗、`tabular-nums` 克制耐看 | Obsidian 宿主 CSS 冲突在极端第三方主题下仍需实测确认 |
| **6. Sidebar Parity（右侧 `精练快栏` 双视图对齐）** | **8.8 / 10** | 三主题、盲答纪律、`nonBlindRevealed` 双向真同步、提交防重、`role="alert"` 报错与冲刺徽章全打通 | 徽章点开未强制切 `studio` Tab；`error` 横幅内暂无一键切引擎捷径；节奏徽章缺 `title` |
| **7. Daily Sprint & Mock Remediation（Stage 6）** | **9.2 / 10** | 4 题确定性微冲刺、刷绿不移位、UTC+8 本地日期安全、单/批量短板回流 + 安全 MD 复制闭环 | `loadQuestionsForRemediation` 替换会话前暂无未提交草稿提示；缺跨天连击反馈 |
| **综合就绪度（均值）** | **8.9 / 10** | **已经完全是一套可以每天打开练起来、有章法且不撒谎的实战工具** | 下一步最有价值的不是继续堆前端功能，而是进真实 Obsidian 刷 1–2 周！ |

---

## 4. 真机试用后的 Top 3 现实向 v4.1+ 建议

等哥哥真在 Obsidian 里用 v4.0 连续刷上 1–2 周，最值得投入的 3 个高 ROI 升级（不搞花哨噱头）：

1. **轻量「张嘴实说」验证入口（语音转写 + 口癖/语速提醒）**
   - **痛点**：现在计时器、L2 救命缓冲句、Diff 都非常强，但键盘打字终究会偷偷修饰表达；真实外企面试官要的是 45 秒内自然说出来。
   - **做法**：不引入重模型依赖，先支持系统/本地语音输入转写并把 `filler words`（`um/uh/就是/然后`）与估算语速（字/分钟、词/分钟）温和标在评估卡里，把「会写答案」稳稳推进成「顺口讲出来」。
2. **习惯连击 & 边缘体验小加固（Sprint Streak + 草稿保护 + 一键切引擎）**
   - **痛点**：连续准备广佛外企面试 2–4 周，最容易断档；另外模考回流覆盖 Studio 半截草稿、或 `agy.exe` 异常时多点一次顶栏切换，都是真实小摩擦。
   - **做法**：只读聚合 `progress.json` 展示低调的连续达标天数（避免焦虑感）；在 `loadQuestionsForRemediation` 切换前保留未提交草稿缓存；在 `SidebarApp` 报错横幅加一枚一键切换 `AGY / API` 快捷按钮，并补齐 `sidebar-pacing-badge` 的 `title` 与 `bankSig` 的 `doNotCite` 摘要。
3. **投前 48 小时「目标 JD 定向微卷包」**
   - **痛点**：日常 15 分钟冲刺包解决泛化保鲜；一旦真约到了某家广佛外企的 Track B（XR/智能硬件）或 Track D（AI Agent Eval）面试，临场最需要围绕对方 JD 做聚焦热身。
   - **做法**：允许粘贴简短 JD 要点或勾选 3–4 个技能标签，确定性抽取「8 道最相关真题 + 3 张非 `doNotCite` 主推项目卡 + 2 句 L2 开场白」生成投前快卡包，继续严守只读真源与零虚构指标铁律。

---

## 5. Verdict

**`CANDIDATE VERDICT: PASS`**

Stage 6 完整补齐了 CareerDrill v4.0 的「每日轻量开练」与「模考短板闭环」，全链路无阻断性 UX 缺陷、无指标幻觉、无原生弹窗与静默吞错。建议在完成 Stage 6 Gate 2 对抗质检后直接投入真实 Obsidian 日常演练，把下一轮迭代留给真实面试手感反馈。

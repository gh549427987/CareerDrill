# Plan 008: 投前 48h · 目标 JD 定向突击包与 Stage 6 A11y / 健壮性收口

- **关联 Spec**：[spec.md](./spec.md)
- **分支**：`feat/v4-studio`（严禁合并 `main`）
- **最小改动策略**：优先复用 `src/dailySprint.ts`、`src/projectAmmoParser.ts`、`src/englishL2Coach.ts`、`src/state.ts` 既有工具函数；`WorkspaceApp.tsx` 仅做极小接线（`bank` Tab 内引入 1 个 `<JdPrepPanel>`）。

---

## 1. 架构与模块改动清单

| 文件 | 改动类型 | 具体职责 |
| --- | --- | --- |
| `src/projectAmmoParser.ts` | 小改（导出） | 导出既有 `tokenMatchesText`、`normalizeTrackCode`、`extractCardMatchTokens`（零逻辑变动），供 `src/jdPrep.ts` 直接复用词边界安全匹配 |
| `src/dailySprint.ts` | 小改（导出） | 导出通用 32 位 `fnv1aHash(input: string): number`（复用在 `hashDateSeed` 中，并供 `src/state.ts` 的 `bankSig` 复用） |
| `src/jdPrep.ts` | **新增** | 纯确定性本地 JD 匹配与 48h 突击包生成器：`JD_MAX_LENGTH`、`JD_PRESETS`（Track B / Track D）、`buildJdPrepPack`、`formatJdPrepMarkdown` |
| `src/ui/JdPrepPanel.tsx` | **新增** | 可折叠「投前 48h · 目标 JD 定向突击包」面板：预设按钮、JD 粘贴框、Track 权重/关键词/8 题/Top 3 非 `doNotCite` 弹药/2 句 L2、草稿安全开练与安全 Markdown 复制（`role="status"`/`role="alert"`） |
| `src/ui/DailySprintCard.tsx` | 小改（`QA6-01`） | 将冲刺胶囊 `<button>` 包进 `<div role="listitem">`，移除 `<button>` 上的 `role="listitem"`，保留原生 `button` ARIA 角色 |
| `src/state.ts` | 小改（`QA6-02` + 草稿保护） | 1. `bankSig` 改为全量 FNV-1a 哈希（覆盖全部 `question.id` + `ammoCard.id` + `tier` + `doNotCite`）；2. 新增 `makeSlotPreservingDraft` 私有方法并在 `startDailySprintSession` 与 `loadQuestionsForRemediation` 中复用 |
| `src/ui/MockInterviewTab.tsx` | 小改（`QA6-03`） | 为 `.cd-mock-kpi-val` 全部 4 处补齐 `cd-tabular` |
| `src/ui/SidebarApp.tsx` | 小改（`QA6-04`） | 错误横幅条件改为 `slot.status === "error"`，增加空 `errorMessage` 兜底文案 + 内联 `切换评分通道` 按钮（调用 `ctrl.toggleEngine()`） |
| `src/ui/WorkspaceApp.tsx` | 极小接线 | 在 `tab === "bank"` 顶部挂载 `<JdPrepPanel ctrl={ctrl} onJumpToStudio={...} />` |
| `styles.css`（按需） | 样式补齐 | 复用现有 porcelain/sage/azure tokens，新增 `.cd-jd-*` 紧凑样式，确保 `cd-tabular`、暗/亮双主题与 `1024px` 不溢出 |
| `tests/stage7-jd-prep-and-a11y.test.mjs` | **新增** | 覆盖 `DDT-01`～`DDT-10`（纯函数 + `DrillController` 草稿保护 + 全量 `bankSig` 失效） |
| `tests/e2e/stage7-jd-prep-and-a11y.e2e.mjs` | **新增** | Playwright Headless Chrome 实测 `GJ-01`～`GJ-03`、双视口双主题、复制成功/失败态、`SidebarApp` 空错误文案兜底与 `切换评分通道` |

---

## 2. 关键实现设计细节

### 2.1 词边界安全匹配（复用 `tokenMatchesText`）
- 词典按 5 个赛道桶组织（中/英/混排，零正则回溯陷阱）：
  - `Track B`（XR / 硬件 / 终端）：`xr`、`vr`、`ar`、`mr`、`openxr`、`unity`、`unreal`、`rayneo`、`fps`、`掉帧`、`ble`、`bluetooth`、`wi-fi`、`wifi`、`ota`、`固件`、`功耗`、`发热`、`延迟`、`latency`、`android`、`adb`、`真机`、`眼镜`、`硬件`、`穿戴`、`头显`
  - `Track D`（AI Agent / LLM 评测与安全）：`agent`、`ai`、`llm`、`rag`、`eval`、`evaluation`、`benchmark`、`hallucination`、`幻觉`、`prompt`、`injection`、`注入`、`guardrail`、`护栏`、`safety`、`安全`、`red team`、`红队`、`tool calling`、`function calling`、`mcp`、`评测`、`智能体`、`大模型`
  - `Track C`（自动化 / 后端 / 性能）：`pytest`、`playwright`、`selenium`、`appium`、`python`、`go`、`golang`、`typescript`、`java`、`sql`、`redis`、`api`、`压测`、`性能`、`locust`、`jmeter`、`自动化`
  - `Foreign English`（外企 / 跨团队英语）：`english`、`spoken`、`bilingual`、`global`、`international`、`cross-team`、`stakeholder`、`multinational`、`英语`、`英文`、`外企`、`跨国`、`跨团队`
  - `Engineering`（工程 / CI/CD / 质量体系）：`ci`、`cd`、`jenkins`、`github actions`、`docker`、`kubernetes`、`k8s`、`git`、`quality gate`、`质量门禁`、`回归`、`regression`、`sdet`、`qa`
- 注意对包含符号的短词（如 `ci/cd`、`wi-fi`）先按子串安全匹配或拆分为标准词边界 token（`ci`、`cd`），所有纯字母数字且长度 ≤ 3 的 token 严格走 `tokenMatchesText(jdLower, token)`，绝不误伤 `good`/`going`/`main`/`detail`/`every`/`decision`。

### 2.2 `bankSig` 全量 FNV-1a 哈希
```ts
const qSig = qs.map((q) => q.id).join("\u0001");
const cSig = cards
  .map((c) => `${c.id}:${c.tier}:${c.doNotCite ? "1" : "0"}`)
  .join("\u0001");
const bankSig = `${qs.length}:${cards.length}:${fnv1aHash(`${qSig}\u0002${cSig}`).toString(16)}`;
```
- `O(N)` 耗时（100 题 + 20 弹药卡 `< 0.05ms`），无碰撞风险。

### 2.3 未提交草稿保护
- 在 `DrillController` 抽取 `private makeSlotPreservingDraft(q: DrillQuestion, prevById: Map<string, SessionSlot>): { slot: SessionSlot; preserved: boolean }`。
- 仅当 `prev.draft.trim().length > 0` 或 `prev.followUpDraft.trim().length > 0` 时保留对应字段并将 `preserved = true`。
- `startDailySprintSession` 与 `loadQuestionsForRemediation` 均走该 helper，若 `preservedCount > 0` 在 Notice 中明确告知用户。

### 2.4 风险与回退
- 风险：`bank` Tab 顶部新增面板可能影响小屏（`1024×768`）首屏高度 → **缓解**：`JdPrepPanel` 默认折叠（显示紧凑标题条 + 2 个预设快捷入口或展开按钮），点击即可展开，保持题库表格可见。
- 风险：`SidebarApp` 报错横幅内点击 `切换评分通道` 可能并发触发多次 → **缓解**：复用 `ctrl.toggleEngine()`（同步更新 `engineMode` 并持久化）。
- 风险：旧 E2E 若假设 `.cd-sprint-pill` 是 `button[role="listitem"]` → **核查**：更新前先检索 `tests/e2e/` 中相关选择器，确保断言同步变强而非弱化。

---

## 3. 验证与门禁顺序
1. **Gate 1（开发自检）**：`npm run typecheck` → `npm run build` → `npm run build:preview` → `npm test` → `npm run test:e2e`。
2. **Gate 2（`adversarial-qa` 6 维对抗质检）**：核验 `DDT-01`～`DDT-10`、`GJ-01`～`GJ-03`、Obsidian 只读真源零修改。
3. **候选人走查（`candidate-coach`）**：确认 `Track B` / `Track D` 预设生成的 8 题 + 3 弹药 + 2 L2 贴合广佛外企真实面试准备手感。

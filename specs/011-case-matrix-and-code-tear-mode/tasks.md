# Tasks 011: 用例设计 8 维矩阵与手撕代码教练模式

- **对应 Spec**：[spec.md](./spec.md)
- **分支**：`feat/v4-studio`
- **版本目标**：`4.2.0`

## T1 · 纯逻辑模块实现（`plugin-developer`）
- [ ] 新建 `src/caseAndCodeScaffold.ts`（零 IO、零 DOM、零 React）：
  - [ ] 实现 `QuestionArchetype`、`detectQuestionArchetype`（题号优先 `Q-016`–`Q-030` / `Q-031`–`Q-045` + 关键词回退）、`normalizeArchetype`、`resolveEffectiveArchetype`。
  - [ ] 实现 `CASE_DIMENSIONS`（固定 8 维）、`stripEmptyCaseMatrixLines`（反假点亮）、`evaluateCaseDimensions`、`insertCaseMatrixNonDestructive`（`direct`/`prepend`/`append` + 重复保护）。
  - [ ] 实现 `CODE_TEAR_STEPS`（4 步边写边说 + 中英 L2 短提示句）与 `applyTwoSpaceTabIndent`（单光标/多行/反缩进 + 索引 clamp）。

## T2 · UI 组件与 Studio 集成（`plugin-developer`）
- [ ] 新建 `src/ui/CaseCodeAssistBar.tsx`：
  - [ ] 单行紧凑题型切换栏（无裸 `<select>`、`tabular-nums`、`lucide-react` 图标、自动/手动来源 + 恢复自动）。
  - [ ] `SmoothCollapse` 折叠 `"case-design"` 8 维雷达 chips、无损插入内联确认条（零 `window.confirm`）、单步撤销、`role="status"`。
  - [ ] `SmoothCollapse` 折叠 `"code-tear"` 等宽 toggle、`Tab 2空格缩进` toggle、可见 `按 Esc 退出缩进` 提示、4 步 checklist 与 L2 口述提示。
- [ ] 最小侵入修改 `src/ui/WorkspaceApp.tsx`：
  - [ ] 接入 `monospaceEnabled` / `tabIndentEnabled` / `assistNotice`（切题自动按新题型重置）。
  - [ ] 在 Studio 作答框上方挂载 `<CaseCodeAssistBar />`，为 `textarea` 接入 `.cd-textarea--mono`、`useLayoutEffect` 光标恢复、`Tab`/`Shift+Tab` 缩进与 `Esc` 立即退出 + `stopPropagation`。
- [ ] 在 `styles.css` 补充 `.cd-assist-bar`、`.cd-radar-chip`、`.cd-code-step-pill`、`.cd-textarea--mono` 等语义样式，兼容 Light/Dark × 3 主题（`porcelain` / `sage` / `azure`）。
- [ ] 版本号升至 `4.2.0`（`package.json`、`manifest.json`）。

## T3 · Gate 1 测试与构建（`plugin-developer`）
- [ ] 新增 `tests/stage10-case-code.test.mjs`，覆盖 `DDT-01`–`DDT-16` 与 `DDT-19`（20KB 扫描 `< 10ms`）。
- [ ] 在 `tests/e2e/` 补充 `GJ-01`–`GJ-03`、`DDT-17`（`Tab` + `Esc` 立即逃逸）、`DDT-18`（XSS 转义）、6 主题组合与 `1024×768`/`1440×900` 零溢出断言。
- [ ] 全绿通过 `npm run typecheck`、`npm run build`、`npm run build:preview`、`npm test`、`npm run test:e2e`。

## T4 · Gate 2 对抗验收与候选人走查（`adversarial-qa` → `candidate-coach`）
- [ ] `adversarial-qa` 核验 `spec.md` 第 3 节全量条目：重点检查空骨架反假点亮、`Q-028` 题号优先、`Esc` 无键盘陷阱（WCAG 2.1.2）、零违禁 API、Vault 零写入。
- [ ] `candidate-coach` 实操走查 `Q-016`、`Q-024`、`Q-028`、`Q-044`、`Q-045` 与 `Q-012`，确认真顺手不臃肿。

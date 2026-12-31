# Plan 011: 用例设计 8 维矩阵与手撕代码教练模式

- **对应 Spec**：[spec.md](./spec.md)
- **分支**：`feat/v4-studio`
- **版本目标**：`4.2.0`
- **预计改动规模**：新增 2 个源码文件 + 轻量改动 `WorkspaceApp.tsx` / `styles.css` / 版本清单 + 独立单测与 E2E 断言。

## 1. 模块边界与架构设计

```text
src/caseAndCodeScaffold.ts       (纯函数、零 IO、零 DOM、零 React)
  ├── detectQuestionArchetype()  题号优先(Q-016~030 / Q-031~045) + 关键词回退
  ├── normalizeArchetype()       脏值安全回退 "general"
  ├── resolveEffectiveArchetype() 手动覆盖合成
  ├── CASE_DIMENSIONS[8]         8 维固定字典 + 边界安全关键词规则
  ├── stripEmptyCaseMatrixLines() 反假点亮：剥离空骨架标题与占位行
  ├── evaluateCaseDimensions()   关键词 + 手动覆盖状态合成
  ├── insertCaseMatrixNonDestructive() 无损 direct/prepend/append + 防重插
  ├── CODE_TEAR_STEPS[4]         4 步边写边说清单 + L2 短提示句
  └── applyTwoSpaceTabIndent()   单行/多行/反缩进 + 越界 clamp

src/ui/CaseCodeAssistBar.tsx     (紧凑 Studio 辅助栏，复用 SmoothCollapse / Button / Badge)
  ├── 单行题型切换栏 (通用 / 用例 8 维 / 手撕代码 + 自动/手动来源 + 计数 tabular-nums)
  ├── Case Design 区 (8 维雷达 chips + 无损矩阵插入 + 撤销 + 内联确认条)
  └── Code-Tear 区 (等宽字体 toggle + Tab 2空格缩进 toggle + 可见 Esc 提示 + 4 步清单)

src/ui/WorkspaceApp.tsx          (Studio Composer 最小侵入挂载)
  ├── 新增 per-question 临时状态: monospaceEnabled / tabIndentEnabled / assistNotice
  ├── 在 <OralScaffoldBar /> 下方挂载 <CaseCodeAssistBar />
  ├── <textarea> 追加 .cd-textarea--mono 切换
  └── <textarea> onKeyDown: tabIndentEnabled 时 Tab/Shift+Tab 调纯函数；Esc 立即关闭并 stopPropagation
```

## 2. 关键技术决策与风险控制

1. **零正则回溯风险（ReDoS）**：8 维关键词匹配仅使用扁平字面量与简单词边界正则，绝不使用嵌套量词；20KB 草稿单次扫描 `< 10ms`。
2. **反假点亮防自欺**：`stripEmptyCaseMatrixLines()` 在扫描关键词前剔除 `【8维用例矩阵】` 标题与空白编号行（`1. 功能主干：` 冒号后无内容），确保插入空骨架后计数诚实保持 `0 / 8`。
3. **无键盘陷阱（WCAG 2.1.2）**：
   - `tabIndentEnabled` 默认 `false`；
   - 开启时必显文字 `按 Esc 退出缩进`；
   - 按 `Esc` 先退出缩进并 `stopPropagation()`（避免同时误关 `AiCoachOrb` 或外层 `Dialog`），通过 `role="status"` 播报，下次 `Tab` 立即恢复原生焦点流转。
4. **光标精确恢复**：在 React 受控 `textarea` 中执行 `Tab` 缩进后，用 `requestAnimationFrame`（或在 ref 上暂存待恢复 `[nextStart, nextEnd]` 经 `useLayoutEffect` 应用）调用 `setSelectionRange(nextStart, nextEnd)`，避免光标跳到文本末尾。
5. **与 `OralScaffoldBar` 和平共处**：
   - `CaseCodeAssistBar` 不复用/不破坏 `OralScaffoldBar` 现有三段式骨架与节奏条；
   - 在 `"general"` 题型下仅占 1 行薄条（≤ 34px），确保 Q-001~Q-015 与 Q-046~Q-100 界面依然清爽。
6. **主题与 CSS 变量对齐**：
   - 所有新增类（`.cd-assist-bar`、`.cd-radar-chip`、`.cd-textarea--mono` 等）仅引用现有 Porcelain / Sage / Azure CSS token，自动兼容 Light/Dark × 3 主题预设。
7. **防污染与只读铁律**：
   - 不改 `src/engine.ts` / `SYSTEM_RUBRIC_PROMPT` / `progress.json` Schema；
   - 全程只读 `职业OS/`，预览与 E2E 全走 `preview/` 沙盒。

## 3. 版本与测试规划
- 版本号：在 `feat/v4-studio` 上推进至 `4.2.0`（同步 `package.json`、`manifest.json`）。
- 单元测试：`tests/stage10-case-code.test.mjs`（覆盖 DDT-01 ~ DDT-16、DDT-19）。
- E2E 测试：在 `tests/e2e/` 增补 GJ-01 ~ GJ-03、DDT-17（`Tab` + `Esc` 逃逸）、DDT-18（XSS）、Light/Dark × 3 主题视觉检查与 `1024×768` / `1440×900` 零溢出检查。

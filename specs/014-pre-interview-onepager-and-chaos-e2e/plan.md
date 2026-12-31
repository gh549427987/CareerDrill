# Implementation Plan 014: 考前 10 分钟「黄金一页纸速览卡」与全量混沌压力 E2E

- **对应 Spec**：[spec.md](./spec.md)
- **分支**：`feat/v4-studio`
- **目标版本**：`4.4.0`
- **写入范围**：仅 `src/`、`tests/`、`preview/`（如需极轻量只读挂钩，默认现有 `window.__CAREER_DRILL_PREVIEW__` 已够用）及 `package.json` / `manifest.json`；**严禁触碰 `职业OS/`、`specs/CURRENT.md`、`main` 分支**。

---

## 1. 架构与文件改动清单

| 文件路径 | 动作 | 职责说明 |
| --- | --- | --- |
| `src/cheatSheet.ts` | 增量扩展 | 保留 `OralFrameworkCard` 与 `ORAL_FRAMEWORK_CARDS` 100% 不变；新增 `buildPreInterviewCheatSheet` 与 `formatCheatSheetMarkdown` 纯函数（零 IO / 零 DOM / 零 React） |
| `src/ui/CheatSheetModal.tsx` | 新建 | 「考前 10 分钟 · 黄金一页纸速览卡」模态框：2×2 紧凑布局、`useDialogFocusTrap`、`Esc` 关闭与焦点归还、`copyTextSafely` 导出 Markdown 与单句 L2 复制、`tabular-nums`、零 `alert/confirm/prompt`、零 `dangerouslySetInnerHTML` |
| `src/ui/OralFrameworkDrawer.tsx` | 小改 | 增加可选 prop `onOpenCheatSheet?: () => void`，在抽屉顶栏渲染「考前一页纸」触发按钮 |
| `src/ui/WorkspaceApp.tsx`（及若 Spec 012 已拆分后的 `src/ui/StudioTab.tsx`） | 小改 | 管理 `cheatSheetOpen` 状态与 `cheatSheetBtnRef`；在工具栏「口语框架」旁增加「考前速览」直达按钮；透传 `onOpenCheatSheet` 到 `OralFrameworkDrawer`；在顶层挂载 `<CheatSheetModal />` |
| `src/shortcuts.ts` | 小改 | `ShortcutContext` 新增可选 `cheatSheetDialogOpen?: boolean`，保证 `Esc` 优先关闭最顶层一页纸弹窗，不穿透误关下层 `AiCoachOrb` |
| `styles.css` | 小改 | 增加 `.cd-cheatsheet-*` 紧凑 2×2 网格、令牌配色（兼容 `porcelain` / `sage` / `azure` × Light/Dark）与响应式单列规则（`≤ 900px`） |
| `tests/stage13.test.mjs` | 新建 | `buildPreInterviewCheatSheet` 与 `formatCheatSheetMarkdown` 全量 happy-path + 边界单测（含 `doNotCite` 硬拦截、孤儿数据、超长截断、空态兜底） |
| `tests/e2e/chaos-monkey.e2e.mjs` | 新建 | 确定性种子 Mulberry32 Playwright 混沌压力测试脚本：7 Tab、2 视图、6 主题变体、快捷键轰炸、slow/error mock 翻转、弹窗焦点陷阱、0 console.error、0 pageerror、0 泄漏 canvas、0 Vault byte drift |
| `package.json` / `manifest.json` | 小改 | `version` 升至 `"4.4.0"`；`package.json` 增加 `"test:chaos"` 脚本，并将 `tests/stage13.test.mjs` 纳入 `"test"` |

---

## 2. 关键技术设计要点

### 2.1 `src/cheatSheet.ts` 纯函数边界
- 直接复用既有 `getMastery`（来自 `src/sm2.ts`）和 `BUILTIN_L2_BUFFER_LINES`（来自 `src/englishL2Coach.ts`），避免复制一份常量导致口语口径漂移。
- 严格采用**白名单前置过滤**：
  - `ammoCards.filter((c) => c && c.tier === "S" && c.doNotCite !== true)`；同时单独统计 `excludedDoNotCiteCount`（统计 `c && (c.doNotCite === true || c.tier !== "S")` 中被排除的总数，或细分为 `doNotCite` 数量，契约写明口径一致）。
- **确定性排序**：每组输出均提供次级稳定键（如 `questionId` / `card.id`），保证单元测试与快照输出 100% 可复现。
- **截断保护**：提供内部 `clampText(raw, maxLen)` 纯函数（合并连续空白并安全截断加 `…`），确保超长诊断文本不会破坏一页纸 2×2 卡片高度。

### 2.2 `src/ui/CheatSheetModal.tsx` 组件设计
- **数据计算**：在 `open === true` 时通过 `useMemo` 调用 `buildPreInterviewCheatSheet`，避免弹窗关闭时无谓重算。
- **焦点陷阱**：复用 Spec 012 的 `useDialogFocusTrap({ open, containerRef: dialogRef, onClose, initialFocusRef: closeBtnRef, restoreFocusRef })`。若实施本任务时 `src/ui/useDialogFocusTrap.ts` 尚未创建，先按 Spec 012 契约补齐该 Hook，严禁手写第二套焦点循环代码。
- **剪贴板导出**：直接复用 `copyTextSafely`（来自 `src/dailySprint.ts`）；使用局部 `copyState: "idle" | "copied" | "failed"` + 定时 2.5s 自动复位（卸载时 `clearTimeout`），同步尝试 `new Notice(...)`，杜绝 `alert/confirm/prompt`。
- **L2 救命缓冲单句复制**：每句右侧配小图标复制按钮（带 `aria-label` 与 `title`），按 `copiedIdx` 显示短暂对勾态。
- **防误关保护**：遮罩点击仅在 `e.target === e.currentTarget` 时触发 `onClose()`；`dialog` 本体点击不冒泡关闭。

### 2.3 `styles.css` 设计令牌约束
- 严禁硬编码刺眼纯白/纯黑 hex 覆盖暗色主题；背景/边框/主强调统一使用 `var(--card)`、`var(--background)`、`var(--border)`、`var(--muted)`、`var(--foreground)`、`var(--primary)`。
- 所有分数、计数、题号、进度角标统一加 `.cd-tabular`（`font-variant-numeric: tabular-nums`）。
- 桌面视口（`1440×900`）力求 **一屏内看清四大区块**（最大高度 `min(88vh, 820px)` + 内部轻量滚动兜底，确保 `1024×768` 不裁切按钮）。

### 2.4 `tests/e2e/chaos-monkey.e2e.mjs` 执行拓扑
1. **启动前快照**：若只读真库目录存在，递归收集相对路径、文件大小与 SHA-256 生成 `beforeSnapshot`。
2. **启动沙盒**：调用 `startPreviewServer({ port: 0 })` 起临时空闲端口，启动 headless Chromium（兼容本机 Chrome / Edge 探测）。
3. **注册全局探针**：
   - `page.on("console", ...)` 捕获所有 `error`；
   - `page.on("pageerror", ...)` 捕获所有未捕获异常；
   - 全局 `dialog` 拦截断言若意外出现原生 `alert`/`confirm`/`prompt` 直接失败！
4. **确定性 PRNG（Mulberry32）**，按阶段执行：
   - Phase A（全覆盖）：顺序扫完 **7 Tab × 6 主题变体**（`porcelain/sage/azure × light/dark`）与 **2 视图（workspace/sidebar）**，每步检测无水平溢出、无崩溃。
   - Phase B（快捷键轰炸 & 可编辑保护）：在作答框 `<textarea>` 内输入 `?` 校验不弹速查窗；失焦后连发 `Ctrl+K`、`?`、`Esc`、`Alt+H`、`Alt+N`、`Alt+1..7` ≥ 30 次。
   - Phase C（弹窗焦点陷阱）：依次对 `ShortcutCheatDialog`、`CheatSheetModal`、`AiCoachOrb`（以及若存在可对比记录时的 `AnswerDiffPanel`）执行 `Tab × 6`、`Shift+Tab × 6`、`Esc` 归还检查。
   - Phase D（Mock 翻转压力）：`slow (800ms)` 发起提交 → 飞行中乱序切 Tab → `error` 模式发起提交 → 恢复 `normal` 发起提交 → 等待队列收敛无报错。
   - Phase E（ECharts Canvas 泄漏扫描）：反复进出 `analytics` Tab ≥ 4 轮，每次记录 `analytics` 内 canvas 数（应 ≤ 4）与离开后非 `analytics` 页 canvas 数（**必须为 0**）。
   - Phase F（随机混沌漫步 ≥ 3 轮）：基于 `CHAOS_SEED` 随机混打切 Tab、切视图、切主题、开关一页纸/快捷键弹窗。
5. **收尾断言与清理**：断言 `consoleErrors === 0`、`pageErrors === 0`、`nativeDialogs === 0`、离开图表页 `canvas === 0`、真库 `byteDrift === 0`；在 `finally` 中安全关闭 `browser` 与 `server`。

---

## 3. 风险与回退方案

| 风险 | 应对策略 |
| --- | --- |
| `useDialogFocusTrap.ts` 与 Spec 012 并发未合入 | 实现前检查文件是否存在；不存在则按 Spec 012 接口契约先落地最小复用版 |
| `analytics` Tab ECharts 销毁异步导致瞬时残留 canvas | 切出 `analytics` 后给予 short settle（如等待 `requestAnimationFrame` / 150ms）再断言 `canvas.length === 0`；若仍残留说明组件 unmount 未正确 `dispose()`，属真实 bug 必须修 `EChartBox.tsx` |
| `chaos-monkey.e2e.mjs` 执行耗时过长 | 单列为 `npm run test:chaos` 与 Gate 1 必跑，控制总时长在 45–90s 内（slow mock 延迟控制在 600–800ms） |
| `职业OS` 在 CI/离线环境不可达 | 复用 `stage8-real-vault-contract.test.mjs` 的 `VAULT_AVAILABLE` 判断，不可达时显式打印 `SKIP` 不误报，同时仍严禁任何写操作 |
| `doNotCite` 泄漏 | 双保险：`buildPreInterviewCheatSheet` 白名单前置过滤 + `tests/stage13.test.mjs` 反向断言 |

回退方式：因改动完全局限于 `feat/v4-studio` 且不触碰 `main` 与 `职业OS/`，如需回退可直接 `git revert` 对应提交或运行既有 `npm run rollback:v3`。

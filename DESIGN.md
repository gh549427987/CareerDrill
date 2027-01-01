---
version: "1.0"
name: "CareerDrill Design System"
default_theme: porcelain
supported_themes: [porcelain, sage, azure]
modes: [light, dark]
colors:
  background: "#ffffff"
  foreground: "#0f172a"
  sidebar: "#f8fafc"
  card: "#ffffff"
  popover: "#ffffff"
  primary: "#2563eb"
  primary-foreground: "#ffffff"
  secondary: "#f1f5f9"
  muted: "#f1f5f9"
  muted-foreground: "#64748b"
  accent: "#eff6ff"
  accent-foreground: "#1d4ed8"
  success: "#16a34a"
  warning: "#d97706"
  destructive: "#dc2626"
  border: "#e2e8f0"
  input: "#cbd5e1"
  ring: "#2563eb"
  dark-background: "#0b1120"
  dark-foreground: "#f1f5f9"
  dark-sidebar: "#0f172a"
  dark-card: "#111a2e"
  dark-primary: "#3b82f6"
  dark-muted-foreground: "#94a3b8"
  dark-border: "#25334d"
typography:
  font-sans: "Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', 'PingFang SC', 'Microsoft YaHei', sans-serif"
  font-mono: "'JetBrains Mono', 'Cascadia Code', ui-monospace, SFMono-Regular, Menlo, monospace"
  numeric: "tabular-nums"
motion:
  ease-out: "cubic-bezier(0.22, 1, 0.36, 1)"
  ease-pop: "cubic-bezier(0.16, 1, 0.3, 1)"
  fast: "150ms"
  base: "200ms"
  collapse: "280ms"
---

# Design System（CareerDrill v4.0）

> 结合上游 `ui-ux-pro-max`（App Shell + Filterable Data Table + Detail Panel + 低视觉疲劳高信噪比）与 `jhua-ui-ux` Stage 2 个人强覆盖。冲突时一律以 `jhua-ui-ux` 为准。

## 1. 主题预设（Light & Dark 双模完整支持）
- **Porcelain（极简瓷白 · 默认）**：Light `#ffffff` / `#2563eb`；Dark `#0b1120` / `#111a2e` / `#3b82f6`。
- **Sage Paper（林间暖纸）**：Light `#faf9f5` / `#0f766e`；Dark `#121713` / `#1a221c` / `#2dd4bf`（适合长口语详答阅读）。
- **Azure Lab（晴空实验室）**：Light `#f8fbff` / `#1d4ed8`；Dark `#07101f` / `#0e1d36` / `#60a5fa`（适合数据分析与模拟面试）。

## 2. 排版与语义色
- 离线友好系统无衬线字体栈，不依赖外部 Google Fonts CDN。
- 分数、倒计时、进度、字数、预估口述时长、版本号统一使用 `font-mono tabular-nums`。
- `success`（稳/绿题）、`warning`（边缘/黄题）、`destructive`（红题/雷区）仅作语义状态并必须附带中文文字标签。

## 3. 文案克制三原则（全局硬规则）
1. **第一，默认不加说明**：卡片、表格、工具栏与图表默认不附带解释性副标题、底层存储路径或显而易见的引导废话。
2. **第二，必要时保留**：仅在涉及风险警示、防误操作边界（如「非盲答」标记、「严禁引用」红线）或关键方法论提示时保留一句克制微文案。
3. **第三，交付前再审查**：交付前逐页通检全部 7 个 Tab 与弹窗，清理冗余 `<CardDescription>`、说明条与重复文案。

## 4. 组件、折叠卡片与动效约束
- 严禁裸露 `<select>`、`alert()`、`confirm()`、`prompt()`；图标统一 `lucide-react` SVG，禁用 Emoji 充当操作按钮图标。
- **统一可折叠信息卡片规范（`CollapsibleSectionCard`）**：仿照「`30–60s 口语标准详答`」—— 独立浅色背景标题栏（`.cd-collapsible-head`）+ 左侧平滑旋转箭头（`.cd-collapse-chevron`）+ `SmoothCollapse` 平滑展开/折叠，辅助操作按钮置于标题栏右侧兄弟容器（严禁嵌套 `<button>`）。
- **全局平滑展开/折叠铁律**：所有前端元素展开/折叠必须使用 `SmoothCollapse`（`grid-template-rows: 0fr -> 1fr`，280ms，`cubic-bezier(0.22, 1, 0.36, 1)`），**严禁无动效原生 `<details>` 瞬切或生硬 `open && <div />` 突兀弹出**，触发器必须带 `aria-expanded` 与 `aria-controls`。
- 可点击卡片使用 `.jhua-clickable-card`；运行中长任务按钮使用 `.jhua-btn-glow-running`（同时显示文字与计时）。
- 强制尊重 `@media (prefers-reduced-motion: reduce)`。

## 5. 签名交互与避让布局
- **右下角 AI 教练悬浮球**（`AiCoachOrb`）：`fixed bottom-5 right-5 z-50`，`Ctrl+K` / `Cmd+K` 展开、`Esc` 关闭；主内容滚动区底部预留 `pb-24` 避免遮挡。展示当前题目上下文、非剧透破题提示、L2 短句速查、CLI 引擎健康状态与手动切换入口（严禁静默降级）。
- **左下角浮动任务卡**（`TaskQueueDock`）：`fixed bottom-4 left-4 z-30`；运行中展示任务名与等宽已耗时；完成后悬停暂停 TTL 自动收起（成功 15s / 失败 30s）。
- **快捷键速查弹窗**：按 `?` 弹出（`jhua-dialog-in`，`Esc` 关闭）。
- **主题联动 ECharts**：监听根容器主题与 `data-theme` 变化实时重绘图表配色。

## 5. 无障碍与交付清单
- 所有纯图标按钮补齐 `aria-label` 与 `title`。
- 在 `1440×900` 与 `1024×768` 视口、Light/Dark 双模式下均无水平溢出滚动条。
- Playwright 真实浏览器验收 **`0 console.error` / `0 pageerror`**。

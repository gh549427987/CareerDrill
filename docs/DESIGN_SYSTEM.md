# CareerDrill 设计语言与主题系统规范（DESIGN_SYSTEM）

> 适用范围：CareerDrill Web 预览工作台（`preview/redesigns.css` + `styles.css`）及 Obsidian 插件前端（`src/ui/*.tsx`）。
> 配套动效与交互规范见：[`docs/INTERACTION_MOTION_SPEC.md`](./INTERACTION_MOTION_SPEC.md)。

---

## 1. 架构分层（严禁硬编码主题色）

样式通过 3 个正交 HTML/Body 属性组合驱动：

| 维度 | 属性钩子 | 可选值 |
| --- | --- | --- |
| 外观材质（Edition） | `html[data-redesign]` | `classic` / `atelier-zen` / `atelier-glass` / `atelier-3d` / `atelier-spatial` |
| 配色板（Palette） | `html[data-palette]` | 默认（暖亚麻）/ `matcha` / `twilight` / `aurora` / `rose` / `ink` |
| 明暗模式（Mode） | `body.theme-light` / `body.theme-dark` | 浅色 / 深色（同时兼容 `html.theme-dark`） |

**核心原则：**
1. 所有新 UI 优先复用语义令牌：`--background`、`--foreground`、`--card`、`--popover`、`--primary`、`--primary-foreground`、`--secondary`、`--muted`、`--muted-foreground`、`--accent`、`--accent-foreground`、`--border`、`--input`、`--ring`、`--success`、`--warning`、`--destructive`。
2. 4 套 Atelier 主题全部隔离在 `html[data-redesign^="atelier"]` 下，**不污染 `classic` 与生产 Obsidian 默认样式**。
3. 改动视觉风格优先编辑 `preview/redesigns.css`；涉及基础结构或动效原语再改 `styles.css` 与 `src/ui/`。

---

## 2. 四套 Atelier 主题材质语言

所有 Atelier 主题共享居中布局宽度令牌（`--atelier-max-w: 960px`，`atelier-zen` 为 `880px`）、圆角体系与零横向抖动规则。

| 主题 | 定位 | 顶部悬浮胶囊栏（`.cd-navbar`） | 卡片表面与边框 | 阴影与景深 |
| --- | --- | --- | --- | --- |
| **`atelier-zen`** | 安静纸感 · 编辑阅读 | 贴边轻底栏，克制留白 | 纯净无重边框，`border-radius: 20px` | 极柔和纸面投影 |
| **`atelier-glass`** | 毛玻璃流光（默认） | **悬浮胶囊**：`margin: 12px 20px 0; border-radius: 20px`，磨砂透光 `blur(26px) saturate(180%)` + 四周高光细边 | 半透明 `--card`（66–74% 混合）+ `blur(22px) saturate(165%)` + 1px 亮面描边 | 顶部/左侧内高光 + 带 `--primary` 染色外阴影；背景含 `--at-orb-1/2/3` 流光球 |
| **`atelier-3d`** | 3D 软浮雕 | **悬浮胶囊**：`margin: 12px 20px 0; border-radius: 22px`，微渐变表面 + `1.5px` 亮边 + `4px` 底部浮雕厚边 | `linear-gradient(165deg, var(--card), ...)` + `border-radius: 22px` + `1.5px` 描边 | 双层外投影 + `inset` 顶部高光 + `inset` 底部凹影 + `0 4px 0 -1px` 立体厚边；按钮支持物理按压反馈 |
| **`atelier-spatial`** | 空间景深（VisionOS 感） | **悬浮胶囊**：`margin: 12px 20px 0; border-radius: 22px`，`blur(32px) saturate(185%)` + 亮面描边 | `color-mix(in srgb, var(--card) 78%, transparent)` + `border-radius: 24px` + 悬停轻微浮起 `translateY(-2px)` | 大半径景深投影；背景为点阵网格 + `--at-orb-1/2` 氛围光；激活 Tab 为实色 `--primary` 发光胶囊 |

### 悬浮顶部栏（`.cd-navbar`）一致性要求
- **`atelier-glass`、`atelier-3d`、`atelier-spatial` 三套主题统一使用悬浮胶囊顶部栏**（`margin: 12px 20px 0`），并必须同时提供浅色与深色模式规则。
- 顶部栏圆角与对应主题卡片保持一致（`glass`: `20px`；`3d` / `spatial`: `22px`）。
- 顶部栏须使用完整四边 `border`（而不是仅 `border-bottom`），并保持 `z-index: 20`，确保在滚动内容之上投影不被 `.cd-workspace-body` 裁剪。

### 深色模式高对比度规则
- 浅深色模式下，所有文字、按钮、标签与毛玻璃叠加层对比度必须 **≥ 4.5:1**。
- 深色模式下使用 `--accent` 底色的文字，统一配 `color: var(--accent-foreground)`，禁止直接用偏暗的 `--primary` 当作暗底文字。
- `atelier-spatial` 的激活 Tab 文本保持 `color: var(--primary-foreground) !important`。

---

## 3. 六套共享配色板

所有配色板同时定义浅色、深色以及 `--at-orb-1/2/3` 环境光色（位于 `preview/redesigns.css` 第 1 节）：

- **默认（暖亚麻 / Warm Terracotta）**：低饱和暖纸底 + 赤陶主色 `#b5462a`
- **`matcha`（青瓷抹茶）**：温润青灰底 + 鼠尾草绿主色
- **`twilight`（暮光靛蓝）**：冷调雾蓝底 + 靛蓝主色
- **`aurora`（极光紫青 · 默认预览配色）**：通透冷白底 + 紫青极光主色
- **`rose`（烟粉陶釉）**：柔和暖灰底 + 烟粉玫瑰主色
- **`ink`（玄墨黑金）**：高定黑白灰底 + 暗金氛围光

> 新增组件或浮层（如 `.cd-dock-pill`、`.cd-float-switcher`、`.cd-select-popover`）时，必须同步在 `atelier-glass`、`atelier-3d`、`atelier-spatial` 三套材质下补齐浅/深色样式，禁止出现「默认皮肤有质感、切主题变裸白框」的断层。

---

## 4. 布局与容器规范

### 4.1 `.cd-card` 溢出策略（避免裁剪弹窗与列表）
- `atelier-glass` / `atelier-3d` / `atelier-spatial` 中普通 `.cd-card` 默认 `overflow: visible`，确保内部的 `CustomSelect` 下拉菜单与 ECharts Tooltip 不被裁剪。
- **需要内部圆角裁剪或内部滚动的卡片**，必须显式加入三套主题的 `overflow: hidden` 白名单：
  - `.cd-collapsible-card`
  - `.cd-history-card`
  - `.cd-guide-card`
  - `.cd-ammo-card`
  - `.cd-l2-deck-card`

### 4.2 桌面双栏独立滚动（防左侧栏联动位移）
- 类似「左卡池 + 右工作区」的双栏页（如 `EnglishL2Tab` 的 `.cd-l2-shell`），在桌面宽屏（`>= 1141px`）**禁止用外层单滚动 + `position: sticky` 凑合**，否则右侧展开/折叠时容易拖动左侧栏。
- 统一采用 **CSS `:has()` 锁高独立双栏**：
  - 外层 `.cd-workspace-scroll:has(.cd-l2-shell)` 锁定视口高度（`overflow: hidden; display: flex; flex-direction: column`）。
  - `.cd-l2-shell` 使用 `grid-template-rows: minmax(0, 1fr); align-items: stretch;`。
  - 左侧列 `position: static; height: 100%; min-height: 0;`，卡片内部 `.cd-l2-deck-list` 独立 `overflow-y: auto`。
  - 右侧列 `align-self: stretch; height: auto; min-height: 0; overflow-y: auto; overflow-anchor: none; scrollbar-gutter: stable;`，所有直接子卡片加 `flex-shrink: 0`，并通过负外边距 + 等量内边距预留阴影呼吸空间（防止 `overflow-y: auto` 裁掉大阴影）。
  - `<= 1140px` 自动退回单列堆叠滚动。

### 4.3 何时使用折叠 vs 静态卡片
- **应保持静态 `<Card>` 展示**：高频总览、数据看板核心图表（如 `AnalyticsTab` 中 `.cd-charts-grid` 的 4 张 ECharts 图表），避免无意义的点击负担。
- **应使用 `CollapsibleSectionCard` / `SmoothCollapse`**：长历史记录、可按需查看的句式库/参考答案/软规则/解析抽屉等次级或长内容区域。

---

## 5. 硬性红线（禁止事项）

1. **禁止**删除或重命名现有 `.cd-*` 类名、`data-redesign`、`data-palette`、`data-theme-option` 属性钩子。
2. **禁止**给卡片、题号或胶囊添加廉价的左边缘红/绿粗竖条（改用柔和浅底色、细边框与语义徽章）。
3. **禁止**使用原生 `<select>`、`<details>`、`window.alert`、`window.confirm`、`window.prompt`（统一使用 `CustomSelect`、`SmoothCollapse` / `CollapsibleSectionCard`）。
4. **禁止**在无必要时堆叠解释性副标题或冗余说明文案（文案克制原则）。
5. **禁止**让 7 个顶部 Tab 切换出现横向抖动（保留 `scrollbar-gutter: stable` 与一致的居中容器宽度）。
6. **禁止**修改 `preview/mock-obsidian.ts` 已有导出签名；`src/ui/WorkspaceApp.tsx` 行数保持 `<= 1000`。

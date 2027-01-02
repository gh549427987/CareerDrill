# CareerDrill 动态交互与动效工程规范（INTERACTION_MOTION_SPEC）

> 配套视觉规范见：[`docs/DESIGN_SYSTEM.md`](./DESIGN_SYSTEM.md)。
> 核心目标：**所有核心交互必须拥有真实可见、可打断、无闪烁的平滑过渡，且不会被全局 `prefers-reduced-motion` 规则意外压成瞬间跳变。**

---

## 1. 为什么只写 CSS `transition` 经常「完全没动画」？

本仓库中共有 **6 处 `@media (prefers-reduced-motion: reduce)` 规则**（位于 `styles.css`、`preview/preview.css`、`preview/redesigns.css`），会把 CSS `transition-duration` 与 `animation-duration` 强制压到 `0.01ms !important` 或 `transition: none !important`。

因此采用 **「双层动效架构」**：
- **核心结构交互 → Web Animations API（WAAPI，`element.animate(...)`）优先**：
  - 适用：Tab 滑动高亮块、展开/折叠容器高度与透明度、折叠箭头旋转。
  - 优势：可精确测量布局尺寸、支持快速连续点击从**当前中途帧无缝反向接续**，且不受 CSS `transition-duration: 0.01ms !important` 覆盖影响。
- **轻量微交互 → CSS `transition`**：
  - 适用：`hover` / `active` / `focus` 缩放、颜色变化、按钮按压反馈、胶囊阴影变化。

---

## 2. 动效曲线与时长令牌

全局令牌定义在 `styles.css`（`:root`）：

| 令牌 / 常量 | 数值 | 适用场景 |
| --- | --- | --- |
| `--jhua-ease-out` | `cubic-bezier(0.22, 1, 0.36, 1)` | 绝大多数位移动画、Tab 滑块、展开/收起、箭头旋转、页面进场 |
| `--jhua-ease-pop` | `cubic-bezier(0.16, 1, 0.3, 1)` | 弹窗、下拉浮层、`AiCoachOrb` 弹出 |
| `--jhua-dur-fast` | `150ms` | 悬停底色、按压微缩 `scale(0.97)` |
| `--jhua-dur-base` | `200ms` | 边框、阴影、颜色过渡 |
| `--jhua-dur-panel` | `280ms–340ms` | Tab 滑块 `340ms`、展开 `340ms`、收起 `300ms`、面板显隐 |

---

## 3. 五大核心交互组件实现契约

### 3.1 `TabsBar` 滑动高亮指示器（`src/ui/primitives.tsx`）
1. **常驻 DOM**：始终渲染 `<span ref={indicatorRef} className="cd-tabs-indicator" aria-hidden="true" />`，避免首次挂载/切换时重造节点。
2. **层级隔离**：`.cd-tabs-list` 设置 `position: relative; isolation: isolate;`；指示器 `z-index: 0`，触发按钮 `z-index: 1`。
3. **按钮透明化**：当 `[data-has-indicator="true"]` 时，激活按钮 `.cd-tabs-trigger.is-active` 必须设置 `background: transparent !important; box-shadow: none !important;`，防止按钮底色遮挡或闪过滑动胶囊。
4. **精准测量与可打断滑动**：
   - 使用 `getBoundingClientRect()` 相对 `listEl.clientLeft / clientTop` 计算 `{ x, y, w, h }`。
   - 切换 `activeId` 时，先读取当前指示器中途位置 `fromRect`，再取消旧 `Animation`，写入目标静止样式，最后调用 `indEl.animate(...)`（`duration: 340`, `easing: "cubic-bezier(0.22, 1, 0.36, 1)"`, `fill: "none"`）。
   - CSS 中**移除** `.cd-tabs-indicator` 对 `transform/width/height` 的 CSS `transition`，避免与 WAAPI 冲突。
5. **窗口缩放同步**：`ResizeObserver` 与 `window.resize` 仅在无活跃动画时直接同步静止位置。

### 3.2 `SmoothCollapse` 平滑展开/折叠（`src/ui/SmoothCollapse.tsx`）
1. **严禁**回退到原生 `<details>`，也**不要**仅依赖 CSS `grid-template-rows: 0fr -> 1fr`。
2. **全量 WAAPI 驱动**：
   - 展开（`340ms`）：`height: fromHeight -> targetHeight`、`opacity: fromOpacity -> 1`；内层 `.cd-smooth-collapse-inner` 同步 `translateY(-8px) -> translateY(0px)`。
   - 收起（`300ms`）：反向动画回 `0px` / `0` / `translateY(-8px)`。
3. **状态管理防闪坑**：
   - 静止态样式（`display`, `height`, `opacity`, `visibility`, `pointerEvents`, `overflow`）由 `useLayoutEffect` 命令式维护，**不要**放进 JSX 动态 `style` prop，避免父组件无关重渲染把动画中途重置。
   - 展开完成后必须恢复 `height: "auto"; overflow: ""`，确保内部嵌套折叠项或下拉弹窗不会卡死或被裁剪。
   - `unmountWhenClosed={true}` 时，用 `shouldRender = !unmountWhenClosed || open || rendered` 保证展开首帧就能测量真实高度，收起则等待 `outerAnim.onfinish` 后再卸载。
   - CSS `.cd-smooth-collapse` 及其内层设置 `transition: none`，避免双重过渡。

### 3.3 `CollapsibleSectionCard` 箭头同步（`src/ui/primitives.tsx`）
1. 箭头 `<span className="cd-collapse-chevron">` 使用独立 WAAPI 旋转（`0deg ↔ 90deg`，`300ms`，`cubic-bezier(0.22, 1, 0.36, 1)`）。
2. **关键避坑**：React 会在 `useLayoutEffect` 之前更新 `data-open` 属性！若直接读取 `getComputedStyle(el).transform`，无过渡时读到的已经是**新值**导致动画失效。必须只在 `wasAnimating === true`（打断进行中动画）时采样 `getComputedStyle(el).transform`，从静止起步时使用已知旧角度（`isOpen ? "rotate(0deg)" : "rotate(90deg)"`）。
3. 命令式设置 `el.style.transition = "none"` 与目标 `el.style.transform`。

### 3.4 浮层与下拉组件（`CustomSelect` / `AiCoachOrb`）
- 禁止使用「`if (!open) return null`」直接瞬隐销毁 DOM。
- 统一采用 **两阶段挂载**：`mounted` 控制是否渲染，`visible` 通过 `requestAnimationFrame` 在下一帧切到 `data-open="true"` 触发进场动画；关闭时先切 `data-open="false"`，动画结束后再延迟卸载。

### 3.5 标签舞台进场与滚动稳定性
- `.cd-tab-stage` 使用 `animation: cd-stage-in 300ms var(--jhua-ease-out) backwards;`。
  - **禁止**使用 `fill-mode: both` 或常驻 `will-change: opacity, transform`，避免动画结束后仍残留 `transform` 合成层，导致内部 `position: sticky` 子元素抖动。
- 包含可展开/折叠卡片的滚动容器（`.cd-workspace-scroll`、`.cd-l2-studio-col`）统一设置 `overflow-anchor: none;`，防止浏览器滚动锚定在动画期间自动拉扯 `scrollTop`。

---

## 4. 新交互开发自检清单（合并前必过）

- [ ] 切换 Tab 时高亮块**连续滑动**，连点 3 次无闪烁、无残影、不遮挡文字。
- [ ] 展开/折叠时高度、透明度、内层位移、箭头旋转四者同步平滑；快速双击能从当前中途反向收回。
- [ ] 在展开后的区域内操作嵌套折叠或 `CustomSelect`，无高度截断或浮层裁剪。
- [ ] 双栏页展开/折叠右侧长面板时，左侧栏 **0px 位移**。
- [ ] 浅色模式 + 深色模式 × `atelier-glass` / `atelier-3d` / `atelier-spatial` 均无样式断层与对比度问题。
- [ ] 即使浏览器/系统开启了「减少动态效果」，核心 `TabsBar` 与 `SmoothCollapse` 仍能按设计规范平滑运行（或按明确产品策略统一调控）。

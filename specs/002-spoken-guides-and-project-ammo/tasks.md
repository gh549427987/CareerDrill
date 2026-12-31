# Tasks 002: 口语详答直连与项目弹药库任务清单

- **对应 Spec**：[spec.md](./spec.md)
- **对应 Plan**：[plan.md](./plan.md)
- **执行分支**：`feat/v4-studio`（**严禁写 Obsidian Vault，严禁合并 `main`**）

## Phase 1 · 配置与只读基础设施
- [ ] **T-01**（`plugin-developer`）更新 `src/types.ts`：`CareerDrillSettings` 与 `DEFAULT_SETTINGS` 新增 `spokenGuideFolder`、`projectReviewFolders`（默认指向真实 `职业OS` 只读路径）。
- [ ] **T-02**（`plugin-developer`）更新 `preview/mock-obsidian.ts`：为 `FileSystemAdapter` 补齐 `async list(dir)`，返回直系 `{ files, folders }`（路径归一化；目录不存在时抛错供 loader 容错）。

## Phase 2 · 纯解析与排序引擎
- [ ] **T-03**（`plugin-developer`）实现 `src/spokenGuideParser.ts`：
  - `parseSpokenGuideModule`（兼容 `01` 速览防踩雷表、`05` 速查索引、`07` 题库总览 + 5 行 L2 缓冲句、`02` 非逐题骨架表、`04` 无表、`### Q-xxx` 四段式 + `L2 英文口语版` + `高频词汇`）
  - `parseDiagnosticManual`（解析表二状态/均分/耗时/失分主因 + 表四原话问题 `<br>`/P7 急救改写 + 硬伤 `critical` 标注 + 顶层快照摘要）
  - `mergeSpokenGuideBundle` 与只读异步 `loadSpokenGuideBundle(app, folder)`（100% 容错，记录 `warnings`）
- [ ] **T-04**（`plugin-developer`）实现 `src/projectAmmoParser.ts`：
  - 健壮 YAML frontmatter 解析（剥离 `tier: A  # ...` 行尾注释）
  - 过滤 `00-项目沉淀总账.md` / `总账与回答指南合入建议.md` / `tier: B`
  - 提取 `tierCategory`（S 级商业/已实证 vs A 级个人预研/实验）、`highlights`、`honestBoundaries`、`englishHook`、`hasUnverified` + `unverifiedFlags`
  - `rankProjectAmmoForQuestion(question, guide, cards, limit)`（确定性打分、S 级同分优先、零命中返回空数组、零单题硬编码）
  - 只读异步 `loadProjectAmmoBundle(app, folders)`
- [ ] **T-05**（`plugin-developer`）接入 `src/main.ts`、`src/state.ts` 与 `src/settings.ts`：
  - 插件加载与重载时只读加载两个 bundle 并暴露 getter（失败不阻断启动）
  - 设置页新增「口语详答与项目弹药库（只读）」配置组、重置默认与「重新加载只读资料」按钮（附 Notice 统计）

## Phase 3 · 预览夹具升级（对齐真实 Schema）
- [ ] **T-06**（`plugin-developer`）升级 `preview/fixture-vault.ts`：
  - 对齐真实 `00-高频面试刷题总表.md` 题号与题干（覆盖 `Q-001`～`Q-012`、`Q-046`、`Q-053`、`Q-054`、`Q-055`、`Q-061`、`Q-070`、`Q-072`、`Q-073`、`Q-086`、`Q-087`、`Q-090`），保留 ≥20 条历史作答与三色覆盖
  - 注入真实格式的只读夹具：`00-诊断手册`、`01-详解`、`05-详解`、`07-详解`、`00-项目沉淀总账.md`（索引排除验证）、`Creed`（S 级）、`moss`（S 级）、`RayNeo`（A 级 + `待核实`）、`智能体平台`（A 级）
  - 所有数字严格使用已核实事实，未核实项保留 `待核实`

## Phase 4 · 组件拆分与 UI 集成
- [ ] **T-07**（`plugin-developer`）新增 `src/ui/SmoothCollapse.tsx`（CSS Grid `0fr -> 1fr`、`280ms`、`cubic-bezier(0.22, 1, 0.36, 1)`、`aria-expanded` 支持、`prefers-reduced-motion`）与 `src/ui/shared.tsx` 安全行内 Markdown 渲染 helper（零 `dangerouslySetInnerHTML`）。
- [ ] **T-08**（`plugin-developer`）新增 `src/ui/SpokenGuidePanel.tsx`：
  - `RedRescueBanner`（`Q-001`–`Q-012` 红题警示 + 概念硬伤高危 + `rubric-overrides` 真面试仍可能扣分提醒）
  - `BlindHintCollapse`（盲答前默认折叠、仅展示口诀/防线/建议时长/L2 缓冲句，严禁剧透）
  - `PostAnswerGuidePanel`（题后自动展开四段式详答 + 原话雷区 vs P7 急救改写 + L2 英文/高频词汇 + 复制 + 手动急救展开入口 + 缺失优雅空态）
- [ ] **T-09**（`plugin-developer`）新增 `src/ui/ProjectAmmoPanel.tsx`（关联 Top 3 + 全部筛选 pill + 显式 S/A 隔离 + `待核实` 琥珀徽标与明细 + 英文口述钩子）。
- [ ] **T-10**（`plugin-developer`）最小化修改 `src/ui/WorkspaceApp.tsx` 与 `styles.css`：
  - Studio 挂载上述组件
  - Bank 增加 `详答`/`急救` 微标与 `有急救`/`有 L2` 筛选 pill（`1024×768` 不增加宽列造成横向滚动）
  - 确保零裸露 `<select>`、`alert()`、`confirm()`、`prompt()`，数值统一 `tabular-nums`，操作按钮全走 `lucide-react` SVG，Light/Dark 变量全兼容。

## Phase 5 · 测试与验收门禁
- [ ] **T-11**（`plugin-developer`）编写并接入 `npm test` 的纯单元测试，覆盖 [spec.md](./spec.md) §3.3 `DDT-01`～`DDT-12`（含坏格式、缺失目录、YAML 注释、XSS 字符串、零相关性排序）。
- [ ] **T-12**（`plugin-developer`）扩展 `tests/e2e/preview.e2e.mjs`，覆盖 `GJ-01`～`GJ-04`、`DDT-13`（FixtureVault 只读不变性）、`1440×900` 与 `1024×768` Light/Dark 无水平溢出、`0 console.error` / `0 pageerror`、零外网请求。
- [ ] **T-13**（`plugin-developer`）跑通 Gate 1：`npm run typecheck`、`npm run build`、`npm run build:preview`、`npm test`、`npm run test:e2e`。
- [ ] **T-14**（`adversarial-qa`）执行 Gate 2 六维对抗质检（含真实盲答防剧透验证、S/A 与 `待核实` 边界、畸形输入压力测试、无硬编码路径/答案审计）。
- [ ] **T-15**（`candidate-coach`）真实候选人视角走查 Stage 1 预览体验（确认 `Q-001`、`Q-007`、`Q-053`、`Q-070`、`Q-087` 真正能帮我把红题答顺且不吹牛）。

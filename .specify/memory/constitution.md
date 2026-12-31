# CareerDrill Constitution（项目原则）

> 不可违背的架构、视觉、工程、安全与交付原则。所有 Spec、Plan、实现与验证必须遵守本文件。

**Version**: 1.0.0 | **Ratified**: 2027-01-01 | **Last Amended**: 2027-01-01

## Core Principles

### I. Spec 驱动与防污染治理
- 探索期讨论稿、通宵循环状态与质检报告置于 `docs/exploration/`，不占用正式编号。
- 收敛定型需求落入根 `specs/<NNN>-<slug>/`（含 `spec.md`、`plan.md`、`tasks.md`），`spec.md` 必含 `## 验收与测试契约（For TP / QA）`。
- `specs/CURRENT.md` 为唯一现行需求活索引；**严禁原地改写已封版历史 Spec**。

### II. 个人统一 UI 与交互基线（`jhua-ui-ux`）
- 遵循 [DESIGN.md](../../DESIGN.md) 并叠加 `jhua-ui-ux` Stage 2 强约束：封装组件体系，**禁用**裸 `<select>`、`alert()`、`confirm()`、`prompt()`。
- 统一 `cubic-bezier(0.22, 1, 0.36, 1)`，折叠统一 `SmoothCollapse`（`grid-template-rows: 0fr <-> 1fr`），尊重 `prefers-reduced-motion`。
- 数字统一 `font-mono tabular-nums`；状态色仅表达语义且必附文字标签；支持 Light/Dark 与 Porcelain/Sage/Azure 三主题并实时同步 ECharts。

### III. 工程门禁与分支纪律
- 提交或热部署前必过 Gate 1 与 Gate 2；严禁注释失败用例或改松断言。
- 特性开发在 `feat/v4-studio` 完成，`main` 锁定 `v3.0.0` 标签，**严禁擅自合并到 `main`**。

### IV. Obsidian 知识库只读与三隔离
- `职业OS/` 目录（`00-高频面试刷题总表.md`、`_drill_data/*`、`03-项目复盘/*`、`_staging_20261224/*`）在开发、测试、预览、CLI 冒烟中 **100% 只读**。
- 浏览器预览沙盒使用内存 `FixtureVault` 与独立端口；仅在通过质检后经 `npm run deploy` 同步构建产物到 `.obsidian/plugins/career-drill/`。

### V. 安全解析、凭证卫生与禁止静默降级
- 所有外部 CLI 通过 `child_process.spawn` 参数数组调用，禁止 shell 拼接；禁止 `dangerouslySetInnerHTML`。
- `agy-cli`（用户已显式指定为产品评分引擎）失败、超时或额度耗尽时**严禁静默降级**，必须清晰报错并提供手动切换入口。
- 所有只读 Markdown/JSON 解析器必须优雅容错（缺文件、畸形表格、损坏 JSON、超长与 XSS 载荷）。

### VI. 反过拟合与真实候选人价值
- 禁止为单一题号写硬编码答案逻辑；差异通过数据/配置驱动。
- 严禁编造项目数据，所有个人项目弹药只来源于 `职业OS` 可核实记录。

## 变更日志
| 版本 | 日期 | 变更摘要 |
| --- | --- | --- |
| 1.0.0 | 2027-01-01 | 基于 `jhua-dev-kit` 初始化 CareerDrill v4.0 原则 |

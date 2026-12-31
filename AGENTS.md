# 开发 Agent 接手入口（CareerDrill）

> 极薄入口，不重复正文。**用户最新明确指令优先。**

## 必读顺序
1. [项目原则](.specify/memory/constitution.md)（不可违背红线与 SemVer 治理）
2. [现行需求索引](specs/CURRENT.md)（当前生效 Spec 与条款指针，供开发与 `adversarial-qa` 读取）
3. [开发操作规则](docs/开发规则.md)（Git/门禁、Obsidian 三隔离、测试矩阵与交付）
4. [设计系统契约](DESIGN.md)（前端开发前同步激活全局 `jhua-ui-ux` 技能）

## 核心边界摘要
- **防污染分流**：探索草稿与运行台账放 `docs/exploration/`；收敛契约放根 `specs/<NNN>-<slug>/`（含 `## 验收与测试契约（For TP / QA）`）；**严禁原地改写已封版历史 Spec**。
- **工程门禁与分支**：提交前必过 Gate 1（`npm run typecheck`, `npm run build`, `npm run build:preview`, `npm test`, `npm run test:e2e`）；全部开发在 `feat/v4-studio` 进行，**`main` 锁定 `v3.0.0` 标签，严禁擅自合并**。
- **环境隔离与只读铁律**：Obsidian 知识库 `职业OS/`（含 `00-高频面试刷题总表.md`、`_drill_data/*`、`03-项目复盘/*`、`_staging_20261224/*`）**100% 只读**；预览与 E2E 一律使用独立沙盒 `preview/`。
- **Agent CLI 策略**：用户已显式启用 `agy-cli`（`C:\Users\Administrator\AppData\Local\agy\bin\agy.exe`）用于评分引擎；仅通过 `spawn` 参数数组调用，**严禁静默降级**，不可用时必须明确报错并给出切换入口。

## 当前项目阶段与运行拓扑
- 技术栈：TypeScript 5.7 + React 18 + ECharts 5 + Lucide + esbuild + Obsidian Plugin API + Playwright Core（本机 Chrome）
- 主开发分支：`main`（锁定 `v3.0.0`） / 当前特性分支：`feat/v4-studio`
- 预览端口：`127.0.0.1:4179`（`npm run preview`）；E2E 使用临时空闲端口 `127.0.0.1:0`
- 热部署与回滚：`npm run deploy`（仅在 Gate 1 + Gate 2 通过后）/ `npm run rollback:v3`
- 验收闭环：Gate 1（开发自检）→ Gate 2（`adversarial-qa` 6 维对抗质检）→ `candidate-coach` 候选人走查

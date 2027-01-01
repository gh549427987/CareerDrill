# 现行需求活索引（`specs/CURRENT.md`）

> 本文件是 CareerDrill v4.0 **当前生效**需求的唯一总入口，专供 `plugin-developer`、`candidate-coach` 与 `adversarial-qa` 读取。

## 一、现行生效模块与 Spec 映射

| 阶段 | 模块 / 域 | 当前生效 Spec | 状态 | 备注 |
| --- | --- | --- | --- | --- |
| Stage 0 | 独立浏览器预览沙盒 & E2E 基准 | [001-preview-sandbox-and-harness/spec.md](./001-preview-sandbox-and-harness/spec.md) | `Done` | Gate 1 + Gate 2 PASS (`14+15` 单测 + 24 矩阵 E2E) |
| Stage 1 | 百题口语详答 & 个人项目弹药联动 | [002-spoken-guides-and-project-ammo/spec.md](./002-spoken-guides-and-project-ammo/spec.md) | `Done` | Gate 1 + Gate 2 PASS (`43+16` 单测 + E2E) · 已热部署 |
| Stage 2 | 限时开口脚手架 / 多轮压力追问 / 前后 Diff | [003-oral-scaffold-pressure-followup-diff/spec.md](./003-oral-scaffold-pressure-followup-diff/spec.md) | `Done` | Gate 1 + Gate 2 PASS (`61+11` 单测 + E2E + `agy.exe` 冒烟) · 已热部署 |
| Stage 3 | 外企 L2 英语口语特训模式 | [004-foreign-l2-english-coach/spec.md](./004-foreign-l2-english-coach/spec.md) | `Done` | Gate 1 + Gate 2 PASS (`80+14` 单测 + E2E + `agy.exe` 冒烟) · 已热部署 |
| Stage 4 | `jhua-ui-ux` 三主题 / 悬浮球 / 快捷键升级 | [005-jhua-ui-ux-signature-upgrade/spec.md](./005-jhua-ui-ux-signature-upgrade/spec.md) | `Done` | Gate 1 + Gate 2 PASS (`138+9` 单测 + 12 矩阵 0 缺陷) · 已热部署 |
| Stage 5 | 双视图对齐 / 左右 Diff 高亮 / 500 条性能基准 | [006-candidate-deep-calibration-and-polish/spec.md](./006-candidate-deep-calibration-and-polish/spec.md) | `Done` | Gate 1 + Gate 2 PASS (`147+9` 单测 + 17ms 压测) · 已热部署 |
| Stage 6 | 今日 15 分钟冲刺包 & 模拟面试错题回流 | [007-daily-sprint-and-mock-remediation/spec.md](./007-daily-sprint-and-mock-remediation/spec.md) | `Done` | Gate 1 + Gate 2 PASS (`167+12` 单测 + `agy.exe` 冒烟 + 8.9/10) · 已热部署 |
| Stage 7 | 投前 48h · 目标 JD 定向突击包 & A11y 收口 | [008-jd-targeted-prep-and-a11y-closure/spec.md](./008-jd-targeted-prep-and-a11y-closure/spec.md) | `Done` | Gate 1 + Gate 2 PASS (`202+12` 单测 + 真实 100 题库精准验证) · 已热部署 |
| Stage 8 | 真实百题全库契约压测 & `v4.0.0` RC 封版 | [009-real-vault-contract-and-v4-release-candidate/spec.md](./009-real-vault-contract-and-v4-release-candidate/spec.md) | `Done` | Gate 1 + Gate 2 PASS (`224/224` + 30 份真库 `byteDrift=0` + `v4.0.0` 已热部署) |
| Stage 9 (Wave 1) | 口语口癖/实测语速 / 练习连击 / 草稿保险箱 | [010-spoken-fluency-filler-and-streak/spec.md](./010-spoken-fluency-filler-and-streak/spec.md) | `Done` | Gate 1 + Gate 2 PASS (`253/253` + E2E) · `v4.1.0` 已热部署 |
| Stage 10 (Wave 2) | 用例 8 维雷达 & 手撕代码 Think-Aloud | [011-case-matrix-and-code-tear-mode/spec.md](./011-case-matrix-and-code-tear-mode/spec.md) | `Done` | Gate 1 + Gate 2 PASS (`286/286` + WCAG 2.1.2 `Esc`) · `v4.2.0` 已热部署 |
| Stage 11 (Wave 3) | `WorkspaceApp` 模块拆分 & 弹窗焦点陷阱 | [012-workspace-modular-refactor-and-focus-trap/spec.md](./012-workspace-modular-refactor-and-focus-trap/spec.md) | `Done` | Gate 1 + Gate 2 PASS (`316/316` + 888行瘦身 + A/B 100% L2短句) · `v4.2.5` 已热部署 |
| Stage 12 (Wave 4) | 12 题真实 `agy.exe` 多维评分校准基准 | [013-live-agy-12case-rubric-benchmark/spec.md](./013-live-agy-12case-rubric-benchmark/spec.md) | `Done` | `12/12` PASS · A/B 复测 `ideal_answer_en` `1/12 → 12/12` (`longSentWarn 11→0`) |
| Stage 13 (Wave 5) | 考前 10min 黄金一页纸 & Chaos Monkey E2E | [014-pre-interview-onepager-and-chaos-e2e/spec.md](./014-pre-interview-onepager-and-chaos-e2e/spec.md) | `Done` | Gate 1 + Gate 2 PASS (`Chaos` 双种子 0 报错/0 漂移) · `v4.4.0`→`v4.5.0` |
| Stage 14 (Wave 6) | 3 轮对抗追问链深度基准 & 全景 `README.md` | [015-followup-chain-eval-and-readme-v4.5/spec.md](./015-followup-chain-eval-and-readme-v4.5/spec.md) | `Done` | `12/12` 续接 PASS（非重复 `0.06–0.49`、真实误扣 `0/12`）· `v4.5.0` 已热部署 |
| Stage 15 (Wave 7) | 否定豁免防逃逸审计 / 模考就绪度看板 / 一页纸直达精练台 | [016-mock-readiness-analytics-and-cheatsheet-jump/spec.md](./016-mock-readiness-analytics-and-cheatsheet-jump/spec.md) | `Done` | `v4.6.0` 已热部署 · Gate 1 + Gate 2 (`MAJ-01`/`MIN-01`/`MIN-02` 已闭环) PASS (`366/366`) |

## 二、已替代 / 已废弃条款台账

| 旧 Spec 与条款 | 处置 | 现行替代条款 | 生效日期 |
| --- | --- | --- | --- |
| （暂无） | — | — | — |

## 三、给 `adversarial-qa` 的读取约定
1. 先读本文件定位本次审计目标对应的最新 `spec.md`。
2. 忽略 `docs/exploration/` 中历史草稿。
3. 重点核验目标 `spec.md` 中 `## 验收与测试契约（For TP / QA）` 全部条目。

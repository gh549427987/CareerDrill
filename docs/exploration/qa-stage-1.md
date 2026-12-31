# Gate 2 对抗质检报告 · Stage 1 (`002-spoken-guides-and-project-ammo`)

- **审计角色**：`adversarial-qa`（只读审计；仅写入 `tests/` 与本报告）
- **审计分支**：`feat/v4-studio`（未合并 `main`）
- **依据契约**：[specs/002-spoken-guides-and-project-ammo/spec.md](../../specs/002-spoken-guides-and-project-ammo/spec.md)
- **审计时间**：`2027-01-01`

---

## 一、6 维审计总览

| 维度 | 检查项 | 结果 | 摘要 |
| --- | --- | --- | --- |
| 1 | Build & Test Gate | **PASS** | `typecheck` / `build` / `build:preview` / `npm test` (`40/40`, 0 skip) / `npm run test:e2e` 全绿；`preview.e2e.mjs` 仅将夹具题库总数断言 `TOP 20` 合法更新为 `TOP 24` |
| 2 | Adversarial DDT Unit/Contract Tests | **FAIL (1 MAJOR, 3 MINOR)** | 新增 [tests/stage1-adversarial.test.mjs](../../tests/stage1-adversarial.test.mjs)（`13 pass / 3 fail`）；真实只读 `职业OS` 百题详答 **`100/100`、0 空 `coreConclusion`、0 warnings**，但发现 **11 张真实商业项目卡被误标为「个人预研/非商业交付」且 10 张旧模板卡正文解析为空** |
| 3 | Playwright Headless Chrome Verification | **PASS (1 MINOR)** | [tests/e2e/stage1-qa-audit.mjs](../../tests/e2e/stage1-qa-audit.mjs) 验证：`Q-001`/`Q-007` 红题急救横幅正常、`Q-003`/`Q-087`/`Q-053` 无误报、盲答防剧透通过、`SmoothCollapse` 含 `grid-template-rows` 与 `0.28s` 过渡、`1440×900` 与 `1024×768` × Light/Dark **0 水平溢出**（含 Bank 表格 `974 === 974`）、`0 pageerror`、`0` 外部请求；仅 `/favicon.ico` 触发 1 条 404 `console.error` |
| 4 | `jhua-ui-ux` Compliance Scan | **PASS (1 MINOR)** | 静态+DOM 全扫描：**0** `<select>`、**0** `alert(`/`confirm(`/`prompt(`、**0** `dangerouslySetInnerHTML`/`innerHTML`、**0** Stage 1 硬编码色值、**0** 操作按钮 Emoji 图标、**0** 无标签图标按钮、`tabular-nums` 全数生效；2 个折叠触发按钮缺 `aria-controls` |
| 5 | Real `agy.exe` Smoke Check | **SKIPPED (N/A)** | 按协调者要求跳过：Stage 0 已于 10 分钟前实测 `agy.exe v1.6.6` 通过，且 Stage 1 未修改 `src/engine.ts` |
| 6 | Obsidian Vault Read-Only Integrity | **PASS** | `progress.json` 与 `00-高频面试刷题总表.md` 字节数及 `LastWriteTimeUtc` 与基线**零漂移** |

---

## 二、缺陷清单（按严重度排序）

### `MAJOR-1` · 真实 `03-项目复盘/` 11 张商业项目卡被误标为「个人预研 / 实验项目（非商业交付）」，且 10 张旧模板卡关键字段为空
- **位置**：
  - [src/projectAmmoParser.ts:432-471](../../src/projectAmmoParser.ts#L432-L471)
  - [src/ui/ProjectAmmoPanel.tsx:85-89](../../src/ui/ProjectAmmoPanel.tsx#L85-L89)
- **严重度**：`MAJOR`
- **复现步骤**：
  1. 运行 `node --test tests/stage1-adversarial.test.mjs`，查看 `Stage 1 Real READ-ONLY 职业OS Vault Sanity Check` 输出。
  2. 检查以下真实 `职业OS/03-项目复盘/` 文件的解析结果：
     - `项目复盘-勇拳冲锋性能与线下赛保障.md`：`tier: A`、`status: 已实证基线`、正文 `🟢 ...均来自第一手测试与沉淀报告`（真实商业/赛事项目）。
     - 10 张 `2026-12-06` 旧模板卡：`驼崽派对全流程QA`、`自动化测试框架与Jenkins`、`测试工程化与CI-CD`、`Creed移植PICO一体机`、`VR游戏发行与合规QA`、`影核平台质量保障`、`影核大数据平台`、`运营数据中台`、`Charge环境切换工具`、`unittest批量执行器`（均无 frontmatter `tier:`/`tracks:`，使用 `| 简历一句话 | ... |` 表格存储定位）。
- **实际结果**：
  - `projectAmmoParser.ts:432` 将所有 `rawTier !== "S"`（含 `tier: A` 与**缺失 `tier`**）统一映射为 `tierCategory = "personal-experiment"`、`tierBadgeLabel = "A 级 · 个人预研/实验"`。
  - `ProjectAmmoPanel.tsx:85-89` 对所有 `!isS` 卡片**无条件**渲染免责提示：`"个人预研 / 实验项目（非商业交付项目，防混淆）"`。
  - 真实只读库中 **16 张卡里仅有 3 张 S 级、13 张被归为 A 级**，其中 **11 张真实工作/商业交付项目**被错误打上「非商业交付项目」警示；且 10 张旧模板卡全部 `tracks=[]`、`pitch=N`、`highlights=0`、`boundaries=0`，在按 Track 筛选与关联排序中失效。
- **根因假设**：解析器与 UI 将「`tier` 非 `S`」等同于「个人预研/非商业实验」，且未兼容 `2026-12-06` 旧模板 `| 简历一句话 |`。
- **修复建议**：
  1. 区分项目属性来源与评级：仅当来自 `B-项目沉淀` 或正文/标签明确包含 `个人预研`、`个人开源调研`、`实验台`、`非商业` 时置 `tierCategory = "personal-experiment"` 并渲染「非商业交付项目，防混淆」提示；对 `03-项目复盘/` 下的工作/商业项目（含 `勇拳冲锋`）使用 `commercial-verified` / `work-verified` 或中性 `A 级 · 商业辅助/工程复盘` 标签，保留 `S` 优先于 `A` 排序。
  2. 为 `oneLinePitch` 增加 `| 简历一句话 | ... |` 表格回退提取，并对无 `tier:` 的旧卡在 `warnings` 或 `status` 中透明标记。

---

### `MINOR-1` · Inline YAML 数组按逗号裸切，破坏含逗号的带引号元素
- **位置**：[src/projectAmmoParser.ts:103-112](../../src/projectAmmoParser.ts#L103-L112)
- **严重度**：`MINOR`
- **复现步骤**：`parseProjectAmmoFile('---\ntitle: "Comma Test"\ntier: S\ntags: ["foo, bar", "baz"]\n---', '项目复盘-Comma.md')`
- **实际结果**：`tags` 被拆成 `['"foo', 'bar"', 'baz']`（3 项），应为 `['foo, bar', 'baz']`（2 项）。
- **修复建议**：用简易引号感知状态机分割内联数组。

### `MINOR-2` · 2 字母拉丁标签子串匹配引发误命中
- **位置**：[src/projectAmmoParser.ts:523-560](../../src/projectAmmoParser.ts#L523-L560)
- **严重度**：`MINOR`
- **复现步骤**：卡片含 `tags: [go]`，传入无关问题 `"How do you categorize good regression cases going forward?"`。
- **实际结果**：误命中并给出 `matchReasons: ["题干命中 go"]`（因为匹配了 `categorize` / `good` / `going` 子串）。
- **修复建议**：对长度 ≤ 3 的纯 ASCII 词条使用词边界正则 `\b...\b` 匹配。

### `MINOR-3` · `spokenGuideParser.ts` 未跟踪围栏代码块（`` ``` ``）
- **位置**：[src/spokenGuideParser.ts:97-155](../../src/spokenGuideParser.ts#L97-L155)、[src/spokenGuideParser.ts:501-512](../../src/spokenGuideParser.ts#L501-L512)
- **严重度**：`MINOR`
- **说明**：当前真实库 100/100 正常，但若未来详答代码块内出现顶格 `### Q-999`、`## ` 或 `| col |`，会被误识别为真实标题/表格。测试中因缩进 4 空格未触发，建议顺手加围栏状态位 `inFence`。

### `MINOR-4` · 2 个折叠按钮缺 `aria-controls` + `WorkspaceApp` 豁免警告判断偏宽
- **位置**：
  - [src/ui/SpokenGuidePanel.tsx:280](../../src/ui/SpokenGuidePanel.tsx#L280)（「急救展开完整详答」按钮）
  - [src/ui/ProjectAmmoPanel.tsx:231](../../src/ui/ProjectAmmoPanel.tsx#L231)（「浏览全部弹药库」按钮）
  - [src/ui/WorkspaceApp.tsx:783](../../src/ui/WorkspaceApp.tsx#L783)（`{qDiagnostic && ...}` 未排除 `status === "green"`）
- **严重度**：`MINOR`
- **说明**：补齐 `aria-controls` 关联目标区域 ID；`WorkspaceApp.tsx:783` 改为 `qDiagnostic && qDiagnostic.status !== "green"`。

### `MINOR-5` · `preview/index.html` 缺 favicon 触发 `/favicon.ico` 404
- **位置**：[preview/index.html](../../preview/index.html)
- **严重度**：`MINOR`
- **复现步骤**：Playwright 以 `waitUntil: "networkidle"` 打开预览页，Chrome 自动请求 `/favicon.ico` 得到 `404`，记录 1 条 `console.error: Failed to load resource: the server responded with a status of 404 (Not Found)`。
- **修复建议**：在 `preview/index.html` 的 `<head>` 中加入 `<link rel="icon" href="data:," />`。

*(注：对抗测试中关于 `../../../etc/passwd.md` 返回了卡片，经核对系因测试输入含 `tier: S`，符合 Spec `文件名以 项目复盘- 开头，或 YAML frontmatter 含有效 tier: S|A|B`；且 `fileName` 已被剥离为 `passwd.md`，无路径穿越风险。)*

---

## 三、关键实证记录

### 3.1 真实只读 `职业OS` 解析结果
```text
[REAL VAULT] guides=100, emptyCore=0 (), diagnostics=12, l2Buffers=5, guideWarnings=0
[REAL VAULT] ammoTotal=16 (S=3, A=13, unverified=10), ignored=["00-项目沉淀总账.md","0-验收报告.md","总账与回答指南合入建议.md"], ammoWarnings=0
```
- `00-高频面试刷题总表.md`：`100` 题。
- 百题口语详答：`100/100` 题，`0` 空 `coreConclusion`，`5` 条外企 L2 缓冲句，`12` 条诊断卡，`0` 解析警告。
- S 级 3 张：`企业数据Agent(moss)`、`Creed单机化修复`、`KrabAgent`。
- 明确被排除的非项目文件：`00-项目沉淀总账.md`、`0-验收报告.md`、`总账与回答指南合入建议.md`。
- 需修复：`勇拳冲锋性能与线下赛保障` + 10 张旧模板商业项目卡的分类标签与 `oneLinePitch` 回退提取。

### 3.2 Dimension 3 & 4 Playwright DOM 核查
- `bannerCheck`：`Q-001`=`1`（红题急救）、`Q-007`=`1`（概念硬伤高危）、`Q-003`=`0`（黄题）、`Q-087`=`0`、`Q-053`=`0`。
- 盲答防剧透：`Q-007` 提交前 `leaksCoreConclusion: false`、`leaksP7Rewrite: false`；`Q-087` 提交前 `q87LeakL2: false`。
- `SmoothCollapse`：`transitionProperty: "grid-template-rows, opacity"`，`transitionDuration: "0.28s, 0.2s"`，折叠态 `gridTemplateRows: "0px"`、`dataOpen: "false"`。
- `Q-053` 弹药排序：`Creed单机化修复` (`S`, `待核实 2`) 排在 `RayNeo(AI眼镜)` (`A`, `待核实 3`) 之前。
- 4 矩阵视口（`1440×900` / `1024×768` × `light` / `dark`）：全部 `overflow: false`、`selects: 0`、`unlabeledIconButtons: []`、`tabularBad: []`。
- Bank 徽标统计：`详答: 10`、`急救: 7`、`L2: 3`；`有急救`/`有 L2` 筛选 pill 均存在且 `1024×768` 下表格 `scrollWidth 974 === clientWidth 974`。

### 3.3 Dimension 6 Obsidian Vault 只读完整性校验
| 文件 | 基线 Byte / UTC | 实测 Byte / UTC | 结论 |
| --- | --- | --- | --- |
| `progress.json` | `97166` / `2026-12-23T10:01:33.5309197Z` | `97166` / `2026-12-23T10:01:33.5309197Z` | **一致** |
| `00-高频面试刷题总表.md` | `32687` / `2026-12-21T15:14:44.0540641Z` | `32687` / `2026-12-21T15:14:44.0540641Z` | **一致** |

---

## 四、最终裁决

- **BLOCKER**：`0`
- **MAJOR**：`1`（`MAJOR-1`）
- **MINOR**：`5`（`MINOR-1` ～ `MINOR-5`）

VERDICT: FAIL

---

## Fix Round 1 Re-Audit

- **复审时间**：`2027-01-01`（Stage 1 Fix Round 1 完成后）
- **门禁与测试结果**：
  - `npm run typecheck` / `npm run build` / `npm run build:preview`：**PASS**
  - `npm test`：**`43 / 43` PASS**（`0 fail`, `0 skipped`）
  - `node --test tests/stage1-adversarial.test.mjs`：**`16 / 16` PASS**（此前 3 项失败全部转绿）
  - `npm run test:e2e`：**PASS**（含 `FixR1 nonBlindRevealed persistence & stamping` 与 `doNotCite` 警示验证，`0 console.error`、`0 pageerror`、`0` 外部请求）
  - `node tests/e2e/stage1-qa-audit.mjs`：**PASS（exit 0）**，`failedUrls: []`、`consoleErrors: []`、`pageErrors: []`、`extRequests: []`
- **缺陷逐项核销**：
  - **`MAJOR-1` — 已修复**：引入 `originKind`（`"commercial" | "personal-experiment"`）与 `00-项目沉淀总账.md` 回退元数据，并新增 `| 简历一句话 |` 表格兜底提取。真实 `职业OS` 解析结果：**`16/16` 卡片全部 `pitch=Y`**（`S=8, A=8`，`guides=100/100, emptyCore=0, guideWarnings=0`）；DOM 实测 `Q-053` 三卡层次清晰：`Creed单机化修复`（`S 级 · 商业主力/王牌`）→ `勇拳冲锋性能与线下赛保障`（`A 级 · 商业实战/支撑`，不再误挂「非商业交付」免责）→ `RayNeo(AI眼镜)`（`A 级 · 个人预研/实验`，显式带 `待核实 3` 与「非商业交付项目，防混淆」提示）；同时新增 `doNotCite` 红色警示横幅（`运营数据中台` 等未确认项）与 `nonBlindRevealed` 持久化/历史徽标。
  - **`MINOR-1`（内联 YAML 数组逗号引号切割）— 已修复**：对抗测试通过。
  - **`MINOR-2`（2 字符词条子串误命中）— 已修复**：对抗测试通过。
  - **`MINOR-3`（围栏代码块跟踪）— 已修复**：对抗测试通过。
  - **`MINOR-4`（`aria-controls`）— 基本修复**：`cd-guide-confirm-Q-007` 与 `cd-ammo-panel-body-Q-007` 等全部 5 个折叠触发器已补齐 `aria-controls`；仅 `WorkspaceApp.tsx` 内豁免规则提示仍写 `{qDiagnostic && ...}`（现诊断手册均为非绿题，保留为无阻塞观察项）。
  - **`MINOR-5`（`/favicon.ico` 404）— 已修复**：`preview/index.html` 已加 `<link rel="icon" href="data:," />`，Playwright `networkidle` 下 `0 console.error`、`failedUrls: []`。
- **Obsidian Vault 只读完整性校验**：
  - `progress.json`：`97166` / `2026-12-23T10:01:33.5309197Z`（**零漂移**）
  - `00-高频面试刷题总表.md`：`32687` / `2026-12-21T15:14:44.0540641Z`（**零漂移**）

- **最终裁决（Fix Round 1）**：`0 BLOCKER`、`0 MAJOR`

VERDICT: PASS

import assert from "node:assert/strict";
import test from "node:test";
import esbuild from "esbuild";

async function loadModule(entry) {
  const obsidianStubPlugin = {
    name: "obsidian-stub",
    setup(build) {
      build.onResolve({ filter: /^obsidian$/ }, () => ({
        path: "obsidian",
        namespace: "obsidian-stub"
      }));
      build.onLoad({ filter: /.*/, namespace: "obsidian-stub" }, () => ({
        contents:
          "export async function requestUrl() { throw new Error('stub'); }\n" +
          "export function normalizePath(p) { return String(p ?? '').replace(/\\\\/g, '/').replace(/\\/+$/, '').replace(/^\\/+/, ''); }\n" +
          "export class Notice {}",
        loader: "js"
      }));
    }
  };
  const result = await esbuild.build({
    entryPoints: [entry],
    bundle: true,
    format: "esm",
    platform: "node",
    write: false,
    plugins: [obsidianStubPlugin]
  });
  const code = result.outputFiles[0].text;
  const encoded = Buffer.from(code, "utf8").toString("base64");
  return import(`data:text/javascript;base64,${encoded}`);
}

const spokenMod = await loadModule("src/spokenGuideParser.ts");
const ammoMod = await loadModule("src/projectAmmoParser.ts");
const mockObsidian = await loadModule("preview/mock-obsidian.ts");
const fixtureMod = await loadModule("preview/fixture-vault.ts");

test("DDT-01: parses 01-详解 summary table and 4-section spoken guide", () => {
  const md = `---
title: "模块一详解"
---
## 模块速览与防踩雷表

| 题号 | 考点主题 | 一句话口诀 | 高频痛点防线 |
| --- | --- | --- | --- |
| \`Q-001\` | 黑盒用例 | 等价降重、边界抓临界 | 别只答边界值 |

### Q-001 · 黑盒测试常用用例设计方法？

- **核心结论**：**先压冗余、再卡临界。**
- **实战抓手**：
  - **等价类 + 边界值**：切分有效无效组。
  - **状态迁移**：测非法跳转。
- **高频追问与接招**：
  - **追问：1 小时怎么排优先级？** → 先主干再边界与状态。
- **避坑 / 诚实边界**：
  - 别张嘴只答边界值。
`;
  const res = spokenMod.parseSpokenGuideModule(md, "01-详解-测试基础.md");
  assert.equal(res.warnings.length, 0);
  assert.equal(res.entries.length, 1);
  const e = res.entries[0];
  assert.equal(e.questionId, "Q-001");
  assert.equal(e.oneLiner, "等价降重、边界抓临界");
  assert.equal(e.pitfallGuard, "别只答边界值");
  assert.ok(e.coreConclusion.includes("先压冗余"));
  assert.equal(e.actionHooks.length, 2);
  assert.equal(e.followUpDefenses.length, 1);
  assert.ok(e.followUpDefenses[0].answer.includes("先主干"));
  assert.equal(e.pitfallBoundary.length, 1);
});

test("DDT-02: ignores non-question 万能 8 维口述骨架 table in 02-详解", () => {
  const md = `# 模块二
## 万能 8 维口述骨架（10 行速记）

| 维度 | 开口 3 秒怎么抓 | 高频必查关键词 |
| :--- | :--- | :--- |
| 1. 澄清边界 | 问清场景 | 业务目标 |
| 2. 主链路 | 画清流转 | 正向闭环 |

### Q-016 · 现场设计：登录与短信验证码怎么测？

> 标签：用例设计 · P5 ｜ 建议时长：45–60 秒

- **核心结论**：盯住状态机与防刷。
- **实战抓手**：
  - 60s 冷却临界。
- **高频追问与接招**：
  - **追问 1：测试环境收不到短信？** → 走白名单测试码。
- **避坑 / 诚实边界**：不背教科书名词。
`;
  const res = spokenMod.parseSpokenGuideModule(md, "02-详解-用例设计.md");
  assert.equal(res.warnings.length, 0);
  assert.equal(Object.keys(res.summaries).length, 0);
  assert.equal(res.entries.length, 1);
  assert.equal(res.entries[0].questionId, "Q-016");
  assert.equal(res.entries[0].suggestedDuration, "45–60 秒");
});

test("DDT-03: handles 04-详解 with no summary table (oneLiner stays empty)", () => {
  const md = `# 模块四：Track B

### Q-046 · Android 渲染流水线中 VSync 与掉帧？

- **核心结论**：错过 16.6ms 或 11.1ms 窗口即掉帧。
- **实战抓手**：
  - 用 Perfetto 看 FrameTimeline。
- **高频追问与接招**：
  - **追问 1：CPU 不高为何掉帧？** → 等锁或等 BufferQueue。
- **避坑 / 诚实边界**：不把 GPU 未满等价为非渲染问题。
`;
  const res = spokenMod.parseSpokenGuideModule(md, "04-详解-TrackB.md");
  assert.equal(res.warnings.length, 0);
  assert.equal(res.entries.length, 1);
  assert.equal(res.entries[0].questionId, "Q-046");
  assert.equal(res.entries[0].oneLiner, "");
  assert.ok(res.entries[0].coreConclusion.includes("16.6ms"));
});

test("DDT-04: parses 05-详解 5-column 速查索引 and italic track metadata", () => {
  const md = `# 模块五
## 速查索引

| 题号 | 职级 | 标签 | 原题干 | 一句话核心判断 |
| :--- | :--- | :--- | :--- | :--- |
| Q-061 | P6 | 方法论 | 大模型输出每次都变怎么测？ | 确定性契约代码死断言，语义层 Golden 集 |

### Q-061 · 大模型输出每次都变，怎么写可落地的自动化测试？
*Track D · P6*

- **核心结论**：分层拆解。
- **实战抓手**：
  - Schema 走代码死断言。
- **高频追问与接招**：
  - **追问 1**：回复啰嗦怎么办？**接招**：放语义抽检。
- **避坑 / 诚实边界**：不吹全自动 Judge。
`;
  const res = spokenMod.parseSpokenGuideModule(md, "05-详解-TrackD.md");
  assert.equal(res.warnings.length, 0);
  assert.equal(res.entries.length, 1);
  const e = res.entries[0];
  assert.equal(e.moduleTag, "Track D · P6");
  assert.equal(e.oneLiner, "确定性契约代码死断言，语义层 Golden 集");
  assert.equal(e.followUpDefenses.length, 1);
  assert.equal(e.followUpDefenses[0].answer, "放语义抽检。");
});

test("DDT-05: parses 07-详解 L2 buffers, overview ammoHint, English blockquote & vocab chips", () => {
  const md = `# 07-详解
## 外企 L2 开口救命缓冲句（5 行速查）

1. **降速开场**：\`I will speak slowly and clearly.\`（我会说慢一点。）
2. **请复述**：\`Sorry, could you say that again?\`（能再说一遍吗？）
3. **争取思考**：\`Let me think for a few seconds.\`（让我想几秒。）
4. **确认焦点**：\`Do you mean testing or teamwork?\`（您指测试还是协作？）
5. **换简单词**：\`I will say it in a simple way.\`（我用简单的话说。）

## 题库总览

| 题号 | 类别 / 权重 | 题干 | 主力弹药 |
| --- | --- | --- | --- |
| Q-087 | 外企英文 · P6 | Proudest project | Creed \`v45→v70\` (\`64-byte\` \`libUE4.so\`) |

### Q-087 · Walk me through your proudest technical project

- **核心结论**：主讲 Creed。
- **实战抓手**：
  - 三层拆解。
- **L2 英文口语版**（短句）：
  > My proudest project is moving a VR game offline with no source code.
  > I used a 64-byte patch in libUE4.so.
  - **高频词汇**：\`offline single-player\`、\`64-byte patch\`、\`real headsets\`
- **高频追问与接招**：
  - **追问 1**：Why two PICO devices?
    - **接招防线**：\`Those covered our target Android versions.\`
- **避坑 / 诚实边界**：严格说 64-byte。
`;
  const res = spokenMod.parseSpokenGuideModule(md, "07-详解-L2.md");
  assert.equal(res.warnings.length, 0);
  assert.equal(res.l2BufferLines.length, 5);
  assert.equal(res.l2BufferLines[0].en, "I will speak slowly and clearly.");
  assert.equal(res.l2BufferLines[4].zh, "我用简单的话说。");
  assert.equal(res.entries.length, 1);
  const e = res.entries[0];
  assert.ok(e.ammoHint.includes("Creed"));
  assert.ok(e.l2English.includes("64-byte patch in libUE4.so."));
  assert.deepEqual(e.l2Keywords, ["offline single-player", "64-byte patch", "real headsets"]);
  assert.equal(e.followUpDefenses.length, 1);
  assert.ok(e.followUpDefenses[0].answer.includes("target Android versions"));
});

test("DDT-06: parses 00-诊断手册 tables, <br> breaks, snapshot summary & critical severity", () => {
  const md = `# 00 · 诊断手册
## 一、全局体检快照：为什么目前是 \`0 绿 / 2 黄 / 10 红\`？
全 20 次均分 **3.15 / 10** ｜ 中位数 **\`24.4s\`**

## 二、20 次作答完整流水总账

| 题号 | 当前状态 | 次数 | 分数轨迹 | 最佳/最近/均分 | 主问耗时 | SM-2 EF | 一句话失分主因 |
|---|---|---|---|---|---|---|---|
| \`Q-007\` | 🔴 red | 2 | \`2\` → \`1(追)\` | \`2 / 1 / 1.50\` | \`20.5s\` | \`1.42\` | 硬伤：**“502/504 跟网关没关系”** |
| \`Q-003\` | 🟡 yellow | 1 | \`6\` | \`6 / 6 / 6.00\` | \`24.9s\` | \`2.36\` | 类比不错，口误扔给开发 |

## 四、逐题对照表

| 题号 | 你的代表性原话与致命问题 | P7 急救改写话术 |
|---|---|---|
| **\`Q-007\`**<br>状态码 | 原话：502 跟网关没关系<br>问题：高危硬伤 | **“502 和 504 恰恰是网关返回的。”** |
`;
  const res = spokenMod.parseDiagnosticManual(md, "00-诊断.md");
  assert.equal(res.warnings.length, 0);
  assert.equal(res.snapshotSummary.distribution, "0 绿 / 2 黄 / 10 红");
  assert.equal(res.snapshotSummary.avgScore, "3.15 / 10");
  assert.equal(res.snapshotSummary.medianDuration, "24.4s");

  const q7 = res.entries.find((x) => x.questionId === "Q-007");
  assert.ok(q7);
  assert.equal(q7.status, "red");
  assert.equal(q7.attemptsCount, 2);
  assert.equal(q7.severity, "critical");
  assert.ok(q7.originalQuoteIssue.includes("\n"));
  assert.equal(q7.p7Rewrite, "502 和 504 恰恰是网关返回的。");

  const q3 = res.entries.find((x) => x.questionId === "Q-003");
  assert.equal(q3.status, "yellow");
  assert.equal(q3.severity, "critical"); // 口误
});

test("DDT-07 & DDT-08: strips inline YAML comments on tier A and keeps 待核实 flags", () => {
  const md = `---
title: 项目复盘-RayNeo(AI眼镜)
tier: A  # 暂建议 A 级（个人开源调研与原型设计）
status: 含待落地设计方案
tracks:
  - Track B（XR / AI 眼镜）
tags:
  - RayNeo
  - 开源审计
---

> **一句话定位**：审计三大开源仓（共 736 个文件）。
> **状态与归属铁律声明**：
> - \`queqiao-rayneo\` 指标须核实 📌 [待核实]

## 3. 已实现基线与实证口径表
| 维度 | 实证指标 | 证据 |
| --- | --- | --- |
| 开源规模 | 736 个文件 | 只读盘点 |
| 外部仓 | TLS 端口待确认 📌 [待补-事实缺数] | 设计笔记 |

## 5. 诚实边界
- 第三方开源仓非本人独立开发源码。
`;
  const res = ammoMod.parseProjectAmmoFile(
    md,
    "_staging_20261224/B-项目沉淀/项目复盘-RayNeo(AI眼镜).md"
  );
  assert.equal(res.ignoredReason, undefined);
  assert.ok(res.card);
  assert.equal(res.card.tier, "A");
  assert.equal(res.card.tierCategory, "personal-experiment");
  assert.equal(res.card.tierBadgeLabel, "A 级 · 个人预研/实验");
  assert.deepEqual(res.card.tracks, ["Track B"]);
  assert.equal(res.card.hasUnverified, true);
  assert.ok(res.card.unverifiedFlags.length >= 2);
  assert.ok(res.card.highlights.some((h) => h.includes("736")));
});

test("DDT-09: excludes index/meta docs and tier B project cards", () => {
  const idx = ammoMod.parseProjectAmmoFile("# 总账", "03-项目复盘/00-项目沉淀总账.md");
  assert.equal(idx.card, null);
  assert.ok(idx.ignoredReason);

  const suggest = ammoMod.parseProjectAmmoFile("# 建议", "B-项目沉淀/总账与回答指南合入建议.md");
  assert.equal(suggest.card, null);
  assert.ok(suggest.ignoredReason);

  const tierB = ammoMod.parseProjectAmmoFile(
    "---\ntitle: 报销记录\ntier: B  # 行政杂务\n---\n# 报销",
    "03-项目复盘/项目复盘-报销.md"
  );
  assert.equal(tierB.card, null);
  assert.ok(tierB.ignoredReason);
});

test("DDT-10: handles missing dirs, throwing adapter.list, empty md, broken table & unclosed YAML", async () => {
  // Empty / malformed spoken guide
  const emptyRes = spokenMod.parseSpokenGuideModule("", "empty.md");
  assert.ok(emptyRes.warnings.length >= 1);

  const badTable = spokenMod.parseSpokenGuideModule(
    "| 题号 | 口诀 | 防线 |\n| --- | --- | --- |\n| Q-001 | 少了一列",
    "bad.md"
  );
  assert.ok(badTable.warnings.length >= 1);

  // Unclosed YAML frontmatter
  const badYaml = ammoMod.parseProjectAmmoFile(
    "---\ntitle: 破损\ntier: S\n# missing closing fence",
    "03-项目复盘/项目复盘-破损.md"
  );
  assert.ok(badYaml.warnings.length >= 1);

  // Missing dir & throwing list()
  const emptyAdapter = new mockObsidian.FileSystemAdapter(new Map());
  const mockApp = new mockObsidian.App(emptyAdapter);
  const missingBundle = await spokenMod.loadSpokenGuideBundle(mockApp, "no/such/dir");
  assert.deepEqual(missingBundle.guidesById, {});
  assert.ok(missingBundle.warnings.length >= 1);

  const brokenApp = {
    vault: {
      adapter: {
        exists: async () => true,
        list: async () => {
          throw new Error("permission denied");
        },
        read: async () => ""
      }
    }
  };
  const errAmmo = await ammoMod.loadProjectAmmoBundle(brokenApp, ["03-项目复盘"]);
  assert.deepEqual(errAmmo.cards, []);
  assert.ok(errAmmo.warnings.some((w) => w.includes("permission denied")));
});

test("DDT-11: rankProjectAmmoForQuestion prioritizes S over A and returns [] on zero match", () => {
  const creed = ammoMod.parseProjectAmmoFile(
    fixtureMod.FIXTURE_PROJECT_CREED_MD,
    "03-项目复盘/项目复盘-Creed单机化修复.md"
  ).card;
  const rayneo = ammoMod.parseProjectAmmoFile(
    fixtureMod.FIXTURE_PROJECT_RAYNEO_MD,
    "_staging_20261224/B-项目沉淀/项目复盘-RayNeo(AI眼镜).md"
  ).card;
  const moss = ammoMod.parseProjectAmmoFile(
    fixtureMod.FIXTURE_PROJECT_MOSS_MD,
    "03-项目复盘/项目复盘-企业数据Agent(moss).md"
  ).card;
  const platform = ammoMod.parseProjectAmmoFile(
    fixtureMod.FIXTURE_PROJECT_PLATFORM_MD,
    "_staging_20261224/B-项目沉淀/项目复盘-智能体平台(控制平面与架构演进).md"
  ).card;
  const cards = [rayneo, platform, creed, moss];

  // Unrelated basic question -> MUST return [] (never force filler cards!)
  const basicQ = {
    id: "Q-001",
    section: "测试基础",
    track: "通用基础",
    level: "P5",
    question: "黑盒测试常用用例设计方法有哪些？",
    anchor: "等价类、边界值、判定表",
    detailLink: "",
    detailNote: "",
    detailHeading: ""
  };
  assert.deepEqual(ammoMod.rankProjectAmmoForQuestion(basicQ, null, cards, 3), []);

  // Track B question -> Creed (S) MUST outrank RayNeo (A)
  const trackBQ = {
    id: "Q-053",
    section: "Track B",
    track: "Track B",
    level: "P7",
    question: "无源码怎么定位闭源三方 SDK 故障？（Creed v70）",
    anchor: "libUE4.so 64B 补丁",
    detailLink: "",
    detailNote: "",
    detailHeading: ""
  };
  const rankedB = ammoMod.rankProjectAmmoForQuestion(trackBQ, null, cards, 3);
  assert.ok(rankedB.length >= 2);
  assert.equal(rankedB[0].card.tier, "S");
  assert.ok(rankedB[0].card.title.includes("Creed"));
  assert.equal(rankedB[1].card.tier, "A");
  assert.ok(rankedB[1].card.title.includes("RayNeo"));

  // Track D question -> moss (S) MUST outrank 智能体平台 (A)
  const trackDQ = {
    id: "Q-070",
    section: "Track D",
    track: "Track D",
    level: "P7",
    question: "moss 为什么物理摘除直连 MCP 并做四层代码收敛？",
    anchor: "confirm_id TTL 600s",
    detailLink: "",
    detailNote: "",
    detailHeading: ""
  };
  const rankedD = ammoMod.rankProjectAmmoForQuestion(trackDQ, null, cards, 3);
  assert.equal(rankedD[0].card.tier, "S");
  assert.ok(rankedD[0].card.title.includes("moss"));
  assert.equal(rankedD[1].card.tier, "A");
});

test("DDT-12: XSS payloads stay plain text in parser output", () => {
  const md = `### Q-099 · XSS Test
- **核心结论**：<script>alert(1)</script> <img src=x onerror="window.__XSS__=true">
- **实战抓手**：
  - 安全检查 <svg onload=alert(2)>
`;
  const res = spokenMod.parseSpokenGuideModule(md, "xss.md");
  assert.equal(res.entries.length, 1);
  assert.ok(res.entries[0].coreConclusion.includes("<script>alert(1)</script>"));
});

test("FixR1: decouples originKind from tier, supports ledger fallback & legacy 简历一句话", async () => {
  const ledgerMd = `
## 一、S 级王牌主战项目
| 序号 | 项目 | 赛道 | 复盘卡 |
| --- | --- | --- | --- |
| S4 | 驼崽派对 | Track A / Track B | [[项目复盘-驼崽派对全流程QA]] |
## 二、A 级专题支撑项目
| 项目 | 复盘卡 |
| --- | --- |
| Charge工具 | [[项目复盘-Charge环境切换工具]] |
`;
  const ledger = ammoMod.parseProjectLedger(ledgerMd);
  assert.equal(ledger["项目复盘-驼崽派对全流程QA"].tier, "S");
  assert.deepEqual(ledger["项目复盘-驼崽派对全流程QA"].tracks, ["Track A", "Track B"]);
  assert.equal(ledger["项目复盘-Charge环境切换工具"].tier, "A");

  const legacyMd = `---
title: 项目复盘-Charge环境切换工具
tags: [PyQt5, 工具开发]
---
| 项 | 内容 |
| --- | --- |
| 简历一句话 | 独立完成 PyQt5 测试效率工具 Charge，10 秒内切换旧包体。 |
`;
  const commercialA = ammoMod.parseProjectAmmoFile(
    legacyMd,
    "03-项目复盘/项目复盘-Charge环境切换工具.md",
    ledger
  ).card;
  assert.ok(commercialA);
  assert.equal(commercialA.tier, "A");
  assert.equal(commercialA.originKind, "commercial");
  assert.equal(commercialA.tierCategory, "commercial-support");
  assert.equal(commercialA.tierBadgeLabel, "A 级 · 商业实战/支撑");
  assert.ok(commercialA.oneLinePitch.includes("PyQt5"));

  const personalA = ammoMod.parseProjectAmmoFile(
    fixtureMod.FIXTURE_PROJECT_RAYNEO_MD,
    "_staging_20261224/B-项目沉淀/项目复盘-RayNeo(AI眼镜).md",
    ledger
  ).card;
  assert.equal(personalA.originKind, "personal-experiment");
  assert.equal(personalA.tierBadgeLabel, "A 级 · 个人预研/实验");
});

test("FixR1: doNotCite cards are flagged and excluded from automatic ranking", () => {
  const unconfirmed = ammoMod.parseProjectAmmoFile(
    fixtureMod.FIXTURE_PROJECT_DATACENTER_MD,
    "03-项目复盘/项目复盘-运营数据中台.md"
  ).card;
  assert.ok(unconfirmed);
  assert.equal(unconfirmed.doNotCite, true);
  assert.ok(unconfirmed.doNotCiteReason.includes("待确认"));

  const q = {
    id: "Q-012",
    section: "基础",
    track: "通用基础",
    level: "P5",
    question: "SpringBoot 与 Vue 运营数据中台如何优化查询？",
    anchor: "Redis 缓存"
  };
  const ranked = ammoMod.rankProjectAmmoForQuestion(q, null, [unconfirmed], 3);
  assert.deepEqual(ranked, []);
});

test("FixR1: quote-aware YAML inline arrays, short-token word boundary & fenced code blocks", () => {
  const yamlRes = ammoMod.parseProjectAmmoFile(
    '---\ntitle: "GolangDemo"\ntier: S\ntags: ["foo, bar", "go"]\n---\n',
    "项目复盘-GolangDemo.md"
  ).card;
  assert.deepEqual(yamlRes.tags, ["foo, bar", "go"]);

  const unrelatedGo = {
    id: "Q-099",
    track: "Track A",
    section: "基础",
    level: "P5",
    question: "How do you categorize good regression tests going forward?",
    anchor: "algorithm"
  };
  assert.deepEqual(ammoMod.rankProjectAmmoForQuestion(unrelatedGo, null, [yamlRes], 3), []);

  const fencedGuide = `### Q-001 · Real
- **核心结论**：真实结论。
\`\`\`markdown
### Q-999 · Fake inside fence
| 题号 | 口诀 |
| --- | --- |
| Q-888 | fake |
\`\`\`
`;
  const parsed = spokenMod.parseSpokenGuideModule(fencedGuide, "fence.md");
  assert.equal(parsed.entries.length, 1);
  assert.equal(parsed.entries[0].questionId, "Q-001");
  assert.equal(Object.keys(parsed.summaries).length, 0);
});

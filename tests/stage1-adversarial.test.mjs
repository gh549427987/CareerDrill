import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import { describe, test } from "node:test";
import esbuild from "esbuild";

const VAULT_OS_ROOT =
  "D:\\Syncthing-Kopia\\JHUA-Obsidian-Vault\\02-Areas\\04-工作领域\\01-工作参考\\职业OS";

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
          "export function normalizePath(p) { return String(p ?? '').replace(/\\\\/g, '/').replace(/\\/+/g, '/').replace(/\\/+$/, '').replace(/^\\/+/, ''); }\n" +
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
const parserMod = await loadModule("src/parser.ts");

function createReadOnlyNodeApp(rootAbsDir) {
  const absFor = (relPath) => {
    const cleaned = String(relPath).replace(/^\/+/, "").replace(/\//g, path.sep);
    return path.resolve(rootAbsDir, cleaned);
  };
  return {
    vault: {
      adapter: {
        async exists(relPath) {
          try {
            await fs.access(absFor(relPath));
            return true;
          } catch {
            return false;
          }
        },
        async list(relPath) {
          const dir = absFor(relPath);
          const entries = await fs.readdir(dir, { withFileTypes: true });
          const files = [];
          const folders = [];
          for (const ent of entries) {
            const rel = `${relPath.replace(/\/+$/, "")}/${ent.name}`;
            if (ent.isDirectory()) folders.push(rel);
            else if (ent.isFile()) files.push(rel);
          }
          return { files, folders };
        },
        async read(relPath) {
          return fs.readFile(absFor(relPath), "utf8");
        },
        async write() {
          throw new Error("READ-ONLY VIOLATION: write() called during read-only parse!");
        }
      }
    }
  };
}

describe("Stage 1 Adversarial: spokenGuideParser.ts", () => {
  test("ReDoS & 50KB malformed Markdown completes fast without crashing", () => {
    const giantLine = "**a".repeat(8000) + "`x".repeat(4000) + "<br>".repeat(3000);
    const md = [
      "---",
      "title: " + "a".repeat(5000),
      "---",
      "| 题号 | 考点 | 一句话口诀 | 高频痛点防线 |",
      "| --- | --- | --- | --- |",
      `| Q-001 | test | ${giantLine} | ${"foo".repeat(5000)} |`,
      "### Q-001 · Giant",
      "- **核心结论**：" + "**bold".repeat(2000),
      "- **实战抓手**：",
      "  - " + "item ".repeat(4000),
      "- **高频追问与接招**：",
      "  - " + "q".repeat(1000) + " → " + "a".repeat(1000),
      "- **避坑 / 诚实边界**：",
      "  - " + "p".repeat(1000)
    ].join("\n");
    assert.ok(md.length > 50_000, `Expected >50KB payload, got ${md.length}`);

    const t0 = performance.now();
    const res = spokenMod.parseSpokenGuideModule(md, "giant.md");
    const elapsed = performance.now() - t0;

    assert.ok(elapsed < 1000, `Potential ReDoS / slow parse: ${elapsed.toFixed(1)}ms`);
    assert.equal(res.entries.length, 1);
    assert.equal(res.entries[0].questionId, "Q-001");
  });

  test("Missing closing --- frontmatter does not drop entire document or throw", () => {
    const md = `---
title: "unclosed frontmatter
tags: [a, b]
### Q-010 · 深拷贝与浅拷贝？

- **核心结论**：浅拷贝只复制顶层引用，深拷贝递归复制嵌套对象。
- **实战抓手**：
  - Python \`copy.copy\` vs \`copy.deepcopy\`。
`;
    const res = spokenMod.parseSpokenGuideModule(md, "unclosed-fm.md");
    assert.equal(res.entries.length, 1);
    assert.equal(res.entries[0].questionId, "Q-010");
    assert.ok(res.entries[0].coreConclusion.includes("浅拷贝"));
  });

  test("Unclosed code fence & fake headings inside code fences do not crash or silently corrupt", () => {
    const md = `### Q-001 · 正常题目？
- **核心结论**：正常结论。
- **实战抓手**：
  - \`\`\`python
    ### Q-999 · 假题目在代码块里
    def foo():
        return 1
`;
    const res = spokenMod.parseSpokenGuideModule(md, "unclosed-fence.md");
    // Must not throw; record defect if fake heading Q-999 inside code fence leaked out
    assert.ok(res.entries.length >= 1);
    const leaked = res.entries.find((e) => e.questionId === "Q-999");
    if (leaked) {
      // Document exact finding via assertion failure ONLY if we want strict fail — let's check strictly!
      assert.fail(
        "DEFECT: Parser emitted fake Q-999 entry from inside an unclosed fenced code block"
      );
    }
  });

  test("Duplicate ### Q-001 headings inside same module emit deterministic warning on merge", () => {
    const md = `### Q-001 · First
- **核心结论**：First conclusion.

### Q-001 · Second
- **核心结论**：Second conclusion.
`;
    const mod = spokenMod.parseSpokenGuideModule(md, "dup.md");
    assert.equal(mod.entries.length, 2);
    const bundle = spokenMod.mergeSpokenGuideBundle({ modules: [mod] });
    assert.equal(bundle.guidesById["Q-001"].coreConclusion, "Second conclusion.");
    assert.ok(
      bundle.warnings.some((w) => w.includes("重复题号") && w.includes("Q-001")),
      `Expected duplicate warning, got: ${JSON.stringify(bundle.warnings)}`
    );
  });

  test("XSS payloads (<img onerror>, <script>, javascript: links) across all fields", () => {
    const xssImg = `<img src=x onerror=alert(1)>`;
    const xssLink = `[click](javascript:alert(1))`;
    const xssScript = `<script>alert('xss')</script>`;
    const md = `## 模块速览与防踩雷表
| 题号 | 考点 | 一句话口诀 | 高频痛点防线 |
| --- | --- | --- | --- |
| Q-002 | ${xssImg} | ${xssLink} | ${xssScript} |

### Q-002 · ${xssImg} ${xssLink}
- **核心结论**：${xssImg} ${xssScript}
- **实战抓手**：
  - ${xssLink}
- **高频追问与接招**：
  - ${xssImg} → ${xssLink}
- **避坑 / 诚实边界**：
  - ${xssScript}
- **L2 英文口语版**：
> ${xssImg} ${xssLink}
  - **高频词汇**：\`${xssImg}\`、\`${xssScript}\`
`;
    const res = spokenMod.parseSpokenGuideModule(md, "xss.md");
    assert.equal(res.entries.length, 1);
    const e = res.entries[0];
    assert.ok(e.oneLiner.includes("javascript:"));
    assert.ok(e.coreConclusion.includes("<img src=x onerror=alert(1)>"));
    assert.ok(e.l2English.includes("<img src=x onerror=alert(1)>"));
    assert.equal(e.l2Keywords.length, 2);
  });

  test("<br> storm & broken tables (1 column, 12 columns, unclosed pipe)", () => {
    const brStorm = "line<br>".repeat(50) + "end<BR/>tail";
    const md = `## 模块速览与防踩雷表
| 题号 | 考点 | 一句话口诀 | 高频痛点防线 |
| --- | --- | --- | --- |
| Q-003
| Q-004 | a | ${brStorm} | d | e | f | g | h | i | j | k | l |
| Q-005 | only-3-cols | ok

### Q-004 · BrStorm
- **核心结论**：ok
`;
    const res = spokenMod.parseSpokenGuideModule(md, "broken-table.md");
    assert.ok(res.warnings.length >= 2, `Expected warnings for malformed rows, got ${JSON.stringify(res.warnings)}`);
    assert.ok(res.summaries["Q-004"].oneLiner.includes("\n"));
    assert.ok(!res.summaries["Q-004"].oneLiner.toLowerCase().includes("<br"));
    assert.equal(res.summaries["Q-003"].questionId, "Q-003");
  });

  test("CRLF vs LF line endings produce identical parse output", () => {
    const lf = `## 模块速览与防踩雷表\n| 题号 | 考点 | 一句话口诀 | 高频痛点防线 |\n| --- | --- | --- | --- |\n| Q-006 | HTTP | 先分四层 | 别漏 DNS |\n\n### Q-006 · URL 输入到渲染\n- **核心结论**：DNS-TCP-TLS-HTTP-渲染。\n- **实战抓手**：\n  - 抓包看 TTFB。\n`;
    const crlf = lf.replace(/\n/g, "\r\n");
    const rLf = spokenMod.parseSpokenGuideModule(lf, "test.md");
    const rCrlf = spokenMod.parseSpokenGuideModule(crlf, "test.md");
    assert.deepEqual(rCrlf, rLf);
  });

  test("Empty folder and adapter.list() throwing return empty bundle with warnings", async () => {
    const emptyApp = {
      vault: {
        adapter: {
          async exists() {
            return true;
          },
          async list() {
            return { files: [], folders: [] };
          },
          async read() {
            throw new Error("should not read");
          }
        }
      }
    };
    const b1 = await spokenMod.loadSpokenGuideBundle(emptyApp, "some/empty");
    assert.equal(Object.keys(b1.guidesById).length, 0);

    const throwingApp = {
      vault: {
        adapter: {
          async exists() {
            return true;
          },
          async list() {
            throw new Error("EACCES: permission denied");
          },
          async read() {
            throw new Error("should not read");
          }
        }
      }
    };
    const b2 = await spokenMod.loadSpokenGuideBundle(throwingApp, "some/locked");
    assert.equal(Object.keys(b2.guidesById).length, 0);
    assert.ok(b2.warnings.some((w) => w.includes("EACCES")));
  });

  test("Diagnostic manual handles unicode/emoji/escaped pipes and empty content", () => {
    const empty = spokenMod.parseDiagnosticManual("   ", "00-empty.md");
    assert.equal(empty.entries.length, 0);
    assert.ok(empty.warnings.length >= 1);

    const md = `快照：**0 绿 / 2 黄 / 10 红** · 均分 **3.15 / 10** · 中位数 \`24.4s\`
## 二、流水总账
| 题号 | 当前状态 | 次数 | 分数轨迹 | 最佳/最近/均分 | 主问耗时 | SM-2 EF | 一句话失分主因 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Q-007 | 🔴 red | 2 | 2 → 1 | 2/1/1.5 | 22.1s | 1.3 | 502/504 口误说成跟网关没关系 |
| Q-009 | 🟡 yellow | 1 | 5 | 5/5/5 | 19.0s | 2.1 | 边界漏掉并发 🚀 |
## 四、对照表
| 题号 | 你的代表性原话与致命问题 | P7 急救改写话术 |
| --- | --- | --- |
| Q-007 | 原话 A\\|B <br>致命问题 | “先定界网关还是上游” |
`;
    const res = spokenMod.parseDiagnosticManual(md);
    assert.equal(res.snapshotSummary.distribution, "0 绿 / 2 黄 / 10 红");
    assert.equal(res.snapshotSummary.avgScore, "3.15 / 10");
    assert.equal(res.snapshotSummary.medianDuration, "24.4s");
    const q7 = res.entries.find((e) => e.questionId === "Q-007");
    assert.equal(q7.severity, "critical");
    assert.ok(q7.originalQuoteIssue.includes("A|B"));
    assert.equal(q7.p7Rewrite, "先定界网关还是上游");
    const q9 = res.entries.find((e) => e.questionId === "Q-009");
    assert.equal(q9.status, "yellow");
    assert.equal(q9.severity, "warning");
  });
});

describe("Stage 1 Adversarial: projectAmmoParser.ts", () => {
  test("Inline YAML comments preserve # inside quoted values", () => {
    const md = `---
title: "C# Engine #1"  # real trailing comment
tier: S  # commercial verified
status: 'Release #2' # comment
tracks:
  - "Track B (XR #2)" # comment
tags: ["unity", "a#b"] # comment
---
> **一句话定位**：#tag 保留在正文
`;
    const res = ammoMod.parseProjectAmmoFile(md, "项目复盘-CSharp.md");
    assert.ok(res.card);
    assert.equal(res.card.title, "C# Engine #1");
    assert.equal(res.card.tier, "S");
    assert.equal(res.card.status, "Release #2");
    assert.deepEqual(res.card.tracks, ["Track B"]);
    assert.deepEqual(res.card.tags, ["unity", "a#b"]);
    assert.ok(res.card.oneLinePitch.includes("#tag"));
  });

  test("Quoted YAML list item containing comma is not split incorrectly", () => {
    const md = `---
title: "Comma Test"
tier: S
tags: ["foo, bar", "baz"]
---
> **一句话定位**：Test
`;
    const res = ammoMod.parseProjectAmmoFile(md, "项目复盘-Comma.md");
    assert.ok(res.card);
    // Strict contract check: ["foo, bar", "baz"] should stay 2 tags, not 3
    assert.deepEqual(
      res.card.tags,
      ["foo, bar", "baz"],
      `DEFECT: YAML inline array split inside quoted tag value: ${JSON.stringify(res.card.tags)}`
    );
  });

  test("Missing tracks:, tier: S vs tier: s vs tier: A vs tier: B vs invalid tier", () => {
    const sUpper = ammoMod.parseProjectAmmoFile(
      "---\ntitle: S1\ntier: S\n---\n> **一句话定位**：ok",
      "项目复盘-S1.md"
    );
    const sLower = ammoMod.parseProjectAmmoFile(
      "---\ntitle: S2\ntier: s\n---\n> **一句话定位**：ok",
      "项目复盘-S2.md"
    );
    const aLower = ammoMod.parseProjectAmmoFile(
      "---\ntitle: A1\ntier: a\n---\n> **一句话定位**：ok",
      "项目复盘-A1.md"
    );
    const bLower = ammoMod.parseProjectAmmoFile(
      "---\ntitle: B1\ntier: b\n---\n> **一句话定位**：ok",
      "项目复盘-B1.md"
    );
    const noTier = ammoMod.parseProjectAmmoFile(
      "---\ntitle: NoTier\n---\n> **一句话定位**：ok",
      "项目复盘-NoTier.md"
    );

    assert.equal(sUpper.card.tier, "S");
    assert.deepEqual(sUpper.card.tracks, []);
    assert.equal(sLower.card.tier, "S");
    assert.equal(aLower.card.tier, "A");
    assert.equal(aLower.card.originKind, "commercial");
    assert.equal(aLower.card.tierCategory, "commercial-support");
    assert.equal(aLower.card.tierBadgeLabel, "A 级 · 商业实战/支撑");
    assert.equal(bLower.card, null);
    assert.ok(bLower.ignoredReason);
    assert.equal(noTier.card.tier, "A");
  });

  test("Directory traversal-like filenames and empty summary do not escape or throw", () => {
    const res1 = ammoMod.parseProjectAmmoFile(
      "---\ntier: S\n---\n",
      "../../../etc/passwd.md"
    );
    assert.equal(res1.card, null);

    const res2 = ammoMod.parseProjectAmmoFile(
      "---\ntier: A\ntitle: Traversal\n---\n",
      "..\\..\\项目复盘-Evil..md"
    );
    assert.ok(res2.card);
    assert.equal(res2.card.fileName, "项目复盘-Evil..md");
    assert.equal(res2.card.oneLinePitch, "");
    assert.ok(!res2.card.id.includes(".."));
    assert.ok(!res2.card.id.includes("/"));
    assert.ok(!res2.card.id.includes("\\"));
  });

  test("Duplicate project titles load safely with unique IDs", async () => {
    const files = {
      "dirA/项目复盘-Dup.md": "---\ntitle: Same Title\ntier: S\n---\n> **一句话定位**：One",
      "dirB/项目复盘-Dup.md": "---\ntitle: Same Title\ntier: A\n---\n> **一句话定位**：Two"
    };
    const app = {
      vault: {
        adapter: {
          async exists() {
            return true;
          },
          async list(d) {
            return {
              files: Object.keys(files).filter((k) => k.startsWith(d + "/")),
              folders: []
            };
          },
          async read(p) {
            return files[p];
          }
        }
      }
    };
    const bundle = await ammoMod.loadProjectAmmoBundle(app, ["dirA", "dirB"]);
    assert.equal(bundle.cards.length, 2);
    assert.notEqual(bundle.cards[0].id, bundle.cards[1].id);
    assert.equal(bundle.cards[0].tier, "S");
    assert.equal(bundle.cards[1].tier, "A");
  });

  test("rankProjectAmmoForQuestion: scoring stability, S>A, zero-match returns [], no short-token false positive", () => {
    const cardS = ammoMod.parseProjectAmmoFile(
      `---\ntitle: Creed单机化修复\ntier: S\ntracks: [Track B]\ntags: [libUE4, A9210]\n---`,
      "项目复盘-Creed.md"
    ).card;
    const cardA = ammoMod.parseProjectAmmoFile(
      `---\ntitle: RayNeo\ntier: A\ntracks: [Track B]\ntags: [AI眼镜, go]\n---`,
      "项目复盘-RayNeo.md"
    ).card;
    const cards = [cardA, cardS];

    const zeroQ = {
      id: "Q-001",
      track: "Track A",
      section: "基础",
      level: "P5",
      question: "请解释什么是等价类划分与边界值分析",
      anchor: "有效等价类 无效等价类 临界值"
    };
    assert.deepEqual(ammoMod.rankProjectAmmoForQuestion(zeroQ, null, cards, 3), []);

    // Run 10 times with reversed input order for determinism check
    const qB = {
      id: "Q-053",
      track: "Track B",
      section: "XR",
      level: "P6",
      question: "如何做一体机崩溃定位？",
      anchor: ""
    };
    const r1 = ammoMod.rankProjectAmmoForQuestion(qB, null, [cardA, cardS], 3);
    const r2 = ammoMod.rankProjectAmmoForQuestion(qB, null, [cardS, cardA], 3);
    assert.deepEqual(
      r1.map((x) => x.card.id),
      r2.map((x) => x.card.id)
    );
    assert.equal(r1[0].card.tier, "S");

    // Check 2-char token "go" false-positive against "google" / "going" / "category"
    const unrelatedGoQ = {
      id: "Q-099",
      track: "Track A",
      section: "基础",
      level: "P5",
      question: "How do you categorize good regression cases going forward?",
      anchor: "algorithm"
    };
    const falseHits = ammoMod.rankProjectAmmoForQuestion(unrelatedGoQ, null, [cardA], 3);
    if (falseHits.length > 0) {
      assert.fail(
        `DEFECT: Short 2-char tag token caused false-positive ammo match: ${JSON.stringify(falseHits[0].matchReasons)}`
      );
    }
  });
});

describe("Stage 1 Real READ-ONLY 职业OS Vault Sanity Check", () => {
  test("Parses real 职业OS spoken guides (100/100, 0 empty coreConclusion) and project ammo without writes", async () => {
    const app = createReadOnlyNodeApp(VAULT_OS_ROOT);

    const guides = await spokenMod.loadSpokenGuideBundle(
      app,
      "_staging_20261224/C-诊断与百题详答"
    );
    const guideEntries = Object.values(guides.guidesById);
    const emptyCore = guideEntries
      .filter((e) => !e.coreConclusion || !e.coreConclusion.trim())
      .map((e) => e.questionId);
    const diagCount = Object.keys(guides.diagnosticsById).length;

    const ammo = await ammoMod.loadProjectAmmoBundle(app, [
      "03-项目复盘",
      "_staging_20261224/B-项目沉淀"
    ]);
    const sCount = ammo.cards.filter((c) => c.tier === "S").length;
    const aCount = ammo.cards.filter((c) => c.tier === "A").length;
    const unverifiedCount = ammo.cards.filter((c) => c.hasUnverified).length;

    // Verify master question bank cross-check
    const masterMd = await fs.readFile(
      path.join(VAULT_OS_ROOT, "05-面试题库", "00-高频面试刷题总表.md"),
      "utf8"
    );
    const masterQuestions = parserMod.parseQuestionBank(masterMd);

    console.log(
      `[REAL VAULT] guides=${guideEntries.length}, emptyCore=${emptyCore.length} (${emptyCore.join(",")}), diagnostics=${diagCount}, l2Buffers=${guides.l2BufferLines.length}, guideWarnings=${guides.warnings.length}`
    );
    console.log(
      `[REAL VAULT] ammoTotal=${ammo.cards.length} (S=${sCount}, A=${aCount}, unverified=${unverifiedCount}), ignored=${JSON.stringify(ammo.ignoredFiles)}, ammoWarnings=${ammo.warnings.length}`
    );
    if (guides.warnings.length > 0) {
      console.log("[REAL VAULT guideWarnings]:", guides.warnings);
    }
    if (ammo.warnings.length > 0) {
      console.log("[REAL VAULT ammoWarnings]:", ammo.warnings);
    }

    assert.equal(masterQuestions.length, 100);
    assert.equal(guideEntries.length, 100, `Expected 100 spoken guides, got ${guideEntries.length}`);
    assert.equal(emptyCore.length, 0, `Found empty coreConclusion: ${emptyCore.join(",")}`);
    assert.equal(guides.l2BufferLines.length, 5, `Expected 5 L2 buffer lines, got ${guides.l2BufferLines.length}`);
    assert.ok(diagCount >= 12, `Expected >=12 diagnostic entries, got ${diagCount}`);
    assert.ok(sCount >= 1 && aCount >= 2, `Expected S>=1 & A>=2, got S=${sCount}, A=${aCount}`);
    assert.ok(!ammo.cards.some((c) => c.fileName === "00-项目沉淀总账.md"));
    assert.ok(!ammo.cards.some((c) => c.fileName.includes("合入建议")));
    assert.ok(!ammo.cards.some((c) => c.tier === "B"));

    // Log project card tier breakdown
    for (const c of ammo.cards) {
      console.log(
        `  - [${c.tier}] ${c.title} | tracks=${c.tracks.join(",")} | pitch=${c.oneLinePitch ? "Y" : "N"} | highlights=${c.highlights.length} | boundaries=${c.honestBoundaries.length} | unverified=${c.unverifiedFlags.length} | engHook=${c.englishHook ? "Y" : "N"}`
      );
    }
  });
});

import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as path from "node:path";
import test from "node:test";
import esbuild from "esbuild";

const ROOT = process.cwd();

async function loadModule(entry) {
  const obsidianStubPlugin = {
    name: "obsidian-stub-stage13",
    setup(build) {
      build.onResolve({ filter: /^obsidian$/ }, () => ({
        path: "obsidian",
        namespace: "obsidian-stub"
      }));
      build.onLoad({ filter: /.*/, namespace: "obsidian-stub" }, () => ({
        contents: [
          "export function normalizePath(p) { return String(p ?? '').replace(/\\\\/g, '/'); }",
          "export class Notice { constructor(msg) { this.message = String(msg ?? ''); } }"
        ].join("\n"),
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
  const encoded = Buffer.from(result.outputFiles[0].text, "utf8").toString(
    "base64"
  );
  return import(`data:text/javascript;base64,${encoded}`);
}

const cheatMod = await loadModule("src/cheatSheet.ts");
const shortcutsMod = await loadModule("src/shortcuts.ts");
const l2Mod = await loadModule("src/englishL2Coach.ts");
const dailySprintMod = await loadModule("src/dailySprint.ts");

function makeQuestion(id, overrides = {}) {
  return {
    id,
    section: overrides.section ?? "通用基础",
    track: overrides.track ?? "Track B",
    level: overrides.level ?? "P6",
    question: overrides.question ?? `面试题 ${id} 题干内容用于检验避坑兜底`,
    anchor: overrides.anchor ?? "核心得分锚点",
    detailLink: "",
    detailNote: "",
    detailHeading: ""
  };
}

function makeProgress(id, lastScore, attemptsCount, overrides = {}) {
  return {
    id,
    mastery: lastScore <= 5 ? "red" : lastScore <= 7 ? "yellow" : "green",
    attemptsCount,
    bestScore: overrides.bestScore ?? lastScore,
    lastScore,
    avgScore: overrides.avgScore ?? lastScore,
    easeFactor: 1.3,
    intervalDays: 1,
    repetitions: 0,
    nextReviewDate: "2027-01-01",
    lastPracticedAt: "2026-12-30T10:00:00.000Z",
    history: overrides.history ?? []
  };
}

function makeAmmoCard(id, overrides = {}) {
  return {
    id,
    title: overrides.title ?? `项目 ${id}`,
    fileName: `${id}.md`,
    sourceFile: `03-项目复盘/${id}.md`,
    tier: overrides.tier ?? "S",
    originKind: overrides.originKind ?? "commercial",
    tierCategory: overrides.tierCategory ?? "commercial-verified",
    tierBadgeLabel: overrides.tierBadgeLabel ?? "S 级实证",
    subCategory: "",
    status: "已验证",
    tracks: ["Track B"],
    rawTracks: ["Track B"],
    tags: [],
    oneLinePitch: overrides.oneLinePitch ?? `${id} 一句话口径`,
    statusStatement: overrides.statusStatement ?? `${id} 状态说明`,
    highlights: overrides.highlights ?? [`${id} 实证亮点`],
    honestBoundaries: overrides.honestBoundaries ?? [`${id} 诚实边界`],
    englishHook: overrides.englishHook ?? `In ${id}, I verified key risks.`,
    hasUnverified: overrides.hasUnverified ?? false,
    unverifiedFlags: overrides.unverifiedFlags ?? [],
    doNotCite: overrides.doNotCite ?? false,
    doNotCiteReason: overrides.doNotCiteReason ?? ""
  };
}

test("ORAL_FRAMEWORK_CARDS preserves original 4 cards unchanged", () => {
  assert.equal(cheatMod.ORAL_FRAMEWORK_CARDS.length, 4);
  assert.deepEqual(
    cheatMod.ORAL_FRAMEWORK_CARDS.map((c) => c.id),
    ["conclusion-first", "star-metrics", "dev-disagreement", "honest-l2"]
  );
});

test("buildPreInterviewCheatSheet happy path: top 5 red pitfalls, S-only whitelist, 5 vault L2 buffers, softRules ordering", () => {
  const questions = [
    makeQuestion("Q-001"),
    makeQuestion("Q-002"),
    makeQuestion("Q-003"),
    makeQuestion("Q-004"),
    makeQuestion("Q-005"),
    makeQuestion("Q-006"),
    makeQuestion("Q-007"),
    makeQuestion("Q-008"),
    makeQuestion("Q-050"), // yellow
    makeQuestion("Q-060") // green
  ];

  const progressMap = {
    "Q-001": makeProgress("Q-001", 4, 1),
    "Q-002": makeProgress("Q-002", 2, 2),
    "Q-003": makeProgress("Q-003", 1, 1),
    "Q-004": makeProgress("Q-004", 2, 5), // same score 2, higher attempts -> before Q-002
    "Q-005": makeProgress("Q-005", 5, 3),
    "Q-006": makeProgress("Q-006", 0, 1),
    "Q-007": makeProgress("Q-007", 3, 2),
    "Q-008": makeProgress("Q-008", 2, 5), // tie with Q-004 -> Q-004 < Q-008
    "Q-050": makeProgress("Q-050", 6, 1),
    "Q-060": makeProgress("Q-060", 9, 1)
  };

  const ammoCards = [
    makeAmmoCard("S-VERIFIED-COMM", {
      title: "Creed 单机化修复",
      tier: "S",
      originKind: "commercial",
      hasUnverified: false,
      highlights: ["64B 补丁", "双机验收"]
    }),
    makeAmmoCard("S-VERIFIED-EXP", {
      title: "KrabAgent",
      tier: "S",
      originKind: "personal-experiment",
      hasUnverified: false,
      highlights: ["5 款游戏跨模型基准"]
    }),
    makeAmmoCard("S-UNVERIFIED", {
      title: "moss 企业数据 Agent",
      tier: "S",
      originKind: "commercial",
      hasUnverified: true,
      unverifiedFlags: ["接口压测拐点待核实"]
    }),
    makeAmmoCard("S-DONOTCITE-1", {
      title: "绝密禁引项目ALPHA",
      tier: "S",
      doNotCite: true,
      highlights: ["a", "b", "c", "d"]
    }),
    makeAmmoCard("S-DONOTCITE-2", {
      title: "绝密禁引项目BETA",
      tier: "S",
      doNotCite: true
    }),
    makeAmmoCard("A-CARD", {
      title: "A级支撑项目",
      tier: "A"
    }),
    makeAmmoCard("B-CARD", {
      title: "B级草稿项目",
      tier: "B"
    })
  ];

  const vaultBufferLines = [
    { index: 1, en: "First vault line.", zh: "第一句" },
    { index: 2, en: "Second vault line.", zh: "第二句" },
    { index: 3, en: "Third vault line.", zh: "第三句" },
    { index: 4, en: "Fourth vault line.", zh: "第四句" },
    { index: 5, en: "Fifth vault line.", zh: "第五句" },
    { index: 6, en: "Sixth vault line should be ignored.", zh: "第六句" }
  ];

  const softRules = [
    {
      id: "r1",
      scope: "question",
      questionId: "Q-002",
      point: "底层源码行数",
      note: "仅了解",
      createdAt: "2026-12-30T00:00:00Z"
    },
    {
      id: "r2",
      scope: "global",
      point: "手写红黑树",
      note: "不扣分",
      createdAt: "2026-12-30T00:00:00Z"
    },
    {
      id: "r3",
      scope: "question",
      questionId: "Q-001",
      point: "LLVM IR 细节",
      note: "",
      createdAt: "2026-12-30T00:00:00Z"
    },
    {
      id: "r4",
      scope: "global",
      point: "SFT 微调公式",
      note: "诚实划边界",
      createdAt: "2026-12-30T00:00:00Z"
    }
  ];

  const sheet = cheatMod.buildPreInterviewCheatSheet({
    questions,
    progressMap,
    ammoCards,
    guidesById: {
      "Q-006": {
        questionId: "Q-006",
        pitfallGuard: "不要跳过 TCP 握手",
        oneLiner: "先说 DNS→TCP→HTTP→渲染主链"
      }
    },
    diagnosticsById: {
      "Q-003": {
        questionId: "Q-003",
        lossReason: "混淆冒烟与回归时机",
        p7Rewrite: "冒烟卡提测门禁，回归保历史主干"
      }
    },
    vaultBufferLines,
    softRules,
    generatedAt: "2026-12-31T12:00:00.000Z"
  });

  // Snapshot counts
  assert.equal(sheet.snapshotCounts.totalQuestions, 10);
  assert.equal(sheet.snapshotCounts.redCount, 8);
  assert.equal(sheet.snapshotCounts.yellowCount, 1);
  assert.equal(sheet.snapshotCounts.greenCount, 1);
  assert.equal(sheet.snapshotCounts.activeSoftRules, 4);
  assert.equal(sheet.snapshotCounts.excludedDoNotCiteCount, 4); // 2 S doNotCite + 1 A + 1 B

  // Red pitfalls: strictly 5, score asc -> attemptsCount desc -> questionId asc
  assert.equal(sheet.redPitfalls.length, 5);
  assert.deepEqual(
    sheet.redPitfalls.map((p) => p.questionId),
    ["Q-006", "Q-003", "Q-004", "Q-008", "Q-002"]
  );
  assert.equal(sheet.redPitfalls[0].pitfallText, "不要跳过 TCP 握手");
  assert.equal(sheet.redPitfalls[0].fixOneLiner, "先说 DNS→TCP→HTTP→渲染主链");
  assert.equal(sheet.redPitfalls[1].pitfallText, "混淆冒烟与回归时机");
  assert.equal(sheet.redPitfalls[1].fixOneLiner, "冒烟卡提测门禁，回归保历史主干");

  // Top ammo: strictly S-tier && !doNotCite, !hasUnverified first, commercial before personal-experiment
  assert.deepEqual(
    sheet.topAmmo.map((a) => a.id),
    ["S-VERIFIED-COMM", "S-VERIFIED-EXP", "S-UNVERIFIED"]
  );
  assert.equal(sheet.topAmmo[2].hasUnverified, true);
  assert.deepEqual(sheet.topAmmo[2].unverifiedFlags, ["接口压测拐点待核实"]);

  // L2 buffers: exactly 5 from vault
  assert.equal(sheet.l2Buffers.length, 5);
  assert.equal(sheet.l2Buffers[0].source, "vault");
  assert.equal(sheet.l2Buffers[0].en, "First vault line.");
  assert.equal(sheet.l2Buffers[4].en, "Fifth vault line.");

  // Soft rules: global before question, Q-001 before Q-002
  const sortedGlobal = ["r2", "r4"].every((id) =>
    sheet.softRules.slice(0, 2).some((r) => r.id === id)
  );
  assert.equal(sortedGlobal, true, "Global softRules must precede question softRules");
  assert.deepEqual(
    sheet.softRules.slice(2).map((r) => r.id),
    ["r3", "r1"]
  );

  // Markdown export checks
  const md = cheatMod.formatCheatSheetMarkdown(sheet);
  assert.match(md, /## 1\. 高危红题避坑（Top ≤5）/);
  assert.match(md, /## 2\. S 级可引用项目弹药（已排除 doNotCite）/);
  assert.match(md, /## 3\. 5 句 L2 救命缓冲句/);
  assert.match(md, /## 4\. 仅了解·不扣分（active softRules）/);
  for (const id of ["Q-006", "Q-003", "Q-004", "Q-008", "Q-002"]) {
    assert.ok(md.includes(id), `Markdown missing red pitfall ${id}`);
  }
  assert.ok(!md.includes("绝密禁引项目ALPHA"), "doNotCite card leaked into Markdown!");
  assert.ok(!md.includes("绝密禁引项目BETA"), "doNotCite card leaked into Markdown!");
  assert.ok(!md.includes("A级支撑项目"), "A-tier card leaked into Markdown!");
  assert.ok(!md.includes("B级草稿项目"), "B-tier card leaked into Markdown!");
  assert.ok(md.includes("待核实"), "hasUnverified flag must surface as 待核实");
  for (const line of vaultBufferLines.slice(0, 5)) {
    assert.ok(md.includes(line.en), `Markdown missing L2 buffer: ${line.en}`);
  }
  assert.ok(!/<script/i.test(md), "Markdown must not contain <script>");
});

test("edge case: all-empty fixture falls back to 5 verbatim BUILTIN_L2_BUFFER_LINES", () => {
  const sheet = cheatMod.buildPreInterviewCheatSheet({
    questions: [],
    progressMap: {},
    ammoCards: [],
    vaultBufferLines: [],
    softRules: [],
    generatedAt: "2026-12-31T00:00:00.000Z"
  });

  assert.deepEqual(sheet.redPitfalls, []);
  assert.deepEqual(sheet.topAmmo, []);
  assert.deepEqual(sheet.softRules, []);
  assert.equal(sheet.l2Buffers.length, 5);
  assert.deepEqual(
    sheet.l2Buffers.map((b) => b.en),
    l2Mod.BUILTIN_L2_BUFFER_LINES.map((b) => b.en)
  );
  assert.ok(sheet.l2Buffers.every((b) => b.source === "builtin"));
  assert.deepEqual(sheet.isFallbackEmptyState, {
    redPitfalls: true,
    topAmmo: true,
    softRules: true
  });
});

test("edge case: orphan progress ignored, blank softRules filtered, 2000-char clamping, script neutralized", () => {
  const longText = "超长文本".repeat(500); // 2000 chars
  const sheet = cheatMod.buildPreInterviewCheatSheet({
    questions: [makeQuestion("Q-010")],
    progressMap: {
      "Q-999": makeProgress("Q-999", 0, 9), // orphan
      "Q-010": makeProgress("Q-010", 2, 1, {
        history: [
          {
            timestamp: "2026-12-30T10:00:00Z",
            engine: "mock",
            userAnswer: "ans",
            score: 2,
            verdict: "red",
            summary: "",
            missingPoints: [],
            redFlags: [`<script>alert(1)</script> ${longText}`]
          }
        ]
      })
    },
    ammoCards: [
      makeAmmoCard("DO-NOT-CITE-TRAP", {
        title: "TRAP",
        tier: "S",
        doNotCite: true,
        highlights: ["1", "2", "3", "4", "5", "6"]
      })
    ],
    guidesById: {},
    diagnosticsById: {},
    vaultBufferLines: [
      { index: 1, en: "Custom vault opener.", zh: "自定义开场" },
      { index: 2, en: "   ", zh: "空白忽略" },
      { index: 3, en: "custom vault opener.", zh: "大小写去重" }
    ],
    softRules: [
      { id: "blank", scope: "global", point: "   ", note: "should drop", createdAt: "" },
      { id: "long", scope: "global", point: "边界知识", note: longText, createdAt: "" }
    ],
    generatedAt: "2026-12-31T00:00:00.000Z"
  });

  // Orphan Q-999 excluded
  assert.deepEqual(
    sheet.redPitfalls.map((p) => p.questionId),
    ["Q-010"]
  );
  assert.ok(sheet.redPitfalls[0].pitfallText.length <= 120);

  // doNotCite trap strictly blocked
  assert.equal(sheet.topAmmo.length, 0);
  assert.equal(sheet.snapshotCounts.excludedDoNotCiteCount, 1);

  // Vault buffer deduplicated + padded to 5 with builtin
  assert.equal(sheet.l2Buffers.length, 5);
  assert.equal(sheet.l2Buffers[0].source, "vault");
  assert.equal(sheet.l2Buffers[1].source, "builtin");

  // Blank softRule filtered, long note clamped
  assert.equal(sheet.softRules.length, 1);
  assert.ok(sheet.softRules[0].note.length <= 120);

  // Markdown neutralizes <script>
  const md = cheatMod.formatCheatSheetMarkdown(sheet);
  assert.ok(!md.includes("<script>"), "Raw <script> tag must be escaped in Markdown");
  assert.ok(!md.includes("</script>"), "Raw </script> tag must be escaped in Markdown");
});

test("pitfall fallback priority: diagnostic > guide > redFlags[0] > missingPoints[0] > stem", () => {
  const sheet = cheatMod.buildPreInterviewCheatSheet({
    questions: [
      makeQuestion("Q-1", { question: "stem1" }),
      makeQuestion("Q-2", { question: "stem2" }),
      makeQuestion("Q-3", { question: "stem3" }),
      makeQuestion("Q-4", { question: "stem4" }),
      makeQuestion("Q-5", { question: "stem5" })
    ],
    progressMap: {
      "Q-1": makeProgress("Q-1", 1, 1),
      "Q-2": makeProgress("Q-2", 2, 1),
      "Q-3": makeProgress("Q-3", 3, 1, {
        history: [{ redFlags: ["红旗1"], missingPoints: ["漏点1"] }]
      }),
      "Q-4": makeProgress("Q-4", 4, 1, {
        history: [{ redFlags: [], missingPoints: ["漏点2"] }]
      }),
      "Q-5": makeProgress("Q-5", 5, 1)
    },
    ammoCards: [],
    diagnosticsById: {
      "Q-1": { questionId: "Q-1", lossReason: "诊断失分原因" }
    },
    guidesById: {
      "Q-1": { questionId: "Q-1", pitfallGuard: "详答避坑" },
      "Q-2": { questionId: "Q-2", pitfallGuard: "详答避坑2" }
    }
  });

  assert.equal(sheet.redPitfalls[0].pitfallText, "诊断失分原因");
  assert.equal(sheet.redPitfalls[1].pitfallText, "详答避坑2");
  assert.equal(sheet.redPitfalls[2].pitfallText, "红旗1");
  assert.equal(sheet.redPitfalls[3].pitfallText, "漏点2");
  assert.equal(sheet.redPitfalls[4].pitfallText, "stem5");
});

test("copyTextSafely returns { ok: false } cleanly when clipboard throws NotAllowedError", async () => {
  const prevNav = Object.getOwnPropertyDescriptor(globalThis, "navigator");
  const prevDoc = Object.getOwnPropertyDescriptor(globalThis, "document");
  try {
    Object.defineProperty(globalThis, "navigator", {
      configurable: true,
      value: {
        clipboard: {
          writeText: async () => {
            const err = new Error("Permission denied");
            err.name = "NotAllowedError";
            throw err;
          }
        }
      }
    });
    Object.defineProperty(globalThis, "document", {
      configurable: true,
      value: undefined
    });

    const res = await dailySprintMod.copyTextSafely("test payload");
    assert.equal(res.ok, false);
    assert.equal(res.method, "none");
    assert.ok(typeof res.error === "string" && res.error.length > 0);
  } finally {
    if (prevNav) Object.defineProperty(globalThis, "navigator", prevNav);
    if (prevDoc) Object.defineProperty(globalThis, "document", prevDoc);
  }
});

test("shortcuts Escape layering prioritizes shortcutDialog > cheatSheet > diff > coachOrb", () => {
  assert.deepEqual(
    shortcutsMod.resolveShortcutAction(
      { key: "Escape" },
      {
        shortcutDialogOpen: true,
        cheatSheetDialogOpen: true,
        diffDialogOpen: true,
        coachOrbOpen: true
      }
    ),
    { type: "close-top-layer", layer: "shortcuts" }
  );

  assert.deepEqual(
    shortcutsMod.resolveShortcutAction(
      { key: "Escape" },
      {
        shortcutDialogOpen: false,
        cheatSheetDialogOpen: true,
        diffDialogOpen: true,
        coachOrbOpen: true
      }
    ),
    { type: "close-top-layer", layer: "cheat-sheet" }
  );

  assert.deepEqual(
    shortcutsMod.resolveShortcutAction(
      { key: "Escape" },
      {
        shortcutDialogOpen: false,
        cheatSheetDialogOpen: false,
        diffDialogOpen: false,
        coachOrbOpen: true
      }
    ),
    { type: "close-top-layer", layer: "coach-orb" }
  );

  assert.equal(
    shortcutsMod.resolveShortcutAction(
      { key: "Escape", isComposing: true },
      { cheatSheetDialogOpen: true }
    ),
    null
  );
});

test("static security scan: zero dangerouslySetInnerHTML / alert / confirm / prompt in cheatSheet & CheatSheetModal", () => {
  const targets = [
    path.join(ROOT, "src", "cheatSheet.ts"),
    path.join(ROOT, "src", "ui", "CheatSheetModal.tsx")
  ];
  const forbidden = [
    /dangerouslySetInnerHTML/,
    /\balert\s*\(/,
    /\bconfirm\s*\(/,
    /\bprompt\s*\(/
  ];

  for (const file of targets) {
    const content = fs.readFileSync(file, "utf8");
    for (const re of forbidden) {
      assert.equal(
        re.test(content),
        false,
        `Forbidden pattern ${re} found in ${file}`
      );
    }
  }
});

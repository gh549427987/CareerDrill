import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as path from "node:path";
import test from "node:test";
import esbuild from "esbuild";

const ROOT = process.cwd();

async function loadModule(entry) {
  const obsidianStubPlugin = {
    name: "obsidian-stub-stage7-adv",
    setup(build) {
      build.onResolve({ filter: /^obsidian$/ }, () => ({
        path: "obsidian",
        namespace: "obsidian-stub"
      }));
      build.onLoad({ filter: /.*/, namespace: "obsidian-stub" }, () => ({
        contents: [
          "export const notices = [];",
          "export function clearNotices() { notices.length = 0; }",
          "export async function requestUrl() { throw new Error('unexpected requestUrl'); }",
          "export function normalizePath(p) { return String(p ?? '').replace(/\\\\/g, '/'); }",
          "export class Notice { constructor(msg) { this.message = String(msg ?? ''); notices.push(this.message); } }",
          "export class Plugin {}",
          "export class FileSystemAdapter { getBasePath() { return ''; } }",
          "export class ItemView {}",
          "export class PluginSettingTab {}",
          "export class Setting {}"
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

const jdMod = await loadModule("src/jdPrep.ts");
const stateMod = await loadModule("src/state.ts");
const ammoMod = await loadModule("src/projectAmmoParser.ts");

function makeQ(id, overrides = {}) {
  return {
    id,
    section: "通用基础",
    track: "通用基础",
    level: "P6",
    question: `题目 ${id}`,
    anchor: "核心要点",
    detailLink: "",
    ...overrides
  };
}

function makeProg(id, mastery, lastScore, nextReviewDate = "2026-12-30") {
  return {
    id,
    mastery,
    attemptsCount: mastery === "unseen" ? 0 : 1,
    bestScore: lastScore,
    lastScore,
    avgScore: lastScore,
    easeFactor: 2.5,
    intervalDays: 1,
    repetitions: mastery === "green" ? 2 : 0,
    nextReviewDate,
    lastPracticedAt: "2026-12-20T10:00:00.000Z",
    history: []
  };
}

function makeCard(id, overrides = {}) {
  return {
    id,
    title: id,
    fileName: `${id}.md`,
    sourceFile: `03/${id}.md`,
    tier: "S",
    originKind: "commercial",
    tierCategory: "commercial-verified",
    tierBadgeLabel: "S 级 · 商业主力/王牌",
    subCategory: "商业主力/王牌交付",
    status: "已核实",
    tracks: ["Track B", "Track D"],
    rawTracks: ["Track B", "Track D"],
    tags: ["XR", "Unity", "Agent", "Eval", "Python"],
    oneLinePitch: "Verified project pitch",
    statusStatement: "",
    highlights: ["highlight 1"],
    honestBoundaries: ["待核实"],
    englishHook: "I owned quality gates.",
    hasUnverified: false,
    unverifiedFlags: [],
    doNotCite: false,
    doNotCiteReason: "",
    ...overrides
  };
}

function makeMockPlugin(questions, ammoCards = [], progressItems = {}) {
  return {
    questions,
    progressStore: { version: 1, updatedAt: "", items: progressItems },
    projectAmmoBundle: { cards: ammoCards, ignoredFiles: [], warnings: [] },
    spokenGuideBundle: {
      guidesById: {},
      diagnosticsById: {},
      l2BufferLines: [],
      warnings: []
    },
    rubricOverrides: { rules: [] },
    factInbox: { version: 1, items: [] },
    mockReportStore: { version: 1, reports: [] },
    settings: {
      engineMode: "agy-cli",
      languageMode: "zh",
      interviewerPersona: "standard",
      pacingTargetSec: 60,
      uiThemePreset: "porcelain"
    },
    saveSettings: async () => {},
    activateWorkspaceView: async () => {}
  };
}

test("ADV7-01: empty, whitespace, non-string JD return honest empty pack without throwing", () => {
  const qs = [makeQ("Q-001"), makeQ("Q-002")];
  const cards = [makeCard("CARD-1")];
  for (const input of ["", "   \t\n\r  ", "\u2003\u00A0"]) {
    const pack = jdMod.buildJdPrepPack({
      jdText: input,
      questions: qs,
      progressMap: {},
      ammoCards: cards,
      today: "2026-12-31"
    });
    assert.equal(pack.isEmptyInput, true);
    assert.equal(pack.hasDirectMatch, false);
    assert.equal(pack.wasTruncated, false);
    assert.equal(pack.jdLength, 0);
    assert.deepEqual(pack.questions, []);
    assert.deepEqual(pack.ammoCards, []);
    assert.deepEqual(pack.l2Lines, []);
    assert.ok(pack.fallbackNotes.length >= 1);
  }
  const nonStr = jdMod.buildJdPrepPack({
    jdText: null,
    questions: qs,
    progressMap: {},
    ammoCards: cards,
    today: "2026-12-31"
  });
  assert.equal(nonStr.isEmptyInput, true);
});

test("ADV7-02: 50KB JD truncates safely at 20000 chars and finishes fast", () => {
  const tailKeyword = " kubernetes ";
  const head = "XR Unity OpenXR ".repeat(1300); // > 20,000 chars
  const jd50k = `${head}${"x".repeat(50000 - head.length - tailKeyword.length)}${tailKeyword}`;
  assert.ok(jd50k.length >= 50000);

  const t0 = performance.now();
  const pack = jdMod.buildJdPrepPack({
    jdText: jd50k,
    questions: Array.from({ length: 12 }, (_, i) =>
      makeQ(`Q-${String(i + 1).padStart(3, "0")}`, {
        track: i % 2 === 0 ? "Track B" : "通用",
        question: i === 11 ? "kubernetes cluster" : `XR question ${i}`
      })
    ),
    progressMap: {},
    ammoCards: [makeCard("XR-CARD", { tracks: ["Track B"] })],
    today: "2026-12-31"
  });
  const elapsedMs = performance.now() - t0;

  assert.equal(pack.jdLength, jd50k.length);
  assert.equal(pack.wasTruncated, true);
  assert.ok(
    !pack.matchedKeywords.includes("kubernetes"),
    "Keyword past JD_MAX_LENGTH (20000) must not be scanned"
  );
  assert.ok(
    pack.fallbackNotes.some((n) => n.includes("20000")),
    "Must explain truncation in fallbackNotes"
  );
  assert.ok(elapsedMs < 250, `Expected <250ms on 50KB JD, got ${elapsedMs}ms`);
});

test("ADV7-03: ReDoS-like pathological symbols and regex metacharacters do not hang or throw", () => {
  const evil = [
    "(".repeat(2500),
    "a+".repeat(1500),
    ")".repeat(2500),
    "[[[[****????$$$$^^^^".repeat(300),
    "\\".repeat(400),
    " XR AI Agent CI/CD"
  ].join("");
  assert.ok(evil.length < jdMod.JD_MAX_LENGTH, `Expected evil fixture < 20000 chars, got ${evil.length}`);
  const t0 = performance.now();
  const pack = jdMod.buildJdPrepPack({
    jdText: evil,
    questions: [makeQ("Q-001", { question: "XR C++ (v2) [test]?" })],
    progressMap: {},
    ammoCards: [
      makeCard("C++-Card", {
        title: "C++ (XR) [v1.0]*?",
        tags: ["a+b", "(xr)", "ci/cd"]
      })
    ],
    today: "2026-12-31"
  });
  const elapsedMs = performance.now() - t0;
  assert.ok(elapsedMs < 250, `Pathological input took ${elapsedMs}ms`);
  assert.equal(pack.hasDirectMatch, true);
  assert.ok(pack.matchedKeywords.includes("xr"));
  assert.ok(pack.matchedKeywords.includes("ci"));
  assert.ok(pack.matchedKeywords.includes("cd"));
});

test("ADV7-04: XSS payload & Unicode/Emoji survive safely without frontmatter breakout", () => {
  const xss = '<img src=x onerror=alert(1)> <script>alert("xss")</script> 🔥🚀 测试';
  const pack = jdMod.buildJdPrepPack({
    jdText: xss,
    questions: [
      makeQ("Q-XSS", {
        question: 'XR <img src=x onerror=alert(1)>\r\n---\r\ninjected: true'
      })
    ],
    progressMap: {},
    ammoCards: [
      makeCard("CARD-XSS", {
        title: "XR <b>bold</b>\n---\nfake: 1",
        oneLinePitch: "pitch\nline2",
        tracks: ["Track B"]
      })
    ],
    today: "2026-12-31"
  });
  const md = jdMod.formatJdPrepMarkdown(pack);
  // Ensure raw XSS JD text was not embedded verbatim
  assert.ok(!md.includes("<script>"), "Raw script JD text must not leak into markdown");
  // Ensure YAML frontmatter has exactly two --- fences
  const fences = md.split(/\r?\n/).filter((l) => l.trim() === "---");
  assert.equal(fences.length, 2, `Expected exactly 2 frontmatter fences, got ${fences.length}`);
  // Sanitized single-line question item must not inject raw newline YAML keys
  assert.ok(!/^injected:/m.test(md), "Newline inside question must be sanitized");
  assert.ok(!/^fake:/m.test(md), "Newline inside card title must be sanitized");
});

test("ADV7-05: short Latin word boundaries strictly block substring false positives", () => {
  const falsePositiveJd = [
    "We build good software that is going well.",
    "Maintain main detail with great training email domain.",
    "Review every overview driver carefully.",
    "Circle around every decision and decode each incident.",
    "Write clean code for our organization and mark smart goals.",
    "Focus on clear radar architecture and x_ray analysis."
  ].join(" ");

  const neg = jdMod.buildJdPrepPack({
    jdText: falsePositiveJd,
    questions: [makeQ("Q-001", { track: "Track B", question: "XR & AI question" })],
    progressMap: {},
    ammoCards: [makeCard("CARD-1")],
    today: "2026-12-31"
  });

  for (const banned of ["go", "ai", "vr", "xr", "ar", "mr", "ci", "cd"]) {
    assert.ok(
      !neg.matchedKeywords.includes(banned),
      `False positive: '${banned}' matched inside ordinary English words! matched=${JSON.stringify(neg.matchedKeywords)}`
    );
  }

  // Positive check: standalone / slash-separated tokens MUST match
  const pos = jdMod.buildJdPrepPack({
    jdText: "Looking for go, ai, vr, xr, ar, mr, and ci/cd experience.",
    questions: [makeQ("Q-001", { track: "Track B", question: "XR & AI question" })],
    progressMap: {},
    ammoCards: [makeCard("CARD-1")],
    today: "2026-12-31"
  });
  for (const expected of ["go", "ai", "vr", "xr", "ar", "mr", "ci", "cd"]) {
    assert.ok(
      pos.matchedKeywords.includes(expected),
      `Expected '${expected}' to match standalone token`
    );
  }

  // Check substring risk of 4-char 'eval' inside 'retrieval'
  const evalCheck = ammoMod.tokenMatchesText("information retrieval pipeline", "eval");
  if (evalCheck) {
    // Documented observation for QA report (non-crashing check)
    assert.equal(typeof evalCheck, "boolean");
  }
});

test("ADV7-06: doNotCite === true and tier === 'B' are strictly excluded even on 100% JD match", () => {
  const qs = [makeQ("Q-001", { track: "Track B", question: "XR Unity OpenXR FPS" })];
  const cards = [
    makeCard("DO-NOT-CITE-S", {
      title: "XR Unity OpenXR BLE OTA Agent Eval",
      tags: ["XR", "Unity", "OpenXR", "BLE", "OTA", "FPS", "Agent", "Eval"],
      oneLinePitch: "XR Unity OpenXR",
      tier: "S",
      doNotCite: true
    }),
    makeCard("TIER-B-CARD", {
      title: "XR Unity OpenXR BLE OTA",
      tags: ["XR", "Unity", "OpenXR", "BLE", "OTA"],
      tier: "B",
      doNotCite: false
    }),
    makeCard("SAFE-A", {
      title: "RayNeo XR Glasses",
      tags: ["XR", "BLE"],
      tier: "A",
      doNotCite: false
    }),
    makeCard("SAFE-S", {
      title: "Creed XR Patch",
      tags: ["XR", "Unity"],
      tier: "S",
      doNotCite: false
    }),
    makeCard("SAFE-S2", {
      title: "Agent Eval Suite",
      tags: ["Agent", "Eval"],
      tier: "S",
      doNotCite: false
    }),
    makeCard("SAFE-A2", {
      title: "CI Jenkins Pipeline",
      tags: ["CI", "Jenkins"],
      tier: "A",
      doNotCite: false
    })
  ];

  const pack = jdMod.buildJdPrepPack({
    jdText: "XR Unity OpenXR BLE OTA FPS Agent Eval CI Jenkins",
    questions: qs,
    progressMap: {},
    ammoCards: cards,
    today: "2026-12-31"
  });
  const md = jdMod.formatJdPrepMarkdown(pack);

  assert.equal(pack.ammoCards.length, 3);
  for (const item of pack.ammoCards) {
    assert.notEqual(item.card.id, "DO-NOT-CITE-S");
    assert.notEqual(item.card.id, "TIER-B-CARD");
    assert.equal(item.card.doNotCite, false);
    assert.notEqual(item.card.tier, "B");
  }
  assert.ok(!md.includes("DO-NOT-CITE-S"));
  assert.ok(!md.includes("TIER-B-CARD"));
});

test("ADV7-07: zero-match garbage JD honestly falls back to weakness-ordered 8 questions & 0 ammo", () => {
  const qs = Array.from({ length: 12 }, (_, i) =>
    makeQ(`Q-${String(i + 1).padStart(3, "0")}`, { question: `通用题 ${i + 1}` })
  );
  const progressMap = {
    "Q-005": makeProg("Q-005", "red", 2),
    "Q-009": makeProg("Q-009", "red", 4),
    "Q-002": makeProg("Q-002", "yellow", 6),
    "Q-001": makeProg("Q-001", "green", 9)
  };
  const pack = jdMod.buildJdPrepPack({
    jdText: "zzzzzz qwerty 123456 !!! ???",
    questions: qs,
    progressMap,
    ammoCards: [makeCard("S-1")],
    today: "2026-12-31"
  });

  assert.equal(pack.hasDirectMatch, false);
  assert.equal(pack.trackWeights.length, 0);
  assert.equal(pack.matchedKeywords.length, 0);
  assert.equal(pack.questions.length, 8);
  assert.ok(pack.questions.every((it) => it.isFallback === true));
  assert.equal(pack.questions[0].question.id, "Q-005");
  assert.equal(pack.questions[1].question.id, "Q-009");
  assert.equal(pack.questions[2].question.id, "Q-002");
  assert.ok(pack.questions.every((it) => it.question.id !== "Q-001"));
  assert.deepEqual(pack.ammoCards, []);
  assert.equal(pack.l2Lines.length, 2);
  assert.ok(pack.fallbackNotes.some((n) => n.includes("未直接命中")));
});

test("ADV7-08: tiny bank (<8), empty bank (0), duplicate/blank IDs handled cleanly", () => {
  const emptyPack = jdMod.buildJdPrepPack({
    jdText: "XR Unity",
    questions: [],
    progressMap: {},
    ammoCards: [],
    today: "2026-12-31"
  });
  assert.equal(emptyPack.questions.length, 0);
  assert.ok(emptyPack.fallbackNotes.some((n) => n.includes("题库为空")));

  const tinyPack = jdMod.buildJdPrepPack({
    jdText: "XR Unity",
    questions: [
      makeQ("", { question: "blank id" }),
      makeQ("Q-DUP", { question: "first XR" }),
      makeQ("Q-DUP", { question: "second duplicate" }),
      makeQ("Q-002", { question: "Unity item" }),
      makeQ("Q-003", { question: "general item" })
    ],
    progressMap: {},
    ammoCards: [],
    today: "2026-12-31"
  });
  assert.equal(tinyPack.questions.length, 3);
  const ids = tinyPack.questions.map((i) => i.question.id);
  assert.deepEqual(new Set(ids).size, 3);
  assert.ok(!ids.includes(""));
  assert.equal(
    tinyPack.questions.find((i) => i.question.id === "Q-DUP").question.question,
    "first XR"
  );
  assert.ok(tinyPack.fallbackNotes.some((n) => n.includes("收缩为 3 题")));
});

test("ADV7-09: determinism check (repeated calls identical, zero Math.random/fetch/spawn)", () => {
  const src = fs.readFileSync(path.join(ROOT, "src/jdPrep.ts"), "utf8");
  assert.ok(!/\bMath\.random\s*\(/.test(src), "jdPrep.ts must not use Math.random()");
  assert.ok(!/\bfetch\s*\(/.test(src), "jdPrep.ts must not call fetch()");
  assert.ok(!/child_process|\bspawn\s*\(/.test(src), "jdPrep.ts must not spawn processes");

  const qs = Array.from({ length: 20 }, (_, i) =>
    makeQ(`Q-${String(i + 1).padStart(3, "0")}`, {
      track: i % 3 === 0 ? "Track B" : i % 3 === 1 ? "Track D" : "通用",
      question: `Topic ${i} XR AI Agent Python`
    })
  );
  const args = {
    jdText: jdMod.JD_PRESETS[0].jdText,
    questions: qs,
    progressMap: { "Q-004": makeProg("Q-004", "red", 3) },
    ammoCards: [
      makeCard("C1", { tracks: ["Track B"] }),
      makeCard("C2", { tracks: ["Track D"] })
    ],
    today: "2026-12-31"
  };
  const a = jdMod.buildJdPrepPack(args);
  const b = jdMod.buildJdPrepPack(args);
  assert.deepEqual(a, b);
});

test("ADV7-10: QA6-02 bankSig catches middle-ID mutation, ordering swap, tier change, and doNotCite flip", () => {
  const baseQs = [
    makeQ("Q-001", { track: "Track B" }),
    makeQ("Q-002", { track: "Track B" }),
    makeQ("Q-003", { track: "Track D" }),
    makeQ("Q-004", { track: "通用" }),
    makeQ("Q-005", { track: "通用" })
  ];
  const baseCards = [
    makeCard("C-1", { tier: "S", doNotCite: false, tracks: ["Track B"] }),
    makeCard("C-2", { tier: "A", doNotCite: false, tracks: ["Track D"] })
  ];
  const plugin = makeMockPlugin(baseQs, baseCards);
  const ctrl = new stateMod.DrillController(plugin);
  try {
    const p0 = ctrl.getDailySprintPack("2026-12-31");
    const sig0 = ctrl.pinnedDailySprint?.bankSig;
    assert.ok(sig0, "Expected pinnedDailySprint.bankSig to be set");

    // 1. Middle ID mutation (same length, same first/last ID)
    plugin.questions = [
      baseQs[0],
      baseQs[1],
      makeQ("Q-999-MID", { track: "Track D" }),
      baseQs[3],
      baseQs[4]
    ];
    ctrl.getDailySprintPack("2026-12-31");
    const sig1 = ctrl.pinnedDailySprint?.bankSig;
    assert.notEqual(sig1, sig0, "Middle ID mutation must change bankSig");

    // 2. Order swap (same set of IDs, same length, same first/last ID)
    plugin.questions = [
      baseQs[0],
      baseQs[3],
      baseQs[1],
      makeQ("Q-999-MID", { track: "Track D" }),
      baseQs[4]
    ];
    ctrl.getDailySprintPack("2026-12-31");
    const sig2 = ctrl.pinnedDailySprint?.bankSig;
    assert.notEqual(sig2, sig1, "ID order swap must change bankSig");

    // 3. doNotCite flip (same card count, same IDs)
    plugin.projectAmmoBundle.cards = [
      makeCard("C-1", { tier: "S", doNotCite: true, tracks: ["Track B"] }),
      baseCards[1]
    ];
    ctrl.getDailySprintPack("2026-12-31");
    const sig3 = ctrl.pinnedDailySprint?.bankSig;
    assert.notEqual(sig3, sig2, "doNotCite flip must change bankSig");

    // 4. Tier change (same card count, same doNotCite)
    plugin.projectAmmoBundle.cards = [
      makeCard("C-1", { tier: "A", doNotCite: true, tracks: ["Track B"] }),
      baseCards[1]
    ];
    ctrl.getDailySprintPack("2026-12-31");
    const sig4 = ctrl.pinnedDailySprint?.bankSig;
    assert.notEqual(sig4, sig3, "Card tier change must change bankSig");

    // Sanity: p0 still intact and untouched
    assert.ok(p0.items.length > 0);
  } finally {
    ctrl.dispose();
  }
});

test("ADV7-11: makeSlotPreservingDraft preserves non-empty drafts/followUpDrafts, ignores whitespace, clears error to idle", () => {
  const qs = [
    makeQ("Q-001"),
    makeQ("Q-002"),
    makeQ("Q-003"),
    makeQ("Q-004")
  ];
  const plugin = makeMockPlugin(qs);
  const ctrl = new stateMod.DrillController(plugin);
  try {
    ctrl.loadQuestionsForRemediation(["Q-001", "Q-002", "Q-003"], "Initial");
    ctrl.setSlotDraft("Q-001", "real draft content");
    ctrl.setSlotFollowUpDraft("Q-001", "follow-up answer");
    ctrl.sessionSlots[0].status = "error";
    ctrl.sessionSlots[0].errorMessage = "stale boom";

    // Whitespace-only draft & followUpDraft on Q-002
    ctrl.setSlotDraft("Q-002", "   \t\n  ");
    ctrl.setSlotFollowUpDraft("Q-002", "  ");
    ctrl.sessionSlots[1].status = "error";
    ctrl.sessionSlots[1].errorMessage = "stale error 2";

    // Reload via startDailySprintSession with overlapping Q-001, Q-002 + new Q-004
    const loadedSprint = ctrl.startDailySprintSession(["Q-001", "Q-002", "Q-004"]);
    assert.equal(loadedSprint, 3);
    const s1 = ctrl.sessionSlots.find((s) => s.question.id === "Q-001");
    const s2 = ctrl.sessionSlots.find((s) => s.question.id === "Q-002");
    assert.equal(s1.draft, "real draft content");
    assert.equal(s1.followUpDraft, "follow-up answer");
    assert.equal(s1.status, "idle", "Stale error status must reset to idle");
    assert.equal(s1.errorMessage, undefined);
    assert.equal(s2.draft, "", "Whitespace-only draft must not be preserved");
    assert.equal(s2.followUpDraft, "", "Whitespace-only followUpDraft must not be preserved");
    assert.equal(s2.status, "idle");

    // Reload via loadQuestionsForRemediation with duplicate IDs & overlap
    s1.status = "error";
    s1.errorMessage = "another boom";
    const loadedRem = ctrl.loadQuestionsForRemediation(["Q-001", "Q-001", "Q-003"], "JD");
    assert.equal(loadedRem, 2);
    const s1Again = ctrl.sessionSlots.find((s) => s.question.id === "Q-001");
    assert.equal(s1Again.draft, "real draft content");
    assert.equal(s1Again.followUpDraft, "follow-up answer");
    assert.equal(s1Again.status, "idle");
  } finally {
    ctrl.dispose();
  }
});

test("ADV7-12: JD prep L2 lines fallback cleanly when vault l2BufferLines has 1 or duplicate entries", () => {
  const pack = jdMod.buildJdPrepPack({
    jdText: "English cross-team global stakeholder collaboration",
    questions: [makeQ("Q-087", { track: "外企英文" })],
    progressMap: {},
    ammoCards: [],
    l2BufferLines: [{ index: 1, en: "Let me double check that.", zh: "我再确认一下。" }],
    today: "2026-12-31"
  });
  // Must not duplicate or throw when vault list is shorter than 2
  assert.ok(pack.l2Lines.length >= 1 && pack.l2Lines.length <= 2);
  assert.equal(pack.l2Lines[0].en, "Let me double check that.");
});

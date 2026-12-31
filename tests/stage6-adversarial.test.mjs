import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as path from "node:path";
import test from "node:test";
import esbuild from "esbuild";

const ROOT = process.cwd();

async function loadModule(entry) {
  const obsidianStubPlugin = {
    name: "obsidian-stub-stage6-adv",
    setup(build) {
      build.onResolve({ filter: /^obsidian$/ }, () => ({
        path: "obsidian",
        namespace: "obsidian-stub"
      }));
      build.onLoad({ filter: /.*/, namespace: "obsidian-stub" }, () => ({
        contents: [
          "export async function requestUrl() { throw new Error('unexpected requestUrl'); }",
          "export function normalizePath(p) { return String(p ?? '').replace(/\\\\/g, '/'); }",
          "export class Notice { constructor(msg) { this.message = String(msg ?? ''); Notice.history.push(this.message); } }",
          "Notice.history = [];",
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

const sprintMod = await loadModule("src/dailySprint.ts");
const stateMod = await loadModule("src/state.ts");
const mockMod = await loadModule("src/mockInterview.ts");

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

function makeProg(id, mastery, lastScore, nextReviewDate = "2026-12-30", overrides = {}) {
  return {
    id,
    mastery,
    attemptsCount: 1,
    bestScore: lastScore,
    lastScore,
    avgScore: lastScore,
    easeFactor: 2.5,
    intervalDays: 1,
    repetitions: mastery === "green" ? 2 : 0,
    nextReviewDate,
    lastPracticedAt: "2026-12-20T10:00:00.000Z",
    history: [],
    ...overrides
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
    tracks: ["Track B"],
    rawTracks: ["Track B"],
    tags: ["Creed", "libUE4.so"],
    oneLinePitch: "Creed offline patch",
    statusStatement: "",
    highlights: ["64B patch"],
    honestBoundaries: ["待核实"],
    englishHook: "I fixed a crash on two PICO devices.",
    hasUnverified: false,
    unverifiedFlags: [],
    doNotCite: false,
    doNotCiteReason: "",
    ...overrides
  };
}

function makeMockPlugin(questions, progressItems = {}, ammoCards = []) {
  return {
    questions,
    progressStore: { items: progressItems },
    projectAmmoBundle: { cards: ammoCards },
    spokenGuideBundle: { guidesById: {}, diagnosticsById: {}, l2BufferLines: [] },
    factInbox: { items: [] },
    rubricOverrides: { rules: [] },
    mockReportStore: { reports: [] },
    settings: {
      engineMode: "agy-cli",
      dataFolder: "_drill_data",
      interviewerPersona: "strict-lead",
      defaultTargetDurationSec: 60,
      defaultLanguageMode: "zh",
      uiThemePreset: "porcelain",
      autoWriteDailyLog: false,
      autoSyncDashboard: false
    },
    app: { vault: { adapter: { exists: async () => false } }, workspace: { openLinkText() {} } },
    async saveSettings() {},
    async persistProgress() {},
    async persistInbox() {},
    async persistRubricOverrides() {},
    async persistMockReports() {},
    async reloadAllData() {},
    async activateWorkspaceView() {}
  };
}

/* ============================================================================
 * 1. buildDailySprintPack adversarial matrix
 * ============================================================================ */

test("ADV-01: empty bank & nullish/duplicate IDs produce zero duplicates and safe metadata", () => {
  const empty = sprintMod.buildDailySprintPack({
    questions: [],
    progressMap: {},
    ammoCards: [],
    today: "2026-12-31"
  });
  assert.equal(empty.targetCount, 0);
  assert.equal(empty.items.length, 0);

  // Duplicate IDs + empty ID entry in input bank
  const dupBank = [
    makeQ("", { question: "invalid blank id" }),
    makeQ("Q-001", { question: "first Q-001" }),
    makeQ("Q-001", { question: "duplicate Q-001" }),
    makeQ("Q-002", { question: "first Q-002" }),
    makeQ("Q-002", { question: "duplicate Q-002" }),
    makeQ("Q-053", { track: "Track B", question: "Creed" }),
    makeQ("Q-053", { track: "Track B", question: "Creed dup" })
  ];
  const pack = sprintMod.buildDailySprintPack({
    questions: dupBank,
    progressMap: {
      "Q-001": makeProg("Q-001", "red", 2, "2026-12-20"),
      "Q-002": makeProg("Q-002", "red", 3, "2026-12-20")
    },
    ammoCards: [makeCard("Creed", { tracks: ["Track B"] })],
    today: "2026-12-31"
  });
  assert.equal(pack.targetCount, 3);
  assert.equal(pack.items.length, 3);
  const ids = pack.items.map((i) => i.question.id);
  assert.equal(new Set(ids).size, 3);
  assert.ok(!ids.includes(""));
  // Must keep first occurrence
  const q1 = pack.items.find((i) => i.question.id === "Q-001");
  assert.equal(q1.question.question, "first Q-001");
});

test("ADV-02: 1/2/3-question banks shrink gracefully and never throw or duplicate", () => {
  for (const n of [1, 2, 3]) {
    const qs = Array.from({ length: n }, (_, i) =>
      makeQ(`Q-${String(i + 1).padStart(3, "0")}`)
    );
    const pack = sprintMod.buildDailySprintPack({
      questions: qs,
      progressMap: {},
      ammoCards: [],
      today: "2026-12-31"
    });
    assert.equal(pack.targetCount, n);
    assert.equal(pack.items.length, n);
    assert.equal(new Set(pack.items.map((i) => i.question.id)).size, n);
  }
});

test("ADV-03: all-green bank rotates deterministically across days with zero Math.random()", () => {
  const qs = Array.from({ length: 12 }, (_, i) =>
    makeQ(`Q-${String(i + 1).padStart(3, "0")}`, {
      track: i === 10 ? "Track B" : i === 11 ? "外企英文" : "通用基础"
    })
  );
  const prog = {};
  for (const q of qs) {
    prog[q.id] = makeProg(q.id, "green", 9, "2027-02-01");
  }
  const dayA1 = sprintMod.buildDailySprintPack({
    questions: qs,
    progressMap: prog,
    ammoCards: [],
    today: "2026-12-31"
  });
  const dayA2 = sprintMod.buildDailySprintPack({
    questions: qs,
    progressMap: prog,
    ammoCards: [],
    today: "2026-12-31"
  });
  assert.deepEqual(
    dayA1.items.map((i) => i.question.id),
    dayA2.items.map((i) => i.question.id)
  );
  assert.equal(dayA1.items.length, 4);

  const uniqueSets = new Set();
  for (let d = 1; d <= 10; d++) {
    const dt = `2027-01-${String(d).padStart(2, "0")}`;
    const p = sprintMod.buildDailySprintPack({
      questions: qs,
      progressMap: prog,
      ammoCards: [],
      today: dt
    });
    assert.equal(new Set(p.items.map((i) => i.question.id)).size, 4);
    uniqueSets.add(p.items.map((i) => i.question.id).join("|"));
  }
  assert.ok(uniqueSets.size >= 2, `Expected rotation, got ${uniqueSets.size}`);

  // Confirm zero Math.random() anywhere in executable code
  const src = fs.readFileSync(path.join(ROOT, "src/dailySprint.ts"), "utf8");
  const stripped = src
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/\/\/[^\n]*/g, "");
  assert.doesNotMatch(stripped, /Math\.random\s*\(/);
});

test("ADV-04: custom rankAmmoFn attempting to leak doNotCite=true S-tier card is STILL blocked", () => {
  const forbidden = makeCard("秘密禁用卡", {
    tier: "S",
    tracks: ["Track B"],
    doNotCite: true,
    doNotCiteReason: "严禁引用"
  });
  const qs = [
    makeQ("Q-001"),
    makeQ("Q-002"),
    makeQ("Q-053", { track: "Track B", question: "Creed 离线" }),
    makeQ("Q-087", { track: "外企英文" })
  ];
  let receivedCards = [];
  const pack = sprintMod.buildDailySprintPack({
    questions: qs,
    progressMap: {
      "Q-001": makeProg("Q-001", "red", 1),
      "Q-002": makeProg("Q-002", "red", 2)
    },
    ammoCards: [forbidden],
    today: "2026-12-31",
    rankAmmoFn: (_q, _g, cards) => {
      receivedCards = cards;
      // Malicious ranker tries to return forbidden card anyway
      return [{ card: forbidden, score: 999, reasons: ["forced"] }];
    }
  });
  // Allowlist BEFORE ranking must have stripped it
  assert.equal(receivedCards.length, 0);
  // Defense-in-depth AFTER ranking must also block it
  for (const item of pack.items) {
    assert.equal(item.linkedAmmo, undefined);
  }
});

test("ADV-05: invalid today string falls back safely to YYYY-MM-DD local date", () => {
  const qs = [makeQ("Q-001")];
  for (const badDate of ["", "not-a-date", "2026/12/31", "2026-1-5"]) {
    const pack = sprintMod.buildDailySprintPack({
      questions: qs,
      progressMap: {},
      ammoCards: [],
      today: badDate
    });
    assert.match(pack.date, /^\d{4}-\d{2}-\d{2}$/);
  }
});

test("ADV-06: malformed, epoch, future, and midnight timestamps in progress calculation", () => {
  const localMidnightStart = new Date(2026, 11, 31, 0, 0, 0, 1);
  const localMidnightEnd = new Date(2026, 11, 31, 23, 59, 59, 999);
  const localPrevSec = new Date(2026, 11, 30, 23, 59, 59, 999);
  const localNextSec = new Date(2027, 0, 1, 0, 0, 0, 1);

  assert.equal(
    sprintMod.isTimestampOnLocalDate(localMidnightStart.toISOString(), "2026-12-31"),
    true
  );
  assert.equal(
    sprintMod.isTimestampOnLocalDate(localMidnightEnd.toISOString(), "2026-12-31"),
    true
  );
  assert.equal(
    sprintMod.isTimestampOnLocalDate(localPrevSec.toISOString(), "2026-12-31"),
    false
  );
  assert.equal(
    sprintMod.isTimestampOnLocalDate(localNextSec.toISOString(), "2026-12-31"),
    false
  );

  // Epoch, malformed, future, whitespace, non-string
  assert.equal(
    sprintMod.isTimestampOnLocalDate("1970-01-01T00:00:00.000Z", "2026-12-31"),
    false
  );
  assert.equal(
    sprintMod.isTimestampOnLocalDate("2099-01-01T12:00:00.000Z", "2026-12-31"),
    false
  );
  assert.equal(sprintMod.isTimestampOnLocalDate("", "2026-12-31"), false);
  assert.equal(sprintMod.isTimestampOnLocalDate("   ", "2026-12-31"), false);
  assert.equal(sprintMod.isTimestampOnLocalDate("NaN", "2026-12-31"), false);
  assert.equal(sprintMod.isTimestampOnLocalDate(null, "2026-12-31"), false);
  assert.equal(sprintMod.isTimestampOnLocalDate(undefined, "2026-12-31"), false);
  assert.equal(sprintMod.isTimestampOnLocalDate(123456789, "2026-12-31"), false);
});

test("ADV-07: XSS & unicode/emoji payloads in question titles and ammo cards pass through unmutated without crashing", () => {
  const xss = '<img src=x onerror=alert(1)>';
  const emoji = "🔥🚀 面试官问你：怎么办？";
  const qs = [
    makeQ("Q-001", { question: `${xss} ${emoji}` }),
    makeQ("Q-002", { question: "2".repeat(500) }),
    makeQ("Q-053", { track: "Track B", question: `${xss} Creed` }),
    makeQ("Q-087", { track: "外企英文", question: "Explain trade-offs with 💪" })
  ];
  const card = makeCard("XSS-CARD", {
    title: `${xss} Creed`,
    tracks: ["Track B"],
    tags: ["Creed"]
  });
  const pack = sprintMod.buildDailySprintPack({
    questions: qs,
    progressMap: {},
    ammoCards: [card],
    today: "2026-12-31"
  });
  assert.equal(pack.items.length, 4);
  assert.ok(pack.items.some((i) => i.question.question.includes(xss)));
  const bd = pack.items.find((i) => i.question.id === "Q-053");
  assert.equal(bd.linkedAmmo?.title, `${xss} Creed`);
});

/* ============================================================================
 * 2. copyTextSafely failure modes
 * ============================================================================ */

test("ADV-08: copyTextSafely gracefully handles writeText throw + execCommand missing/throws/false", async () => {
  const origNavDesc = Object.getOwnPropertyDescriptor(globalThis, "navigator");
  const origDocDesc = Object.getOwnPropertyDescriptor(globalThis, "document");
  const restore = () => {
    if (origNavDesc) Object.defineProperty(globalThis, "navigator", origNavDesc);
    else delete globalThis.navigator;
    if (origDocDesc) Object.defineProperty(globalThis, "document", origDocDesc);
    else delete globalThis.document;
  };

  const makeBody = () => {
    const nodes = [];
    return {
      nodes,
      appendChild(el) {
        el.parentNode = this;
        nodes.push(el);
      },
      removeChild(el) {
        const idx = nodes.indexOf(el);
        if (idx >= 0) nodes.splice(idx, 1);
        el.parentNode = null;
      }
    };
  };

  try {
    // Case A: writeText throws + execCommand missing
    const bodyA = makeBody();
    Object.defineProperty(globalThis, "navigator", {
      configurable: true,
      value: { clipboard: { writeText: async () => { throw new Error("denied"); } } }
    });
    Object.defineProperty(globalThis, "document", {
      configurable: true,
      value: {
        body: bodyA,
        createElement: () => ({ value: "", style: {}, setAttribute() {}, focus() {}, select() {} })
      }
    });
    const resA = await sprintMod.copyTextSafely("payload A");
    assert.equal(resA.ok, false);
    assert.equal(resA.method, "none");
    assert.equal(bodyA.nodes.length, 0, "textarea must be cleaned up");

    // Case B: writeText throws + execCommand throws
    const bodyB = makeBody();
    Object.defineProperty(globalThis, "document", {
      configurable: true,
      value: {
        body: bodyB,
        createElement: () => ({ value: "", style: {}, setAttribute() {}, focus() {}, select() {} }),
        execCommand: () => { throw new Error("exec boom"); }
      }
    });
    const resB = await sprintMod.copyTextSafely("payload B");
    assert.equal(resB.ok, false);
    assert.equal(resB.method, "none");
    assert.equal(resB.error, "exec boom");
    assert.equal(bodyB.nodes.length, 0, "textarea must be cleaned up on throw");

    // Case C: writeText throws + execCommand returns false
    const bodyC = makeBody();
    Object.defineProperty(globalThis, "document", {
      configurable: true,
      value: {
        body: bodyC,
        createElement: () => ({ value: "", style: {}, setAttribute() {}, focus() {}, select() {} }),
        execCommand: () => false
      }
    });
    const resC = await sprintMod.copyTextSafely("payload C");
    assert.equal(resC.ok, false);
    assert.equal(resC.method, "none");
    assert.equal(bodyC.nodes.length, 0, "textarea must be cleaned up on false");

    // Case D: neither navigator nor document exists
    Object.defineProperty(globalThis, "navigator", { configurable: true, value: undefined });
    Object.defineProperty(globalThis, "document", { configurable: true, value: undefined });
    const resD = await sprintMod.copyTextSafely("payload D");
    assert.equal(resD.ok, false);
    assert.equal(resD.method, "none");
  } finally {
    restore();
  }
});

/* ============================================================================
 * 3. pinnedDailySprint anti-drift via real DrillController
 * ============================================================================ */

test("ADV-09: pinnedDailySprint keeps exact 4 IDs when a Red item turns Green and bumps doneCount", () => {
  const qs = [
    makeQ("Q-001"),
    makeQ("Q-002"),
    makeQ("Q-003"),
    makeQ("Q-053", { track: "Track B", question: "Creed patch" }),
    makeQ("Q-087", { track: "外企英文" })
  ];
  const progressItems = {
    "Q-001": makeProg("Q-001", "red", 2, "2026-12-20"),
    "Q-002": makeProg("Q-002", "red", 3, "2026-12-20"),
    "Q-003": makeProg("Q-003", "red", 4, "2026-12-20")
  };
  const ammoCards = [makeCard("Creed", { tracks: ["Track B"] })];
  const ctrl = new stateMod.DrillController(
    makeMockPlugin(qs, progressItems, ammoCards)
  );

  const pack1 = ctrl.getDailySprintPack("2026-12-31");
  const ids1 = pack1.items.map((i) => i.question.id);
  assert.equal(ids1.length, 4);
  const prog1 = ctrl.getDailySprintProgress(pack1, "2026-12-31");
  assert.equal(prog1.doneCount, 0);

  // Flip Q-001 from red -> green with today's local timestamp
  const todayLocalTs = new Date(2026, 11, 31, 10, 30, 0).toISOString();
  ctrl.plugin.progressStore.items["Q-001"] = makeProg(
    "Q-001",
    "green",
    9,
    "2027-01-10",
    {
      lastPracticedAt: todayLocalTs,
      history: [{ timestamp: todayLocalTs, score: 9, verdict: "green" }]
    }
  );

  const pack2 = ctrl.getDailySprintPack("2026-12-31");
  const ids2 = pack2.items.map((i) => i.question.id);
  // Anti-drift: EXACT same 4 IDs pinned!
  assert.deepEqual(ids2, ids1);
  // Mastery badge reflects live updated state
  const updatedQ1 = pack2.items.find((i) => i.question.id === "Q-001");
  assert.equal(updatedQ1.mastery, "green");
  // Progress bumps from 0 -> 1
  const prog2 = ctrl.getDailySprintProgress(pack2, "2026-12-31");
  assert.equal(prog2.doneCount, 1);

  // Changing date invalidates pin cleanly and recomposes
  const packNextDay = ctrl.getDailySprintPack("2027-01-01");
  assert.equal(packNextDay.date, "2027-01-01");

  // Changing bank length invalidates pin cleanly
  ctrl.plugin.questions = [qs[0], qs[1]];
  const packShrunk = ctrl.getDailySprintPack("2027-01-01");
  assert.equal(packShrunk.targetCount, 2);
  assert.equal(packShrunk.items.length, 2);

  // Explicit invalidation works too
  ctrl.invalidateDailySprintPack();
  const packReloaded = ctrl.getDailySprintPack("2027-01-01");
  assert.equal(packReloaded.targetCount, 2);

  ctrl.dispose();
});

test("ADV-10: loadQuestionsForRemediation handles duplicate/unknown IDs cleanly", () => {
  const qs = [makeQ("Q-001"), makeQ("Q-002")];
  const ctrl = new stateMod.DrillController(makeMockPlugin(qs, {}, []));

  assert.equal(ctrl.loadQuestionsForRemediation(["Q-999", "Q-888"]), 0);
  const loaded = ctrl.loadQuestionsForRemediation(["Q-002", "Q-002", "Q-999", "Q-001"]);
  assert.equal(loaded, 2);
  assert.deepEqual(
    ctrl.sessionSlots.map((s) => s.question.id),
    ["Q-002", "Q-001"]
  );
  assert.equal(ctrl.activeSlotIndex, 0);
  assert.equal(ctrl.jumpToQuestionId("MISSING-999"), false);
  ctrl.dispose();
});

/* ============================================================================
 * 4. F-03 formatAttemptScoreValue edge matrix
 * ============================================================================ */

test("ADV-11: F-03 formatAttemptScoreValue handles undefined, null, '', NaN, 0, 10 accurately", () => {
  const diffSrc = fs.readFileSync(
    path.join(ROOT, "src/ui/AnswerDiffPanel.tsx"),
    "utf8"
  );
  const match = diffSrc.match(
    /function formatAttemptScoreValue\(raw: unknown\): string \{([\s\S]*?)\n\}/
  );
  assert.ok(match, "formatAttemptScoreValue must exist in src/ui/AnswerDiffPanel.tsx");
  const fn = new Function("raw", match[1]);

  assert.equal(fn(undefined), "—");
  assert.equal(fn(null), "—");
  assert.equal(fn(""), "—");
  assert.equal(fn(NaN), "—");
  assert.equal(fn(Infinity), "—");
  assert.equal(fn(-Infinity), "—");
  assert.equal(fn(0), "0");
  assert.equal(fn(10), "10");
  assert.equal(fn("8"), "8");
  assert.equal(fn("bad"), "—");
});

/* ============================================================================
 * 5. Mock report Markdown XSS/unicode & formatting safety
 * ============================================================================ */

test("ADV-12: formatMockReportMarkdown handles XSS payloads & 20KB answer cleanly", () => {
  const tpl = mockMod.getMockTemplate("track-b-xr-hw");
  const big = "A".repeat(20 * 1024);
  const report = mockMod.generateMockReport({
    id: "MOCK-ADV",
    template: tpl,
    selectionNote: "adv",
    slots: [
      {
        question: makeQ("Q-053", { track: "Track B", question: '<img src=x onerror=alert(1)>' }),
        draft: big,
        followUpDraft: "",
        status: "done",
        showAnchor: false,
        currentFollowUpQuestion: "",
        evalRounds: [
          {
            round: 1,
            isFollowUp: false,
            promptQuestion: "Q-053",
            userAnswer: big,
            engineLabel: "Mock",
            durationSec: 60,
            timestamp: "2026-12-31T10:00:00.000Z",
            evalResult: {
              score: 3,
              verdict: "red",
              summary: "需要补强 <script>alert(1)</script>",
              hit_points: [],
              missing_points: ["缺少量化指标"],
              bonus_reminders: [],
              red_flags: [],
              corrections: [],
              follow_up_question: "",
              ideal_answer_zh: "",
              ideal_answer_en: "",
              extracted_facts: []
            }
          }
        ]
      }
    ],
    startedAt: "2026-12-31T09:50:00.000Z",
    finishedAt: new Date("2026-12-31T10:00:00.000Z"),
    durationPlannedSec: 1800,
    durationUsedSec: 600,
    earlySubmit: true,
    dataFolder: "_drill_data"
  });
  const md = mockMod.formatMockReportMarkdown(report);
  assert.ok(md.startsWith("---\n"));
  assert.ok(md.includes("Q-053"));
  assert.ok(md.includes("缺少量化指标"));
});

import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as path from "node:path";
import test from "node:test";
import esbuild from "esbuild";

const ROOT = process.cwd();

async function loadModule(entry) {
  const obsidianStubPlugin = {
    name: "obsidian-stub-stage6",
    setup(build) {
      build.onResolve({ filter: /^obsidian$/ }, () => ({
        path: "obsidian",
        namespace: "obsidian-stub"
      }));
      build.onLoad({ filter: /.*/, namespace: "obsidian-stub" }, () => ({
        contents: [
          "export async function requestUrl() { throw new Error('unexpected requestUrl'); }",
          "export function normalizePath(p) { return String(p ?? '').replace(/\\\\/g, '/'); }",
          "export class Notice { constructor(msg) { this.message = String(msg ?? ''); } }",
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

// DDT-01: Empty question bank
test("DDT-01: empty question bank returns targetCount=0 and empty items safely", () => {
  const pack = sprintMod.buildDailySprintPack({
    questions: [],
    progressMap: {},
    ammoCards: [],
    today: "2026-12-31"
  });
  assert.equal(pack.date, "2026-12-31");
  assert.equal(pack.targetCount, 0);
  assert.deepEqual(pack.items, []);
  assert.ok(pack.fallbackNotes.some((n) => n.includes("为空")));

  const prog = sprintMod.computeDailySprintProgress(pack, {}, undefined, "2026-12-31");
  assert.equal(prog.doneCount, 0);
  assert.equal(prog.totalCount, 0);
  assert.equal(prog.percent, 0);
  assert.equal(prog.isAllDone, false);
});

// DDT-02: Small bank (1 / 2 / 3 questions) gracefully shrinks with zero duplicates
test("DDT-02: small banks of 1, 2, 3 questions shrink cleanly without duplicates", () => {
  for (const size of [1, 2, 3]) {
    const qs = Array.from({ length: size }, (_, i) =>
      makeQ(`Q-00${i + 1}`, {
        track: i === 2 ? "Track B" : "通用基础"
      })
    );
    const pack = sprintMod.buildDailySprintPack({
      questions: qs,
      progressMap: {},
      ammoCards: [makeCard("Creed")],
      today: "2026-12-31"
    });
    assert.equal(pack.targetCount, size);
    assert.equal(pack.items.length, size);
    const ids = new Set(pack.items.map((it) => it.question.id));
    assert.equal(ids.size, size);
    assert.ok(pack.fallbackNotes.some((n) => n.includes("收缩")));
  }
});

// DDT-03: 0 red questions falls back yellow -> unseen -> green with honest notes
test("DDT-03: zero red questions falls back yellow -> unseen -> green with isFallback=true", () => {
  const qs = [
    makeQ("Q-001"),
    makeQ("Q-002"),
    makeQ("Q-003"),
    makeQ("Q-053", { track: "Track B", question: "Creed 离线修复" }),
    makeQ("Q-087", { track: "外企英文" })
  ];
  const progressMap = {
    "Q-001": makeProg("Q-001", "yellow", 6, "2026-12-30"),
    "Q-002": makeProg("Q-002", "green", 9, "2027-01-10"),
    "Q-053": makeProg("Q-053", "green", 8, "2027-01-10"),
    "Q-087": makeProg("Q-087", "green", 8, "2027-01-10")
  };
  const pack = sprintMod.buildDailySprintPack({
    questions: qs,
    progressMap,
    ammoCards: [makeCard("Creed", { tracks: ["Track B"] })],
    today: "2026-12-31"
  });
  assert.equal(pack.items.length, 4);
  const redSlots = pack.items.filter((i) => i.slotKind === "red-overdue");
  assert.equal(redSlots.length, 2);
  assert.ok(redSlots.every((i) => i.isFallback === true));
  const pickedMasteries = redSlots.map((i) => i.mastery);
  assert.deepEqual(pickedMasteries, ["yellow", "unseen"]);
  assert.ok(pack.fallbackNotes.length > 0);
});

// DDT-04: All green bank still returns 4 unique items in deterministic order
test("DDT-04: all-green 10-question bank picks 4 unique items without crashing or looping", () => {
  const qs = Array.from({ length: 10 }, (_, i) =>
    makeQ(`Q-0${10 + i}`, {
      track: i === 5 ? "Track B" : i === 9 ? "外企英文" : "通用基础"
    })
  );
  const progressMap = {};
  for (const q of qs) {
    progressMap[q.id] = makeProg(q.id, "green", 9, "2027-01-15");
  }
  const pack = sprintMod.buildDailySprintPack({
    questions: qs,
    progressMap,
    ammoCards: [makeCard("Creed", { tracks: ["Track B"] })],
    today: "2026-12-31"
  });
  assert.equal(pack.targetCount, 4);
  assert.equal(pack.items.length, 4);
  assert.equal(new Set(pack.items.map((i) => i.question.id)).size, 4);
  assert.ok(pack.items.some((i) => i.isFallback));
});

// DDT-05: Heavily overlapping candidate pools strictly deduplicate
test("DDT-05: overlapping red + Track D + Q-087 candidate never duplicates in sprint pack", () => {
  const qs = [
    makeQ("Q-087", { track: "Track D", section: "外企英文", question: "moss eval" }),
    makeQ("Q-001"),
    makeQ("Q-002"),
    makeQ("Q-003"),
    makeQ("Q-004")
  ];
  const progressMap = {
    "Q-087": makeProg("Q-087", "red", 1, "2026-12-20"),
    "Q-001": makeProg("Q-001", "red", 2, "2026-12-20")
  };
  const pack = sprintMod.buildDailySprintPack({
    questions: qs,
    progressMap,
    ammoCards: [makeCard("moss", { tracks: ["Track D"], tags: ["moss"] })],
    today: "2026-12-31"
  });
  assert.equal(pack.items.length, 4);
  const ids = pack.items.map((i) => i.question.id);
  assert.equal(new Set(ids).size, 4);
  assert.equal(ids.filter((id) => id === "Q-087").length, 1);
  // Rhythm: red items before unseen/green items
  assert.equal(pack.items[0].mastery, "red");
  assert.equal(pack.items[1].mastery, "red");
});

// DDT-06: Strict doNotCite exclusion BEFORE ranking
test("DDT-06: doNotCite S-tier ammo cards are strictly excluded from linkedAmmo and selection", () => {
  const qs = [
    makeQ("Q-001"),
    makeQ("Q-002"),
    makeQ("Q-053", { track: "Track B", question: "运营数据中台问题" }),
    makeQ("Q-070", { track: "Track D", question: "moss 权限收敛" }),
    makeQ("Q-087", { track: "外企英文" })
  ];
  const progressMap = {
    "Q-001": makeProg("Q-001", "red", 1, "2026-12-20"),
    "Q-002": makeProg("Q-002", "red", 2, "2026-12-20"),
    "Q-053": makeProg("Q-053", "red", 3, "2026-12-20"),
    "Q-070": makeProg("Q-070", "green", 8, "2027-01-05")
  };
  const forbiddenCard = makeCard("运营数据中台", {
    tracks: ["Track B"],
    tags: ["运营数据中台"],
    doNotCite: true,
    doNotCiteReason: "待确认 · 严禁面试引用"
  });

  // Case A: only doNotCite card exists -> must fall back honestly with NO linkedAmmo
  const packOnlyForbidden = sprintMod.buildDailySprintPack({
    questions: qs,
    progressMap,
    ammoCards: [forbiddenCard],
    today: "2026-12-31"
  });
  for (const item of packOnlyForbidden.items) {
    assert.notEqual(item.linkedAmmo?.id, "运营数据中台");
    assert.equal(item.linkedAmmo, undefined);
  }
  const bdFallbackSlot = packOnlyForbidden.items.find(
    (i) => i.slotKind === "track-bd-ammo"
  );
  assert.ok(bdFallbackSlot);
  assert.equal(bdFallbackSlot.isFallback, true);

  // Case B: forbidden Track B card + valid Track D card -> MUST pick Track D card (moss)
  const validMoss = makeCard("moss", {
    tracks: ["Track D"],
    tags: ["moss"],
    doNotCite: false
  });
  const packWithValid = sprintMod.buildDailySprintPack({
    questions: qs,
    progressMap,
    ammoCards: [forbiddenCard, validMoss],
    today: "2026-12-31"
  });
  const bdValidSlot = packWithValid.items.find(
    (i) => i.slotKind === "track-bd-ammo"
  );
  assert.ok(bdValidSlot);
  assert.equal(bdValidSlot.question.id, "Q-070");
  assert.equal(bdValidSlot.linkedAmmo?.id, "moss");
  assert.equal(bdValidSlot.isFallback, false);
});

// DDT-07: Same-day determinism vs next-day rotation (zero Math.random)
test("DDT-07: same-day calls are 100% deterministic; different dates rotate tied buckets", () => {
  const qs = Array.from({ length: 14 }, (_, i) =>
    makeQ(`Q-${String(i + 1).padStart(3, "0")}`)
  );
  qs.push(makeQ("Q-053", { track: "Track B", question: "Creed" }));
  qs.push(makeQ("Q-086", { track: "外企英文" }));
  qs.push(makeQ("Q-087", { track: "外企英文" }));
  const progressMap = {};
  for (let i = 1; i <= 14; i++) {
    const id = `Q-${String(i).padStart(3, "0")}`;
    progressMap[id] = makeProg(id, "red", 2, "2026-12-20");
  }
  const ammoCards = [makeCard("Creed", { tracks: ["Track B"] })];

  // Same day repeated
  const p1 = sprintMod.buildDailySprintPack({
    questions: qs,
    progressMap,
    ammoCards,
    today: "2026-12-31"
  });
  const p2 = sprintMod.buildDailySprintPack({
    questions: qs,
    progressMap,
    ammoCards,
    today: "2026-12-31"
  });
  assert.deepEqual(
    p1.items.map((i) => i.question.id),
    p2.items.map((i) => i.question.id)
  );

  // Confirm across a range of days we observe deterministic rotation
  const seenSignatures = new Set();
  for (let day = 1; day <= 15; day++) {
    const dStr = `2027-01-${String(day).padStart(2, "0")}`;
    const p = sprintMod.buildDailySprintPack({
      questions: qs,
      progressMap,
      ammoCards,
      today: dStr
    });
    assert.equal(new Set(p.items.map((i) => i.question.id)).size, 4);
    seenSignatures.add(p.items.map((i) => i.question.id).join(","));
  }
  assert.ok(
    seenSignatures.size >= 2,
    `Expected date-seeded rotation across 15 days, got only ${seenSignatures.size}`
  );

  // Static audit: src/dailySprint.ts must NOT use Math.random()
  const srcText = fs.readFileSync(
    path.join(ROOT, "src", "dailySprint.ts"),
    "utf8"
  );
  assert.doesNotMatch(
    srcText.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/[^\n]*/g, ""),
    /Math\.random\s*\(/
  );
});

// DDT-08: Malformed & local midnight timestamps
test("DDT-08: malformed timestamps are ignored safely and midnight uses local date (not UTC slice)", () => {
  const localToday = new Date(2026, 11, 31, 0, 5, 0); // 2026-12-31 00:05:00 local
  const localYesterday = new Date(2026, 11, 30, 23, 55, 0); // 2026-12-30 23:55:00 local
  const todayStr = sprintMod.formatLocalDate(localToday);
  assert.equal(todayStr, "2026-12-31");

  const pack = {
    date: todayStr,
    targetCount: 4,
    fallbackNotes: [],
    items: [
      { question: makeQ("Q-001"), slotKind: "red-overdue", slotLabel: "红题攻坚", mastery: "red", isFallback: false },
      { question: makeQ("Q-002"), slotKind: "red-overdue", slotLabel: "红题攻坚", mastery: "red", isFallback: false },
      { question: makeQ("Q-003"), slotKind: "track-bd-ammo", slotLabel: "Track B/D", mastery: "yellow", isFallback: false },
      { question: makeQ("Q-004"), slotKind: "foreign-l2", slotLabel: "外企 L2", mastery: "unseen", isFallback: false }
    ]
  };

  const progressMap = {
    "Q-001": makeProg("Q-001", "red", 2, "2026-12-30", {
      lastPracticedAt: localToday.toISOString(),
      history: []
    }),
    "Q-002": makeProg("Q-002", "red", 3, "2026-12-30", {
      lastPracticedAt: localYesterday.toISOString(),
      history: []
    }),
    "Q-003": makeProg("Q-003", "yellow", 6, "2026-12-30", {
      lastPracticedAt: "not-a-valid-date",
      history: [{ timestamp: "" }, { timestamp: "bad-ts" }]
    }),
    "Q-004": makeProg("Q-004", "unseen", 0, "2026-12-30", {
      lastPracticedAt: undefined,
      history: [{ timestamp: localToday.toISOString() }]
    })
  };

  const prog = sprintMod.computeDailySprintProgress(
    pack,
    progressMap,
    new Set(),
    todayStr
  );
  assert.deepEqual(prog.completedIds.sort(), ["Q-001", "Q-004"]);
  assert.equal(prog.doneCount, 2);
  assert.equal(prog.totalCount, 4);
  assert.equal(prog.percent, 50);
  assert.equal(prog.isAllDone, false);

  // Session completion Set overrides stale progress map
  const withSession = sprintMod.computeDailySprintProgress(
    pack,
    progressMap,
    new Set(["Q-002", "Q-003"]),
    todayStr
  );
  assert.equal(withSession.doneCount, 4);
  assert.equal(withSession.isAllDone, true);
  assert.equal(withSession.percent, 100);
});

// DDT-09: copyTextSafely handles clipboard resolve, reject -> execCommand fallback, and total failure
test("DDT-09: copyTextSafely handles clipboard resolve, execCommand fallback, and total failure without rejecting", async () => {
  const origNavDesc = Object.getOwnPropertyDescriptor(globalThis, "navigator");
  const origDocDesc = Object.getOwnPropertyDescriptor(globalThis, "document");

  const restore = () => {
    if (origNavDesc) Object.defineProperty(globalThis, "navigator", origNavDesc);
    else delete globalThis.navigator;
    if (origDocDesc) Object.defineProperty(globalThis, "document", origDocDesc);
    else delete globalThis.document;
  };

  try {
    // 1. Primary clipboard.writeText succeeds
    let captured = "";
    Object.defineProperty(globalThis, "navigator", {
      configurable: true,
      value: {
        clipboard: {
          writeText: async (text) => {
            captured = text;
          }
        }
      }
    });
    const r1 = await sprintMod.copyTextSafely("# Report\nok");
    assert.equal(r1.ok, true);
    assert.equal(r1.method, "clipboard");
    assert.equal(captured, "# Report\nok");

    // 2. clipboard rejects -> execCommand fallback succeeds
    let removed = false;
    Object.defineProperty(globalThis, "navigator", {
      configurable: true,
      value: {
        clipboard: {
          writeText: async () => {
            throw new Error("permission denied");
          }
        }
      }
    });
    const fakeTextarea = {
      value: "",
      style: {},
      parentNode: null,
      setAttribute() {},
      focus() {},
      select() {}
    };
    Object.defineProperty(globalThis, "document", {
      configurable: true,
      value: {
        body: {
          appendChild(el) {
            el.parentNode = this;
          },
          removeChild() {
            removed = true;
          }
        },
        createElement() {
          return fakeTextarea;
        },
        execCommand(cmd) {
          return cmd === "copy";
        }
      }
    });
    const r2 = await sprintMod.copyTextSafely("fallback text");
    assert.equal(r2.ok, true);
    assert.equal(r2.method, "execCommand");
    assert.equal(removed, true);

    // 3. Both fail -> returns { ok: false, method: "none" } cleanly
    Object.defineProperty(globalThis, "document", {
      configurable: true,
      value: {
        body: {
          appendChild(el) {
            el.parentNode = this;
          },
          removeChild() {}
        },
        createElement() {
          return fakeTextarea;
        },
        execCommand() {
          return false;
        }
      }
    });
    const r3 = await sprintMod.copyTextSafely("fail text");
    assert.equal(r3.ok, false);
    assert.equal(r3.method, "none");
    assert.ok(r3.error);
  } finally {
    restore();
  }
});

// DDT-10: Zero-weakness MockInterviewReport produces valid Markdown and clean empty weaknesses
test("DDT-10: zero-weakness MockInterviewReport formats cleanly with no weaknesses", () => {
  const tpl = mockMod.getMockTemplate("track-b-xr-hw");
  const report = mockMod.generateMockReport({
    id: "MOCK-PASS",
    template: tpl,
    selectionNote: "test",
    slots: [
      {
        question: makeQ("Q-053", { track: "Track B" }),
        draft: "done",
        followUpDraft: "",
        status: "done",
        showAnchor: false,
        currentFollowUpQuestion: "",
        evalRounds: [
          {
            round: 1,
            isFollowUp: false,
            promptQuestion: "Q-053",
            userAnswer: "Creed 64B patch verified on two PICO devices.",
            engineLabel: "Mock",
            durationSec: 40,
            timestamp: "2026-12-31T10:00:00.000Z",
            evalResult: {
              score: 9,
              verdict: "green",
              summary: "稳健",
              hit_points: ["64B patch"],
              missing_points: [],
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
  assert.equal(report.weaknesses.length, 0);
  const md = mockMod.formatMockReportMarkdown(report);
  assert.ok(md.startsWith("---\n"));
  assert.ok(md.includes("Q-053"));
  assert.ok(md.includes("无 ≤5 分高危短板"));
});

// DDT-11: Static hygiene & missing questionId handling checks
test("DDT-11: Stage 6 UI components pass security/a11y/dialog hygiene checks", () => {
  const stripComments = (src) =>
    src
      .replace(/\{\/\*[\s\S]*?\*\/\}/g, "")
      .replace(/\/\*[\s\S]*?\*\//g, "")
      .replace(/\/\/[^\n]*/g, "");

  for (const rel of [
    "src/dailySprint.ts",
    "src/ui/DailySprintCard.tsx",
    "src/ui/MockInterviewTab.tsx",
    "src/ui/SidebarApp.tsx",
    "src/ui/primitives.tsx",
    "src/ui/AnswerDiffPanel.tsx"
  ]) {
    const clean = stripComments(fs.readFileSync(path.join(ROOT, rel), "utf8"));
    assert.doesNotMatch(clean, /<select\b/, `${rel} contains naked <select>`);
    assert.doesNotMatch(
      clean,
      /\b(?:window\.)?(?:alert|confirm|prompt)\(/,
      `${rel} contains native dialog`
    );
    assert.doesNotMatch(
      clean,
      /dangerouslySetInnerHTML/,
      `${rel} contains dangerouslySetInnerHTML`
    );
  }

  const mockTab = fs.readFileSync(
    path.join(ROOT, "src/ui/MockInterviewTab.tsx"),
    "utf8"
  );
  assert.match(mockTab, /clearTimeout\(copyTimerRef\.current\)/);
  assert.match(mockTab, /role="status"/);
  assert.match(mockTab, /role="alert"/);
  assert.match(mockTab, /当前题库中未找到/);
});

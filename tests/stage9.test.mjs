import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as path from "node:path";
import test from "node:test";
import esbuild from "esbuild";

const ROOT = process.cwd();

async function loadModule(entry) {
  const obsidianStubPlugin = {
    name: "obsidian-stub-stage9",
    setup(build) {
      build.onResolve({ filter: /^obsidian$/ }, () => ({
        path: "obsidian",
        namespace: "obsidian-stub"
      }));
      build.onLoad({ filter: /.*/, namespace: "obsidian-stub" }, () => ({
        contents: [
          "export const notices = [];",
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

const fluencyMod = await loadModule("src/fluencyAnalyzer.ts");
const streakMod = await loadModule("src/streakTracker.ts");
const stateMod = await loadModule("src/state.ts");

function makeQ(id, overrides = {}) {
  return {
    id,
    section: "通用基础",
    track: "Track B",
    level: "P6",
    question: `题目 ${id}`,
    anchor: "核心结论",
    detailLink: "",
    detailNote: "",
    detailHeading: "",
    ...overrides
  };
}

function makeMockPlugin(questions, progressItems = {}) {
  return {
    questions,
    progressStore: { version: 1, updatedAt: "", items: progressItems },
    projectAmmoBundle: { cards: [], ignoredFiles: [], warnings: [] },
    spokenGuideBundle: {
      guidesById: {},
      diagnosticsById: {},
      l2BufferLines: [],
      warnings: []
    },
    rubricOverrides: { version: 1, updatedAt: "", rules: [] },
    factInbox: { version: 1, updatedAt: "", items: [] },
    mockReportStore: { version: 1, updatedAt: "", reports: [] },
    settings: {
      engineMode: "llm-api",
      apiFormat: "openai-compatible",
      apiBaseUrl: "http://localhost:0/v1",
      apiKey: "test-key",
      apiModel: "test-model",
      apiTemperature: 0.2,
      interviewerPersona: "friendly-lead",
      defaultTargetDurationSec: 60,
      defaultLanguageMode: "zh",
      uiThemePreset: "porcelain",
      autoSyncDashboard: false,
      autoWriteDailyLog: false,
      dataFolder: "_drill_data"
    },
    manifest: { id: "career-drill" },
    app: {
      vault: { adapter: { exists: async () => false } },
      workspace: { openLinkText: () => {} }
    },
    getPluginAbsDir: () => ROOT,
    getVaultBasePath: () => "",
    saveSettings: async () => {},
    persistProgress: async () => {},
    persistInbox: async () => {},
    persistRubricOverrides: async () => {},
    persistMockReports: async () => {},
    reloadAllData: async () => {}
  };
}

test("DDT-01: legitimate English 'like' usages produce zero false positives", () => {
  const samples = [
    "KrabAgent works like a proxy between client and runner.",
    "I would like to explain the root cause first.",
    "We use tools like Jenkins and scripts like Python in CI/CD.",
    "I'd like to share the Creeds latency baseline."
  ];
  for (const s of samples) {
    const res = fluencyMod.analyzeSpokenFluency(s, 30);
    assert.equal(res.totalFillers, 0, `Expected 0 fillers for: "${s}", got ${JSON.stringify(res.fillerHits)}`);
  }
});

test("DDT-02: genuine English fillers caught while substrings (summary/human/umbrella) are ignored", () => {
  const fillerText =
    "It was, like, um, really flaky, uh, you know, basically sort of broken.";
  const res = fluencyMod.analyzeSpokenFluency(fillerText, 30);
  const tokens = new Set(res.fillerHits.map((h) => h.token));
  for (const expected of ["like", "um", "uh", "you know", "basically", "sort of"]) {
    assert.ok(tokens.has(expected), `Missing expected filler "${expected}" in ${JSON.stringify(res.fillerHits)}`);
  }

  const cleanSubstrings =
    "The human readable summary sits under an umbrella harness with sum checks and uh-oh alert labels.";
  const cleanRes = fluencyMod.analyzeSpokenFluency(cleanSubstrings, 30);
  assert.equal(
    cleanRes.totalFillers,
    0,
    `Substrings must not trigger fillers: ${JSON.stringify(cleanRes.fillerHits)}`
  );
});

test("DDT-03: single Chinese sequential '先...然后...', '核心就是', and '那个项目' produce 0 false positives", () => {
  const samples = [
    "先定位 A9210 报错，然后复现并核对指标。",
    "核心就是分层定位端到端延迟尖刺。",
    "那个项目我们在 RayNeo 上做了基线验证。"
  ];
  for (const s of samples) {
    const res = fluencyMod.analyzeSpokenFluency(s, 30);
    assert.equal(
      res.totalFillers,
      0,
      `Expected 0 fillers for "${s}", got ${JSON.stringify(res.fillerHits)}`
    );
  }
});

test("DDT-04: genuine Chinese fillers detected across all 7 monitored tokens", () => {
  const text = "然后呢，然后就是呃那个，其实吧怎么说呢，嗯。";
  const res = fluencyMod.analyzeSpokenFluency(text, 30);
  const tokens = new Set(res.fillerHits.map((h) => h.token));
  for (const expected of ["然后", "就是", "呃", "那个", "其实吧", "怎么说呢", "嗯"]) {
    assert.ok(
      tokens.has(expected),
      `Missing Chinese filler "${expected}" in ${JSON.stringify(res.fillerHits)}`
    );
  }
  // Idiomatic acknowledgement "嗯哼" should not be counted
  assert.equal(fluencyMod.analyzeSpokenFluency("嗯哼", 20).totalFillers, 0);
});

test("DDT-05: pace calculation strictly suppressed below 10s or invalid durationSec", () => {
  const text = "测".repeat(120);
  const invalidDurations = [0, 5, 9.9, -3, NaN, Infinity, -Infinity, undefined, null];
  for (const d of invalidDurations) {
    const res = fluencyMod.analyzeSpokenFluency(text, d);
    assert.equal(res.paceAvailable, false, `duration=${String(d)} should disable pace`);
    assert.equal(res.zhCpm, null);
    assert.equal(res.enWpm, null);
    assert.equal(res.paceBand, "unavailable");
    assert.equal(res.paceFeedback, "");
    assert.equal(Number.isNaN(res.fillerDensityPer100), false);
  }
});

test("DDT-06: Chinese pace bands around 220 CPM midpoint (fast / golden / slow)", () => {
  const fast = fluencyMod.analyzeSpokenFluency("测".repeat(300), 60);
  assert.equal(fast.paceAvailable, true);
  assert.equal(fast.paceBand, "fast");
  assert.equal(fast.paceFeedback, "语速偏快");
  assert.equal(fast.primaryPaceLabel, "300 字/分");

  const golden = fluencyMod.analyzeSpokenFluency("测".repeat(220), 60);
  assert.equal(golden.paceAvailable, true);
  assert.equal(golden.paceBand, "golden");
  assert.equal(golden.paceFeedback, "黄金口述语速");
  assert.equal(golden.primaryPaceLabel, "220 字/分");

  const slow = fluencyMod.analyzeSpokenFluency("测".repeat(120), 60);
  assert.equal(slow.paceAvailable, true);
  assert.equal(slow.paceBand, "slow");
  assert.equal(slow.paceFeedback, "偏慢或停顿多");
  assert.equal(slow.primaryPaceLabel, "120 字/分");
});

test("DDT-07: empty / punctuation-only / digit-only inputs never produce NaN or pace", () => {
  for (const input of ["", "   ", "，。？！…---", "12345 67890"]) {
    const res = fluencyMod.analyzeSpokenFluency(input, 30);
    assert.equal(res.effectiveUnits, 0);
    assert.equal(res.totalFillers, 0);
    assert.equal(res.fillerDensityPer100, 0);
    assert.equal(res.paceAvailable, false);
    assert.equal(res.paceBand, "unavailable");
  }
});

test("DDT-08: local midnight date grouping handles consecutive local days accurately", () => {
  const dec30Late = new Date(2026, 11, 30, 23, 59, 59).toISOString();
  const dec31Early = new Date(2026, 11, 31, 0, 0, 1).toISOString();
  const store = {
    version: 1,
    updatedAt: "",
    items: {
      "Q-001": {
        id: "Q-001",
        mastery: "green",
        attemptsCount: 2,
        bestScore: 8,
        lastScore: 8,
        avgScore: 6,
        easeFactor: 2.5,
        intervalDays: 3,
        repetitions: 2,
        nextReviewDate: "2027-01-03",
        lastPracticedAt: dec31Early,
        history: [
          { timestamp: dec30Late, score: 4 },
          { timestamp: dec31Early, score: 8 }
        ]
      }
    }
  };
  const stats = streakMod.computeStreakStats(store, "2026-12-31");
  assert.equal(stats.currentStreakDays, 2);
  assert.equal(stats.bestStreakDays, 2);
  assert.equal(stats.activeDaysLast14.length, 14);
  assert.equal(stats.activeDaysLast14[12].date, "2026-12-30");
  assert.equal(stats.activeDaysLast14[12].active, true);
  assert.equal(stats.activeDaysLast14[13].date, "2026-12-31");
  assert.equal(stats.activeDaysLast14[13].isToday, true);
  assert.equal(stats.redToGreenCount, 1);
});

test("DDT-09: malformed and future timestamps are safely ignored without throwing", () => {
  const store = {
    version: 1,
    updatedAt: "",
    items: {
      "Q-BAD": {
        id: "Q-BAD",
        mastery: "yellow",
        attemptsCount: 1,
        bestScore: 6,
        lastScore: 6,
        avgScore: 6,
        easeFactor: 2.5,
        intervalDays: 1,
        repetitions: 0,
        nextReviewDate: "2027-01-01",
        lastPracticedAt: "2099-01-01T00:00:00.000Z",
        history: [
          { timestamp: "", score: 6 },
          { timestamp: "bad-date", score: 6 },
          { timestamp: null, score: 6 },
          { timestamp: undefined, score: 6 },
          { timestamp: "2099-01-01T00:00:00.000Z", score: 8 },
          { timestamp: "2026-02-31", score: 9 }
        ]
      }
    }
  };
  const stats = streakMod.computeStreakStats(store, "2026-12-31");
  assert.equal(stats.currentStreakDays, 0);
  assert.equal(stats.bestStreakDays, 0);
  assert.equal(stats.activeDaysCountLast14, 0);
  assert.equal(stats.activeDaysLast14.length, 14);
});

test("DDT-10: yesterday practiced keeps currentStreak alive; gap resets to 0 while preserving bestStreak", () => {
  const iso = (y, m, d) => new Date(y, m - 1, d, 12, 0, 0).toISOString();
  const aliveStore = {
    version: 1,
    updatedAt: "",
    items: {
      "Q-001": {
        id: "Q-001",
        history: [
          { timestamp: iso(2026, 12, 29), score: 7 },
          { timestamp: iso(2026, 12, 30), score: 8 }
        ]
      }
    }
  };
  const alive = streakMod.computeStreakStats(aliveStore, "2026-12-31");
  assert.equal(alive.currentStreakDays, 2);
  assert.equal(alive.bestStreakDays, 2);

  const gapStore = {
    version: 1,
    updatedAt: "",
    items: {
      "Q-001": {
        id: "Q-001",
        history: [{ timestamp: iso(2026, 12, 29), score: 7 }]
      }
    }
  };
  const gapped = streakMod.computeStreakStats(gapStore, "2026-12-31");
  assert.equal(gapped.currentStreakDays, 0);
  assert.equal(gapped.bestStreakDays, 1);
});

test("DDT-11: redToGreenCount strictly matches min <= 5 and best/max >= 8 with finite scores", () => {
  const makeItem = (id, scores, bestScore) => ({
    id,
    bestScore,
    history: scores.map((score, i) => ({
      timestamp: new Date(2026, 11, 20 + i, 12, 0, 0).toISOString(),
      score
    }))
  });
  const store = {
    version: 1,
    updatedAt: "",
    items: {
      "Q-1": makeItem("Q-1", [4, 8], 8),
      "Q-2": makeItem("Q-2", [5, 9], 9),
      "Q-3": makeItem("Q-3", [8, 4, 8], 8),
      "Q-4": makeItem("Q-4", [6, 9], 9),
      "Q-5": makeItem("Q-5", [3, 7], 7),
      "Q-6": { id: "Q-6", bestScore: 9, history: [] },
      "Q-7": makeItem("Q-7", [NaN, 8], 8),
      "Q-8": makeItem("Q-8", [4, NaN], NaN)
    }
  };
  const stats = streakMod.computeStreakStats(store, "2026-12-31");
  assert.equal(stats.redToGreenCount, 3);
  assert.deepEqual(stats.redToGreenIds, ["Q-1", "Q-2", "Q-3"]);
});

test("DDT-12: unsavedDraftCache enforces 100-entry LRU eviction across batch/load entry points", () => {
  const questions = Array.from({ length: 105 }, (_, i) =>
    makeQ(`Q-${String(i + 1).padStart(3, "0")}`)
  );
  const plugin = makeMockPlugin(questions);
  const ctrl = new stateMod.DrillController(plugin);
  ctrl.sessionSize = 1;
  // Isolate LRU test from smart picker randomly re-selecting Q-002
  ctrl.setSectionFilter("NONE");
  ctrl.sessionSlots = [];

  // Cache Q-001 through Q-100 in exact order via loadQuestion + loadQuestionsForRemediation
  for (let i = 0; i < 100; i++) {
    const q = questions[i];
    ctrl.loadQuestion(q);
    ctrl.setSlotDraft(q.id, `draft-${q.id}`);
    ctrl.loadQuestionsForRemediation(["Q-105"], "占位切卷");
  }
  assert.equal(ctrl.unsavedDraftCacheSize, 100);

  // Touch Q-001 to refresh LRU recency (eviction target becomes Q-002!)
  ctrl.loadQuestion(questions[0]);
  assert.equal(ctrl.currentSlot.draft, "draft-Q-001");
  assert.equal(ctrl.currentSlot.draftAutoRestored, true);

  // Now cache Q-101 -> evicts Q-002, keeps Q-001 and Q-101
  ctrl.loadQuestion(questions[100]);
  ctrl.setSlotDraft("Q-101", "draft-Q-101");
  ctrl.loadQuestionsForRemediation(["Q-105"], "占位切卷");

  assert.equal(ctrl.unsavedDraftCacheSize, 100);

  ctrl.loadQuestion(questions[1]); // Q-002 should have been evicted
  assert.equal(ctrl.currentSlot.draft, "");
  assert.ok(!ctrl.currentSlot.draftAutoRestored);

  ctrl.loadQuestion(questions[0]); // Q-001 should still exist
  assert.equal(ctrl.currentSlot.draft, "draft-Q-001");
  assert.equal(ctrl.currentSlot.draftAutoRestored, true);

  ctrl.loadQuestion(questions[100]); // Q-101 should exist
  assert.equal(ctrl.currentSlot.draft, "draft-Q-101");
  assert.equal(ctrl.currentSlot.draftAutoRestored, true);
});

test("DDT-13: resetSlotChain, submitSlot, and emptying draft prevent zombie drafts across all 4 batch methods", () => {
  const qs = [
    makeQ("Q-001"),
    makeQ("Q-002"),
    makeQ("Q-003"),
    makeQ("Q-004"),
    makeQ("Q-005")
  ];
  const progressItems = {
    "Q-002": {
      id: "Q-002",
      mastery: "red",
      attemptsCount: 1,
      bestScore: 3,
      lastScore: 3,
      avgScore: 3,
      easeFactor: 2.5,
      intervalDays: 1,
      repetitions: 0,
      nextReviewDate: "2026-12-30",
      lastPracticedAt: "2026-12-20T10:00:00.000Z",
      history: []
    }
  };
  const plugin = makeMockPlugin(qs, progressItems);
  const ctrl = new stateMod.DrillController(plugin);
  ctrl.startNewSession(2, true);
  ctrl.loadQuestion(qs[0]);
  ctrl.setSlotDraft("Q-001", "我在 Creed v45→v70 里先锁帧率基线");

  // Cycle through ALL 4 batch replacement entry points
  ctrl.startNewSession(2, true);
  ctrl.startRedDrillSession(5);
  ctrl.startDailySprintSession();
  ctrl.loadQuestionsForRemediation(["Q-003"], "模考短板复刷");

  // Return to Q-001 -> draft must auto-restore with flag set
  ctrl.loadQuestion(qs[0]);
  assert.equal(ctrl.currentSlot.draft, "我在 Creed v45→v70 里先锁帧率基线");
  assert.equal(ctrl.currentSlot.draftAutoRestored, true);

  // Explicit reset clears vault
  ctrl.resetSlotChain("Q-001");
  ctrl.startNewSession(2, true);
  ctrl.loadQuestion(qs[0]);
  assert.equal(ctrl.currentSlot.draft, "");
  assert.ok(!ctrl.currentSlot.draftAutoRestored);

  // Manual deletion clears vault
  ctrl.setSlotDraft("Q-001", "temp draft");
  ctrl.startNewSession(2, true);
  ctrl.loadQuestion(qs[0]);
  assert.equal(ctrl.currentSlot.draft, "temp draft");
  ctrl.setSlotDraft("Q-001", "");
  ctrl.startNewSession(2, true);
  ctrl.loadQuestion(qs[0]);
  assert.equal(ctrl.currentSlot.draft, "");
  assert.ok(!ctrl.currentSlot.draftAutoRestored);

  // submitSlot clears vault entry for submitted main draft (no zombie restore)
  ctrl.setSlotDraft("Q-001", "已提交作答不应复活");
  // Stub pumpQueue so no real HTTP/CLI executes during pure unit test
  ctrl.pumpQueue = () => {};
  ctrl.submitSlot("Q-001", false, false);
  ctrl.startNewSession(2, true);
  ctrl.loadQuestion(qs[0]);
  assert.equal(ctrl.currentSlot.draft, "");
  assert.ok(!ctrl.currentSlot.draftAutoRestored);
});

test("DDT-14: XSS payloads, 5000-char ReDoS timing (<50ms), and strict ProgressStore immutability", () => {
  const payload =
    "<script>alert(1)</script> <img src=x onerror=alert(1)> " +
    "先查 logcat，然后就是呃那个，It was, like, um, really flaky. ".repeat(120);
  const t0 = performance.now();
  const res = fluencyMod.analyzeSpokenFluency(payload, 120);
  const elapsed = performance.now() - t0;
  assert.ok(elapsed < 50, `analyzeSpokenFluency took ${elapsed.toFixed(2)}ms (must be < 50ms)`);
  assert.ok(res.totalFillers > 0);
  assert.equal(res.paceAvailable, true);

  const store = {
    version: 1,
    updatedAt: "2026-12-30T10:00:00.000Z",
    items: {
      "Q-001": {
        id: "Q-001",
        mastery: "green",
        attemptsCount: 2,
        bestScore: 9,
        lastScore: 9,
        avgScore: 6.5,
        easeFactor: 2.5,
        intervalDays: 3,
        repetitions: 2,
        nextReviewDate: "2027-01-02",
        lastPracticedAt: new Date(2026, 11, 30, 12, 0, 0).toISOString(),
        history: [
          { timestamp: new Date(2026, 11, 29, 12, 0, 0).toISOString(), score: 4 },
          { timestamp: new Date(2026, 11, 30, 12, 0, 0).toISOString(), score: 9 }
        ]
      }
    }
  };
  const before = JSON.stringify(store);
  const stats = streakMod.computeStreakStats(store, "2026-12-31");
  const after = JSON.stringify(store);
  assert.equal(before, after, "computeStreakStats MUST NOT mutate ProgressStore");
  assert.equal(stats.redToGreenCount, 1);
  assert.equal(stats.currentStreakDays, 2);
});

test("GJ-05: package.json and manifest.json version are in sync and >= 4.1.0", () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, "package.json"), "utf8"));
  const manifest = JSON.parse(
    fs.readFileSync(path.join(ROOT, "manifest.json"), "utf8")
  );
  assert.equal(pkg.version, manifest.version);
  const [maj, min] = String(pkg.version).split(".").map(Number);
  assert.ok(maj > 4 || (maj === 4 && min >= 1), `Expected version >= 4.1.0, got ${pkg.version}`);
});

test("Stage 9 QA/Coach regressions: chronological red-to-green, malformed ts exclusion, fresh-slot followUpDraft, 也就是说, non-string input", () => {
  // 1) Chronological red-to-green (5->8 counts, 9->4 regression ignored, malformed/future excluded)
  const dt = (d) => new Date(2026, 11, d, 12, 0, 0).toISOString();
  const store = {
    version: 1,
    updatedAt: "",
    items: {
      "Q-REG": {
        id: "Q-REG",
        bestScore: 9,
        history: [
          { timestamp: dt(28), score: 9 },
          { timestamp: dt(30), score: 4 }
        ]
      },
      "Q-REC": {
        id: "Q-REC",
        bestScore: 8,
        history: [
          { timestamp: dt(27), score: 5 },
          { timestamp: dt(30), score: 8 }
        ]
      },
      "Q-OOB": {
        id: "Q-OOB",
        bestScore: 9,
        history: [
          { timestamp: dt(30), score: 4 },
          { timestamp: dt(25), score: 9 }
        ]
      },
      "Q-BADTS": {
        id: "Q-BADTS",
        bestScore: 9,
        history: [
          { timestamp: "invalid-date", score: 3 },
          { timestamp: dt(30), score: 9 }
        ]
      },
      "Q-FUTTS": {
        id: "Q-FUTTS",
        bestScore: 9,
        history: [
          { timestamp: dt(28), score: 4 },
          { timestamp: "2099-01-01T00:00:00.000Z", score: 9 }
        ]
      }
    }
  };
  const streak = streakMod.computeStreakStats(store, "2026-12-31");
  assert.equal(streak.redToGreenCount, 1);
  assert.deepEqual(streak.redToGreenIds, ["Q-REC"]);

  // 2) Fluency: 也就是说 whitelisted on 1st occurrence & non-string {} guarded safely
  const connRes = fluencyMod.analyzeSpokenFluency(
    "也就是说我们要先把延迟尖刺复现出来。",
    20
  );
  assert.equal(connRes.totalFillers, 0);

  const objRes = fluencyMod.analyzeSpokenFluency({}, 30);
  assert.equal(objRes.effectiveUnits, 0);
  assert.equal(objRes.totalFillers, 0);
  assert.equal(objRes.paceAvailable, false);
  assert.equal(objRes.enWords, 0);

  // 3) State: fresh Round-1 slot never resurrects followUpDraft or sets draftAutoRestored over empty draft,
  //    and evalRounds.length > 0 never carries forward stale existing.draft
  const qs = [makeQ("Q-001"), makeQ("Q-002")];
  const ctrl = new stateMod.DrillController(makeMockPlugin(qs));
  // First seed a stale main draft into cache
  ctrl.loadQuestion(qs[0]);
  ctrl.setSlotDraft("Q-001", "stale main draft");
  ctrl.loadQuestionsForRemediation(["Q-002"], "切卷");

  // Reload Q-001, simulate submitted main round + followUpDraft only (main equals submitted answer)
  ctrl.loadQuestion(qs[0]);
  ctrl.setSlotDraft("Q-001", "submitted answer");
  ctrl.currentSlot.evalRounds = [
    {
      round: 1,
      isFollowUp: false,
      promptQuestion: "Q-001",
      userAnswer: "submitted answer",
      evalResult: {
        score: 7,
        verdict: "yellow",
        summary: "ok",
        hit_points: [],
        missing_points: [],
        bonus_reminders: [],
        red_flags: [],
        corrections: [],
        ideal_answer_zh: "",
        ideal_answer_en: "",
        follow_up_question: "为什么？",
        extracted_facts: []
      },
      engineLabel: "mock",
      timestamp: dt(30)
    }
  ];
  ctrl.setSlotFollowUpDraft("Q-001", "unfinished follow-up draft");
  ctrl.loadQuestionsForRemediation(["Q-002"], "切卷");

  // Reloading Q-001 as a fresh Round-1 slot must NOT carry forward stale main draft,
  // must NOT restore followUpDraft, and must NOT set draftAutoRestored
  ctrl.loadQuestion(qs[0]);
  assert.equal(ctrl.currentSlot.evalRounds.length, 0);
  assert.equal(ctrl.currentSlot.draft, "");
  assert.equal(ctrl.currentSlot.followUpDraft, "");
  assert.ok(!ctrl.currentSlot.draftAutoRestored);
});

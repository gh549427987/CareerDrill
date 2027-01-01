import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as path from "node:path";
import test from "node:test";
import esbuild from "esbuild";

const ROOT = process.cwd();

async function loadModule(entry) {
  const obsidianStubPlugin = {
    name: "obsidian-stub-stage9-adv",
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
    question: `对抗测试题目 ${id}`,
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

function deepFreeze(obj) {
  if (obj && typeof obj === "object" && !Object.isFrozen(obj)) {
    Object.freeze(obj);
    for (const key of Object.keys(obj)) {
      deepFreeze(obj[key]);
    }
  }
  return obj;
}

// ============================================================
// 1. fluencyAnalyzer.ts adversarial tests
// ============================================================

test("ADV-FLU-01: legitimate CN/EN phrases never false-trigger fillers", () => {
  const nonTriggers = [
    "like a proxy",
    "acts like a proxy between runner and agent",
    "I would like to explain our eval baseline.",
    "I'd like to share the RayNeo latency numbers.",
    "We rely on tools like Jenkins and frameworks like Pytest.",
    "The latency looks like a timeout on cold start.",
    "It feels like something like 30ms jitter.",
    "The human readable summary sits under an umbrella check with sum assertions and uh-oh tags.",
    "um-um is hyphenated so ignored",
    "先查 logcat 报错，然后做分桶复现。",
    "首先锁定基线，然后验证回退收益。",
    "那个项目我们在 moss 37/38 eval 上做过复核。",
    "那个接口返回码是 A9210。",
    "核心就是先保 P0 指标再缩减回归耗时。",
    "本质就是把波动源隔离开。",
    "嗯哼"
  ];

  for (const s of nonTriggers) {
    const res = fluencyMod.analyzeSpokenFluency(s, 30);
    assert.equal(
      res.totalFillers,
      0,
      `Expected 0 fillers for non-trigger "${s}", got ${JSON.stringify(res.fillerHits)}`
    );
  }
});

test("ADV-FLU-02: stacked true fillers in CN & EN are all captured accurately", () => {
  const text =
    "呃，嗯，其实吧，怎么说呢，然后呢，然后就是那个，那个，It was, like, really flaky, um, like, uh, you know, basically sort of broken, ... like";
  const res = fluencyMod.analyzeSpokenFluency(text, 45);
  const byToken = new Map(res.fillerHits.map((h) => [h.token, h.count]));

  for (const zh of ["呃", "嗯", "其实吧", "怎么说呢", "然后", "就是", "那个"]) {
    assert.ok(
      (byToken.get(zh) ?? 0) >= 1,
      `Expected ZH filler "${zh}" in ${JSON.stringify(res.fillerHits)}`
    );
  }
  for (const en of ["um", "uh", "like", "you know", "basically", "sort of"]) {
    assert.ok(
      (byToken.get(en) ?? 0) >= 1,
      `Expected EN filler "${en}" in ${JSON.stringify(res.fillerHits)}`
    );
  }
  assert.ok((byToken.get("然后") ?? 0) >= 2, "Expected >=2 hits for stacked 然后");
  assert.ok((byToken.get("like") ?? 0) >= 2, "Expected >=2 hits for stacked like");
  assert.equal(res.totalFillers, res.fillerHits.reduce((a, h) => a + h.count, 0));
  assert.ok(res.fillerDensityPer100 > 0);
});

test("ADV-FLU-03: durationSec boundary (9.999 vs 10, 0, NaN, Infinity, negative, null, undefined)", () => {
  const text = "测".repeat(220);

  const disabled = [0, 0.001, 5, 9.9, 9.999, -1, -100, NaN, Infinity, -Infinity, null, undefined];
  for (const d of disabled) {
    const res = fluencyMod.analyzeSpokenFluency(text, d);
    assert.equal(res.paceAvailable, false, `duration=${String(d)} must disable pace`);
    assert.equal(res.zhCpm, null);
    assert.equal(res.enWpm, null);
    assert.equal(res.paceBand, "unavailable");
    assert.equal(res.primaryPaceLabel, "");
    assert.equal(res.paceFeedback, "");
  }

  // Exact boundary 10s MUST enable pace
  const exact10 = fluencyMod.analyzeSpokenFluency("测".repeat(37), 10);
  assert.equal(exact10.paceAvailable, true);
  assert.equal(exact10.zhCpm, 222);
  assert.equal(exact10.paceBand, "golden");

  // Non-string inputs must not throw or yield NaN
  for (const badText of [null, undefined, 12345]) {
    const res = fluencyMod.analyzeSpokenFluency(badText, 20);
    assert.equal(Number.isNaN(res.fillerDensityPer100), false);
    assert.equal(res.paceAvailable, false);
  }
  // Out-of-contract plain object currently coerces via String({}) -> "[object Object]" (MINOR note)
  const objRes = fluencyMod.analyzeSpokenFluency({}, 20);
  assert.equal(Number.isNaN(objRes.fillerDensityPer100), false);
  assert.equal(objRes.totalFillers, 0);
});

test("ADV-FLU-04: 20KB adversarial ReDoS payloads all complete in < 50ms", () => {
  const payloads = [
    ["repeated-dash-word", "a-".repeat(10240)],
    ["repeated-like-comma", "like, ".repeat(3500)],
    ["repeated-um", "um ".repeat(7000)],
    ["repeated-zh-then", "然后".repeat(10240)],
    ["repeated-zh-that", "那个".repeat(10240)],
    ["repeated-zh-justis", "就是".repeat(10240)],
    ["20kb-xss-mix", "<img src=x onerror=alert(1)> <script>alert(1)</script> ".repeat(380)]
  ];

  for (const [label, body] of payloads) {
    assert.ok(body.length >= 20000, `${label} should be >= 20KB, got ${body.length}`);
    const t0 = performance.now();
    const res = fluencyMod.analyzeSpokenFluency(body, 600);
    const ms = performance.now() - t0;
    assert.ok(ms < 50, `${label} took ${ms.toFixed(2)}ms (must be < 50ms)`);
    assert.equal(Number.isNaN(res.fillerDensityPer100), false);
  }
});

test("ADV-FLU-05: XSS payloads and emoji/unicode surrogate pairs handled cleanly", () => {
  const xss = '<img src=x onerror=alert(1)> <script>alert("xss")</script> 🚀🔥🎉 嗯哼';
  const res = fluencyMod.analyzeSpokenFluency(xss, 20);
  assert.equal(res.totalFillers, 0);
  assert.ok(res.enWords > 0);
  assert.equal(res.zhChars, 2); // 嗯哼
  assert.equal(res.paceAvailable, true);
  assert.equal(Number.isFinite(res.fillerDensityPer100), true);

  // Pure English L2 pacing
  const en120 = fluencyMod.analyzeSpokenFluency("word ".repeat(120), 60);
  assert.equal(en120.primaryPaceLabel, "120 WPM");
  assert.equal(en120.paceBand, "golden");

  // Mixed CN + EN pacing
  const mixed = fluencyMod.analyzeSpokenFluency("测".repeat(100) + " " + "word ".repeat(60), 60);
  assert.equal(mixed.primaryPaceLabel, "100 字 + 60 词/分");
  assert.equal(mixed.paceAvailable, true);
});

// ============================================================
// 2. streakTracker.ts adversarial tests
// ============================================================

test("ADV-STR-01: local midnight, year rollover, and leap-year boundaries", () => {
  const localIso = (y, m, d, hh, mm, ss) =>
    new Date(y, m - 1, d, hh, mm, ss).toISOString();

  // Year rollover 2026-12-31 23:59:59 -> 2027-01-01 00:00:00
  const yearStore = deepFreeze({
    version: 1,
    updatedAt: "",
    items: {
      "Q-001": {
        id: "Q-001",
        bestScore: 8,
        history: [
          { timestamp: localIso(2026, 12, 31, 23, 59, 59), score: 5 },
          { timestamp: localIso(2027, 1, 1, 0, 0, 0), score: 8 }
        ]
      }
    }
  });
  const yearStats = streakMod.computeStreakStats(yearStore, "2027-01-01");
  assert.equal(yearStats.currentStreakDays, 2);
  assert.equal(yearStats.bestStreakDays, 2);
  assert.equal(yearStats.redToGreenCount, 1);

  // Leap year 2024-02-28 -> 2024-02-29 -> 2024-03-01
  const leapStore = deepFreeze({
    version: 1,
    updatedAt: "",
    items: {
      "Q-001": {
        id: "Q-001",
        bestScore: 7,
        history: [
          { timestamp: localIso(2024, 2, 28, 12, 0, 0), score: 6 },
          { timestamp: localIso(2024, 2, 29, 23, 59, 0), score: 7 },
          { timestamp: localIso(2024, 3, 1, 0, 0, 1), score: 7 }
        ]
      }
    }
  });
  const leapStats = streakMod.computeStreakStats(leapStore, "2024-03-01");
  assert.equal(leapStats.currentStreakDays, 3);
  assert.equal(leapStats.bestStreakDays, 3);
  assert.equal(leapStats.activeDaysLast14[12].date, "2024-02-29");
  assert.equal(leapStats.activeDaysLast14[13].date, "2024-03-01");
});

test("ADV-STR-02: yesterday-active/today-pending retention vs broken streak", () => {
  const localIso = (y, m, d) => new Date(y, m - 1, d, 10, 0, 0).toISOString();

  const store = deepFreeze({
    version: 1,
    updatedAt: "",
    items: {
      "Q-001": {
        id: "Q-001",
        history: [
          { timestamp: localIso(2026, 12, 28), score: 7 },
          { timestamp: localIso(2026, 12, 29), score: 7 },
          { timestamp: localIso(2026, 12, 30), score: 8 }
        ]
      }
    }
  });
  const stats = streakMod.computeStreakStats(store, "2026-12-31");
  assert.equal(stats.currentStreakDays, 3, "Yesterday active with today pending must retain streak");
  assert.equal(stats.bestStreakDays, 3);
  assert.equal(stats.activeDaysLast14[13].active, false);
  assert.equal(stats.activeDaysLast14[13].isToday, true);

  // Two days ago only -> streak breaks to 0, best stays 1
  const broken = streakMod.computeStreakStats(
    { items: { "Q-001": { history: [{ timestamp: localIso(2026, 12, 29), score: 8 }] } } },
    "2026-12-31"
  );
  assert.equal(broken.currentStreakDays, 0);
  assert.equal(broken.bestStreakDays, 1);

  // Today + 2 days ago (yesterday skipped) -> current=1, best=1
  const skipped = streakMod.computeStreakStats(
    {
      items: {
        "Q-001": {
          history: [
            { timestamp: localIso(2026, 12, 29), score: 8 },
            { timestamp: localIso(2026, 12, 31), score: 8 }
          ]
        }
      }
    },
    "2026-12-31"
  );
  assert.equal(skipped.currentStreakDays, 1);
  assert.equal(skipped.bestStreakDays, 1);
});

test("ADV-STR-03: future & malformed timestamps ignored; corrupt stores never throw", () => {
  // Tomorrow in local time
  const tomorrowIso = new Date(2027, 0, 1, 0, 0, 1).toISOString();
  const corrupt = {
    version: 1,
    updatedAt: "",
    items: {
      "Q-NULL": null,
      "Q-BADHIST": { id: "Q-BADHIST", history: "not-an-array", lastPracticedAt: "invalid" },
      "Q-DATES": {
        id: "Q-DATES",
        lastPracticedAt: tomorrowIso,
        history: [
          null,
          "bad",
          { timestamp: "", score: 6 },
          { timestamp: "   ", score: 6 },
          { timestamp: null, score: 6 },
          { timestamp: undefined, score: 6 },
          { timestamp: 1234567890, score: 6 },
          { timestamp: "2026-02-29", score: 7 }, // 2026 is NOT leap year
          { timestamp: "2026-02-30", score: 7 },
          { timestamp: "2026-13-01", score: 7 },
          { timestamp: tomorrowIso, score: 8 },
          { timestamp: "2099-12-31T23:59:59.000Z", score: 9 }
        ]
      }
    }
  };
  const stats = streakMod.computeStreakStats(corrupt, "2026-12-31");
  assert.equal(stats.currentStreakDays, 0);
  assert.equal(stats.bestStreakDays, 0);
  assert.equal(stats.activeDaysCountLast14, 0);
  assert.equal(stats.activeDaysLast14.length, 14);

  for (const weirdStore of [null, undefined, {}, { items: null }, { items: [] }]) {
    const s = streakMod.computeStreakStats(weirdStore, "2026-12-31");
    assert.equal(s.currentStreakDays, 0);
    assert.equal(s.bestStreakDays, 0);
    assert.equal(s.redToGreenCount, 0);
    assert.equal(s.activeDaysLast14.length, 14);
  }
});

test("ADV-STR-04: redToGreenCount exact edges & deep-frozen zero mutation", () => {
  const mk = (id, scores, bestScore) => ({
    id,
    bestScore,
    lastPracticedAt: "2026-12-30",
    history: scores.map((score, i) => ({
      timestamp: new Date(2026, 11, 15 + i, 12, 0, 0).toISOString(),
      score
    }))
  });

  const store = deepFreeze({
    version: 1,
    updatedAt: "",
    items: {
      "Q-5-8": mk("Q-5-8", [5, 8], 8), // YES
      "Q-6-8": mk("Q-6-8", [6, 8], 8), // NO (never <= 5)
      "Q-5-7": mk("Q-5-7", [5, 7], 7), // NO (never >= 8)
      "Q-MULTI": mk("Q-MULTI", [5, 8, 4, 9], 9), // YES (deduped = 1)
      "Q-DROP": mk("Q-DROP", [4, 8, 3], 8), // YES (min<=5 && best>=8)
      "Q-EMPTY": { id: "Q-EMPTY", bestScore: 9, history: [] }, // NO
      "Q-NAN-MIN": mk("Q-NAN-MIN", [NaN, 8], 8), // NO
      "Q-NAN-MAX": mk("Q-NAN-MAX", [5, NaN], NaN), // NO
      "Q-INF": mk("Q-INF", [5, Infinity], Infinity) // NO (non-finite ignored)
    }
  });
  const snapshotBefore = JSON.stringify(store);
  const stats = streakMod.computeStreakStats(store, "2026-12-31");
  const snapshotAfter = JSON.stringify(store);

  assert.equal(snapshotBefore, snapshotAfter);
  assert.deepEqual(stats.redToGreenIds, ["Q-5-8", "Q-DROP", "Q-MULTI"]);
  assert.equal(stats.redToGreenCount, 3);
});

// ============================================================
// 3. unsavedDraftCache adversarial tests
// ============================================================

test("ADV-LRU-01: 100-entry LRU eviction preserves re-accessed entry and evicts oldest", () => {
  const qs = Array.from({ length: 105 }, (_, i) =>
    makeQ(`Q-${String(i + 1).padStart(3, "0")}`)
  );
  const ctrl = new stateMod.DrillController(makeMockPlugin(qs));
  ctrl.sessionSlots = [];

  for (let i = 0; i < 100; i++) {
    ctrl.loadQuestion(qs[i]);
    ctrl.setSlotDraft(qs[i].id, `d-${i + 1}`);
    ctrl.loadQuestionsForRemediation(["Q-105"], "park");
  }
  assert.equal(ctrl.unsavedDraftCacheSize, 100);

  // Re-access Q-001 so it becomes MRU; Q-002 becomes LRU
  ctrl.loadQuestion(qs[0]);
  assert.equal(ctrl.currentSlot.draft, "d-1");
  assert.equal(ctrl.currentSlot.draftAutoRestored, true);

  // Add Q-101 -> evicts Q-002, keeps Q-001 and Q-101
  ctrl.loadQuestion(qs[100]);
  ctrl.setSlotDraft("Q-101", "d-101");
  ctrl.loadQuestionsForRemediation(["Q-105"], "park");
  assert.equal(ctrl.unsavedDraftCacheSize, 100);

  ctrl.loadQuestion(qs[1]); // Q-002 evicted
  assert.equal(ctrl.currentSlot.draft, "");
  assert.ok(!ctrl.currentSlot.draftAutoRestored);

  ctrl.loadQuestion(qs[0]); // Q-001 alive
  assert.equal(ctrl.currentSlot.draft, "d-1");
  assert.equal(ctrl.currentSlot.draftAutoRestored, true);

  ctrl.loadQuestion(qs[100]); // Q-101 alive
  assert.equal(ctrl.currentSlot.draft, "d-101");
  assert.equal(ctrl.currentSlot.draftAutoRestored, true);

  // Re-edit restored draft to whitespace only -> clears entry (size drops to 99)
  ctrl.setSlotDraft("Q-101", "   ");
  assert.equal(ctrl.unsavedDraftCacheSize, 99);
  assert.equal(ctrl.currentSlot.draftAutoRestored, false);
});

test("ADV-LRU-02: in-flight submitted draft (queued & running) is NOT re-stashed on batch switches", () => {
  const qs = Array.from({ length: 6 }, (_, i) => makeQ(`Q-00${i + 1}`));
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
  const ctrl = new stateMod.DrillController(makeMockPlugin(qs, progressItems));
  // Keep task in-flight so no external CLI/HTTP runs
  ctrl.pumpQueue = () => {};

  ctrl.loadQuestion(qs[0]);
  ctrl.setSlotDraft("Q-001", "submitted in-flight main draft");
  ctrl.submitSlot("Q-001", false, false);
  assert.equal(ctrl.unsavedDraftCacheSize, 0);

  // Case A: task status === "queued"
  ctrl.startNewSession(2, true);
  ctrl.startRedDrillSession(5);
  ctrl.startDailySprintSession();
  ctrl.loadQuestionsForRemediation(["Q-003"], "remedy");
  assert.equal(ctrl.unsavedDraftCacheSize, 0, "Queued submitted draft must NOT be re-stashed");

  ctrl.loadQuestion(qs[0]);
  assert.equal(ctrl.currentSlot.draft, "");
  assert.ok(!ctrl.currentSlot.draftAutoRestored);

  // Case B: task status === "running"
  ctrl.loadQuestion(qs[3]);
  ctrl.setSlotDraft("Q-004", "running in-flight draft");
  ctrl.submitSlot("Q-004", false, false);
  const runningTask = ctrl.tasks.find((t) => t.questionId === "Q-004");
  assert.ok(runningTask);
  runningTask.status = "running";
  ctrl.startNewSession(2, true);
  assert.equal(ctrl.unsavedDraftCacheSize, 0, "Running submitted draft must NOT be re-stashed");

  // Case C: user edits draft to a DIFFERENT text while earlier task is still running -> MUST stash new text!
  ctrl.loadQuestion(qs[3]);
  ctrl.setSlotDraft("Q-004", "newer unsubmitted edit while running");
  ctrl.startNewSession(2, true);
  ctrl.loadQuestion(qs[3]);
  assert.equal(ctrl.currentSlot.draft, "newer unsubmitted edit while running");
  assert.equal(ctrl.currentSlot.draftAutoRestored, true);

  // Case D: failed task (status === "error") -> draft preserved on switch away
  ctrl.loadQuestion(qs[4]);
  ctrl.setSlotDraft("Q-005", "preserve on error");
  ctrl.submitSlot("Q-005", false, false);
  const errTask = ctrl.tasks.find((t) => t.questionId === "Q-005");
  errTask.status = "error";
  ctrl.startNewSession(2, true);
  ctrl.loadQuestion(qs[4]);
  assert.equal(ctrl.currentSlot.draft, "preserve on error");
  assert.equal(ctrl.currentSlot.draftAutoRestored, true);
});

test("ADV-LRU-03: resetSlotChain, emptied draft, L2 clear, and follow-up submit leave zero zombie drafts", () => {
  const qs = Array.from({ length: 4 }, (_, i) => makeQ(`Q-00${i + 1}`));
  const ctrl = new stateMod.DrillController(makeMockPlugin(qs));
  ctrl.pumpQueue = () => {};

  // 1) resetSlotChain
  ctrl.loadQuestion(qs[0]);
  ctrl.setSlotDraft("Q-001", "draft to reset");
  ctrl.setSlotFollowUpDraft("Q-001", "fu to reset");
  ctrl.startNewSession(1, true);
  assert.equal(ctrl.unsavedDraftCacheSize, 1);
  ctrl.loadQuestion(qs[0]);
  assert.equal(ctrl.currentSlot.draft, "draft to reset");
  assert.equal(ctrl.currentSlot.followUpDraft, "fu to reset");
  ctrl.resetSlotChain("Q-001");
  assert.equal(ctrl.unsavedDraftCacheSize, 0);
  ctrl.startNewSession(1, true);
  ctrl.loadQuestion(qs[0]);
  assert.equal(ctrl.currentSlot.draft, "");
  assert.equal(ctrl.currentSlot.followUpDraft, "");
  assert.ok(!ctrl.currentSlot.draftAutoRestored);

  // 2) setL2Draft("") clears cache
  ctrl.setSlotDraft("Q-001", "temp l2 draft");
  ctrl.startNewSession(1, true);
  ctrl.loadQuestion(qs[0]);
  ctrl.setL2Draft("Q-001", "");
  assert.equal(ctrl.unsavedDraftCacheSize, 0);
  ctrl.startNewSession(1, true);
  ctrl.loadQuestion(qs[0]);
  assert.equal(ctrl.currentSlot.draft, "");

  // 3) submitSlot(qid, true) clears followUpDraft from cache
  ctrl.setSlotFollowUpDraft("Q-001", "follow-up answer");
  ctrl.submitSlot("Q-001", true, false);
  assert.equal(ctrl.unsavedDraftCacheSize, 0);
  ctrl.startNewSession(1, true);
  ctrl.loadQuestion(qs[0]);
  assert.equal(ctrl.currentSlot.followUpDraft, "");

  // 4) dismissDraftRestoredNotice clears banner flag without deleting draft text
  ctrl.setSlotDraft("Q-001", "keep text");
  ctrl.startNewSession(1, true);
  ctrl.loadQuestion(qs[0]);
  assert.equal(ctrl.currentSlot.draftAutoRestored, true);
  ctrl.dismissDraftRestoredNotice("Q-001");
  assert.equal(ctrl.currentSlot.draftAutoRestored, false);
  assert.equal(ctrl.currentSlot.draft, "keep text");
});

test("ADV-VER-01: package.json and manifest.json versions are in sync and >= 4.1.0", () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, "package.json"), "utf8"));
  const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, "manifest.json"), "utf8"));
  assert.equal(pkg.version, manifest.version);
  const [maj, min] = String(pkg.version).split(".").map(Number);
  assert.ok(maj > 4 || (maj === 4 && min >= 1), `Expected version >= 4.1.0, got ${pkg.version}`);
});

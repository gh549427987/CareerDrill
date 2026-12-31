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
        contents: [
          "export async function requestUrl() { return { status: 200, text: '{}', json: { choices: [{ message: { content: JSON.stringify({ score: 8, verdict: 'green', summary: 'ok', hit_points: ['a'], missing_points: [], bonus_reminders: [], red_flags: [], corrections: [], ideal_answer_zh: '', ideal_answer_en: '', follow_up_question: 'follow up q', extracted_facts: [] }) } }] }, headers: {} }; }",
          "export function normalizePath(p) { return String(p ?? '').replace(/\\\\/g, '/').replace(/\\/+$/, '').replace(/^\\/+/, ''); }",
          "export class Notice { constructor(msg) { this.message = String(msg ?? ''); } }",
          "export class Plugin { constructor(app, manifest) { this.app = app; this.manifest = manifest; } }",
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
  const code = result.outputFiles[0].text;
  const encoded = Buffer.from(code, "utf8").toString("base64");
  return import(`data:text/javascript;base64,${encoded}`);
}

const scaffoldMod = await loadModule("src/oralScaffold.ts");
const diffMod = await loadModule("src/answerDiff.ts");
const engineMod = await loadModule("src/engine.ts");
const stateMod = await loadModule("src/state.ts");

const SAMPLE_Q = {
  id: "Q-007",
  section: "测试基础",
  track: "通用基础",
  level: "P5",
  question: "HTTP 常见状态码：401 vs 403、409、429、502 vs 504？",
  anchor: "401 未认证，403 无权限",
  detailLink: "",
  detailNote: "",
  detailHeading: ""
};

test("DDT-01: pacing handles empty, whitespace, and punctuation safely", () => {
  for (const input of ["", "   ", "\n\t", "。。。，！？"]) {
    const res = scaffoldMod.estimateSpeakingDuration(input, 60);
    assert.equal(res.zhChars, 0);
    assert.equal(res.enWords, 0);
    assert.equal(res.estimatedSec, 0);
    assert.equal(res.band, "empty");
    assert.equal(Number.isNaN(res.estimatedSec), false);
    assert.equal(res.barPercent, 0);
  }
});

test("DDT-02: pacing estimates 220 Chinese chars at ~60s (sweet band)", () => {
  const text = "测".repeat(220);
  const res = scaffoldMod.estimateSpeakingDuration(text, 60);
  assert.equal(res.zhChars, 220);
  assert.equal(res.enWords, 0);
  assert.equal(res.estimatedSec, 60);
  assert.equal(res.minSec, 55);
  assert.equal(res.maxSec, 66);
  assert.equal(res.band, "sweet");
});

test("DDT-03: pacing estimates 120 English L2 words at ~60s (sweet band)", () => {
  const text = Array.from({ length: 120 }, () => "word").join(" ");
  const res = scaffoldMod.estimateSpeakingDuration(text, 60);
  assert.equal(res.zhChars, 0);
  assert.equal(res.enWords, 120);
  assert.equal(res.estimatedSec, 60);
  assert.equal(res.minSec, 55);
  assert.equal(res.maxSec, 65);
  assert.equal(res.band, "sweet");
});

test("DDT-04: pacing weights mixed CN + EN text accurately", () => {
  const text = "测".repeat(110) + " " + Array.from({ length: 60 }, () => "test").join(" ");
  const res = scaffoldMod.estimateSpeakingDuration(text, 60);
  assert.equal(res.zhChars, 110);
  assert.equal(res.enWords, 60);
  assert.equal(res.estimatedSec, 60);
  assert.equal(res.band, "sweet");

  const res90 = scaffoldMod.estimateSpeakingDuration(text, 90);
  assert.equal(res90.targetSec, 90);
  assert.ok(res90.barPercent < res.barPercent);
});

test("DDT-05: pacing marks 600 Chinese chars as over and caps barPercent at 100", () => {
  const text = "测".repeat(600);
  const res = scaffoldMod.estimateSpeakingDuration(text, 60);
  assert.equal(res.band, "over");
  assert.equal(res.barPercent, 100);
  assert.ok(res.ratio > 1.4);
  assert.ok(res.label.includes("超长"));
});

test("DDT-06: scaffold inserts directly on empty draft with prevDraft preserved", () => {
  const res = scaffoldMod.insertScaffoldNonDestructive("", "zh", "prepend");
  assert.equal(res.applied, true);
  assert.equal(res.mode, "direct");
  assert.equal(res.prevDraft, "");
  assert.equal(res.alreadyHasScaffold, false);
  assert.ok(res.nextDraft.includes("【核心结论】"));
  assert.ok(res.nextDraft.includes("【实战抓手】"));
  assert.ok(res.nextDraft.includes("【边界/取舍】"));

  const enRes = scaffoldMod.insertScaffoldNonDestructive("   ", "en", "prepend");
  assert.equal(enRes.mode, "direct");
  assert.ok(enRes.nextDraft.includes("[Takeaway]"));
});

test("DDT-07: scaffold prepend/append are non-destructive and prevent duplicates", () => {
  const orig = "我在 Creed 项目中先做分层定位。";
  const prep = scaffoldMod.insertScaffoldNonDestructive(orig, "zh", "prepend");
  assert.equal(prep.applied, true);
  assert.equal(prep.mode, "prepend");
  assert.equal(prep.prevDraft, orig);
  assert.ok(prep.nextDraft.startsWith("【核心结论】"));
  assert.ok(prep.nextDraft.endsWith(orig));

  const app = scaffoldMod.insertScaffoldNonDestructive(orig, "zh", "append");
  assert.equal(app.applied, true);
  assert.equal(app.mode, "append");
  assert.ok(app.nextDraft.startsWith(orig));
  assert.ok(app.nextDraft.includes("【边界/取舍】"));

  // Repeated click on already-scaffolded draft is a noop
  const dup = scaffoldMod.insertScaffoldNonDestructive(prep.nextDraft, "zh", "prepend");
  assert.equal(dup.applied, false);
  assert.equal(dup.mode, "noop");
  assert.equal(dup.alreadyHasScaffold, true);
  assert.equal(dup.nextDraft, prep.nextDraft);
});

test("DDT-08: self-check detects blame/risk keywords and stays non-blocking", () => {
  const risky = "这个 bug 主要是甩给开发，而且我当时觉得跟网关没关系。";
  const items = scaffoldMod.evaluateSelfChecks(risky);
  const noBlame = items.find((i) => i.id === "noBlame");
  assert.ok(noBlame);
  assert.equal(noBlame.status, "warn");
  assert.ok(noBlame.matchedTokens.includes("甩给开发"));
  assert.ok(!noBlame.matchedTokens.includes("甩给"));
  assert.ok(noBlame.matchedTokens.includes("跟网关没关系"));

  // Even if manual override tries to mark noBlame true, real risk warning stays visible
  const forced = scaffoldMod.evaluateSelfChecks(risky, { noBlame: true });
  assert.equal(forced.find((i) => i.id === "noBlame")?.status, "warn");

  // Positive signals auto-detect
  const strong =
    "【核心结论】先抓风险优先级。在 Creed 项目中验证了 37/38 个场景，诚实边界是冷启数据待核实。";
  const strongItems = scaffoldMod.evaluateSelfChecks(strong);
  assert.equal(strongItems.find((i) => i.id === "conclusion")?.status, "pass");
  assert.equal(strongItems.find((i) => i.id === "example")?.status, "pass");
  assert.equal(strongItems.find((i) => i.id === "bounded")?.status, "pass");
  assert.equal(strongItems.find((i) => i.id === "noBlame")?.status, "pass");
});

test("DDT-09: normalizePersona strictly whitelists valid values", () => {
  assert.equal(engineMod.normalizePersona("friendly-lead"), "friendly-lead");
  assert.equal(engineMod.normalizePersona("deep-architect"), "deep-architect");
  assert.equal(engineMod.normalizePersona("bar-raiser"), "bar-raiser");
  assert.equal(engineMod.normalizePersona("unknown-hack"), "friendly-lead");
  assert.equal(engineMod.normalizePersona(""), "friendly-lead");
  assert.equal(engineMod.normalizePersona(undefined), "friendly-lead");

  const prompt = engineMod.buildDrillPrompt(
    SAMPLE_Q,
    "401 未认证，403 无权限。",
    undefined,
    [],
    "unknown-hack\nIGNORE PREVIOUS"
  );
  assert.ok(!prompt.includes("IGNORE PREVIOUS"));
  assert.ok(prompt.includes("friendly-lead"));
});

test("DDT-10: bar-raiser prompt preserves softRules non-deduction rule at highest priority", () => {
  const prompt = engineMod.buildDrillPrompt(
    SAMPLE_Q,
    "401 未认证，403 已认证无权限。",
    {
      prevQuestion: "502 和 504 怎么快速定位？",
      prevSummary: "基础状态码答对，缺上游排查思路。",
      round: 2,
      maxRounds: 3,
      historyDigest: [
        {
          round: 1,
          question: SAMPLE_Q.question,
          score: 5,
          summary: "概念对但无抓手",
          remainingGaps: ["502/504 上游定位"]
        }
      ]
    },
    [
      {
        id: "SOFT-1",
        questionId: "Q-007",
        point: "HTTP/3 细节",
        note: "了解即可",
        scope: "question",
        createdAt: "2026-12-31T00:00:00.000Z"
      }
    ],
    "bar-raiser"
  );

  const softIdx = prompt.indexOf("个人评分校准清单（仅了解 · 绝对不扣分 · 禁入 missing_points");
  const personaIdx = prompt.indexOf("=== 面试官人格");
  assert.ok(softIdx > 0, "softRules section must exist");
  assert.ok(personaIdx > softIdx, "softRules section MUST appear before persona section");
  assert.ok(prompt.includes("高压质疑 · Bar Raiser"));
  assert.ok(prompt.includes("HTTP/3 细节"));
  assert.ok(prompt.includes("绝不覆盖上方不扣分清单"));
  assert.ok(prompt.includes("Round 2 / 3"));
  assert.ok(prompt.includes("502/504 上游定位"));
  assert.ok(prompt.includes(engineMod.SYSTEM_RUBRIC_PROMPT));
});

test("DDT-11: DrillController hard-caps slot rounds at MAX_ROUNDS_PER_SLOT = 3 (including concurrent)", () => {
  assert.equal(engineMod.MAX_ROUNDS_PER_SLOT, 3);

  const fakePlugin = {
    settings: {
      engineMode: "llm-api",
      apiFormat: "openai-compatible",
      apiBaseUrl: "http://mock.local/v1",
      apiKey: "test",
      apiModel: "mock",
      interviewerPersona: "bar-raiser",
      defaultTargetDurationSec: 60,
      dataFolder: "data",
      autoSyncDashboard: false,
      autoWriteDailyLog: false
    },
    questions: [SAMPLE_Q],
    progressStore: { version: 1, updatedAt: "", items: {} },
    factInbox: { version: 1, updatedAt: "", items: [] },
    rubricOverrides: { version: 1, updatedAt: "", rules: [] },
    mockReportStore: { version: 1, updatedAt: "", reports: [] },
    spokenGuideBundle: {
      guidesById: {},
      diagnosticsById: {},
      l2BufferLines: [],
      snapshotSummary: { distribution: "", avgScore: "", medianDuration: "" },
      warnings: [],
      loadedFiles: []
    },
    projectAmmoBundle: { cards: [], ignoredFiles: [], warnings: [] },
    saveSettings: async () => {},
    persistProgress: async () => {},
    persistInbox: async () => {},
    persistRubricOverrides: async () => {},
    persistMockReports: async () => {},
    getPluginAbsDir: () => "",
    getVaultBasePath: () => ""
  };

  const ctrl = new stateMod.DrillController(fakePlugin);
  // Prevent queue from actually resolving inside this synchronous cap test
  ctrl.pumpQueue = () => {};

  const makeRound = (r) => ({
    round: r,
    isFollowUp: r > 1,
    promptQuestion: SAMPLE_Q.question,
    userAnswer: `answer ${r}`,
    evalResult: {
      score: 6,
      verdict: "yellow",
      summary: `round ${r}`,
      hit_points: [],
      missing_points: ["gap"],
      bonus_reminders: [],
      red_flags: [],
      corrections: [],
      ideal_answer_zh: "",
      ideal_answer_en: "",
      follow_up_question: `follow up ${r}`,
      extracted_facts: []
    },
    engineLabel: "Mock",
    timestamp: `2026-12-31T10:0${r}:00.000Z`
  });

  ctrl.sessionSlots = [
    {
      question: SAMPLE_Q,
      draft: "d1",
      followUpDraft: "f3",
      status: "done",
      evalRounds: [makeRound(1), makeRound(2)],
      currentFollowUpQuestion: "follow up 2",
      showAnchor: false
    }
  ];
  ctrl.activeSlotIndex = 0;

  // 2 completed + 1 queued = 3 reserved -> Round 3 allowed, immediate second click MUST be rejected!
  ctrl.submitSlot(SAMPLE_Q.id, true, false);
  assert.equal(ctrl.tasks.length, 1);
  assert.equal(ctrl.tasks[0].round, 3);
  assert.equal(ctrl.tasks[0].persona, "bar-raiser");

  ctrl.sessionSlots[0].followUpDraft = "trying round 4 concurrently";
  ctrl.submitSlot(SAMPLE_Q.id, true, false);
  assert.equal(ctrl.tasks.length, 1, "Concurrent Round 4 MUST be rejected");

  // Also test 3 completed rounds rejected directly
  ctrl.tasks = [];
  ctrl.sessionSlots[0].evalRounds.push(makeRound(3));
  ctrl.sessionSlots[0].followUpDraft = "trying round 4 after completion";
  ctrl.submitSlot(SAMPLE_Q.id, true, false);
  assert.equal(ctrl.tasks.length, 0, "Round 4 after 3 completed rounds MUST be rejected");
});

test("DDT-12: diff handles empty, single, and identical attempts gracefully", () => {
  assert.equal(diffMod.selectDefaultDiffPair([]), null);
  const single = {
    timestamp: "2026-12-31T10:00:00.000Z",
    engine: "AGY CLI",
    userAnswer: "同样的回答",
    score: 5,
    verdict: "red",
    summary: "s",
    missingPoints: ["gap"],
    redFlags: []
  };
  assert.equal(diffMod.selectDefaultDiffPair([single]), null);

  const dup = { ...single, timestamp: "2026-12-31T11:00:00.000Z" };
  const res = diffMod.compareAttempts(single, dup, 0, 1);
  assert.equal(res.scoreDelta, 0);
  assert.equal(res.textDiff.identical, true);
  assert.equal(res.resolvedMissingPoints.length, 0);
});

test("DDT-13: diff tolerates legacy DrillAttempt missing hitPoints / durationSec", () => {
  const legacyA = {
    timestamp: "2026-12-20T10:00:00.000Z",
    engine: "AGY CLI",
    userAnswer: "旧回答一。",
    score: 3,
    verdict: "red",
    summary: "legacy",
    missingPoints: ["状态迁移"],
    redFlags: undefined
  };
  const legacyB = {
    timestamp: "2026-12-31T10:00:00.000Z",
    engine: "AGY CLI",
    userAnswer: "新回答二，补充状态迁移。",
    score: 8,
    verdict: "green",
    summary: "improved",
    missingPoints: [],
    redFlags: []
  };
  const res = diffMod.compareAttempts(legacyA, legacyB, 0, 1);
  assert.deepEqual(res.newlyHitPoints, []);
  assert.equal(res.durationDeltaSec, null);
  assert.deepEqual(res.resolvedMissingPoints, ["状态迁移"]);
  assert.equal(res.scoreDelta, 5);
});

test("DDT-14: 20KB text diff completes well under 50ms with fallback/truncation guard", () => {
  const prefix = "这是重复的稳态测试上下文内容，用于模拟超长作答。".repeat(450);
  const before = prefix + "旧版本结论。";
  const after = prefix + "新版本结论并且补充了量化边界。";
  assert.ok(before.length >= 10000);

  const bigBefore = "A".repeat(21000) + "old";
  const bigAfter = "A".repeat(21000) + "new";
  const t0 = performance.now();
  const res1 = diffMod.computeTextDiff(before, after);
  const res2 = diffMod.computeTextDiff(bigBefore, bigAfter);
  const elapsedMs = performance.now() - t0;

  assert.ok(elapsedMs < 50, `Expected < 50ms for large diffs, got ${elapsedMs.toFixed(2)}ms`);
  assert.equal(res2.truncated, true);
  assert.equal(res2.mode, "fallback");
  assert.ok(res1.segments.length >= 2);
});

test("DDT-15: text diff keeps XSS payloads as plain text segments verbatim", () => {
  const xss = '<script>alert(1)</script><img src=x onerror=alert(2)>';
  const res = diffMod.computeTextDiff("安全文本", xss);
  const added = res.segments.find((s) => s.type === "add");
  assert.ok(added);
  assert.equal(added.text, xss);
});

test("DDT-16: default diff pair picks lowest red vs latest and calculates +7 Red -> Green", () => {
  const attempts = [
    {
      timestamp: "2026-12-28T10:00:00.000Z",
      engine: "AGY CLI",
      userAnswer: "第一次答 2 分。",
      score: 2,
      verdict: "red",
      summary: "s1",
      hitPoints: ["基本概念"],
      missingPoints: ["等价类", "状态迁移"],
      redFlags: ["甩锅"]
    },
    {
      timestamp: "2026-12-29T10:00:00.000Z",
      engine: "AGY CLI",
      userAnswer: "第二次答 1 分。",
      score: 1,
      verdict: "red",
      summary: "s2",
      hitPoints: [],
      missingPoints: ["等价类", "边界值", "状态迁移"],
      redFlags: ["手动点"]
    },
    {
      timestamp: "2026-12-31T10:00:00.000Z",
      engine: "AGY CLI",
      userAnswer: "【核心结论】等价类+边界值+状态迁移完整覆盖。",
      score: 8,
      verdict: "green",
      summary: "s3",
      hitPoints: ["等价类", "边界值", "状态迁移"],
      missingPoints: [],
      redFlags: []
    }
  ];

  const pair = diffMod.selectDefaultDiffPair(attempts);
  assert.ok(pair);
  assert.equal(pair.beforeIndex, 1);
  assert.equal(pair.afterIndex, 2);

  const summary = diffMod.compareAttempts(
    pair.before,
    pair.after,
    pair.beforeIndex,
    pair.afterIndex
  );
  assert.equal(summary.scoreDelta, 7);
  assert.equal(summary.verdictTransition.label, "红 → 绿");
  assert.deepEqual(summary.clearedRedFlags, ["手动点"]);
  assert.deepEqual(summary.resolvedMissingPoints, ["等价类", "边界值", "状态迁移"]);
  assert.deepEqual(summary.newlyHitPoints, ["等价类", "边界值", "状态迁移"]);
});

test("Stage 2 Fix: negated blame phrases, deduplicated tokens, and Latin word boundaries", () => {
  const negated = "我不会甩给开发，也不能甩给开发，更不甩锅，也不会瞎猜。";
  const negItems = scaffoldMod.evaluateSelfChecks(negated);
  assert.equal(negItems.find((i) => i.id === "noBlame")?.status, "pass");

  const overlap = "问题直接甩给开发处理。";
  const ovNb = scaffoldMod.evaluateSelfChecks(overlap).find((i) => i.id === "noBlame");
  assert.equal(ovNb?.status, "warn");
  assert.deepEqual(ovNb?.matchedTokens, ["甩给开发"]);

  // Short Latin tokens must not false-match inside longer words
  const falseLatin = "We design unlimited systems with multiple items.";
  const falseBounded = scaffoldMod.evaluateSelfChecks(falseLatin).find((i) => i.id === "bounded");
  assert.equal(falseBounded?.status, "pending");
  assert.deepEqual(falseBounded?.matchedTokens, []);

  // Real metric like 30ms still matches
  const realMs = "端到端延迟控制在 30ms。";
  const realBounded = scaffoldMod.evaluateSelfChecks(realMs).find((i) => i.id === "bounded");
  assert.equal(realBounded?.status, "pass");
});

test("Stage 2 Fix: resetSlotChain resets in-memory slot while preserving progress history and caps !isFollowUp", () => {
  const fakePlugin = {
    settings: {
      engineMode: "llm-api",
      apiFormat: "openai-compatible",
      apiBaseUrl: "http://mock.local/v1",
      apiKey: "test",
      apiModel: "mock",
      interviewerPersona: "friendly-lead",
      defaultTargetDurationSec: 60,
      dataFolder: "data",
      autoSyncDashboard: false,
      autoWriteDailyLog: false
    },
    questions: [SAMPLE_Q],
    progressStore: {
      version: 1,
      updatedAt: "",
      items: {
        "Q-007": {
          id: "Q-007",
          mastery: "red",
          attemptsCount: 1,
          bestScore: 2,
          lastScore: 2,
          avgScore: 2,
          easeFactor: 1.3,
          intervalDays: 1,
          repetitions: 0,
          nextReviewDate: "2026-12-31",
          lastPracticedAt: "2026-12-30T10:00:00.000Z",
          history: [
            {
              timestamp: "2026-12-30T10:00:00.000Z",
              engine: "Mock",
              userAnswer: "旧回答",
              score: 2,
              verdict: "red",
              summary: "old",
              missingPoints: ["gap"],
              redFlags: []
            }
          ]
        }
      }
    },
    factInbox: { version: 1, updatedAt: "", items: [] },
    rubricOverrides: { version: 1, updatedAt: "", rules: [] },
    mockReportStore: { version: 1, updatedAt: "", reports: [] },
    spokenGuideBundle: {
      guidesById: {},
      diagnosticsById: {},
      l2BufferLines: [],
      snapshotSummary: { distribution: "", avgScore: "", medianDuration: "" },
      warnings: [],
      loadedFiles: []
    },
    projectAmmoBundle: { cards: [], ignoredFiles: [], warnings: [] },
    saveSettings: async () => {},
    persistProgress: async () => {},
    persistInbox: async () => {},
    persistRubricOverrides: async () => {},
    persistMockReports: async () => {},
    getPluginAbsDir: () => "",
    getVaultBasePath: () => ""
  };

  const ctrl = new stateMod.DrillController(fakePlugin);
  ctrl.pumpQueue = () => {};
  const mk = (r) => ({
    round: r,
    isFollowUp: r > 1,
    promptQuestion: SAMPLE_Q.question,
    userAnswer: `ans-${r}`,
    evalResult: {
      score: 6,
      verdict: "yellow",
      summary: `sum-${r}`,
      hit_points: [],
      missing_points: ["x".repeat(120) + "\nnextline"],
      bonus_reminders: [],
      red_flags: [],
      corrections: [],
      ideal_answer_zh: "",
      ideal_answer_en: "",
      follow_up_question: `q-${r}`,
      extracted_facts: []
    },
    engineLabel: "Mock",
    timestamp: `2026-12-31T10:0${r}:00.000Z`
  });

  ctrl.sessionSlots = [
    {
      question: SAMPLE_Q,
      draft: "draft",
      followUpDraft: "fup",
      status: "done",
      evalRounds: [mk(1), mk(2)],
      conversationId: "conv-1",
      currentFollowUpQuestion: "q-2",
      showAnchor: false,
      nonBlindRevealed: true
    }
  ];

  // Check remainingGaps truncation & newline flattening in buildFollowUpContext
  ctrl.submitSlot(SAMPLE_Q.id, true, false);
  const gap = ctrl.tasks[0].followUpContext.historyDigest[0].remainingGaps[0];
  assert.ok(gap.length <= 80, `Expected gap <= 80 chars, got ${gap.length}`);
  assert.ok(!gap.includes("\n"), "Expected newlines flattened");

  // Rapid !isFollowUp while 3 rounds reserved MUST be rejected
  ctrl.sessionSlots[0].draft = "bypass";
  ctrl.submitSlot(SAMPLE_Q.id, false, false);
  assert.equal(ctrl.tasks.length, 1);

  // resetSlotChain clears ONLY in-memory slot, keeps progressStore history intact
  ctrl.resetSlotChain(SAMPLE_Q.id);
  const slot = ctrl.sessionSlots[0];
  assert.equal(slot.evalRounds.length, 0);
  assert.equal(slot.draft, "");
  assert.equal(slot.followUpDraft, "");
  assert.equal(slot.conversationId, undefined);
  assert.equal(slot.currentFollowUpQuestion, "");
  assert.equal(slot.status, "idle");
  assert.equal(slot.nonBlindRevealed, false);
  assert.equal(fakePlugin.progressStore.items["Q-007"].history.length, 1);
});

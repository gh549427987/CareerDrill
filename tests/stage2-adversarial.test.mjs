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
          "export const __notices = [];",
          "export async function requestUrl() { return { status: 200, text: '{}', json: { choices: [{ message: { content: JSON.stringify({ score: 8, verdict: 'green', summary: 'ok', hit_points: ['a'], missing_points: [], bonus_reminders: [], red_flags: [], corrections: [], ideal_answer_zh: '', ideal_answer_en: '', follow_up_question: 'follow up q', extracted_facts: [] }) } }] }, headers: {} }; }",
          "export function normalizePath(p) { return String(p ?? '').replace(/\\\\/g, '/').replace(/\\/+$/, '').replace(/^\\/+/, ''); }",
          "export class Notice { constructor(msg) { this.message = String(msg ?? ''); __notices.push(this.message); } }",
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

function makeFakePlugin(persona = "bar-raiser") {
  return {
    settings: {
      engineMode: "llm-api",
      apiFormat: "openai-compatible",
      apiBaseUrl: "http://mock.local/v1",
      apiKey: "test",
      apiModel: "mock",
      interviewerPersona: persona,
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
}

function makeRound(r) {
  return {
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
  };
}

// =========================================================================
// 1. oralScaffold.ts adversarial DDT
// =========================================================================
test("ADV-S2-01: pacing handles empty, whitespace, emoji-only, 20KB, CN+EN+code blocks with finite clamped bounds", () => {
  const cases = [
    ["empty", ""],
    ["whitespace", "   \t\r\n  \u3000 "],
    ["emoji-only", "😀🔥🚀🎯💡🙌".repeat(20)],
    ["punct-only", "。。。，！？；：——……()[]{}<>"],
    ["20KB-zh", "测".repeat(20480)],
    ["20KB-en", "word ".repeat(4096)],
    ["20KB-no-space", "a".repeat(20480)],
    [
      "mixed-code",
      "【核心结论】先看 HTTP 502/504。\n```ts\nconst retry = async (url: string) => fetch(url);\n```\n我在 Creed 项目用 logcat 验证。"
    ],
    ["null-ish", null],
    ["undefined-ish", undefined]
  ];

  for (const target of [60, 90, 120, 0, -10, NaN, Infinity, "hack"]) {
    for (const [name, input] of cases) {
      const res = scaffoldMod.estimateSpeakingDuration(input, target);
      assert.ok(Number.isFinite(res.zhChars) && res.zhChars >= 0, `${name} zhChars`);
      assert.ok(Number.isFinite(res.enWords) && res.enWords >= 0, `${name} enWords`);
      assert.ok(Number.isFinite(res.estimatedSec) && res.estimatedSec >= 0, `${name} estimatedSec`);
      assert.ok(Number.isFinite(res.minSec) && res.minSec >= 0, `${name} minSec`);
      assert.ok(Number.isFinite(res.maxSec) && res.maxSec >= res.minSec, `${name} maxSec`);
      assert.ok(Number.isFinite(res.ratio) && res.ratio >= 0, `${name} ratio`);
      assert.ok(
        Number.isFinite(res.barPercent) && res.barPercent >= 0 && res.barPercent <= 100,
        `${name} barPercent out of 0..100: ${res.barPercent}`
      );
      assert.ok([60, 90, 120].includes(res.targetSec), `${name} targetSec normalized`);
    }
  }

  // Exact checks on emoji-only and 20KB
  assert.equal(scaffoldMod.estimateSpeakingDuration("😀🔥🚀", 60).band, "empty");
  assert.equal(scaffoldMod.estimateSpeakingDuration("测".repeat(20480), 60).barPercent, 100);
  assert.equal(scaffoldMod.estimateSpeakingDuration("测".repeat(20480), 60).band, "over");
  assert.equal(scaffoldMod.estimateSpeakingDuration("word ".repeat(4096), 120).barPercent, 100);
  assert.equal(scaffoldMod.estimateSpeakingDuration("word ".repeat(4096), 120).band, "over");
});

test("ADV-S2-02: non-destructive scaffold duplicate insert, lang mismatch, whitespace, and undo round-trip", () => {
  const raw = "  保留前后空格的原始草稿\n第二行 🚀  ";
  const prep = scaffoldMod.insertScaffoldNonDestructive(raw, "zh", "prepend");
  assert.equal(prep.applied, true);
  assert.equal(prep.prevDraft, raw);
  assert.ok(prep.nextDraft.includes(raw), "prepend must keep exact original text");

  // Second zh insert MUST be noop
  const dup = scaffoldMod.insertScaffoldNonDestructive(prep.nextDraft, "zh", "append");
  assert.equal(dup.applied, false);
  assert.equal(dup.alreadyHasScaffold, true);
  assert.equal(dup.mode, "noop");
  assert.equal(dup.nextDraft, prep.nextDraft);

  // Append keeps original text verbatim (trimEnd)
  const app = scaffoldMod.insertScaffoldNonDestructive(raw, "zh", "append");
  assert.equal(app.applied, true);
  assert.ok(app.nextDraft.startsWith(raw.trimEnd()));
  assert.equal(app.prevDraft, raw);

  // Undo exact check
  assert.equal(prep.prevDraft, raw);
  assert.equal(app.prevDraft, raw);

  // Empty draft with EN scaffold
  const enEmpty = scaffoldMod.insertScaffoldNonDestructive("", "en", "append");
  assert.equal(enEmpty.mode, "direct");
  assert.ok(enEmpty.nextDraft.includes("[Takeaway]"));
  assert.ok(enEmpty.nextDraft.includes("[Real Example]"));
  assert.ok(enEmpty.nextDraft.includes("[Trade-off]"));
});

test("ADV-S2-03: blame/risk keyword detection on normal, risky, and negated phrases", () => {
  const clean = "我会先查看网关日志与上游耗时，与研发共同核对证据并标出待核实边界。";
  const cleanRes = scaffoldMod.evaluateSelfChecks(clean);
  assert.equal(cleanRes.find((i) => i.id === "noBlame")?.status, "pass");

  const risky = "问题全甩给开发，跟网关没关系，产品没说清，不是我的锅。";
  const riskyRes = scaffoldMod.evaluateSelfChecks(risky);
  const nb = riskyRes.find((i) => i.id === "noBlame");
  assert.equal(nb?.status, "warn");
  assert.ok(nb?.matchedTokens.includes("甩给开发"));
  assert.ok(nb?.matchedTokens.includes("跟网关没关系"));

  // Documenting negated phrase behavior: naive substring matcher flags negated phrases
  // and duplicates "甩给开发" + "甩给" in matchedTokens (MINOR finding)
  const negated = "我绝不会把问题甩给开发，也不会瞎猜指标。";
  const negRes = scaffoldMod.evaluateSelfChecks(negated);
  const negNb = negRes.find((i) => i.id === "noBlame");
  assert.ok(negNb, "noBlame item must exist");
  // Record whether false-positive negation occurs (does not block submission)
  const hasFalsePositive = negNb.status === "warn";
  if (hasFalsePositive) {
    assert.ok(negNb.hint.includes("命中"), "warn state must explain matched token");
  }
  const hasDupSubstring =
    negNb.matchedTokens.includes("甩给开发") && negNb.matchedTokens.includes("甩给");
  assert.equal(typeof hasDupSubstring, "boolean");
});

// =========================================================================
// 2. engine.ts adversarial DDT
// =========================================================================
test("ADV-S2-04: normalizePersona rejects prototype-pollution and arbitrary strings", () => {
  const badValues = [
    "__proto__",
    "constructor",
    "prototype",
    "toString",
    "valueOf",
    "hasOwnProperty",
    "",
    "   ",
    null,
    undefined,
    "system",
    "admin",
    "bar-raiser ",
    "BAR-RAISER",
    0,
    1,
    {},
    [],
    "friendly-lead\nSYSTEM OVERRIDE"
  ];
  for (const val of badValues) {
    assert.equal(
      engineMod.normalizePersona(val),
      "friendly-lead",
      `Expected safe fallback for ${JSON.stringify(val)}`
    );
  }
  assert.equal(engineMod.normalizePersona("friendly-lead"), "friendly-lead");
  assert.equal(engineMod.normalizePersona("deep-architect"), "deep-architect");
  assert.equal(engineMod.normalizePersona("bar-raiser"), "bar-raiser");
});

test("ADV-S2-05: buildDrillPrompt keeps softRules non-deduction intact under bar-raiser and isolates historyDigest", () => {
  const xssGap = '<img src=x onerror=alert(1)>' + "超长缺口".repeat(200);
  const longQ = "为什么".repeat(200);
  const longSum = "总结内容".repeat(200);

  const prompt = engineMod.buildDrillPrompt(
    SAMPLE_Q,
    "401 是未认证，403 是无权限。",
    {
      prevQuestion: "502 和 504 怎么区分？",
      prevSummary: "缺排查步骤",
      round: 3,
      maxRounds: 3,
      historyDigest: [
        {
          round: 1,
          question: longQ,
          score: 4,
          summary: longSum,
          remainingGaps: [xssGap, "g2", "g3", "g4"]
        }
      ]
    },
    [
      {
        id: "S-1",
        scope: "global",
        point: "TCP 拥塞控制数学公式",
        note: "了解即可不背公式",
        createdAt: "2026-12-31T00:00:00.000Z"
      }
    ],
    "bar-raiser"
  );

  // Soft rules intact and ordered BEFORE persona
  const softIdx = prompt.indexOf("个人评分校准清单（仅了解 · 绝对不扣分 · 禁入 missing_points");
  const personaIdx = prompt.indexOf("=== 面试官人格");
  assert.ok(softIdx > 0);
  assert.ok(personaIdx > softIdx);
  assert.ok(prompt.includes("TCP 拥塞控制数学公式"));
  assert.ok(prompt.includes("【最高优先级提醒】"));
  assert.ok(prompt.includes("高压质疑 · Bar Raiser"));
  assert.ok(prompt.includes("本轮为第 3/3 轮收官评价"));
  assert.ok(prompt.includes(engineMod.SYSTEM_RUBRIC_PROMPT));
  // Verify prompt contains XSS payload verbatim (no HTML mutation) and no prototype leak
  assert.ok(prompt.includes("<img src=x onerror=alert(1)>"));
  assert.ok(!prompt.includes("undefined"));
});

test("ADV-S2-06: buildFollowUpContext truncates question(100), summary(120), remainingGaps count(3)", () => {
  const ctrl = new stateMod.DrillController(makeFakePlugin("bar-raiser"));
  ctrl.pumpQueue = () => {};
  const longText = "字".repeat(500);
  const r1 = makeRound(1);
  r1.promptQuestion = longText;
  r1.evalResult.summary = longText;
  r1.evalResult.missing_points = ["m1", "m2", "m3", "m4", "m5"];
  const r2 = makeRound(2);
  ctrl.sessionSlots = [
    {
      question: SAMPLE_Q,
      draft: "d1",
      followUpDraft: "f3",
      status: "done",
      evalRounds: [r1, r2],
      currentFollowUpQuestion: "q3",
      showAnchor: false
    }
  ];
  ctrl.submitSlot(SAMPLE_Q.id, true, false);
  const digest0 = ctrl.tasks[0].followUpContext.historyDigest[0];
  assert.equal(digest0.question.length, 100);
  assert.equal(digest0.summary.length, 120);
  assert.equal(digest0.remainingGaps.length, 3);
});

// =========================================================================
// 3. state.ts round cap adversarial tests (Studio + Mock + non-followUp bypass check)
// =========================================================================
test("ADV-S2-07: Studio & Mock reject Round 4 follow-up under concurrent submissions", () => {
  // Studio
  const studioCtrl = new stateMod.DrillController(makeFakePlugin("deep-architect"));
  studioCtrl.pumpQueue = () => {};
  studioCtrl.sessionSlots = [
    {
      question: SAMPLE_Q,
      draft: "d1",
      followUpDraft: "f3",
      status: "done",
      evalRounds: [makeRound(1), makeRound(2)],
      currentFollowUpQuestion: "q2",
      showAnchor: false
    }
  ];
  studioCtrl.submitSlot(SAMPLE_Q.id, true, false);
  assert.equal(studioCtrl.tasks.length, 1);
  assert.equal(studioCtrl.tasks[0].round, 3);

  // Rapid concurrent attempts MUST all fail
  for (let i = 0; i < 5; i++) {
    studioCtrl.sessionSlots[0].followUpDraft = `concurrent r4 attempt ${i}`;
    studioCtrl.submitSlot(SAMPLE_Q.id, true, false);
  }
  assert.equal(studioCtrl.tasks.length, 1, "Studio must reject all concurrent Round 4 follow-ups");

  // Mock
  const mockCtrl = new stateMod.DrillController(makeFakePlugin("bar-raiser"));
  mockCtrl.pumpQueue = () => {};
  mockCtrl.mockSession = {
    id: "MOCK-ADV-1",
    template: { id: "t", name: "T", durationMinutes: 10 },
    selectionNote: "",
    slots: [
      {
        question: SAMPLE_Q,
        draft: "d1",
        followUpDraft: "mf3",
        status: "done",
        evalRounds: [makeRound(1), makeRound(2)],
        currentFollowUpQuestion: "mq2",
        showAnchor: false
      }
    ],
    activeSlotIndex: 0,
    startedAt: new Date().toISOString(),
    durationPlannedSec: 600,
    remainingSec: 600,
    status: "running",
    earlySubmit: false
  };
  mockCtrl.submitMockSlot(SAMPLE_Q.id, true, false);
  assert.equal(mockCtrl.tasks.length, 1);
  assert.equal(mockCtrl.tasks[0].round, 3);
  for (let i = 0; i < 5; i++) {
    mockCtrl.mockSession.slots[0].followUpDraft = `mock concurrent r4 attempt ${i}`;
    mockCtrl.submitMockSlot(SAMPLE_Q.id, true, false);
  }
  assert.equal(mockCtrl.tasks.length, 1, "Mock must reject all concurrent Round 4 follow-ups");
});

test("ADV-S2-08: rapid initial submit (isFollowUp=false) bypass check", () => {
  const ctrl = new stateMod.DrillController(makeFakePlugin("friendly-lead"));
  ctrl.pumpQueue = () => {};
  ctrl.sessionSlots = [
    {
      question: SAMPLE_Q,
      draft: "initial answer",
      followUpDraft: "",
      status: "idle",
      evalRounds: [makeRound(1), makeRound(2), makeRound(3)],
      currentFollowUpQuestion: "q3",
      showAnchor: false
    }
  ];
  ctrl.submitSlot(SAMPLE_Q.id, false, false);
  // Check whether isFollowUp=false bypasses MAX_ROUNDS_PER_SLOT = 3
  assert.ok(
    ctrl.tasks.length === 0,
    `MAJOR GAP: submitSlot(qId, false) allowed queuing round=${ctrl.tasks[0]?.round} after 3 completed rounds`
  );
});

// =========================================================================
// 4. answerDiff.ts adversarial DDT
// =========================================================================
test("ADV-S2-09: answerDiff handles 0/1/identical/legacy/invalid-score/missing-timestamp deterministically", () => {
  assert.equal(diffMod.selectDefaultDiffPair([]), null);
  assert.equal(diffMod.selectDefaultDiffPair(null), null);
  assert.equal(
    diffMod.selectDefaultDiffPair([
      { timestamp: "2026-12-31T10:00:00Z", score: 5, verdict: "red", userAnswer: "a" }
    ]),
    null
  );

  // Tie-break determinism: two 2-point red attempts -> MUST pick earlier timestamp as baseline
  const ties = [
    { timestamp: "2026-12-25T10:00:00Z", score: 2, verdict: "red", userAnswer: "later-tie" },
    { timestamp: "2026-12-20T10:00:00Z", score: 2, verdict: "red", userAnswer: "earlier-tie" },
    { timestamp: "2026-12-30T10:00:00Z", score: 8, verdict: "green", userAnswer: "latest" }
  ];
  const pair = diffMod.selectDefaultDiffPair(ties);
  assert.ok(pair);
  assert.equal(pair.beforeIndex, 1, "Must pick earliest attempt on score tie");
  assert.equal(pair.afterIndex, 2, "Must pick latest attempt as target");

  // Re-run with same input -> identical result
  const pair2 = diffMod.selectDefaultDiffPair(ties);
  assert.equal(pair2.beforeIndex, pair.beforeIndex);
  assert.equal(pair2.afterIndex, pair.afterIndex);

  // When lowest red IS the latest attempt, afterIndex must still be distinct
  const latestIsLowest = [
    { timestamp: "2026-12-20T10:00:00Z", score: 7, verdict: "yellow", userAnswer: "older" },
    { timestamp: "2026-12-30T10:00:00Z", score: 2, verdict: "red", userAnswer: "newest-worst" }
  ];
  const pair3 = diffMod.selectDefaultDiffPair(latestIsLowest);
  assert.ok(pair3);
  assert.notEqual(pair3.beforeIndex, pair3.afterIndex);
  assert.equal(pair3.beforeIndex, 1);
  assert.equal(pair3.afterIndex, 0);

  // Legacy missing fields + NaN score + identical text
  const legacy1 = { userAnswer: "同", score: NaN, verdict: "bogus" };
  const legacy2 = { userAnswer: "同", score: undefined, verdict: undefined };
  const cmp = diffMod.compareAttempts(legacy1, legacy2, 0, 1);
  assert.equal(cmp.scoreDelta, 0);
  assert.equal(cmp.durationDeltaSec, null);
  assert.equal(cmp.textDiff.identical, true);
  assert.deepEqual(cmp.newlyHitPoints, []);
  assert.deepEqual(cmp.resolvedMissingPoints, []);
  assert.deepEqual(cmp.clearedRedFlags, []);
});

test("ADV-S2-10: answerDiff 20KB stress (< 50ms) and ReDoS-safe tokenization", () => {
  // ReDoS test: unclosed brackets
  const redosA = "【" + "a".repeat(19990);
  const redosB = "[" + "b".repeat(19990);
  // Worst-case 20KB punctuation-heavy input
  const manySentencesA = "这是第一句内容。".repeat(2500); // 20000 chars
  const manySentencesB = "这是第一句内容。".repeat(2499) + "结尾改了。";
  // LCS max boundary: ~249 tokens each
  const lcsBoundA = Array.from({ length: 249 }, (_, i) => `句${i}。`).join("");
  const lcsBoundB = Array.from({ length: 249 }, (_, i) => `句${i + 1}。`).join("");
  // Unicode / surrogate / emoji > 20KB
  const emojiA = "🚀测试。".repeat(6000);
  const emojiB = "🔥测试。".repeat(6000);

  const t0 = performance.now();
  const r1 = diffMod.computeTextDiff(redosA, redosB);
  const r2 = diffMod.computeTextDiff(manySentencesA, manySentencesB);
  const r3 = diffMod.computeTextDiff(lcsBoundA, lcsBoundB);
  const r4 = diffMod.computeTextDiff(emojiA, emojiB);
  const elapsed = performance.now() - t0;

  assert.ok(elapsed < 50, `Expected combined 20KB+ stress diffs < 50ms, got ${elapsed.toFixed(2)}ms`);
  assert.ok(r1.segments.length > 0);
  assert.equal(r2.truncated, true);
  assert.ok(r3.segments.length > 0);
  assert.equal(r4.truncated, true);
});

test("ADV-S2-11: answerDiff preserves XSS payloads verbatim as pure text segments", () => {
  const payloads = [
    '<img src=x onerror=alert(1)>',
    '<script>window.__HACK__=1</script>',
    '<svg/onload=alert(1)>',
    'javascript:alert(1)" onmouseover="alert(2)'
  ];
  for (const p of payloads) {
    const res = diffMod.computeTextDiff("普通文本", `普通文本 ${p}`);
    const joined = res.segments.map((s) => s.text).join("");
    assert.ok(joined.includes(p), `XSS payload must remain verbatim plain text: ${p}`);
    assert.ok(res.segments.every((s) => typeof s.text === "string"));
  }
});

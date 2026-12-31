import assert from "node:assert/strict";
import test from "node:test";
import esbuild from "esbuild";

const capturedRequests = [];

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
          "export async function requestUrl(param) {",
          "  globalThis.__CD_S3_ADV_REQS__?.push(param);",
          "  return {",
          "    status: 200,",
          "    text: '{}',",
          "    json: { choices: [{ message: { content: JSON.stringify({ score: 8, verdict: 'green', summary: 'ok', hit_points: ['clear'], missing_points: [], bonus_reminders: [], red_flags: [], corrections: [], ideal_answer_zh: '', ideal_answer_en: '', follow_up_question: 'Why?', extracted_facts: [] }) } }] },",
          "    headers: {}",
          "  };",
          "}",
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

globalThis.__CD_S3_ADV_REQS__ = capturedRequests;

const l2 = await loadModule("src/englishL2Coach.ts");
const engine = await loadModule("src/engine.ts");

const XSS = `<img src=x onerror=alert(1)>`;
const XSS_SCRIPT = `<script>window.__pwn=1</script>`;

const Q_087 = {
  id: "Q-087",
  section: "外企英文",
  track: "外企英文",
  level: "P6",
  question: "Walk me through your proudest technical project",
  anchor: "Creed v70: 64B libUE4.so patch + DEX + UMG",
  detailLink: "",
  detailNote: "",
  detailHeading: ""
};

const Q_TRACK_B = {
  id: "Q-053",
  section: "Track B",
  track: "Track B · XR",
  level: "P7",
  question: "无源码怎么排查 libUE4.so 崩溃？",
  anchor: "logcat + 真机对比",
  detailLink: "",
  detailNote: "",
  detailHeading: ""
};

const Q_TRACK_D = {
  id: "Q-072",
  section: "Track D",
  track: "Track D · AI Agent",
  level: "P7",
  question: "KrabAgent Eval 如何验证防幻觉？",
  anchor: "Eval + pass^k + RAG",
  detailLink: "",
  detailNote: "",
  detailHeading: ""
};

// ---------------------------------------------------------------------------
// 1. splitL2Sentences adversarial cases
// ---------------------------------------------------------------------------
test("ADV-S3-01: splitL2Sentences protects abbreviations, filenames, versions, percentages", () => {
  const text =
    "We checked libUE4.so on v45.0 (e.g. 99.9% pass rate, i.e. stable). Then we moved to v70.0! Is that clear?";
  const parts = l2.splitL2Sentences(text);
  assert.equal(parts.length, 3, `Expected 3 sentences, got ${JSON.stringify(parts)}`);
  assert.ok(parts[0].includes("libUE4.so"));
  assert.ok(parts[0].includes("v45.0"));
  assert.ok(parts[0].includes("e.g."));
  assert.ok(parts[0].includes("99.9%"));
  assert.ok(parts[0].includes("i.e."));
  assert.ok(parts[1].includes("v70.0"));
  assert.equal(parts[2], "Is that clear?");
});

test("ADV-S3-02: splitL2Sentences handles empty, nullish, malformed punctuation, unicode/emoji", () => {
  for (const input of ["", "   ", null, undefined, "\n\n\t\n", "...", "!!!", "???"]) {
    assert.deepEqual(l2.splitL2Sentences(input), []);
  }
  const emojiParts = l2.splitL2Sentences("I shipped v45.0 🚀. It passed 100%! 日本語テスト。");
  assert.ok(emojiParts.length >= 2);
  assert.ok(emojiParts[0].includes("🚀"));
});

test("ADV-S3-03: splitL2Sentences handles 20KB English payload cleanly and quickly", () => {
  const sentence = "We ran full regression tests on libUE4.so v45.0 with e.g. 99.9% pass rate.";
  const repeats = Math.ceil(20500 / (sentence.length + 1));
  const payload = Array.from({ length: repeats }, () => sentence).join(" ");
  assert.ok(payload.length >= 20000);
  const t0 = Date.now();
  const parts = l2.splitL2Sentences(payload);
  const elapsed = Date.now() - t0;
  assert.equal(parts.length, repeats);
  assert.ok(elapsed < 1000, `splitL2Sentences took too long (${elapsed}ms) on 20KB input`);
});

// ---------------------------------------------------------------------------
// 2. getL2SentenceFrames malformed & XSS cases
// ---------------------------------------------------------------------------
test("ADV-S3-04: getL2SentenceFrames survives null/malformed vault buffer entries and keeps XSS literal", () => {
  const fallback = l2.getL2SentenceFrames(null);
  assert.equal(fallback.filter((f) => f.category === "survival-buffer").length, 5);
  assert.ok(fallback.filter((f) => f.category === "survival-buffer").every((f) => f.source === "builtin"));

  const malformed = [
    null,
    undefined,
    { en: 123, zh: "bad" },
    { en: "   ", zh: "blank" },
    {}
  ];
  const fallback2 = l2.getL2SentenceFrames(malformed);
  assert.ok(fallback2.filter((f) => f.category === "survival-buffer").every((f) => f.source === "builtin"));

  const withXss = [{ index: 1, en: `Say ${XSS} clearly.`, zh: XSS_SCRIPT }];
  const xssFrames = l2.getL2SentenceFrames(withXss);
  const buf = xssFrames.find((f) => f.category === "survival-buffer");
  assert.equal(buf.source, "vault");
  assert.ok(buf.en.includes(XSS));
  assert.equal(buf.zh, XSS_SCRIPT);
});

// ---------------------------------------------------------------------------
// 3. extractL2CueCards malformed, XSS, Track B/D zero-fabrication, & metrics regex
// ---------------------------------------------------------------------------
test("ADV-S3-05: extractL2CueCards handles malformed l2English/l2Keywords and XSS safely", () => {
  const weirdGuide = {
    questionId: "Q-087",
    l2English: `We fixed ${XSS} on libUE4.so v45.0. Then we tested ${XSS_SCRIPT}.`,
    l2Keywords: [null, undefined, 42, "", "  ", XSS, XSS.toUpperCase(), "  libUE4.so  "]
  };
  const cue = l2.extractL2CueCards(Q_087, weirdGuide, null);
  assert.equal(cue.hasDedicatedL2, true);
  assert.ok(cue.bilingualLines.some((l) => l.en.includes(XSS)));
  // Dedupe is case-insensitive, so XSS and XSS.toUpperCase() collapse to 1
  const xssMatches = cue.keyPhrases.filter((p) => p.toLowerCase() === XSS.toLowerCase());
  assert.equal(xssMatches.length, 1);
  assert.ok(cue.keyPhrases.includes("42"));

  // Non-string l2English coerced safely
  const nullGuide = { questionId: "Q-087", l2English: null, l2Keywords: "not-an-array" };
  const cue2 = l2.extractL2CueCards(Q_087, nullGuide, null);
  assert.equal(cue2.hasDedicatedL2, false);
  assert.equal(cue2.sourceLabel, "fallback");
});

test("ADV-S3-06: Track B/D fallback NEVER fabricates metrics when source has none", () => {
  const cueB = l2.extractL2CueCards(Q_TRACK_B, undefined, undefined);
  assert.equal(cueB.hasDedicatedL2, false);
  assert.equal(cueB.sourceLabel, "fallback");
  assert.deepEqual(cueB.keyMetrics, []);
  assert.ok(cueB.fallbackNotice.includes("暂无专属 L2 英文范文"));

  const cueD = l2.extractL2CueCards(Q_TRACK_D, undefined, null);
  assert.equal(cueD.hasDedicatedL2, false);
  assert.equal(cueD.sourceLabel, "fallback");
  assert.deepEqual(cueD.keyMetrics, []);
  assert.ok(cueD.keyPhrases.some((p) => p.toLowerCase() === "krabagent"));
});

test("ADV-S3-07: extractL2CueCards metric extraction regex preserves full tokens (37/38, 100%, 99.9%, 200 ms, 10 MB)", () => {
  const guide = {
    questionId: "Q-087",
    l2English:
      "We passed 37/38 cases with 100% pass rate, 99.9% uptime, 200 ms latency, and 10 MB memory after a 64-byte patch in 600s.",
    l2Keywords: []
  };
  const cue = l2.extractL2CueCards(Q_087, guide, null);
  const missingFullTokens = ["37/38", "100%", "99.9%", "200 ms", "10 MB"].filter(
    (tok) => !cue.keyMetrics.includes(tok)
  );
  assert.deepEqual(
    missingFullTokens,
    [],
    `METRIC_TOKEN_REGEX truncated composite metric tokens; got keyMetrics=${JSON.stringify(
      cue.keyMetrics
    )}, missing=${JSON.stringify(missingFullTokens)}`
  );
});

// ---------------------------------------------------------------------------
// 4. estimateL2SpeakingDuration adversarial bounds
// ---------------------------------------------------------------------------
test("ADV-S3-08: estimateL2SpeakingDuration stays bounded and finite for 20KB, mixed CN+EN, emoji, and bad targets", () => {
  const big = Array.from({ length: 3400 }, () => "device").join(" "); // ~23.8KB
  assert.ok(big.length > 20000);
  const estBig = l2.estimateL2SpeakingDuration(big, 60);
  assert.equal(estBig.enWords, 3400);
  assert.equal(estBig.band, "over");
  assert.ok(estBig.barPercent >= 0 && estBig.barPercent <= 100);
  assert.ok(Number.isFinite(estBig.minSec) && Number.isFinite(estBig.maxSec));
  assert.ok(estBig.minSec <= estBig.estimatedSec && estBig.estimatedSec <= estBig.maxSec);

  const mixedEmoji = "First, I checked 内存泄露 with logcat 🚀🔥 on PICO 4 (v45.0) — 100% 稳定！";
  const estMix = l2.estimateL2SpeakingDuration(mixedEmoji, Number.NaN);
  assert.equal(estMix.targetSec, 60);
  assert.equal(estMix.hasMixedLanguage, true);
  assert.ok(estMix.barPercent >= 0 && estMix.barPercent <= 100);
  assert.ok(Number.isFinite(estMix.ratio) && !Number.isNaN(estMix.ratio));

  const badTargets = [0, -60, Infinity, -Infinity, "99", {}, []];
  for (const t of badTargets) {
    const res = l2.estimateL2SpeakingDuration("hello world", t);
    assert.equal(res.targetSec, 60);
    assert.ok(res.barPercent >= 0 && res.barPercent <= 100);
    assert.ok(Number.isFinite(res.estimatedSec));
  }

  // Pure emoji / punctuation yields empty band
  const emojiOnly = l2.estimateL2SpeakingDuration("🚀🔥✨🎉 — …", 60);
  assert.equal(emojiOnly.band, "empty");
  assert.equal(emojiOnly.barPercent, 0);
  assert.equal(emojiOnly.estimatedSec, 0);
});

// ---------------------------------------------------------------------------
// 5. insertL2PhraseNonDestructive edge cases
// ---------------------------------------------------------------------------
test("ADV-S3-09: insertL2PhraseNonDestructive case-insensitive dedup, newlines, unicode, and XSS", () => {
  const base = "My draft line 1.\n";
  const r1 = l2.insertL2PhraseNonDestructive(base, "First, I checked logs.");
  assert.equal(r1.applied, true);
  assert.equal(r1.nextDraft, "My draft line 1.\nFirst, I checked logs.");
  assert.equal(r1.prevDraft, base);

  // Case-insensitive duplicate rejected
  const dup = l2.insertL2PhraseNonDestructive(r1.nextDraft, "  FIRST, I CHECKED LOGS.  ");
  assert.equal(dup.applied, false);
  assert.equal(dup.reason, "duplicate");
  assert.equal(dup.nextDraft, r1.nextDraft);

  // Empty draft gets clean phrase without leading space
  const fromEmpty = l2.insertL2PhraseNonDestructive("   \t  ", "Keep it short.");
  assert.equal(fromEmpty.applied, true);
  assert.equal(fromEmpty.nextDraft, "Keep it short.");

  // XSS + emoji kept verbatim
  const xssRes = l2.insertL2PhraseNonDestructive("Intro.", `${XSS} 🚀`);
  assert.equal(xssRes.applied, true);
  assert.ok(xssRes.nextDraft.includes(`${XSS} 🚀`));
});

// ---------------------------------------------------------------------------
// 6. filterL2Deck edge cases (empty bank, regex metachars, XSS, transitions)
// ---------------------------------------------------------------------------
test("ADV-S3-10: filterL2Deck handles empty bank, regex/XSS search chars, and filter transitions", () => {
  assert.deepEqual(l2.filterL2Deck([], {}, "all", "all", ""), []);
  assert.deepEqual(l2.filterL2Deck([], {}, "q086-q100", "red", "test"), []);

  const pool = [
    Q_087,
    Q_TRACK_B,
    Q_TRACK_D,
    {
      id: "Q-001",
      section: "基础",
      track: "通用基础",
      level: "P5",
      question: "regex [.*+?^${}()|[\\] token",
      anchor: "",
      detailLink: "",
      detailNote: "",
      detailHeading: ""
    }
  ];
  const progress = {
    "Q-087": { mastery: "green" },
    "Q-053": { mastery: "red" },
    "Q-072": { mastery: "yellow" }
  };

  // Must NOT throw on regex metacharacters or XSS payloads in search
  for (const evil of ["[.*+?^${}()|[]\\", "(unclosed", "a+b*c?", XSS, XSS_SCRIPT]) {
    assert.doesNotThrow(() => l2.filterL2Deck(pool, progress, "all", "all", evil));
    assert.deepEqual(l2.filterL2Deck(pool, progress, "all", "all", evil), []);
  }

  // Filter transitions
  assert.equal(l2.filterL2Deck(pool, progress, "all", "all", "").length, 3);
  assert.deepEqual(
    l2.filterL2Deck(pool, progress, "q086-q100", "green", "").map((q) => q.id),
    ["Q-087"]
  );
  assert.deepEqual(
    l2.filterL2Deck(pool, progress, "q086-q100", "red", ""),
    []
  );
  assert.deepEqual(
    l2.filterL2Deck(pool, progress, "track-b", "red", "").map((q) => q.id),
    ["Q-053"]
  );
  assert.deepEqual(
    l2.filterL2Deck(pool, progress, "track-d", "yellow", "eval").map((q) => q.id),
    ["Q-072"]
  );
  // Q-001 is excluded from L2 deck even if search matches
  assert.deepEqual(
    l2.filterL2Deck(pool, progress, "all", "all", "[.*+?"),
    []
  );
});

// ---------------------------------------------------------------------------
// 7. engine.ts: normalizeLanguageMode prototype safety, prompt priority, dedup, unavailable CLI
// ---------------------------------------------------------------------------
test("ADV-S3-11: normalizeLanguageMode rejects prototype and coerced payloads", () => {
  const nullProto = Object.create(null);
  nullProto.toString = () => "en-l2";
  const spoof = { toString: () => "en-l2", valueOf: () => "en-l2" };

  assert.equal(engine.normalizeLanguageMode ? engine.normalizeLanguageMode("en-l2") : l2.normalizeLanguageMode("en-l2"), "en-l2");
  for (const evil of [
    "__proto__",
    "constructor",
    "prototype",
    "toString",
    "hasOwnProperty",
    "EN-L2",
    "en-l2 ",
    " en-l2",
    ["en-l2"],
    { mode: "en-l2" },
    spoof,
    nullProto,
    Symbol("en-l2"),
    true,
    false,
    1,
    0,
    null,
    undefined
  ]) {
    assert.equal(l2.normalizeLanguageMode(evil), "zh");
  }
});

test("ADV-S3-12: buildDrillPrompt en-l2 + bar-raiser + softRules + followUpContext preserves non-deduction rule", () => {
  const softRules = [
    {
      id: "SOFT-1",
      scope: "question",
      questionId: "Q-087",
      point: "C++ template metaprogramming",
      note: "仅了解不扣分",
      createdAt: "2026-12-31T00:00:00Z"
    }
  ];
  const followUp = {
    prevQuestion: "Why two devices?",
    prevSummary: "Clear answer, could add boundary.",
    round: 3,
    maxRounds: 3,
    historyDigest: [
      { round: 1, question: "Project?", score: 7, summary: "Good start", remainingGaps: ["risk"] },
      { round: 2, question: "Why 64B?", score: 8, summary: "Solid", remainingGaps: [] }
    ]
  };
  const prompt = engine.buildDrillPrompt(
    Q_087,
    "My answer is short and clear.",
    followUp,
    softRules,
    "bar-raiser",
    "en-l2"
  );
  assert.ok(prompt.includes("个人评分校准清单（仅了解 · 绝对不扣分 · 禁入 missing_points · 放入 bonus_reminders）"));
  assert.ok(prompt.includes("C++ template metaprogramming"));
  assert.ok(prompt.includes("bar-raiser"));
  assert.ok(prompt.includes("languageMode: en-l2"));
  assert.ok(prompt.includes("最高优先级锁死"));
  assert.ok(prompt.includes("Round 3 / 3"));
  assert.ok(prompt.includes("严禁因为词汇简单"));
});

test("ADV-S3-13: OpenAI-compatible path strips only leading SYSTEM_RUBRIC_PROMPT and never drops non-matching prompt", async () => {
  capturedRequests.length = 0;
  const settings = {
    engineMode: "llm-api",
    apiFormat: "openai-compatible",
    apiBaseUrl: "http://example.local/v1",
    apiKey: "k",
    apiModel: "m",
    apiTemperature: 0.2,
    interviewerPersona: "bar-raiser",
    defaultLanguageMode: "en-l2"
  };

  // Case A: non-matching custom prompt must remain 100% intact
  const customPrompt = "Custom instruction block: evaluate strictly without stripping.";
  await engine.evaluateWithLlmApi(settings, customPrompt);
  const bodyA = JSON.parse(capturedRequests[0].body);
  assert.equal(bodyA.messages[0].content, engine.SYSTEM_RUBRIC_PROMPT);
  assert.equal(bodyA.messages[1].content, customPrompt);

  // Case B: if user answer itself pastes SYSTEM_RUBRIC_PROMPT, only the leading copy is stripped
  const userWithCopy = `Here is what I read:\n${engine.SYSTEM_RUBRIC_PROMPT}`;
  await engine.runEvaluation(settings, Q_087, userWithCopy, "", "", {
    persona: "bar-raiser",
    languageMode: "en-l2"
  });
  const bodyB = JSON.parse(capturedRequests[1].body);
  assert.equal(bodyB.messages[1].content.startsWith(engine.SYSTEM_RUBRIC_PROMPT), false);
  assert.ok(bodyB.messages[1].content.includes("Here is what I read:"));
  assert.ok(bodyB.messages[1].content.includes("languageMode: en-l2"));
  assert.ok(bodyB.messages[1].content.includes("bar-raiser"));
});

test("ADV-S3-14: unavailable AGY CLI fails loudly without silent fallback", async () => {
  const settings = {
    engineMode: "agy-cli",
    agyCliPath: "C:\\definitely-missing-dir-cd\\agy-missing.exe",
    agyModel: "",
    agyEffort: "low",
    agyTimeoutSec: 15,
    interviewerPersona: "friendly-lead",
    defaultLanguageMode: "en-l2"
  };
  await assert.rejects(
    () => engine.runEvaluation(settings, Q_087, "Test answer", "", "", { languageMode: "en-l2" }),
    /不存在|未检测到|失败/
  );
});

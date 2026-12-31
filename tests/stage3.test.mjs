import assert from "node:assert/strict";
import * as fs from "node:fs";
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
          "export async function requestUrl(param) { globalThis.__CD_STAGE3_REQS__?.push(param); return { status: 200, text: '{}', json: { choices: [{ message: { content: JSON.stringify({ score: 8, verdict: 'green', summary: 'ok', hit_points: ['clear'], missing_points: [], bonus_reminders: [], red_flags: [], corrections: [], ideal_answer_zh: '', ideal_answer_en: '', follow_up_question: 'Why?', extracted_facts: [] }) } }] }, headers: {} }; }",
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

globalThis.__CD_STAGE3_REQS__ = capturedRequests;

const l2Mod = await loadModule("src/englishL2Coach.ts");
const engineMod = await loadModule("src/engine.ts");

const Q087 = {
  id: "Q-087",
  section: "外企英文",
  track: "外企英文",
  level: "P6",
  question: "Walk me through your proudest technical project",
  anchor: "Creed v70: zero source -> 64B libUE4.so + DEX + UMG -> 2 PICO devices verified",
  detailLink: "",
  detailNote: "",
  detailHeading: ""
};

const Q087_GUIDE = {
  questionId: "Q-087",
  title: "Walk me through your proudest technical project",
  sourceFile: "07-详解.md",
  moduleTag: "外企英文",
  suggestedDuration: "45-60s",
  oneLiner: "Creed v45→v70 无源码单机化",
  pitfallGuard: "说 64-byte",
  ammoHint: "Creed",
  coreConclusion: "主讲 Creed v45→v70 无源码单机化改造，突出最小改动原则。",
  actionHooks: [
    "三层拆解：二进制层 64-byte libUE4.so 补丁 + DEX + UMG。",
    "双 PICO 真机验收。"
  ],
  followUpDefenses: [],
  pitfallBoundary: [],
  l2English:
    "My proudest project is moving a VR game from v45 to v70 for offline single-player use, with no source code. I worked on three layers: a 64-byte patch in libUE4.so, DEX code changes, and UMG UI fixes. I ran full acceptance tests on two PICO devices with two different Android versions.",
  l2Keywords: [
    "offline single-player",
    "  no source code  ",
    "",
    "   ",
    "64-byte patch",
    "64-byte patch",
    "real headsets",
    "acceptance tests"
  ]
};

const TRACK_B_Q = {
  id: "Q-053",
  section: "Track B",
  track: "Track B",
  level: "P7",
  question: "无源码怎么定位闭源三方 SDK 故障？（Creed v70）",
  anchor: "libUE4.so 64B 补丁 + DEX + UMG + 双真机验收",
  detailLink: "",
  detailNote: "",
  detailHeading: ""
};

const TRACK_D_Q = {
  id: "Q-072",
  section: "Track D",
  track: "Track D",
  level: "P7",
  question: "KrabAgent 的证据短编号怎么把防幻觉变确定性断言？",
  anchor: "Eval + pass^k + moss + RAG 边界",
  detailLink: "",
  detailNote: "",
  detailHeading: ""
};

const ACADEMIC_FLUFF_BLACKLIST = [
  "utilize",
  "ameliorate",
  "synergistic",
  "paradigm",
  "facilitate",
  "endeavor",
  "subsequently",
  "commence",
  "elucidate",
  "hermeneutic",
  "ubiquitous"
];

test("DDT-01: empty l2BufferLines falls back verbatim to 5 builtin survival buffer lines", () => {
  const frames = l2Mod.getL2SentenceFrames([]);
  const buffers = frames.filter((f) => f.category === "survival-buffer");
  assert.equal(buffers.length, 5);
  assert.ok(buffers.every((b) => b.source === "builtin"));
  assert.equal(
    buffers[0].en,
    "My spoken English is still improving, so I will speak slowly and clearly."
  );
  assert.equal(
    buffers[4].en,
    "I do not know the exact word right now, so I will say it in a simple way."
  );
});

test("DDT-02: non-empty Vault l2BufferLines takes priority across all 6 categories", () => {
  const vaultLines = [
    { index: 1, en: "Let me speak slowly.", zh: "我慢点说。" },
    { index: 2, en: "Could you repeat that?", zh: "能复述吗？" },
    { index: 3, en: "Give me two seconds.", zh: "给我两秒。" },
    { index: 4, en: "Do you mean testing?", zh: "是指测试吗？" },
    { index: 5, en: "Let me say it simply.", zh: "我简单说。" }
  ];
  const frames = l2Mod.getL2SentenceFrames(vaultLines);
  const buffers = frames.filter((f) => f.category === "survival-buffer");
  assert.equal(buffers.length, 5);
  assert.ok(buffers.every((b) => b.source === "vault"));
  assert.equal(buffers[0].en, "Let me speak slowly.");

  const categories = [
    "star-open",
    "tech-action",
    "metrics-impact",
    "honest-tradeoff",
    "clarify",
    "survival-buffer"
  ];
  for (const cat of categories) {
    assert.ok(
      frames.filter((f) => f.category === cat).length > 0,
      `Category ${cat} must not be empty`
    );
  }
});

test("DDT-03: all sentence frames are short, plain L2 English with zero academic fluff", () => {
  const frames = l2Mod.getL2SentenceFrames([]);
  for (const f of frames) {
    const words = f.en.match(/[A-Za-z0-9]+(?:['’.-][A-Za-z0-9]+)*/g) ?? [];
    assert.ok(
      words.length <= 18,
      `Frame ${f.id} too long (${words.length} words): ${f.en}`
    );
    const lower = f.en.toLowerCase();
    for (const banned of ACADEMIC_FLUFF_BLACKLIST) {
      assert.equal(
        lower.includes(banned),
        false,
        `Frame ${f.id} contains academic fluff word "${banned}"`
      );
    }
    // No fabricated company revenue/percentage metrics baked into builtin frames
    assert.equal(/\$\d+|\b\d+%/.test(f.en), false, `Frame ${f.id} must not hardcode metrics`);
  }
});

test("DDT-04: extractL2CueCards extracts real metrics, verbs, sentences & l2Keywords from Q-087", () => {
  const cue = l2Mod.extractL2CueCards(Q087, Q087_GUIDE, null);
  assert.equal(cue.hasDedicatedL2, true);
  assert.equal(cue.sourceLabel, "spoken-guide");
  assert.equal(cue.fallbackNotice, undefined);
  assert.equal(cue.bilingualLines.length, 3);
  assert.ok(
    cue.bilingualLines[1].en.includes("libUE4.so"),
    "splitL2Sentences must NOT split inside libUE4.so"
  );
  assert.ok(cue.keyMetrics.includes("64-byte"));
  assert.ok(cue.keyMetrics.includes("v45"));
  assert.ok(cue.keyMetrics.includes("v70"));
  assert.ok(cue.keyVerbs.includes("ran") || cue.keyVerbs.includes("worked on"));
  assert.deepEqual(cue.keyPhrases, [
    "offline single-player",
    "no source code",
    "64-byte patch",
    "real headsets",
    "acceptance tests"
  ]);
});

test("DDT-05: Track B/D question without guide reuses linkedAmmo.englishHook safely", () => {
  const ammo = {
    id: "creed",
    title: "Creed",
    englishHook:
      "I delivered an offline single-player build from v45 to v70 with no source code, using a 64-byte libUE4.so patch verified on two PICO headsets.",
    oneLinePitch: "无源码三层改造"
  };
  const cue = l2Mod.extractL2CueCards(TRACK_B_Q, undefined, ammo);
  assert.equal(cue.hasDedicatedL2, false);
  assert.equal(cue.sourceLabel, "project-ammo");
  assert.ok(cue.fallbackNotice && cue.fallbackNotice.includes("暂无专属 L2 英文范文"));
  assert.ok(cue.keyMetrics.includes("64-byte"));
  assert.ok(cue.keyMetrics.includes("v45"));
  assert.ok(cue.keyMetrics.includes("v70"));
  assert.ok(cue.keyVerbs.includes("delivered"));
  assert.ok(cue.bilingualLines[0].en.includes("libUE4.so"));
});

test("DDT-06: Track D question with neither guide nor linkedAmmo falls back cleanly with zero fabricated metrics", () => {
  const cue = l2Mod.extractL2CueCards(TRACK_D_Q, undefined, undefined);
  assert.equal(cue.hasDedicatedL2, false);
  assert.equal(cue.sourceLabel, "fallback");
  assert.ok(cue.fallbackNotice && cue.fallbackNotice.includes("暂无专属 L2 英文范文"));
  assert.equal(cue.bilingualLines.length, 3);
  assert.ok(cue.keyPhrases.some((p) => p.toLowerCase() === "krabagent"));
  assert.ok(cue.keyPhrases.some((p) => p.toLowerCase() === "eval"));
  assert.equal(cue.keyMetrics.length, 0, "Must NEVER fabricate metrics when absent");
});

test("DDT-07: blank or noisy l2English safely degrades without throwing", () => {
  for (const noisy of ["", "   ", "\n\n...\n   ", "!!!???"]) {
    const guide = { ...Q087_GUIDE, l2English: noisy };
    const cue = l2Mod.extractL2CueCards(Q087, guide, null);
    assert.equal(cue.hasDedicatedL2, false);
    assert.equal(cue.sourceLabel, "fallback");
    assert.equal(l2Mod.splitL2Sentences(noisy).length, 0);
  }
  const s = l2Mod.splitL2Sentences(
    "We checked v1.0 in libUE4.so (e.g. 97.37% pass). Then we fixed it!"
  );
  assert.equal(s.length, 2);
  assert.ok(s[0].includes("libUE4.so"));
  assert.ok(s[0].includes("97.37%"));
});

test("DDT-08: dirty l2Keywords are trimmed, filtered, and case-insensitively deduplicated", () => {
  const guide = {
    ...Q087_GUIDE,
    l2Keywords: ["", "  ", "bug tickets", "Bug Tickets", "  `PICO`  "]
  };
  const cue = l2Mod.extractL2CueCards(Q087, guide, null);
  assert.deepEqual(cue.keyPhrases, ["bug tickets", "PICO"]);
});

test("DDT-09: estimateL2SpeakingDuration handles empty/whitespace/punctuation safely", () => {
  for (const input of ["", "   ", ".,?!;:"]) {
    const res = l2Mod.estimateL2SpeakingDuration(input, 60);
    assert.equal(res.enWords, 0);
    assert.equal(res.zhChars, 0);
    assert.equal(res.minSec, 0);
    assert.equal(res.maxSec, 0);
    assert.equal(res.estimatedSec, 0);
    assert.equal(Number.isNaN(res.estimatedSec), false);
    assert.equal(res.band, "empty");
  }
});

test("DDT-10: estimateL2SpeakingDuration calculates 120 words -> 55-65s (mid 60s, sweet band)", () => {
  const text = Array.from({ length: 120 }, () => "word").join(" ");
  const res = l2Mod.estimateL2SpeakingDuration(text, 60);
  assert.equal(res.enWords, 120);
  assert.equal(res.minSec, 55);
  assert.equal(res.maxSec, 65);
  assert.equal(res.estimatedSec, 60);
  assert.equal(res.band, "sweet");
  assert.equal(res.hasMixedLanguage, false);
});

test("DDT-11: estimateL2SpeakingDuration handles mixed CN/EN without NaN", () => {
  const res = l2Mod.estimateL2SpeakingDuration(
    "I checked 内存 with logcat and 64-byte patch",
    60
  );
  assert.equal(res.enWords, 7);
  assert.equal(res.zhChars, 2);
  assert.equal(res.hasMixedLanguage, true);
  assert.ok(Number.isFinite(res.estimatedSec) && res.estimatedSec > 0);
});

test("DDT-12: estimateL2SpeakingDuration clamps barPercent to 100 for 400 words", () => {
  const text = Array.from({ length: 400 }, () => "test").join(" ");
  const res = l2Mod.estimateL2SpeakingDuration(text, 60);
  assert.equal(res.band, "over");
  assert.equal(res.barPercent, 100);
});

test("DDT-13: normalizeLanguageMode safely falls back dirty values to zh", () => {
  assert.equal(l2Mod.normalizeLanguageMode("en-l2"), "en-l2");
  for (const dirty of ["zh", "fr", "", undefined, null, 123, "EN-L2"]) {
    assert.equal(l2Mod.normalizeLanguageMode(dirty), "zh");
  }
});

test("DDT-14: buildDrillPrompt omits en-l2 block when languageMode is omitted or zh", () => {
  const pDefault = engineMod.buildDrillPrompt(Q087, "sample answer");
  const pZh = engineMod.buildDrillPrompt(Q087, "sample answer", undefined, [], "friendly-lead", "zh");
  assert.equal(pDefault.includes("languageMode: en-l2"), false);
  assert.equal(pZh.includes("languageMode: en-l2"), false);
  assert.equal(pDefault, pZh);
});

test("DDT-15: en-l2 + bar-raiser + softRules locks non-deduction override as highest priority", () => {
  const softRules = [
    {
      id: "SOFT-1",
      scope: "global",
      point: "GRE academic words",
      note: "仅了解不扣分",
      createdAt: "2026-12-31T00:00:00Z"
    }
  ];
  const prompt = engineMod.buildDrillPrompt(
    Q087,
    "My project was Creed v70.",
    undefined,
    softRules,
    "bar-raiser",
    "en-l2"
  );
  assert.ok(prompt.includes("languageMode: en-l2"));
  assert.ok(prompt.includes("严禁因为词汇简单"));
  assert.ok(prompt.includes("bar-raiser"));
  assert.ok(prompt.includes("个人评分校准清单（仅了解 · 绝对不扣分 · 禁入 missing_points · 放入 bonus_reminders）"));
  assert.ok(prompt.includes("GRE academic words"));
  assert.ok(prompt.includes("最高优先级锁死"));
});

test("DDT-16: insertL2PhraseNonDestructive preserves draft, deduplicates, supports undo, and keeps XSS text raw", () => {
  const base = "My project was Creed.";
  const first = l2Mod.insertL2PhraseNonDestructive(
    base,
    "First, I checked logs."
  );
  assert.equal(first.applied, true);
  assert.equal(first.prevDraft, base);
  assert.equal(first.nextDraft, "My project was Creed. First, I checked logs.");

  // Duplicate insert is blocked
  const dup = l2Mod.insertL2PhraseNonDestructive(
    first.nextDraft,
    "first, i checked logs."
  );
  assert.equal(dup.applied, false);
  assert.equal(dup.reason, "duplicate");
  assert.equal(dup.nextDraft, first.nextDraft);

  // Empty phrase ignored
  const empty = l2Mod.insertL2PhraseNonDestructive(base, "   ");
  assert.equal(empty.applied, false);
  assert.equal(empty.reason, "empty-phrase");

  // XSS string stays plain literal text (never evaluated or stripped unexpectedly)
  const xss = "<script>window.__xss=1</script>";
  const xssRes = l2Mod.insertL2PhraseNonDestructive(base, xss);
  assert.equal(xssRes.applied, true);
  assert.ok(xssRes.nextDraft.includes(xss));
});

test("Stage 2 catch: OpenAI-compatible evaluateWithLlmApi does not duplicate SYSTEM_RUBRIC_PROMPT in user message", async () => {
  capturedRequests.length = 0;
  const settings = {
    engineMode: "llm-api",
    apiFormat: "openai-compatible",
    apiBaseUrl: "http://example.local/v1",
    apiKey: "test-key",
    apiModel: "test-model",
    apiTemperature: 0.2,
    interviewerPersona: "friendly-lead",
    defaultLanguageMode: "en-l2"
  };
  await engineMod.runEvaluation(settings, Q087, "I tested it.", "", "", {
    languageMode: "en-l2"
  });
  assert.equal(capturedRequests.length, 1);
  const body = JSON.parse(capturedRequests[0].body);
  assert.equal(body.messages[0].role, "system");
  assert.equal(body.messages[0].content, engineMod.SYSTEM_RUBRIC_PROMPT);
  assert.equal(body.messages[1].role, "user");
  assert.equal(
    body.messages[1].content.includes(engineMod.SYSTEM_RUBRIC_PROMPT),
    false,
    "User message must NOT duplicate SYSTEM_RUBRIC_PROMPT verbatim"
  );
  assert.ok(
    body.messages[1].content.includes("languageMode: en-l2"),
    "User message must still carry en-l2 rubric directive"
  );
});

test("filterL2Deck filters across all, q086-q100, track-b, track-d, mastery and search", () => {
  const pool = [
    Q087,
    TRACK_B_Q,
    TRACK_D_Q,
    {
      id: "Q-001",
      section: "基础",
      track: "通用基础",
      level: "P5",
      question: "黑盒测试",
      anchor: "",
      detailLink: "",
      detailNote: "",
      detailHeading: ""
    }
  ];
  const progress = {
    "Q-087": { mastery: "yellow" },
    "Q-053": { mastery: "red" }
  };
  assert.equal(l2Mod.filterL2Deck(pool, progress, "all", "all", "").length, 3);
  assert.deepEqual(
    l2Mod.filterL2Deck(pool, progress, "q086-q100", "all", "").map((q) => q.id),
    ["Q-087"]
  );
  assert.deepEqual(
    l2Mod.filterL2Deck(pool, progress, "track-b", "red", "").map((q) => q.id),
    ["Q-053"]
  );
  assert.deepEqual(
    l2Mod.filterL2Deck(pool, progress, "track-d", "unseen", "eval").map((q) => q.id),
    ["Q-072"]
  );
});

test("Static hygiene: EnglishL2Tab & englishL2Coach contain zero naked select, dialogs, or dangerouslySetInnerHTML", () => {
  for (const rel of ["src/ui/EnglishL2Tab.tsx", "src/englishL2Coach.ts"]) {
    const content = fs.readFileSync(rel, "utf8");
    assert.equal(/<select\b/i.test(content), false, `${rel} must not contain naked <select>`);
    assert.equal(/\balert\s*\(/.test(content), false, `${rel} must not call alert()`);
    assert.equal(/\bconfirm\s*\(/.test(content), false, `${rel} must not call confirm()`);
    assert.equal(/\bprompt\s*\(/.test(content), false, `${rel} must not call prompt()`);
    assert.equal(
      /dangerouslySetInnerHTML/.test(content),
      false,
      `${rel} must not use dangerouslySetInnerHTML`
    );
  }
});

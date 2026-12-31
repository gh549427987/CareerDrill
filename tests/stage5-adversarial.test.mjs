import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as path from "node:path";
import { performance } from "node:perf_hooks";
import test from "node:test";
import esbuild from "esbuild";

const ROOT = process.cwd();

async function loadModule(entry) {
  const obsidianStubPlugin = {
    name: "obsidian-stub-stage5-adv",
    setup(build) {
      build.onResolve({ filter: /^obsidian$/ }, () => ({
        path: "obsidian",
        namespace: "obsidian-stub"
      }));
      build.onLoad({ filter: /.*/, namespace: "obsidian-stub" }, () => ({
        contents: [
          "export async function requestUrl() { throw new Error('unexpected requestUrl in unit test'); }",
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
  const encoded = Buffer.from(result.outputFiles[0].text, "utf8").toString("base64");
  return import(`data:text/javascript;base64,${encoded}`);
}

const answerDiffMod = await loadModule("src/answerDiff.ts");
const l2CoachMod = await loadModule("src/englishL2Coach.ts");
const historyMod = await loadModule("src/history.ts");
const weeklyMod = await loadModule("src/weeklyReport.ts");
const chartMod = await loadModule("src/chartOptions.ts");
const ammoMod = await loadModule("src/projectAmmoParser.ts");
const typesMod = await loadModule("src/types.ts");

function makeAttempt(overrides = {}) {
  return {
    timestamp: "2026-12-20T10:00:00.000Z",
    userAnswer: "默认测试作答。",
    score: 6,
    verdict: "yellow",
    summary: "核心沾边",
    hitPoints: ["命中点A"],
    missingPoints: ["漏点B"],
    redFlags: [],
    durationSec: 45,
    ...overrides
  };
}

// =========================================================================
// 1. Adversarial DDT: selectBestDiffPair() & computeTextDiff()
// =========================================================================
test("ADV-01: selectBestDiffPair handles null, undefined, non-array, empty, 1-item, corrupt entries", () => {
  assert.equal(answerDiffMod.selectBestDiffPair(null), null);
  assert.equal(answerDiffMod.selectBestDiffPair(undefined), null);
  assert.equal(answerDiffMod.selectBestDiffPair("invalid"), null);
  assert.equal(answerDiffMod.selectBestDiffPair({}), null);
  assert.equal(answerDiffMod.selectBestDiffPair([]), null);
  assert.equal(answerDiffMod.selectBestDiffPair([makeAttempt({ score: 4 })]), null);
  assert.equal(answerDiffMod.selectBestDiffPair([null, undefined]), null);
  assert.equal(answerDiffMod.selectBestDiffPair([null, makeAttempt({ score: 5 })]), null);

  // Two valid items surrounded by corrupt entries preserve original indices
  const validA = makeAttempt({ timestamp: "2026-12-01T10:00:00Z", score: 3, verdict: "red" });
  const validB = makeAttempt({ timestamp: "2026-12-02T10:00:00Z", score: 9, verdict: "green" });
  const pair = answerDiffMod.selectBestDiffPair([null, validA, "bad", validB, undefined]);
  assert.ok(pair);
  assert.equal(pair.beforeIndex, 1);
  assert.equal(pair.afterIndex, 3);
  assert.equal(pair.before.score, 3);
  assert.equal(pair.after.score, 9);
});

test("ADV-02: selectBestDiffPair handles all-identical attempts without self-comparison", () => {
  const same = {
    timestamp: "2026-12-10T08:00:00.000Z",
    userAnswer: "完全一致的答案。",
    score: 7,
    verdict: "yellow",
    summary: "ok",
    hitPoints: [],
    missingPoints: [],
    redFlags: [],
    durationSec: 40
  };
  const pair = answerDiffMod.selectBestDiffPair([{ ...same }, { ...same }, { ...same }]);
  assert.ok(pair);
  assert.notEqual(pair.beforeIndex, pair.afterIndex);
  assert.equal(pair.beforeIndex, 0);
  assert.equal(pair.afterIndex, 2);

  const diff = answerDiffMod.compareAttempts(pair.before, pair.after, pair.beforeIndex, pair.afterIndex);
  assert.equal(diff.scoreDelta, 0);
  assert.equal(diff.textDiff.identical, true);
});

test("ADV-03: selectBestDiffPair tie-breaking (red baseline earliest, best target latest; missing timestamps use index)", () => {
  // Multiple red lowest=3: earliest (t=01) wins baseline
  // Multiple best=9: latest (t=04) wins target over earlier (t=02)
  const attempts = [
    makeAttempt({ timestamp: "2026-12-02T10:00:00Z", score: 9, verdict: "green", userAnswer: "best-early" }),
    makeAttempt({ timestamp: "2026-12-01T10:00:00Z", score: 3, verdict: "red", userAnswer: "red-early" }),
    makeAttempt({ timestamp: "2026-12-03T10:00:00Z", score: 3, verdict: "red", userAnswer: "red-late" }),
    makeAttempt({ timestamp: "2026-12-04T10:00:00Z", score: 9, verdict: "green", userAnswer: "best-late" }),
    makeAttempt({ timestamp: "2026-12-05T10:00:00Z", score: 5, verdict: "red", userAnswer: "latest-regressed" })
  ];
  const best = answerDiffMod.selectBestDiffPair(attempts);
  assert.ok(best);
  assert.equal(best.before.userAnswer, "red-early");
  assert.equal(best.after.userAnswer, "best-late");

  const def = answerDiffMod.selectDefaultDiffPair(attempts);
  assert.ok(def);
  assert.equal(def.before.userAnswer, "red-early");
  assert.equal(def.after.userAnswer, "latest-regressed");

  // Missing timestamps fall back cleanly to original index ordering
  const noTs = [
    { userAnswer: "idx0", score: 4, verdict: "red" },
    { userAnswer: "idx1", score: 9, verdict: "green" },
    { userAnswer: "idx2", score: 9, verdict: "green" },
    { userAnswer: "idx3", score: 4, verdict: "red" }
  ];
  const bestNoTs = answerDiffMod.selectBestDiffPair(noTs);
  assert.ok(bestNoTs);
  assert.equal(bestNoTs.beforeIndex, 0);
  assert.equal(bestNoTs.afterIndex, 2);
});

test("ADV-04: selectBestDiffPair handles legacy missing fields, negative scores, 0, 10, NaN, Infinity", () => {
  // Negative scores & 10
  const negToTen = [
    makeAttempt({ timestamp: "2026-12-01T00:00:00Z", score: -5, verdict: "red" }),
    makeAttempt({ timestamp: "2026-12-02T00:00:00Z", score: 0, verdict: "red" }),
    makeAttempt({ timestamp: "2026-12-03T00:00:00Z", score: 10, verdict: "green" }),
    makeAttempt({ timestamp: "2026-12-04T00:00:00Z", score: -1, verdict: "red" })
  ];
  const p1 = answerDiffMod.selectBestDiffPair(negToTen);
  assert.ok(p1);
  assert.equal(p1.before.score, -5);
  assert.equal(p1.after.score, 10);

  // All 10s
  const allTen = [
    makeAttempt({ timestamp: "2026-12-01T00:00:00Z", score: 10, verdict: "green" }),
    makeAttempt({ timestamp: "2026-12-02T00:00:00Z", score: 10, verdict: "green" })
  ];
  const p2 = answerDiffMod.selectBestDiffPair(allTen);
  assert.ok(p2);
  assert.equal(p2.beforeIndex, 0);
  assert.equal(p2.afterIndex, 1);

  // Legacy missing fields + NaN/Infinity/non-numeric strings
  const legacy = [
    { userAnswer: "", timestamp: "bad-date" },
    { userAnswer: "ok", score: Number.NaN, verdict: "unknown" },
    { userAnswer: "inf", score: Number.POSITIVE_INFINITY },
    { userAnswer: "ten", score: "10" }
  ];
  const p3 = answerDiffMod.selectBestDiffPair(legacy);
  assert.ok(p3);
  assert.equal(p3.beforeIndex, 0); // score coerced to 0
  assert.equal(p3.afterIndex, 3); // numeric "10" > 0 (Infinity coerced to 0)
  const cmp = answerDiffMod.compareAttempts(p3.before, p3.after, p3.beforeIndex, p3.afterIndex);
  assert.equal(Number.isFinite(cmp.scoreDelta), true);
  assert.equal(cmp.scoreDelta, 10);
});

test("ADV-05: computeTextDiff reconstructs empty, whitespace, XSS, unicode/emoji, and >20KB texts exactly", () => {
  const xssA = '<img src=x onerror=alert(1)> 旧版本 "onclick=alert(2)" 🚀👨‍👩‍👧‍👦 𠮷野家';
  const xssB = '<script>alert("xss")</script> 新版本 javascript:alert(3) 🎯🔥 𠮷野家 Pro';
  const cases = [
    ["", ""],
    ["   \n\t  ", ""],
    ["", "   \n  "],
    [xssA, xssB],
    [xssA, xssA],
    ["前段".repeat(12000) + "OLD_END", "前段".repeat(12000) + "NEW_END"],
    ["开头\n" + "🚀".repeat(200) + "\n结尾", "开头\n" + "🔥".repeat(200) + "\n结尾"]
  ];

  for (const [b, a] of cases) {
    const res = answerDiffMod.computeTextDiff(b, a);
    const expB = b.slice(0, answerDiffMod.MAX_DIFF_CHARS);
    const expA = a.slice(0, answerDiffMod.MAX_DIFF_CHARS);
    const left = res.segments.filter((s) => s.type !== "add").map((s) => s.text).join("");
    const right = res.segments.filter((s) => s.type !== "del").map((s) => s.text).join("");
    assert.equal(left, expB, `Left split reconstruction mismatch for len=${b.length}`);
    assert.equal(right, expA, `Right split reconstruction mismatch for len=${a.length}`);
    assert.ok(Array.isArray(res.segments));
  }
});

// =========================================================================
// 2. Adversarial DDT: extractL2CueCards()
// =========================================================================
test("ADV-06: extractL2CueCards 6v5 misaligned strips markdown and isolates standaloneZhHooks", () => {
  const q = {
    id: "Q-087",
    section: "外企",
    track: "外企英文",
    level: "L2",
    question: "Hard trade-off?",
    anchor: "Creed, moss",
    detailLink: ""
  };
  const guide = {
    questionId: "Q-087",
    sourceFile: "07.md",
    oneLiner: "takeaway",
    suggestedDuration: "45–60s",
    coreConclusion: "先用**最小补丁**保离线主流程。",
    actionHooks: [
      "在 `Creed v45→v70` 中复现崩溃。",
      "   ", // blank entry must NOT inflate alignment count!
      "使用 `64-byte libUE4.so` 补丁。",
      "双 **PICO** 真机回归。",
      "备选弹药：`moss` 37/38 eval。"
    ],
    followUpDefenses: [],
    pitfallGuard: "待核实",
    pitfallBoundary: [],
    ammoHint: "",
    l2English:
      "First, in Creed v45 we hit a crash, e.g. on boot. The bug lived in libUE4.so. I used a 64-byte patch. We kept the offline flow safe first. I ran tests on two PICO devices. We noted the risk honestly.",
    l2Keywords: ["libUE4.so", "64-byte patch"]
  };

  const cue = l2CoachMod.extractL2CueCards(q, guide, null);
  assert.equal(cue.bilingualLines.length, 6, "e.g. and libUE4.so dots must not split sentences");
  assert.equal(cue.zhHintsAligned, false);
  assert.ok(cue.bilingualLines.every((l) => l.zhHint === undefined));
  assert.ok(cue.standaloneZhHooks);
  assert.equal(cue.standaloneZhHooks.coreConclusion, "先用最小补丁保离线主流程。");
  assert.equal(cue.standaloneZhHooks.actionHooks.length, 4, "Blank actionHook must be filtered out");
  assert.equal(cue.standaloneZhHooks.actionHooks[3], "备选弹药：moss 37/38 eval。");
});

test("ADV-07: extractL2CueCards handles 1v0, 0v5, equal 3v3, and XSS inside standaloneZhHooks", () => {
  const baseQ = {
    id: "Q-090",
    section: "外企",
    track: "外企英文",
    level: "L2",
    question: "Tell me about a bug.",
    anchor: "",
    detailLink: ""
  };

  // 1v0: 1 EN sentence, 0 ZH hooks
  const cue1v0 = l2CoachMod.extractL2CueCards(baseQ, {
    questionId: "Q-090",
    sourceFile: "07.md",
    oneLiner: "",
    suggestedDuration: "30s",
    coreConclusion: "",
    actionHooks: [],
    followUpDefenses: [],
    pitfallGuard: "",
    pitfallBoundary: [],
    ammoHint: "",
    l2English: "I fixed a crash on two PICO devices.",
    l2Keywords: []
  }, null);
  assert.equal(cue1v0.bilingualLines.length, 1);
  assert.equal(cue1v0.zhHintsAligned, false);
  assert.equal(cue1v0.standaloneZhHooks, undefined);

  // 0v5: empty/whitespace l2English, 5 ZH hooks -> honest fallback, no bogus pairing
  const cue0v5 = l2CoachMod.extractL2CueCards(baseQ, {
    questionId: "Q-090",
    sourceFile: "07.md",
    oneLiner: "ok",
    suggestedDuration: "45s",
    coreConclusion: "核心结论",
    actionHooks: ["h1", "h2", "h3", "h4"],
    followUpDefenses: [],
    pitfallGuard: "",
    pitfallBoundary: [],
    ammoHint: "",
    l2English: "   \n  ",
    l2Keywords: []
  }, null);
  assert.equal(cue0v5.hasDedicatedL2, false);
  assert.equal(cue0v5.sourceLabel, "fallback");
  assert.equal(cue0v5.zhHintsAligned, false);
  assert.equal(cue0v5.standaloneZhHooks, undefined);
  assert.ok(cue0v5.fallbackNotice?.length > 0);

  // Equal 3v3: aligned 1:1
  const cue3v3 = l2CoachMod.extractL2CueCards(baseQ, {
    questionId: "Q-090",
    sourceFile: "07.md",
    oneLiner: "",
    suggestedDuration: "45s",
    coreConclusion: "结论",
    actionHooks: ["动作1", "动作2"],
    followUpDefenses: [],
    pitfallGuard: "",
    pitfallBoundary: [],
    ammoHint: "",
    l2English: "One short sentence. Two short sentences. Three short sentences.",
    l2Keywords: []
  }, null);
  assert.equal(cue3v3.bilingualLines.length, 3);
  assert.equal(cue3v3.zhHintsAligned, true);
  assert.equal(cue3v3.standaloneZhHooks, undefined);
  assert.ok(cue3v3.bilingualLines.every((l) => typeof l.zhHint === "string" && l.zhHint.length > 0));

  // XSS inside standaloneZhHooks (4 EN vs 2 ZH)
  const xssPayload = '<img src=x onerror=alert(1)> 🚀';
  const cueXss = l2CoachMod.extractL2CueCards(baseQ, {
    questionId: "Q-090",
    sourceFile: "07.md",
    oneLiner: "",
    suggestedDuration: "45s",
    coreConclusion: xssPayload,
    actionHooks: [`<script>alert(1)</script> hook`],
    followUpDefenses: [],
    pitfallGuard: "",
    pitfallBoundary: [],
    ammoHint: "",
    l2English: "Sentence one. Sentence two. Sentence three. Sentence four.",
    l2Keywords: [xssPayload]
  }, null);
  assert.equal(cueXss.zhHintsAligned, false);
  assert.equal(cueXss.standaloneZhHooks.coreConclusion, xssPayload);
  assert.equal(cueXss.standaloneZhHooks.actionHooks[0], "<script>alert(1)</script> hook");

  // Project-ammo fallback path
  const cueAmmo = l2CoachMod.extractL2CueCards(
    baseQ,
    null,
    {
      id: "AMMO-1",
      title: "Creed",
      oneLinePitch: "XR regression",
      englishHook: "I fixed a crash on two PICO devices."
    }
  );
  assert.equal(cueAmmo.sourceLabel, "project-ammo");
  assert.equal(cueAmmo.zhHintsAligned, false);
  assert.ok(cueAmmo.fallbackNotice?.length > 0);
});

// =========================================================================
// 3. Independent Perf Verification (100Q/500A < 100ms) + Cleanup Audit
// =========================================================================
test("ADV-08: independent 100Q/500A stress benchmark (long/unicode/XSS/legacy payloads) < 100ms", () => {
  const tracks = ["Track A", "Track B", "Track C", "Track D", "外企英文"];
  const fixedNow = new Date("2026-12-31T18:00:00.000Z");
  const questions = [];
  const guidesById = {};
  const items = {};

  for (let i = 1; i <= 100; i++) {
    const qid = `Q-${String(i).padStart(3, "0")}`;
    const track = tracks[(i - 1) % tracks.length];
    questions.push({
      id: qid,
      section: `SEC-${(i - 1) % 5}`,
      track,
      level: i % 2 === 0 ? "P7" : "P6",
      question: `压测题 ${qid}：${track} 弱网与权限 <img src=x> 🚀`,
      anchor: "Creed v45→v70 libUE4.so confirm_id TTL 600s owner 403 moss 37/38 eval",
      detailLink: ""
    });
    guidesById[qid] = {
      questionId: qid,
      sourceFile: "stress",
      oneLiner: "先结论再边界",
      suggestedDuration: "45–60s",
      coreConclusion: "用证据定界",
      actionHooks: ["Creed 回归", "owner 403", "moss 37/38"],
      followUpDefenses: [],
      pitfallGuard: "待核实",
      pitfallBoundary: [],
      ammoHint: "Creed RayNeo KrabAgent",
      l2English: i >= 86 ? "One. Two. Three. Four. Five. Six." : "",
      l2Keywords: []
    };

    const history = [];
    for (let a = 0; a < 5; a++) {
      const score = (i + a * 3) % 11;
      const verdict = score >= 8 ? "green" : score >= 6 ? "yellow" : "red";
      const ts = new Date(fixedNow.getTime() - ((i + a) % 14) * 86400_000).toISOString();
      history.push({
        timestamp: ts,
        userAnswer:
          a % 2 === 0
            ? `初稿 ${qid} 🚀 <img src=x onerror=alert(1)> ` + "内容要点。".repeat(25)
            : `优化 ${qid} ✅ 补充 owner 403 与 64-byte 最小改动。` + "证据说明。".repeat(25),
        score,
        verdict,
        summary: `s=${score}`,
        hitPoints: ["等价类", "真机证据"],
        missingPoints: score >= 8 ? [] : ["边界值", "幂等"],
        redFlags: score <= 4 ? ["编造数字"] : [],
        durationSec: 30 + (a * 9)
      });
    }
    items[qid] = {
      questionId: qid,
      attempts: 5,
      lastScore: history[4].score,
      avgScore: 5.5,
      bestScore: Math.max(...history.map((h) => h.score)),
      mastery: history[4].verdict,
      easeFactor: 2.5,
      intervalDays: 1,
      repetitions: 1,
      lastReviewDate: history[4].timestamp.slice(0, 10),
      nextReviewDate: "2027-01-01",
      history
    };
  }

  const cards = Array.from({ length: 12 }, (_, idx) => ({
    id: `AMMO-${idx}`,
    title: `Creed/moss/KrabAgent #${idx}`,
    fileName: `a${idx}.md`,
    sourceFile: `03/a${idx}.md`,
    tier: "S",
    originKind: "commercial",
    tierCategory: "core",
    tierBadgeLabel: "S",
    subCategory: "QA",
    status: "已核实",
    tracks: [tracks[idx % 4]],
    rawTracks: [tracks[idx % 4]],
    tags: ["Creed", "libUE4.so", "moss", "owner 403"],
    oneLinePitch: "verified pitch",
    statusStatement: "ok",
    highlights: ["64-byte"],
    honestBoundaries: ["待核实"],
    englishHook: "Small safe patch.",
    hasUnverified: false,
    unverifiedFlags: [],
    doNotCite: false,
    doNotCiteReason: ""
  }));

  const store = { version: 1, updatedAt: fixedNow.toISOString(), items };
  const moduleRows = tracks.map((label) => ({
    label,
    total: 20,
    seen: 20,
    green: 6,
    yellow: 6,
    red: 8,
    unseen: 0,
    avgScore: 6.2
  }));

  const exec = () => {
    const hist = historyMod.flattenDrillHistory(store, questions);
    const weekly = weeklyMod.buildWeeklyReport(store, questions, fixedNow);
    const act = chartMod.buildActivityDays(store, 14, fixedNow);
    const pts = chartMod.collectRecentTrendPoints(store, 15);
    chartMod.buildDonutOption(weekly.masteryNow, true);
    chartMod.buildRadarOption(moduleRows, true);
    chartMod.buildTrendOption(pts, true);
    chartMod.buildModuleStackedBarOption(moduleRows, true);
    for (const q of questions) {
      const h = items[q.id].history;
      const d = answerDiffMod.selectDefaultDiffPair(h);
      const b = answerDiffMod.selectBestDiffPair(h);
      if (d) answerDiffMod.compareAttempts(d.before, d.after, d.beforeIndex, d.afterIndex);
      if (b) answerDiffMod.compareAttempts(b.before, b.after, b.beforeIndex, b.afterIndex);
      ammoMod.rankProjectAmmoForQuestion(q, guidesById[q.id], cards, 5);
    }
    return { histLen: hist.length, actLen: act.length, avg: weekly.avgScoreInWeek };
  };

  exec(); // warmup
  const t0 = performance.now();
  const out = exec();
  const elapsed = performance.now() - t0;
  console.log(`[stage5-adv-perf] 100Q/500A stress elapsed=${elapsed.toFixed(2)}ms`);

  assert.equal(out.histLen, 500);
  assert.equal(out.actLen, 14);
  assert.equal(Number.isFinite(out.avg ?? 0), true);
  assert.ok(elapsed < 100, `Independent stress benchmark exceeded 100ms: ${elapsed.toFixed(2)}ms`);
});

test("ADV-09: observer/timer cleanup & security hygiene across Stage 5 modules", () => {
  const stripComments = (src) =>
    src.replace(/\{\/\*[\s\S]*?\*\/\}/g, "").replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/[^\n]*/g, "");

  for (const rel of [
    "src/ui/SidebarApp.tsx",
    "src/ui/AnswerDiffPanel.tsx",
    "src/ui/EnglishL2Tab.tsx",
    "preview/boot.tsx"
  ]) {
    const clean = stripComments(fs.readFileSync(path.join(ROOT, rel), "utf8"));
    assert.doesNotMatch(clean, /<select\b/, `${rel} contains naked <select>`);
    assert.doesNotMatch(clean, /\b(?:window\.)?(?:alert|confirm|prompt)\(/, `${rel} contains native dialog`);
    assert.doesNotMatch(clean, /dangerouslySetInnerHTML/, `${rel} contains dangerouslySetInnerHTML`);
    assert.doesNotMatch(clean, /\binnerHTML\b|\bouterHTML\b|document\.write\(/, `${rel} contains raw DOM sink`);
  }

  const echart = fs.readFileSync(path.join(ROOT, "src/ui/EChartBox.tsx"), "utf8");
  assert.match(echart, /return \(\) => \{[\s\S]*themeObs\.disconnect\(\)[\s\S]*ro\.disconnect\(\)[\s\S]*chart\.dispose\(\)/);

  const shared = fs.readFileSync(path.join(ROOT, "src/ui/shared.tsx"), "utf8");
  assert.match(shared, /return \(\) => obs\.disconnect\(\);/);

  const l2 = fs.readFileSync(path.join(ROOT, "src/ui/EnglishL2Tab.tsx"), "utf8");
  assert.match(l2, /clearTimeout\(feedbackTimerRef\.current\)/);
  assert.match(l2, /clearTimeout\(copyTimerRef\.current\)/);

  // Dirty preset normalization
  assert.equal(typesMod.normalizeUiThemePreset("bogus"), "porcelain");
  assert.equal(typesMod.normalizeUiThemePreset(""), "porcelain");
  assert.equal(typesMod.normalizeUiThemePreset(null), "porcelain");
});

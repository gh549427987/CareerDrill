import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as path from "node:path";
import { performance } from "node:perf_hooks";
import test from "node:test";
import esbuild from "esbuild";

const ROOT = process.cwd();

async function loadModule(entry) {
  const obsidianStubPlugin = {
    name: "obsidian-stub-stage5",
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
    userAnswer: "默认作答文本。",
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

function buildSyntheticDataset() {
  const tracks = ["Track A", "Track B", "Track C", "Track D", "外企英文"];
  const sections = ["SEC-A", "SEC-B", "SEC-C", "SEC-D", "SEC-E"];
  const questions = [];
  const guidesById = {};
  const items = {};
  const fixedNow = new Date("2026-12-31T12:00:00.000Z");

  for (let i = 1; i <= 100; i++) {
    const qid = `Q-${String(i).padStart(3, "0")}`;
    const trackIdx = (i - 1) % tracks.length;
    const isEn = i >= 86;
    const track = isEn ? "外企英文" : tracks[trackIdx];
    const section = sections[trackIdx];

    const question = {
      id: qid,
      section,
      track,
      level: i % 3 === 0 ? "P7" : i % 2 === 0 ? "P6" : "L2",
      question: isEn
        ? `Tell me about a tough release bug you owned on Creed or RayNeo (#${i}).`
        : `第 ${i} 题：如何在高并发与弱网场景验证 ${track} 关键链路与权限边界？`,
      anchor: "等价类、边界值、状态迁移、confirm_id TTL 600s、owner 403、双 PICO 真机",
      detailLink: ""
    };
    questions.push(question);

    guidesById[qid] = {
      questionId: qid,
      sourceFile: "synthetic",
      oneLiner: `先结论再抓手（${qid}）`,
      suggestedDuration: i % 2 === 0 ? "45–60s" : "30–60s",
      coreConclusion: `核心结论 ${qid}：优先用可复现证据分层定界。`,
      actionHooks: [
        "在 Creed v45→v70 回归中用双 PICO 真机复现崩溃路径。",
        "用 64-byte libUE4.so 最小补丁控制变更半径。",
        "校验 confirm_id TTL 600s 与 owner 403 越权拦截。"
      ],
      followUpDefenses: ["追问防御要点一", "追问防御要点二"],
      pitfallGuard: "未核实指标显式标待核实。",
      pitfallBoundary: ["未做全量压测（待核实）"],
      ammoHint: i % 2 === 0 ? "Creed RayNeo KrabAgent" : "moss 37/38 eval",
      l2English: isEn
        ? "My role was to own release quality on Creed. We found a crash in libUE4.so on two PICO devices. I used a 64-byte patch to keep changes small. After that, offline tests passed."
        : "",
      l2Keywords: isEn ? ["libUE4.so", "64-byte patch", "PICO"] : []
    };

    // Deterministic attempt counts summing strictly to 500 across 100 questions (each 2..8)
    // Pattern repeats every 5 questions: 2 + 4 + 5 + 6 + 8 = 25 -> 20 * 25 = 500!
    const countPattern = [2, 4, 5, 6, 8];
    const attemptCount = countPattern[(i - 1) % 5];
    const history = [];
    let scoreSum = 0;

    for (let a = 0; a < attemptCount; a++) {
      const daysAgo = (i * 3 + a * 2) % 14;
      const dt = new Date(fixedNow.getTime() - daysAgo * 86400_000 - a * 3600_000);
      const score = Math.min(10, 3 + ((a * 2 + (i % 3)) % 8));
      const verdict = score >= 8 ? "green" : score >= 6 ? "yellow" : "red";
      scoreSum += score;

      const userAnswer =
        a === 0
          ? `【核心结论】第 ${i} 题初稿：先按主流程测试，边界和异常弱网场景还没想清楚，Creed 项目经验需要补充。`
          : `【核心结论】第 ${i} 题第 ${a + 1} 版：先按等价类、边界值、状态迁移分层覆盖，再结合双 PICO 真机验证 libUE4.so 与 owner 403 越权拦截，诚实边界是全量压测数据待核实。`;

      history.push({
        timestamp: dt.toISOString(),
        userAnswer,
        score,
        verdict,
        summary: `第 ${a + 1} 次评分 ${score}/10`,
        hitPoints:
          score >= 6
            ? ["等价类与边界值分层", "双 PICO 真机证据", "诚实边界声明"]
            : ["提到主流程"],
        missingPoints:
          score >= 8
            ? []
            : ["owner 403 越权校验", "confirm_id TTL 600s", "幂等重试机制"],
        redFlags: score <= 5 ? ["未声明未核实指标边界"] : [],
        durationSec: 28 + ((i + a * 7) % 50),
        isFollowUp: a >= 1 && a % 2 === 1
      });
    }

    const last = history[history.length - 1];
    items[qid] = {
      questionId: qid,
      attempts: attemptCount,
      lastScore: last.score,
      avgScore: Number((scoreSum / attemptCount).toFixed(2)),
      bestScore: Math.max(...history.map((h) => h.score)),
      mastery: last.score >= 8 ? "green" : last.score >= 6 ? "yellow" : "red",
      easeFactor: 2.5,
      intervalDays: last.score >= 8 ? 6 : 1,
      repetitions: last.score >= 8 ? 2 : 0,
      lastReviewDate: last.timestamp.slice(0, 10),
      nextReviewDate: "2027-01-02",
      history
    };
  }

  const cards = Array.from({ length: 12 }, (_, idx) => ({
    id: `AMMO-${idx + 1}`,
    title:
      idx % 4 === 0
        ? `Creed XR 兼容回归 #${idx + 1}`
        : idx % 4 === 1
        ? `KrabAgent 工具链安全 #${idx + 1}`
        : idx % 4 === 2
        ? `moss Eval 门禁 ${idx + 1}`
        : `RayNeo 弱网与 Jenkins CI/CD #${idx + 1}`,
    fileName: `ammo-${idx + 1}.md`,
    sourceFile: `03-项目复盘/ammo-${idx + 1}.md`,
    tier: idx === 11 ? "B" : idx % 3 === 0 ? "S" : "A",
    originKind: idx % 2 === 0 ? "commercial" : "personal",
    tierCategory: idx === 11 ? "excluded" : idx % 3 === 0 ? "core" : "supporting",
    tierBadgeLabel: idx === 11 ? "B" : idx % 3 === 0 ? "S" : "A",
    subCategory: "QA",
    status: "已核实",
    tracks: [tracks[idx % 4]],
    rawTracks: [tracks[idx % 4]],
    tags: [
      "Creed",
      "libUE4.so",
      "moss",
      "KrabAgent",
      "RayNeo",
      "owner 403",
      "confirm_id",
      "PICO"
    ].slice(0, 4 + (idx % 4)),
    oneLinePitch: `项目弹药 ${idx + 1}：聚焦真机证据与权限安全边界。`,
    statusStatement: "已核实项目",
    highlights: ["moss 37/38 eval", "confirm_id TTL 600s", "64-byte libUE4.so"],
    honestBoundaries: ["冷启动数据待核实"],
    englishHook: "I verified this on real devices and kept the patch small.",
    hasUnverified: true,
    unverifiedFlags: ["待核实"],
    doNotCite: false,
    doNotCiteReason: ""
  }));

  return {
    questions,
    guidesById,
    store: {
      version: 1,
      updatedAt: fixedNow.toISOString(),
      items
    },
    cards,
    fixedNow
  };
}

// =========================================================================
// DDT-04..06: selectBestDiffPair pure function edge cases
// =========================================================================
test("DDT-04: selectBestDiffPair returns null on empty or single attempt", () => {
  assert.equal(answerDiffMod.selectBestDiffPair([]), null);
  assert.equal(answerDiffMod.selectBestDiffPair([makeAttempt({ score: 4, verdict: "red" })]), null);
});

test("DDT-05: selectBestDiffPair picks red baseline vs historical best (even if latest regressed)", () => {
  const attempts = [
    makeAttempt({ timestamp: "2026-12-10T10:00:00Z", score: 4, verdict: "red", userAnswer: "v1" }),
    makeAttempt({ timestamp: "2026-12-15T10:00:00Z", score: 9, verdict: "green", userAnswer: "v2" }),
    makeAttempt({ timestamp: "2026-12-20T10:00:00Z", score: 6, verdict: "yellow", userAnswer: "v3" })
  ];
  const def = answerDiffMod.selectDefaultDiffPair(attempts);
  const best = answerDiffMod.selectBestDiffPair(attempts);
  assert.ok(def && best);
  assert.equal(def.beforeIndex, 0);
  assert.equal(def.afterIndex, 2); // latest = 6
  assert.equal(best.beforeIndex, 0);
  assert.equal(best.afterIndex, 1); // best = 9
  assert.equal(best.before.score, 4);
  assert.equal(best.after.score, 9);

  // Shuffled order yields exact same semantic pair
  const shuffled = [attempts[2], attempts[0], attempts[1]];
  const bestShuffled = answerDiffMod.selectBestDiffPair(shuffled);
  assert.equal(bestShuffled.before.score, 4);
  assert.equal(bestShuffled.after.score, 9);
});

test("DDT-06: selectBestDiffPair handles all-green tied [8, 8, 8] without self-comparison", () => {
  const attempts = [
    makeAttempt({ timestamp: "2026-12-01T10:00:00Z", score: 8, verdict: "green" }),
    makeAttempt({ timestamp: "2026-12-02T10:00:00Z", score: 8, verdict: "green" }),
    makeAttempt({ timestamp: "2026-12-03T10:00:00Z", score: 8, verdict: "green" })
  ];
  const best = answerDiffMod.selectBestDiffPair(attempts);
  assert.ok(best);
  assert.equal(best.beforeIndex, 0);
  assert.equal(best.afterIndex, 2);
  assert.notEqual(best.beforeIndex, best.afterIndex);
});

// =========================================================================
// DDT-07..08: split segments reconstruction invariant & XSS safety
// =========================================================================
test("DDT-07 & DDT-08: split segments reconstruct exact before/after texts including XSS & empty & truncation", () => {
  const cases = [
    {
      before: "先测主流程。没有看权限。",
      after: "先测主流程。补充了 owner 403 越权校验。"
    },
    {
      before: "",
      after: "只有新增文本。"
    },
    {
      before: "只有旧文本。",
      after: ""
    },
    {
      before: '<img src=x onerror=alert(1)> 旧版本',
      after: '<img src=x onerror=alert(1)> 新版本 <script>alert(2)</script>'
    },
    {
      before: "A".repeat(25000) + "OLD",
      after: "A".repeat(25000) + "NEW"
    }
  ];

  for (const c of cases) {
    const res = answerDiffMod.computeTextDiff(c.before, c.after);
    const expectedBefore = c.before.slice(0, answerDiffMod.MAX_DIFF_CHARS);
    const expectedAfter = c.after.slice(0, answerDiffMod.MAX_DIFF_CHARS);
    const reconstructedLeft = res.segments
      .filter((s) => s.type !== "add")
      .map((s) => s.text)
      .join("");
    const reconstructedRight = res.segments
      .filter((s) => s.type !== "del")
      .map((s) => s.text)
      .join("");
    assert.equal(reconstructedLeft, expectedBefore);
    assert.equal(reconstructedRight, expectedAfter);
  }
});

// =========================================================================
// DDT-09..11: extractL2CueCards Q-087 6 vs 5 misalignment fix
// =========================================================================
test("DDT-09: Q-087 6 EN sentences vs 5 ZH hooks avoids misaligned zhHint and fills standaloneZhHooks", () => {
  const q = {
    id: "Q-087",
    section: "外企",
    track: "外企英文",
    level: "L2",
    question: "Tell me about a time you made a hard trade-off.",
    anchor: "Creed, 64-byte patch, moss",
    detailLink: ""
  };
  const guide = {
    questionId: "Q-087",
    sourceFile: "07-详解.md",
    oneLiner: "先说取舍再说真实证据。",
    suggestedDuration: "45–60s",
    coreConclusion: "紧排期下先用最小补丁保核心离线主流程。",
    actionHooks: [
      "在 **Creed** 项目里，升级引擎前出现崩溃。",
      "用 `64-byte libUE4.so` 补丁控制改动范围。",
      "明确把多人联机排到下一阶段验证。",
      "备选弹药：`moss` 37/38 eval 门禁校验。"
    ],
    followUpDefenses: [],
    pitfallGuard: "",
    pitfallBoundary: [],
    ammoHint: "",
    l2English:
      "In the Creed project, we hit a release crash. The main problem was inside libUE4.so. To keep the change safe, I only used a 64-byte patch. We focused on the offline single-player flow first. I ran full acceptance tests on two PICO devices before shipping. We noted the remaining risk honestly.",
    l2Keywords: ["64-byte patch", "libUE4.so", "PICO"]
  };

  const cue = l2CoachMod.extractL2CueCards(q, guide, null);
  assert.equal(cue.bilingualLines.length, 6);
  assert.equal(cue.zhHintsAligned, false);
  for (const line of cue.bilingualLines) {
    assert.equal(line.zhHint, undefined, `Line #${line.index} must NOT receive misaligned zhHint`);
  }
  assert.ok(cue.standaloneZhHooks);
  assert.equal(cue.standaloneZhHooks.coreConclusion, "紧排期下先用最小补丁保核心离线主流程。");
  assert.equal(cue.standaloneZhHooks.actionHooks.length, 4);
  assert.ok(cue.standaloneZhHooks.actionHooks[3].includes("moss"));
});

test("DDT-10: balanced 3 EN sentences vs 3 ZH hooks keeps 1:1 zhHint alignment", () => {
  const q = {
    id: "Q-088",
    section: "外企",
    track: "外企英文",
    level: "L2",
    question: "How do you prioritize bugs?",
    anchor: "",
    detailLink: ""
  };
  const guide = {
    questionId: "Q-088",
    sourceFile: "07-详解.md",
    oneLiner: "",
    suggestedDuration: "45s",
    coreConclusion: "先按影响面和阻塞程度排序。",
    actionHooks: ["主流程崩溃优先拦截。", "边缘 UI 问题记录排期。"],
    followUpDefenses: [],
    pitfallGuard: "",
    pitfallBoundary: [],
    ammoHint: "",
    l2English:
      "First, I rank bugs by user impact. Crashes in core flows come first. Small UI bugs can wait for the next sprint.",
    l2Keywords: ["user impact"]
  };

  const cue = l2CoachMod.extractL2CueCards(q, guide, null);
  assert.equal(cue.bilingualLines.length, 3);
  assert.equal(cue.zhHintsAligned, true);
  assert.equal(cue.standaloneZhHooks, undefined);
  assert.ok(cue.bilingualLines[0].zhHint?.includes("核心思路"));
  assert.ok(cue.bilingualLines[1].zhHint?.includes("主流程崩溃"));
  assert.ok(cue.bilingualLines[2].zhHint?.includes("边缘 UI"));
});

test("DDT-11: 6 EN sentences with empty coreConclusion & actionHooks omits standaloneZhHooks", () => {
  const q = {
    id: "Q-089",
    section: "外企",
    track: "外企英文",
    level: "L2",
    question: "Explain your test approach.",
    anchor: "",
    detailLink: ""
  };
  const guide = {
    questionId: "Q-089",
    sourceFile: "07-详解.md",
    oneLiner: "",
    suggestedDuration: "60s",
    coreConclusion: "",
    actionHooks: [],
    followUpDefenses: [],
    pitfallGuard: "",
    pitfallBoundary: [],
    ammoHint: "",
    l2English: "One. Two. Three. Four. Five. Six.",
    l2Keywords: []
  };

  const cue = l2CoachMod.extractL2CueCards(q, guide, null);
  assert.equal(cue.zhHintsAligned, false);
  assert.equal(cue.standaloneZhHooks, undefined);
});

// =========================================================================
// DDT-01..03 & DDT-13: Static cleanup & safety contracts
// =========================================================================
test("DDT-13: lifecycle cleanup & security contracts across UI modules", () => {
  const echartSrc = fs.readFileSync(path.join(ROOT, "src/ui/EChartBox.tsx"), "utf8");
  assert.match(echartSrc, /ro\.disconnect\(\)/, "EChartBox must disconnect ResizeObserver");
  assert.match(echartSrc, /themeObs\.disconnect\(\)/, "EChartBox must disconnect MutationObserver");
  assert.match(echartSrc, /chart\.dispose\(\)/, "EChartBox must dispose ECharts instance");

  const sharedSrc = fs.readFileSync(path.join(ROOT, "src/ui/shared.tsx"), "utf8");
  assert.match(sharedSrc, /obs\.disconnect\(\)/, "useThemeSnapshot/useIsDark must disconnect MutationObserver");
  assert.match(sharedSrc, /cd-stopwatch-time cd-tabular/, "StopwatchPill time must use tabular-nums");

  const l2Src = fs.readFileSync(path.join(ROOT, "src/ui/EnglishL2Tab.tsx"), "utf8");
  assert.match(l2Src, /clearTimeout\(feedbackTimerRef\.current\)/, "EnglishL2Tab must clear feedbackTimerRef");
  assert.match(l2Src, /clearTimeout\(copyTimerRef\.current\)/, "EnglishL2Tab must clear copyTimerRef");
  assert.match(l2Src, /data-testid="l2-standalone-zh-hooks"/, "EnglishL2Tab must render standalone zh hooks container");

  const stripComments = (src) =>
    src.replace(/\{\/\*[\s\S]*?\*\/\}/g, "").replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/[^\n]*/g, "");

  const sidebarSrc = fs.readFileSync(path.join(ROOT, "src/ui/SidebarApp.tsx"), "utf8");
  assert.doesNotMatch(stripComments(sidebarSrc), /<select\b/, "SidebarApp must have zero naked <select>");
  assert.doesNotMatch(stripComments(sidebarSrc), /\b(?:window\.)?(?:alert|confirm|prompt)\(/, "SidebarApp must have zero native dialogs");
  assert.doesNotMatch(stripComments(sidebarSrc), /dangerouslySetInnerHTML/, "SidebarApp must have zero dangerouslySetInnerHTML");
  assert.match(sidebarSrc, /data-theme=\{themePreset\}/, "SidebarApp must bind data-theme preset");
  assert.match(sidebarSrc, /<BlindHintCollapse\b/, "SidebarApp must reuse BlindHintCollapse");
  assert.match(sidebarSrc, /SidebarTakeawayStrip/, "SidebarApp must include SidebarTakeawayStrip");
  assert.match(sidebarSrc, /normalizeUiThemePreset/, "SidebarApp must normalize dirty theme presets safely");

  const diffSrc = fs.readFileSync(path.join(ROOT, "src/ui/AnswerDiffPanel.tsx"), "utf8");
  assert.doesNotMatch(stripComments(diffSrc), /dangerouslySetInnerHTML/, "AnswerDiffPanel must have zero dangerouslySetInnerHTML");
  assert.match(diffSrc, /selectBestDiffPair/, "AnswerDiffPanel must use selectBestDiffPair");
  assert.match(diffSrc, /红题基线 vs 历史最高/, "AnswerDiffPanel must expose best-pair button");
  assert.match(diffSrc, /role="note"/, "AnswerDiffPanel must expose precision note");

  // Dirty theme preset check (DDT-03)
  assert.equal(typesMod.normalizeUiThemePreset("neon"), "porcelain");
  assert.equal(typesMod.normalizeUiThemePreset(undefined), "porcelain");
});

// =========================================================================
// DDT-12: 500-attempt / 100-question synthetic performance benchmark (< 100ms)
// =========================================================================
test("DDT-12: 500-attempt / 100-question synthetic compute benchmark completes in < 100ms", () => {
  const { questions, guidesById, store, cards, fixedNow } = buildSyntheticDataset();

  const totalAttempts = Object.values(store.items).reduce(
    (sum, prog) => sum + prog.history.length,
    0
  );
  assert.equal(questions.length, 100);
  assert.equal(totalAttempts, 500);
  assert.equal(cards.length, 12);

  const moduleRows = [
    { label: "Track A", total: 20, seen: 20, green: 8, yellow: 7, red: 5, unseen: 0, avgScore: 7.1 },
    { label: "Track B", total: 20, seen: 20, green: 6, yellow: 8, red: 6, unseen: 0, avgScore: 6.4 },
    { label: "Track C", total: 20, seen: 20, green: 7, yellow: 8, red: 5, unseen: 0, avgScore: 6.8 },
    { label: "Track D", total: 20, seen: 20, green: 9, yellow: 6, red: 5, unseen: 0, avgScore: 7.3 },
    { label: "外企英文", total: 20, seen: 20, green: 5, yellow: 9, red: 6, unseen: 0, avgScore: 6.1 }
  ];

  const runOnce = () => {
    const history = historyMod.flattenDrillHistory(store, questions);
    const weekly = weeklyMod.buildWeeklyReport(store, questions, fixedNow);
    const activity = chartMod.buildActivityDays(store, 14, fixedNow);
    const trendPts = chartMod.collectRecentTrendPoints(store, 15);
    const donut = chartMod.buildDonutOption(weekly.masteryNow, false);
    const radar = chartMod.buildRadarOption(moduleRows, false);
    const trend = chartMod.buildTrendOption(trendPts, false);
    const bar = chartMod.buildModuleStackedBarOption(moduleRows, false);

    let diffCount = 0;
    for (const q of questions) {
      const h = store.items[q.id]?.history ?? [];
      if (h.length >= 2) {
        const def = answerDiffMod.selectDefaultDiffPair(h);
        const best = answerDiffMod.selectBestDiffPair(h);
        if (def) answerDiffMod.compareAttempts(def.before, def.after, def.beforeIndex, def.afterIndex);
        if (best) answerDiffMod.compareAttempts(best.before, best.after, best.beforeIndex, best.afterIndex);
        diffCount++;
      }
    }

    let ammoHits = 0;
    for (const q of questions) {
      ammoHits += ammoMod.rankProjectAmmoForQuestion(q, guidesById[q.id], cards, 5).length;
    }

    return { history, weekly, activity, trendPts, donut, radar, trend, bar, diffCount, ammoHits };
  };

  // Warm up V8 JIT once
  runOnce();

  // Measure timed run per pipeline
  const t0 = performance.now();
  const history = historyMod.flattenDrillHistory(store, questions);
  const t1 = performance.now();
  const weekly = weeklyMod.buildWeeklyReport(store, questions, fixedNow);
  const t2 = performance.now();
  const activity = chartMod.buildActivityDays(store, 14, fixedNow);
  const trendPts = chartMod.collectRecentTrendPoints(store, 15);
  chartMod.buildDonutOption(weekly.masteryNow, false);
  chartMod.buildRadarOption(moduleRows, false);
  chartMod.buildTrendOption(trendPts, false);
  chartMod.buildModuleStackedBarOption(moduleRows, false);
  const t3 = performance.now();
  let diffPairs = 0;
  for (const q of questions) {
    const h = store.items[q.id]?.history ?? [];
    if (h.length >= 2) {
      const def = answerDiffMod.selectDefaultDiffPair(h);
      const best = answerDiffMod.selectBestDiffPair(h);
      if (def) answerDiffMod.compareAttempts(def.before, def.after, def.beforeIndex, def.afterIndex);
      if (best) answerDiffMod.compareAttempts(best.before, best.after, best.beforeIndex, best.afterIndex);
      diffPairs++;
    }
  }
  const t4 = performance.now();
  let ammoTotal = 0;
  for (const q of questions) {
    ammoTotal += ammoMod.rankProjectAmmoForQuestion(q, guidesById[q.id], cards, 5).length;
  }
  const t5 = performance.now();

  const flattenMs = t1 - t0;
  const weeklyMs = t2 - t1;
  const chartMs = t3 - t2;
  const diffMs = t4 - t3;
  const ammoMs = t5 - t4;
  const totalMs = t5 - t0;

  console.log(
    `[stage5-perf] 100Q/500A benchmark: flatten=${flattenMs.toFixed(2)}ms | weekly=${weeklyMs.toFixed(2)}ms | charts=${chartMs.toFixed(2)}ms | diff(${diffPairs}Q)=${diffMs.toFixed(2)}ms | ammo(100Q)=${ammoMs.toFixed(2)}ms | TOTAL=${totalMs.toFixed(2)}ms`
  );

  assert.equal(history.length, 500);
  assert.equal(activity.length, 14);
  assert.equal(diffPairs, 100);
  assert.ok(ammoTotal > 0, "Expected non-zero project ammo matches");
  assert.ok(Number.isFinite(weekly.avgScoreInWeek ?? 0), "weekly avgScoreInWeek must be finite");
  assert.ok(
    totalMs < 100,
    `Expected total 100Q/500A compute < 100ms, got ${totalMs.toFixed(2)}ms`
  );
});

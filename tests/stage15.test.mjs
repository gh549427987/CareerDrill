import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as path from "node:path";
import test from "node:test";
import esbuild from "esbuild";
import { FOLLOWUP_BENCHMARK_VERSION } from "../scripts/run-followup-chain-benchmark.mjs";

const ROOT = process.cwd();

async function loadModule(entry) {
  const obsidianStubPlugin = {
    name: "obsidian-stub-stage15",
    setup(build) {
      build.onResolve({ filter: /^obsidian$/ }, () => ({
        path: "obsidian",
        namespace: "obsidian-stub"
      }));
      build.onLoad({ filter: /.*/, namespace: "obsidian-stub" }, () => ({
        contents: [
          "export function normalizePath(p) { return String(p ?? '').replace(/\\\\/g, '/'); }",
          "export class Notice { constructor(msg) { this.message = String(msg ?? ''); } }"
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

const mockAnalyticsMod = await loadModule("src/mockAnalytics.ts");
const cheatMod = await loadModule("src/cheatSheet.ts");

function makeReport(overrides = {}) {
  return {
    id: overrides.id ?? "mock-1",
    templateId: overrides.templateId ?? "track-b-xr-hw",
    templateSlug: overrides.templateSlug ?? "track-b-xr-hw",
    templateName: overrides.templateName ?? "Track B · XR / 硬件测开一面",
    selectionNote: "",
    startedAt: overrides.startedAt ?? "2027-01-01T09:00:00.000Z",
    finishedAt: overrides.finishedAt ?? "2027-01-01T09:20:00.000Z",
    durationPlannedSec: overrides.durationPlannedSec ?? 1800,
    durationUsedSec: overrides.durationUsedSec ?? 600,
    earlySubmit: false,
    totalQuestions: overrides.totalQuestions ?? 5,
    answeredCount: overrides.answeredCount ?? 5,
    gradedCount: overrides.gradedCount ?? 5,
    avgScore: overrides.avgScore ?? 7.5,
    verdict: overrides.verdict ?? "borderline",
    verdictLabel: overrides.verdictLabel ?? "边缘",
    items: overrides.items ?? [],
    strengths: [],
    weaknesses: [],
    nextActions: [],
    markdownPath: ""
  };
}

function makeAmmoCard(id, overrides = {}) {
  return {
    id,
    title: overrides.title ?? `项目 ${id}`,
    fileName: `${id}.md`,
    sourceFile: `03-项目复盘/${id}.md`,
    tier: overrides.tier ?? "S",
    originKind: overrides.originKind ?? "commercial",
    tierCategory: overrides.tierCategory ?? "commercial-verified",
    tierBadgeLabel: overrides.tierBadgeLabel ?? "S 级实证",
    subCategory: "",
    status: "已验证",
    tracks: ["Track B"],
    rawTracks: ["Track B"],
    tags: [],
    oneLinePitch: overrides.oneLinePitch ?? "一句话口径",
    statusStatement: overrides.statusStatement ?? "状态",
    highlights: overrides.highlights ?? ["亮点 1"],
    honestBoundaries: overrides.honestBoundaries ?? ["诚实边界"],
    englishHook: overrides.englishHook ?? "",
    hasUnverified: false,
    unverifiedFlags: [],
    doNotCite: false,
    doNotCiteReason: ""
  };
}

test("HP-02: computeMockReadiness aggregates 4 multi-template sessions, trend delta, duration & deduped red flags", () => {
  const reports = [
    makeReport({
      id: "r1",
      templateId: "track-b-xr-hw",
      templateName: "Track B · XR / 硬件测开一面",
      finishedAt: "2027-01-01T10:00:00.000Z",
      durationUsedSec: 500,
      gradedCount: 5,
      avgScore: 6.0,
      verdict: "needs-work",
      items: [
        {
          questionId: "Q-053",
          redFlags: ["Missing root cause proof。", "  No metrics! "]
        },
        {
          questionId: "Q-054",
          redFlags: ["missing root cause proof"]
        }
      ]
    }),
    makeReport({
      id: "r2",
      templateId: "track-d-ai-agent",
      templateName: "Track D · AI Agent 评测一面",
      finishedAt: "2027-01-02T10:00:00.000Z",
      durationUsedSec: 400,
      gradedCount: 4,
      avgScore: 7.2,
      verdict: "borderline",
      items: [
        {
          questionId: "Q-067",
          redFlags: ["NO METRICS", "No metrics."]
        }
      ]
    }),
    makeReport({
      id: "r3",
      templateId: "track-b-xr-hw",
      templateName: "Track B · XR / 硬件测开一面",
      finishedAt: "2027-01-03T10:00:00.000Z",
      durationUsedSec: 300,
      gradedCount: 5,
      avgScore: 8.6,
      verdict: "pass",
      items: [
        {
          questionId: "Q-053",
          redFlags: ["Missing root cause proof!"]
        }
      ]
    }),
    makeReport({
      id: "r4",
      templateId: "foreign-l2-behavioral",
      templateName: "广佛外企 · L2 英文与行为面",
      finishedAt: "2027-01-04T10:00:00.000Z",
      durationUsedSec: 600,
      gradedCount: 6,
      avgScore: 9.0,
      verdict: "pass",
      items: [
        {
          questionId: "Q-087",
          redFlags: ["Long sentence."]
        }
      ]
    })
  ];

  const stats = mockAnalyticsMod.computeMockReadiness(reports);

  assert.equal(stats.totalSessions, 4);
  assert.deepEqual(stats.verdictCounts, {
    pass: 2,
    borderline: 1,
    needsWork: 1
  });
  // (6.0 + 7.2 + 8.6 + 9.0) / 4 = 30.8 / 4 = 7.7
  assert.equal(stats.overallAvgScore, 7.7);
  assert.equal(stats.bestScore, 9.0);
  assert.equal(stats.latestScore, 9.0);
  // Latest (9.0) - previous (8.6) = +0.4
  assert.equal(stats.recentTrendDelta, 0.4);
  // (500+400+300+600) / (5+4+5+6) = 1800 / 20 = 90.0
  assert.equal(stats.avgSecPerQuestion, 90);

  assert.equal(stats.byTemplate.length, 3);
  assert.equal(stats.byTemplate[0].templateId, "track-b-xr-hw");
  assert.equal(stats.byTemplate[0].sessionsCount, 2);
  assert.equal(stats.byTemplate[0].avgScore, 7.3);
  assert.equal(stats.byTemplate[0].bestScore, 8.6);
  assert.equal(stats.byTemplate[0].passCount, 1);

  assert.equal(stats.topRedFlags.length, 3);
  assert.equal(stats.topRedFlags[0].normalizedKey, "missing root cause proof");
  assert.equal(stats.topRedFlags[0].count, 3);
  assert.deepEqual(stats.topRedFlags[0].questionIds, ["Q-053", "Q-054"]);
  assert.equal(stats.topRedFlags[1].normalizedKey, "no metrics");
  assert.equal(stats.topRedFlags[1].count, 2);
  assert.deepEqual(stats.topRedFlags[1].questionIds, ["Q-053", "Q-067"]);
});

test("EDGE-06: computeMockReadiness handles empty / null / undefined cleanly with zero NaN/Infinity", () => {
  for (const input of [[], null, undefined]) {
    const stats = mockAnalyticsMod.computeMockReadiness(input);
    assert.deepEqual(stats, {
      totalSessions: 0,
      verdictCounts: { pass: 0, borderline: 0, needsWork: 0 },
      overallAvgScore: null,
      bestScore: null,
      latestScore: null,
      recentTrendDelta: null,
      avgSecPerQuestion: null,
      byTemplate: [],
      topRedFlags: []
    });
  }
  assert.equal(mockAnalyticsMod.formatDurationPerQuestion(null), "—");
  assert.equal(mockAnalyticsMod.formatDurationPerQuestion(0), "—");
  assert.equal(mockAnalyticsMod.formatDurationPerQuestion(42.2), "42s");
  assert.equal(mockAnalyticsMod.formatDurationPerQuestion(75), "1m 15s");
});

test("EDGE-07 & EDGE-08: dirty report records, fallback item duration, same-item redFlag dedupe & prototype keys", () => {
  const dirty = [
    null,
    undefined,
    "corrupt-string",
    makeReport({
      id: "d1",
      templateId: "constructor",
      templateName: "Bad Tpl",
      finishedAt: "not-a-date",
      durationUsedSec: -10,
      gradedCount: 0,
      answeredCount: 0,
      avgScore: Number.NaN,
      verdict: "invalid-verdict",
      items: undefined
    }),
    makeReport({
      id: "d2",
      templateId: "track-d-ai-agent",
      finishedAt: "2027-01-01T12:00:00.000Z",
      durationUsedSec: 0,
      gradedCount: 2,
      avgScore: 8.0,
      verdict: "pass",
      items: [
        {
          questionId: "Q-067",
          durationSec: 45,
          redFlags: ["   ", "重复踩坑！", "重复踩坑!", "重复踩坑。", "__proto__"]
        },
        {
          questionId: "Q-068",
          durationSec: 75,
          redFlags: ["重复踩坑"]
        },
        null
      ]
    })
  ];

  const stats = mockAnalyticsMod.computeMockReadiness(dirty, { topRedFlags: 1 });
  assert.equal(stats.totalSessions, 2);
  assert.deepEqual(stats.verdictCounts, {
    pass: 1,
    borderline: 0,
    needsWork: 0
  });
  assert.equal(stats.overallAvgScore, 8.0);
  assert.equal(stats.bestScore, 8.0);
  assert.equal(stats.latestScore, 8.0);
  assert.equal(stats.recentTrendDelta, null);
  // Fallback to items[].durationSec: (45 + 75) / 2 = 60
  assert.equal(stats.avgSecPerQuestion, 60);
  assert.equal(stats.topRedFlags.length, 1);
  assert.equal(stats.topRedFlags[0].normalizedKey, "重复踩坑");
  assert.equal(stats.topRedFlags[0].count, 2);
  assert.deepEqual(stats.topRedFlags[0].questionIds, ["Q-067", "Q-068"]);
  assert.ok(Number.isFinite(stats.overallAvgScore));
  assert.ok(Number.isFinite(stats.avgSecPerQuestion));
});

test("HP-04 & EDGE-09: englishHook renders in formatCheatSheetMarkdown when present, omits when empty, escapes XSS/newlines", () => {
  const sheet = cheatMod.buildPreInterviewCheatSheet({
    questions: [],
    progressMap: {},
    ammoCards: [
      makeAmmoCard("S-1", {
        title: "Creed v70",
        englishHook: "I isolated a closed SDK crash using ADB logs and a 64B patch."
      }),
      makeAmmoCard("S-2", {
        title: "Empty Hook Card",
        englishHook: "   "
      }),
      makeAmmoCard("S-3", {
        title: "XSS Hook Card",
        englishHook: "Hi <script>alert(1)</script>\n# INJECTED"
      })
    ],
    generatedAt: "2027-01-01T00:00:00Z"
  });

  const md = cheatMod.formatCheatSheetMarkdown(sheet);
  assert.ok(
    md.includes(
      "  - 英文开场：I isolated a closed SDK crash using ADB logs and a 64B patch."
    )
  );
  // Only 2 non-empty englishHook lines should be emitted (S-2 omitted)
  const hookLines = md.split("\n").filter((l) => l.includes("- 英文开场："));
  assert.equal(hookLines.length, 2);
  assert.ok(!md.includes("<script>"));
  assert.ok(md.includes("&lt;script&gt;alert(1)&lt;/script&gt;"));
  assert.ok(!/^# INJECTED/m.test(md));
});

test("HP-03, HP-05, HP-06, EDGE-10: version 4.6.0 sync + static security & A11y invariants on Stage 15 files", () => {
  const pkg = JSON.parse(
    fs.readFileSync(path.join(ROOT, "package.json"), "utf8")
  );
  const manifest = JSON.parse(
    fs.readFileSync(path.join(ROOT, "manifest.json"), "utf8")
  );
  assert.equal(pkg.version, "4.6.0");
  assert.equal(manifest.version, "4.6.0");
  assert.equal(FOLLOWUP_BENCHMARK_VERSION, "4.6.0");

  const stage15Files = [
    "src/mockAnalytics.ts",
    "src/ui/AnalyticsTab.tsx",
    "src/cheatSheet.ts",
    "src/ui/CheatSheetModal.tsx",
    "src/ui/WorkspaceApp.tsx"
  ];
  const forbidden = [
    /dangerouslySetInnerHTML/,
    /\binnerHTML\b/,
    /\bouterHTML\b/,
    /<select\b/i,
    /\balert\s*\(/,
    /\bconfirm\s*\(/,
    /\bprompt\s*\(/
  ];
  for (const rel of stage15Files) {
    const src = fs.readFileSync(path.join(ROOT, rel), "utf8");
    for (const re of forbidden) {
      assert.equal(re.test(src), false, `Forbidden pattern ${re} in ${rel}`);
    }
  }

  const analyticsSrc = fs.readFileSync(
    path.join(ROOT, "src/ui/AnalyticsTab.tsx"),
    "utf8"
  );
  assert.match(analyticsSrc, /data-testid="analytics-mock-readiness-card"/);
  assert.match(analyticsSrc, /ctrl\.plugin\.mockReportStore\?\.reports/);
  assert.match(analyticsSrc, /cd-mono cd-tabular/);
  assert.match(analyticsSrc, /onGoMock/);

  const modalSrc = fs.readFileSync(
    path.join(ROOT, "src/ui/CheatSheetModal.tsx"),
    "utf8"
  );
  assert.match(modalSrc, /useDialogFocusTrap/);
  assert.match(modalSrc, /role="dialog"/);
  assert.match(modalSrc, /aria-modal="true"/);
  assert.match(modalSrc, /cd-tabular/);
  assert.match(modalSrc, /card\.englishHook/);
  assert.match(modalSrc, /data-testid=\{`cheat-sheet-jump-\$\{item\.questionId\}`\}/);
  assert.match(modalSrc, /aria-label=\{`将 \$\{item\.questionId\} 带入精练台`\}/);
  assert.match(modalSrc, /onJumpToQuestion\s*\?/);

  const wsSrc = fs.readFileSync(
    path.join(ROOT, "src/ui/WorkspaceApp.tsx"),
    "utf8"
  );
  assert.match(wsSrc, /ctrl\.jumpToQuestionId\(qid\)/);
  assert.match(wsSrc, /未在当前题库中找到/);
  assert.match(wsSrc, /onGoMock=\{\(\) => setTab\("mock"\)\}/);
});

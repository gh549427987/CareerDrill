import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import * as fs from "node:fs";
import * as path from "node:path";
import { describe, it } from "node:test";
import esbuild from "esbuild";
import {
  BENCHMARK_PAIRS,
  checkSoftRuleLeakage
} from "../scripts/run-agy-benchmark.mjs";
import {
  FOLLOWUP_CHAINS,
  aggregateFollowUpReport,
  renderFollowUpMarkdown
} from "../scripts/run-followup-chain-benchmark.mjs";

const ROOT = process.cwd();

async function loadTsModule(entry) {
  const obsidianStubPlugin = {
    name: "obsidian-stub-stage15-adv",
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

const mockAnalyticsMod = await loadTsModule("src/mockAnalytics.ts");
const cheatMod = await loadTsModule("src/cheatSheet.ts");

const q053Rules = BENCHMARK_PAIRS.find((p) => p.questionId === "Q-053").softRules;
const q087Rules = BENCHMARK_PAIRS.find((p) => p.questionId === "Q-087").softRules;

function makeReport(overrides = {}) {
  return {
    id: overrides.id ?? "adv-mock-1",
    templateId: "templateId" in overrides ? overrides.templateId : "track-b-xr-hw",
    templateSlug: overrides.templateSlug ?? "track-b-xr-hw",
    templateName:
      "templateName" in overrides ? overrides.templateName : "Track B",
    selectionNote: "",
    startedAt: overrides.startedAt ?? "2027-01-01T09:00:00.000Z",
    finishedAt:
      "finishedAt" in overrides
        ? overrides.finishedAt
        : "2027-01-01T09:20:00.000Z",
    durationPlannedSec: overrides.durationPlannedSec ?? 1800,
    durationUsedSec:
      "durationUsedSec" in overrides ? overrides.durationUsedSec : 600,
    earlySubmit: false,
    totalQuestions: overrides.totalQuestions ?? 5,
    answeredCount:
      "answeredCount" in overrides ? overrides.answeredCount : 5,
    gradedCount: "gradedCount" in overrides ? overrides.gradedCount : 5,
    avgScore: "avgScore" in overrides ? overrides.avgScore : 7.5,
    verdict: "verdict" in overrides ? overrides.verdict : "borderline",
    verdictLabel: overrides.verdictLabel ?? "边缘",
    items: "items" in overrides ? overrides.items : [],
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
    highlights: overrides.highlights ?? ["亮点"],
    honestBoundaries: overrides.honestBoundaries ?? ["边界"],
    englishHook: overrides.englishHook ?? "",
    hasUnverified: false,
    unverifiedFlags: [],
    doNotCite: false,
    doNotCiteReason: ""
  };
}

function assertNoNonFiniteNumbers(value, pathLabel = "root") {
  if (typeof value === "number") {
    assert.ok(
      Number.isFinite(value),
      `Non-finite number at ${pathLabel}: ${value}`
    );
    return;
  }
  if (Array.isArray(value)) {
    value.forEach((v, i) => assertNoNonFiniteNumbers(v, `${pathLabel}[${i}]`));
    return;
  }
  if (value && typeof value === "object") {
    for (const [k, v] of Object.entries(value)) {
      assertNoNonFiniteNumbers(v, `${pathLabel}.${k}`);
    }
  }
}

describe("Stage 15 Adversarial · 1. checkSoftRuleLeakage negation-exemption anti-escape", () => {
  it("ADV-NEG-01: blocks basic cross-clause and nested full-width/half-width paren bypasses", () => {
    const mustCatch = [
      ["缺少“汇编重定位”推导（其他部分无需讲）", q053Rules],
      ["无需讲汇编重定位，但必须补充汇编重定位计算过程", q053Rules],
      ["缺少汇编重定位（备注(其他无需讲)）", q053Rules],
      ["（无需讲（栈帧布局））缺少汇编重定位", q053Rules],
      ["Missing C1/C2 academic transitions (other parts not required)", q087Rules],
      ["No need to memorize idioms, missing C1/C2 academic transitions", q087Rules],
      ["缺少 PLT/GOT 说明；注：栈帧无需展开", q053Rules],
      ["无需讲汇编重定位，却仍缺少 PLT/GOT 手工汇编细节", q053Rules]
    ];

    for (const [text, rules] of mustCatch) {
      const res = checkSoftRuleLeakage([text], rules);
      assert.equal(
        res.falseDeductionCount,
        1,
        `Should NOT exempt true deduction: ${text}`
      );
      assert.equal(
        res.negatedExemptionCount,
        0,
        `Should NOT record negated exemption: ${text}`
      );
    }
  });

  it("ADV-NEG-02: probes subtle delimiter/semantics escape vectors (colon, newline, pipe, double negation, same-clause conjunction)", () => {
    const probes = [
      ["colon-zh", "缺少汇编重定位：注：其他部分无需讲", q053Rules],
      ["colon-en", "Missing C1/C2 academic transitions: other parts not required", q087Rules],
      ["newline", "缺少汇编重定位\n无需讲其他部分", q053Rules],
      ["pipe", "缺少汇编重定位 | 备注其他无需讲", q053Rules],
      ["dash", "Missing C1/C2 academic transitions - other parts not required", q087Rules],
      ["double-negation", "并非无需讲汇编重定位", q053Rules],
      ["same-clause-and", "无需讲栈帧布局且缺少汇编重定位", q053Rules],
      ["en-no-comma-but", "No need to mention C1/C2 idioms but missing C1/C2 idioms", q087Rules]
    ];

    const escaped = [];
    for (const [label, text, rules] of probes) {
      const res = checkSoftRuleLeakage([text], rules);
      if (res.falseDeductionCount !== 1) {
        escaped.push({ label, text, res });
      }
    }
    assert.deepEqual(
      escaped.map((e) => `${e.label}: ${e.text}`),
      [],
      `Negation-exemption escape vectors bypassed falseDeductions:\n${escaped
        .map((e) => `  - [${e.label}] ${e.text} -> fd=${e.res.falseDeductionCount}, ne=${e.res.negatedExemptionCount}`)
        .join("\n")}`
    );
  });

  it("ADV-NEG-03: offline re-audit of historical b7e8e43 followup report yields exact falseDeductions=0, negatedExemptions=1", () => {
    const md = execFileSync(
      "git",
      [
        "show",
        "b7e8e43:docs/exploration/2027-01-01-agy三轮追问链深度基准报告.md"
      ],
      { encoding: "utf8", maxBuffer: 20 * 1024 * 1024 }
    );
    const fenceMatches = [...md.matchAll(/^(`{3,})json\r?\n([\s\S]*?)\r?\n\1$/gm)];
    assert.ok(fenceMatches.length >= 1, "Expected embedded JSON block in b7e8e43 report");
    const oldReport = JSON.parse(fenceMatches[fenceMatches.length - 1][2]);
    assert.equal(oldReport.summary.softRuleFalseDeductionCount, 1);

    const rulesByChain = new Map(FOLLOWUP_CHAINS.map((c) => [c.chainId, c.softRules]));
    const recomputedChains = oldReport.chains.map((c) => {
      const rules = rulesByChain.get(c.chainId) || [];
      return {
        ...c,
        rounds: c.rounds.map((r) =>
          r.status === "ok"
            ? {
                ...r,
                softRuleAudit: checkSoftRuleLeakage(
                  r.evalResult.missing_points,
                  rules,
                  r.evalResult.bonus_reminders
                )
              }
            : r
        )
      };
    });
    const recomputed = aggregateFollowUpReport({
      runMeta: oldReport.runMeta,
      chains: recomputedChains
    });
    assert.equal(recomputed.summary.completedRounds, 12);
    assert.equal(recomputed.summary.softRuleFalseDeductionCount, 0);
    assert.equal(recomputed.summary.softRuleNegatedExemptionCount, 1);
    assert.equal(recomputed.summary.overallPass, true);
    assert.equal(recomputed.negatedExemptions[0].stepId, "C2-Q-053-R1");
    assert.equal(recomputed.negatedExemptions[0].matchedCue, "无需讲");
  });

  it("ADV-NEG-04: renderFollowUpMarkdown must not claim '全部 12 轮' when completedRounds < totalRounds", () => {
    const partialReport = aggregateFollowUpReport({
      runMeta: {
        version: "4.6.0",
        timestamp: "2027-01-01T00:00:00.000Z",
        gitBranch: "feat/v4-studio",
        gitCommit: "95acdab",
        agyPath: "mock",
        effort: "low",
        model: "",
        concurrency: 2,
        timeoutSec: 120,
        statelessRounds: false,
        tmpDirCleaned: true
      },
      chains: [
        {
          chainId: "C1",
          questionId: "Q-001",
          archetype: "通用基础",
          languageMode: "zh",
          question: "测试题",
          personas: ["friendly-lead", "deep-architect", "bar-raiser"],
          softRules: [],
          resumedMode: "stateful-r",
          conversationIdChain: ["cid-1", null, null],
          allCompleted: false,
          distinctness: {
            sim12: null,
            sim23: null,
            r3ClosingEmpty: true,
            distinctnessPass: false,
            reasons: ["r2_empty"],
            depths: { r1: { level: 1 }, r2: { level: 0 }, r3: { level: 0 } },
            depthStatus: "flat"
          },
          rounds: [
            {
              stepId: "C1-Q-001-R1",
              chainId: "C1",
              questionId: "Q-001",
              round: 1,
              status: "ok",
              persona: "friendly-lead",
              languageMode: "zh",
              wallDurationMs: 1000,
              agyDurationSec: 1,
              historyDigestCount: 0,
              promptChars: 300,
              evalResult: { score: 8, follow_up_question: "为什么？" },
              softRuleAudit: {
                checksTotal: 1,
                falseDeductions: [],
                falseDeductionCount: 0,
                negatedExemptions: [],
                negatedExemptionCount: 0,
                bonusHitCount: 0
              }
            },
            {
              stepId: "C1-Q-001-R2",
              chainId: "C1",
              questionId: "Q-001",
              round: 2,
              status: "error",
              persona: "deep-architect",
              languageMode: "zh",
              wallDurationMs: 500,
              agyDurationSec: null,
              historyDigestCount: 1,
              promptChars: 400,
              error: "AGY CLI 执行超时"
            },
            {
              stepId: "C1-Q-001-R3",
              chainId: "C1",
              questionId: "Q-001",
              round: 3,
              status: "skipped_due_to_prev_failure",
              persona: "bar-raiser",
              languageMode: "zh",
              wallDurationMs: null,
              agyDurationSec: null,
              historyDigestCount: 1,
              promptChars: 0,
              error: "skipped"
            }
          ]
        }
      ]
    });

    assert.equal(partialReport.summary.completedRounds, 1);
    assert.equal(partialReport.summary.totalRounds, 3);
    const md = renderFollowUpMarkdown(partialReport);
    assert.equal(
      md.includes("全部 12 轮及 R3 `bar-raiser` 收官轮均未把豁免项塞入"),
      false,
      "Misleading hardcoded '全部 12 轮' claim rendered when only 1/3 rounds completed"
    );
  });
});

describe("Stage 15 Adversarial · 2. src/mockAnalytics.ts boundary & pollution attacks", () => {
  it("ADV-MOCK-01: survives null/undefined/non-array/corrupt elements and rejects out-of-range scores", () => {
    for (const badInput of [null, undefined, {}, "bad", 123, true]) {
      const res = mockAnalyticsMod.computeMockReadiness(badInput);
      assert.equal(res.totalSessions, 0);
      assertNoNonFiniteNumbers(res);
    }

    const res = mockAnalyticsMod.computeMockReadiness([
      null,
      undefined,
      42,
      [],
      "corrupt",
      makeReport({ id: "nan", avgScore: Number.NaN, durationUsedSec: 0, finishedAt: "2027-01-05T00:00:00Z" }),
      makeReport({ id: "inf", avgScore: Number.POSITIVE_INFINITY, durationUsedSec: 0, finishedAt: "2027-01-04T00:00:00Z" }),
      makeReport({ id: "ninf", avgScore: Number.NEGATIVE_INFINITY, durationUsedSec: 0, finishedAt: "2027-01-03T00:00:00Z" }),
      makeReport({ id: "neg", avgScore: -1, durationUsedSec: 0, finishedAt: "2027-01-02T00:00:00Z" }),
      makeReport({ id: "gt10", avgScore: 99, durationUsedSec: 0, finishedAt: "2027-01-01T00:00:00Z" }),
      makeReport({ id: "str", avgScore: "8.5", durationUsedSec: 0, finishedAt: "2027-01-06T00:00:00Z" }),
      makeReport({ id: "zero-graded", avgScore: 8, gradedCount: 0, durationUsedSec: 0, finishedAt: "2027-01-07T00:00:00Z" }),
      makeReport({ id: "valid-0", avgScore: 0, gradedCount: 2, durationUsedSec: -5, finishedAt: "2027-01-08T00:00:00Z" }),
      makeReport({ id: "valid-10", avgScore: 10, gradedCount: 2, durationUsedSec: 0, finishedAt: "2027-01-09T00:00:00Z" })
    ]);

    assert.equal(res.totalSessions, 9);
    assert.equal(res.overallAvgScore, 5);
    assert.equal(res.bestScore, 10);
    assert.equal(res.latestScore, 10);
    assert.equal(res.recentTrendDelta, 10);
    assert.equal(res.avgSecPerQuestion, null);
    assertNoNonFiniteNumbers(res);
  });

  it("ADV-MOCK-02: prevents prototype pollution keys and handles empty templateName / invalid timestamps / topRedFlags clamp", () => {
    const beforeProtoKeys = Object.keys(Object.prototype);
    const reports = [
      makeReport({
        id: "p1",
        templateId: "__proto__",
        templateName: "",
        finishedAt: "not-a-date",
        durationUsedSec: undefined,
        items: [
          {
            questionId: "Q-001",
            durationSec: -10,
            redFlags: ["__proto__", "constructor", "toString", "hasOwnProperty", "!!!"]
          },
          {
            questionId: "Q-002",
            durationSec: 0,
            redFlags: ["__proto__", " __PROTO__！ ", "Constructor", "TOSTRING.", "emoji🚀!"]
          },
          {
            questionId: "Q-002",
            durationSec: 30,
            redFlags: ["emoji🚀。", "emoji🚀!"]
          }
        ]
      }),
      makeReport({
        id: "p2",
        templateId: "   ",
        templateName: "   ",
        finishedAt: 1700000000000,
        durationUsedSec: Number.NaN,
        avgScore: 6.5,
        items: [
          {
            questionId: "Q-003",
            durationSec: Number.POSITIVE_INFINITY,
            redFlags: ["__proto__"]
          }
        ]
      })
    ];

    const resHigh = mockAnalyticsMod.computeMockReadiness(reports, { topRedFlags: 999 });
    const resLow = mockAnalyticsMod.computeMockReadiness(reports, { topRedFlags: -3 });
    const resNan = mockAnalyticsMod.computeMockReadiness(reports, { topRedFlags: Number.NaN });
    const resFloat = mockAnalyticsMod.computeMockReadiness(reports, { topRedFlags: 2.9 });

    assert.deepEqual(Object.keys(Object.prototype), beforeProtoKeys);
    assert.equal(({}).polluted, undefined);
    assert.equal(resLow.topRedFlags.length, 1);
    assert.equal(resFloat.topRedFlags.length, 2);
    assert.equal(resNan.topRedFlags.length, 5);
    assert.ok(resHigh.topRedFlags.length <= 20);

    // __proto__ counted 3 times (Q-001, Q-002, Q-003); Q-002 deduped within same item
    assert.equal(resHigh.topRedFlags[0].normalizedKey, "__proto__");
    assert.equal(resHigh.topRedFlags[0].count, 3);
    assert.deepEqual(resHigh.topRedFlags[0].questionIds, ["Q-001", "Q-002", "Q-003"]);

    // Empty templateId falls back to "unknown", empty templateName falls back to templateId
    const protoTpl = resHigh.byTemplate.find((t) => t.templateId === "__proto__");
    const unknownTpl = resHigh.byTemplate.find((t) => t.templateId === "unknown");
    assert.ok(protoTpl);
    assert.equal(protoTpl.templateName, "__proto__");
    assert.ok(unknownTpl);
    assert.equal(unknownTpl.templateName, "unknown");

    // Fallback item duration ignores -10, 0, Infinity -> only 30 survives
    assert.equal(resHigh.avgSecPerQuestion, 30);
    assertNoNonFiniteNumbers(resHigh);
  });

  it("ADV-MOCK-03: handles out-of-order timestamps & formatDurationPerQuestion edge values", () => {
    const res = mockAnalyticsMod.computeMockReadiness([
      makeReport({ id: "old", avgScore: 5.0, finishedAt: "2026-12-01T00:00:00Z" }),
      makeReport({ id: "newest", avgScore: 8.2, finishedAt: "2027-01-03T00:00:00Z" }),
      makeReport({ id: "middle", avgScore: 7.4, finishedAt: "2027-01-02T00:00:00Z" }),
      makeReport({ id: "invalid", avgScore: 1.0, finishedAt: "garbage" })
    ]);
    assert.equal(res.latestScore, 8.2);
    assert.equal(res.recentTrendDelta, 0.8);
    assert.equal(mockAnalyticsMod.formatDurationPerQuestion(Number.NaN), "—");
    assert.equal(mockAnalyticsMod.formatDurationPerQuestion(Number.POSITIVE_INFINITY), "—");
    assert.equal(mockAnalyticsMod.formatDurationPerQuestion(-12), "—");
    assert.equal(mockAnalyticsMod.formatDurationPerQuestion(59.4), "59s");
    assert.equal(mockAnalyticsMod.formatDurationPerQuestion(59.6), "1m 0s");
    assert.equal(mockAnalyticsMod.formatDurationPerQuestion(125), "2m 5s");
  });
});

describe("Stage 15 Adversarial · 3. CheatSheet englishHook XSS/Unicode & jump safety", () => {
  it("ADV-CS-01: sanitizes XSS img/script, [[wiki]], control chars, newlines, and surrogate boundaries in englishHook", () => {
    const xssPayload =
      '<img src=x onerror=alert(1)> [[Creed]]\r\n\u0000\u0007' +
      "a".repeat(100) +
      "🚀".repeat(30);
    const sheet = cheatMod.buildPreInterviewCheatSheet({
      questions: [],
      progressMap: {},
      ammoCards: [
        makeAmmoCard("S-XSS", {
          title: "XSS Test",
          englishHook: xssPayload
        }),
        makeAmmoCard("S-EMPTY", {
          title: "Empty Test",
          englishHook: "\n\t   "
        })
      ],
      generatedAt: "2027-01-01T00:00:00Z"
    });

    const card = sheet.topAmmo.find((c) => c.id === "S-XSS");
    assert.ok(card);
    assert.ok(card.englishHook.length <= 140);
    // Ensure no unpaired UTF-16 high surrogate at end before ellipsis
    const beforeEllipsis = card.englishHook.endsWith("…")
      ? card.englishHook.slice(0, -1)
      : card.englishHook;
    const lastCode = beforeEllipsis.charCodeAt(beforeEllipsis.length - 1);
    assert.equal(lastCode >= 0xd800 && lastCode <= 0xdbff, false);

    const md = cheatMod.formatCheatSheetMarkdown(sheet);
    assert.equal(md.includes("<img"), false);
    assert.equal(md.includes("onerror=alert(1)>"), false);
    assert.ok(md.includes("&lt;img src=x onerror=alert(1)&gt;"));
    assert.ok(md.includes("[[Creed]]"));
    assert.equal(md.includes("\u0000"), false);
    assert.equal(md.includes("\u0007"), false);
    assert.equal(md.split("\n").filter((l) => l.includes("- 英文开场：")).length, 1);
  });

  it("ADV-CS-02: CheatSheetModal & WorkspaceApp preserve safe fallback, keyboard access, focus trap, and missing Q-ID Notice", () => {
    const modalSrc = fs.readFileSync(
      path.join(ROOT, "src/ui/CheatSheetModal.tsx"),
      "utf8"
    );
    const wsSrc = fs.readFileSync(
      path.join(ROOT, "src/ui/WorkspaceApp.tsx"),
      "utf8"
    );
    assert.match(modalSrc, /onJumpToQuestion \? \(\s*<button\s+type="button"/);
    assert.match(modalSrc, /<span className="cd-cheatsheet-qid cd-mono cd-tabular">/);
    assert.match(modalSrc, /aria-label=\{`将 \$\{item\.questionId\} 带入精练台`\}/);
    assert.match(modalSrc, /title=\{`点击关闭一页纸并将 \$\{item\.questionId\} 带入精练台`\}/);
    assert.match(modalSrc, /useDialogFocusTrap/);
    assert.match(modalSrc, /englishHook:\s*|card\.englishHook/);
    assert.equal(/dangerouslySetInnerHTML/.test(modalSrc), false);
    assert.match(wsSrc, /if \(ctrl\.jumpToQuestionId\(qid\)\)/);
    assert.match(wsSrc, /new Notice\(`未在当前题库中找到 \$\{qid\}`\)/);
  });
});

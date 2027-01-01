import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as path from "node:path";
import test from "node:test";
import esbuild from "esbuild";

const ROOT = process.cwd();

async function loadModule(entry) {
  const obsidianStubPlugin = {
    name: "obsidian-stub-stage13-adv",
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

const cheatMod = await loadModule("src/cheatSheet.ts");
const shortcutsMod = await loadModule("src/shortcuts.ts");
const l2Mod = await loadModule("src/englishL2Coach.ts");
const dailySprintMod = await loadModule("src/dailySprint.ts");

function makeQuestion(id, overrides = {}) {
  return {
    id,
    section: overrides.section ?? "通用基础",
    track: overrides.track ?? "Track B",
    level: overrides.level ?? "P6",
    question: overrides.question ?? `面试题 ${id}`,
    anchor: overrides.anchor ?? "锚点",
    detailLink: "",
    detailNote: "",
    detailHeading: ""
  };
}

function makeProgress(id, lastScore, attemptsCount, overrides = {}) {
  return {
    id,
    mastery: lastScore <= 5 ? "red" : lastScore <= 7 ? "yellow" : "green",
    attemptsCount,
    bestScore: overrides.bestScore ?? lastScore,
    lastScore,
    avgScore: overrides.avgScore ?? lastScore,
    easeFactor: 1.3,
    intervalDays: 1,
    repetitions: 0,
    nextReviewDate: "2027-01-01",
    lastPracticedAt: "2026-12-30T10:00:00.000Z",
    history: overrides.history ?? []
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
    oneLinePitch: overrides.oneLinePitch ?? `${id} 一句话`,
    statusStatement: overrides.statusStatement ?? `${id} 状态`,
    highlights: overrides.highlights ?? [`${id} 亮点`],
    honestBoundaries: overrides.honestBoundaries ?? [`${id} 边界`],
    englishHook: overrides.englishHook ?? `Hook ${id}`,
    hasUnverified: overrides.hasUnverified ?? false,
    unverifiedFlags: overrides.unverifiedFlags ?? [],
    doNotCite: overrides.doNotCite ?? false,
    doNotCiteReason: overrides.doNotCiteReason ?? ""
  };
}

test("S13-ADV-01: XSS, HTML, control chars, and newline heading injection neutralized across ALL Markdown fields", () => {
  const xssImg = `<img src=x onerror=alert(1)>`;
  const xssScript = `<script>alert("xss")</script>`;
  const xssSvg = `<svg/onload=alert(1)>`;
  const forgedMd = "ok\r\n\x00\x07\x1b# FORGED HEADING\n- fake";

  const sheet = cheatMod.buildPreInterviewCheatSheet({
    questions: [
      makeQuestion("Q-<script>1</script>", {
        question: `${xssImg} 题干`
      })
    ],
    progressMap: {
      "Q-<script>1</script>": makeProgress("Q-<script>1</script>", 1, 2)
    },
    ammoCards: [
      makeAmmoCard("S-XSS", {
        title: `${xssImg} title`,
        tierBadgeLabel: `${xssSvg} S`,
        oneLinePitch: `${xssScript} pitch ${forgedMd}`,
        highlights: [`${xssImg} metric ${forgedMd}`],
        honestBoundaries: [`${xssScript} boundary`],
        hasUnverified: true,
        unverifiedFlags: [`${xssSvg} 待核实指标`]
      })
    ],
    guidesById: {
      "Q-<script>1</script>": {
        questionId: "Q-<script>1</script>",
        pitfallGuard: `${xssImg} ${forgedMd}`,
        oneLiner: `${xssScript} fix`
      }
    },
    vaultBufferLines: [
      { index: 1, en: `${xssImg} slow down`, zh: `${xssScript} 慢点` }
    ],
    softRules: [
      {
        id: "sr-xss",
        scope: "question",
        questionId: `${xssSvg}`,
        point: `${xssImg} point`,
        note: `${xssScript} ${forgedMd}`,
        createdAt: ""
      }
    ],
    generatedAt: `2026-12-31T00:00:00Z ${xssScript}\n# BAD`
  });

  const md = cheatMod.formatCheatSheetMarkdown(sheet);

  assert.ok(!md.includes("<img"), "Raw <img tag leaked into Markdown");
  assert.ok(!md.includes("<script"), "Raw <script tag leaked into Markdown");
  assert.ok(!md.includes("<svg"), "Raw <svg tag leaked into Markdown");
  assert.ok(!/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/.test(md), "Control chars leaked");
  assert.ok(!md.includes("# FORGED HEADING") || !/^# FORGED HEADING/m.test(md), "Forged heading line injected");
  assert.ok(!/^# BAD/m.test(md), "Forged heading from generatedAt injected");
  assert.ok(md.includes("&lt;img"), "Expected escaped &lt;img");
  assert.ok(md.includes("&lt;script&gt;"), "Expected escaped &lt;script&gt;");
  assert.ok(md.includes("待核实"), "Expected 待核实 flag preserved");
});

test("S13-ADV-02: 20KB extreme text clamping completes fast (<50ms) and respects hard length caps", () => {
  const huge = "A测试🚀".repeat(5000); // > 20KB
  const t0 = performance.now();
  const sheet = cheatMod.buildPreInterviewCheatSheet({
    questions: [makeQuestion("Q-HUGE", { question: huge, section: huge })],
    progressMap: {
      "Q-HUGE": makeProgress("Q-HUGE", 0, 99, {
        history: [{ redFlags: [huge], missingPoints: [huge] }]
      })
    },
    ammoCards: [
      makeAmmoCard("S-HUGE", {
        title: huge,
        tierBadgeLabel: huge,
        oneLinePitch: huge,
        highlights: [huge],
        honestBoundaries: [huge],
        englishHook: huge,
        hasUnverified: true,
        unverifiedFlags: [huge]
      })
    ],
    guidesById: {
      "Q-HUGE": { questionId: "Q-HUGE", pitfallGuard: huge, oneLiner: huge }
    },
    vaultBufferLines: [{ index: 1, en: "Slow down please.", zh: huge }],
    softRules: [{ id: "r-huge", scope: "global", point: huge, note: huge, createdAt: "" }],
    generatedAt: "2026-12-31T00:00:00Z"
  });
  const md = cheatMod.formatCheatSheetMarkdown(sheet);
  const elapsed = performance.now() - t0;

  assert.ok(elapsed < 50, `Expected <50ms processing time, got ${elapsed.toFixed(2)}ms`);
  assert.ok(sheet.redPitfalls[0].title.length <= 80);
  assert.ok(sheet.redPitfalls[0].section.length <= 40);
  assert.ok(sheet.redPitfalls[0].pitfallText.length <= 120);
  assert.ok(sheet.redPitfalls[0].fixOneLiner.length <= 100);
  assert.ok(sheet.topAmmo[0].title.length <= 60);
  assert.ok(sheet.topAmmo[0].tierBadgeLabel.length <= 28);
  assert.ok(sheet.topAmmo[0].oneLinePitch.length <= 110);
  assert.ok(sheet.topAmmo[0].topMetricOrHighlight.length <= 140);
  assert.ok(sheet.topAmmo[0].honestBoundary.length <= 120);
  assert.ok(sheet.topAmmo[0].englishHook.length <= 140);
  assert.ok(sheet.l2Buffers[0].zh.length <= 80);
  assert.ok(sheet.softRules[0].point.length <= 100);
  assert.ok(sheet.softRules[0].note.length <= 120);
  assert.ok(md.length > 0);
});

test("S13-ADV-03: strict doNotCite whitelist + non-S exclusion + unverified badge without flags", () => {
  const sheet = cheatMod.buildPreInterviewCheatSheet({
    questions: [],
    progressMap: {},
    ammoCards: [
      makeAmmoCard("BAN-1", { title: "SECRET_BAN_1", tier: "S", doNotCite: true }),
      makeAmmoCard("TIER-A", { title: "NON_S_A", tier: "A", doNotCite: false }),
      makeAmmoCard("TIER-B", { title: "NON_S_B", tier: "B", doNotCite: false }),
      makeAmmoCard("TIER-C", { title: "NON_S_C", tier: "C", doNotCite: false }),
      makeAmmoCard("TIER-LOWER-S", { title: "LOWER_S", tier: "s", doNotCite: false }),
      makeAmmoCard("UNVER-EMPTY", {
        title: "UNVER_NO_FLAGS",
        tier: "S",
        doNotCite: false,
        hasUnverified: true,
        unverifiedFlags: []
      }),
      null,
      undefined
    ],
    generatedAt: "2026-12-31T00:00:00Z"
  });

  assert.equal(sheet.snapshotCounts.excludedDoNotCiteCount, 5);
  assert.deepEqual(
    sheet.topAmmo.map((a) => a.id),
    ["UNVER-EMPTY"]
  );
  assert.equal(sheet.topAmmo[0].hasUnverified, true);
  assert.deepEqual(sheet.topAmmo[0].unverifiedFlags, []);

  const md = cheatMod.formatCheatSheetMarkdown(sheet);
  for (const banned of ["SECRET_BAN_1", "NON_S_A", "NON_S_B", "NON_S_C", "LOWER_S"]) {
    assert.ok(!md.includes(banned), `Forbidden card ${banned} leaked into Markdown`);
  }
  assert.ok(md.includes("含待核实项"), "Must label unverified even when unverifiedFlags is empty");
});

test("S13-ADV-04: malformed store inputs, orphan Q-999, blank softRules, prototype keys, immutability", () => {
  const questions = [makeQuestion("Q-001"), makeQuestion("Q-002")];
  const progressMap = {
    "Q-001": makeProgress("Q-001", 3, 2),
    "Q-999": makeProgress("Q-999", 0, 99),
    constructor: makeProgress("constructor", 0, 50),
    toString: makeProgress("toString", 0, 50)
  };
  const softRules = [
    null,
    undefined,
    { id: "b1", scope: "global", point: "", note: "drop", createdAt: "" },
    { id: "b2", scope: "question", questionId: "Q-001", point: "   \t\n ", note: "drop", createdAt: "" },
    { id: "ok-q", scope: "question", questionId: "   ", point: "有效规则", note: "", createdAt: "" },
    { id: "ok-g", scope: "invalid-scope", point: "异常scope归类", note: "note", createdAt: "" }
  ];
  const snapshotBefore = JSON.stringify({ questions, progressMap, softRules });

  const sheet = cheatMod.buildPreInterviewCheatSheet({
    questions,
    progressMap,
    ammoCards: [],
    guidesById: undefined,
    diagnosticsById: undefined,
    vaultBufferLines: [
      { index: 1, en: l2Mod.BUILTIN_L2_BUFFER_LINES[0].en.toUpperCase(), zh: "重复句大写" },
      { index: 2, en: "   ", zh: "空行" }
    ],
    softRules,
    generatedAt: "2026-12-31T00:00:00Z"
  });

  // Immutability
  assert.equal(JSON.stringify({ questions, progressMap, softRules }), snapshotBefore);

  // Orphan & prototype keys ignored
  assert.equal(sheet.snapshotCounts.totalQuestions, 2);
  assert.equal(sheet.snapshotCounts.redCount, 1);
  assert.deepEqual(
    sheet.redPitfalls.map((p) => p.questionId),
    ["Q-001"]
  );

  // Blank softRules dropped, empty questionId becomes undefined
  assert.equal(sheet.softRules.length, 2);
  assert.ok(sheet.softRules.every((r) => r.questionId === undefined));

  // Deduped vault line + builtin backfill = 5 unique lines
  assert.equal(sheet.l2Buffers.length, 5);
  const lowerKeys = new Set(sheet.l2Buffers.map((b) => b.en.toLowerCase()));
  assert.equal(lowerKeys.size, 5, "L2 buffers must contain 5 unique lines");
});

test("S13-ADV-05: exhaustive 16-state Escape layering truth table + IME guard", () => {
  const states = [false, true];
  for (const s of states) {
    for (const c of states) {
      for (const d of states) {
        for (const o of states) {
          const ctx = {
            shortcutDialogOpen: s,
            cheatSheetDialogOpen: c,
            diffDialogOpen: d,
            coachOrbOpen: o
          };
          const action = shortcutsMod.resolveShortcutAction({ key: "Escape" }, ctx);
          const expected = s
            ? { type: "close-top-layer", layer: "shortcuts" }
            : c
            ? { type: "close-top-layer", layer: "cheat-sheet" }
            : d
            ? { type: "close-top-layer", layer: "diff" }
            : o
            ? { type: "close-top-layer", layer: "coach-orb" }
            : null;
          assert.deepEqual(
            action,
            expected,
            `Mismatch for ctx=${JSON.stringify(ctx)}`
          );

          // IME composing MUST suppress Escape in every state
          assert.equal(
            shortcutsMod.resolveShortcutAction(
              { key: "Escape", isComposing: true },
              ctx
            ),
            null
          );
        }
      }
    }
  }
});

test("S13-ADV-06: maxPitfalls / maxAmmo boundary clamping (0, negative, huge, float)", () => {
  const questions = Array.from({ length: 8 }, (_, i) => makeQuestion(`Q-${i}`));
  const progressMap = Object.fromEntries(
    questions.map((q, i) => [q.id, makeProgress(q.id, i % 5, 1)])
  );
  const ammoCards = Array.from({ length: 8 }, (_, i) => makeAmmoCard(`S-${i}`));

  const zeroSheet = cheatMod.buildPreInterviewCheatSheet({
    questions,
    progressMap,
    ammoCards,
    maxPitfalls: 0,
    maxAmmo: -3
  });
  assert.equal(zeroSheet.redPitfalls.length, 0);
  assert.equal(zeroSheet.topAmmo.length, 0);

  const hugeSheet = cheatMod.buildPreInterviewCheatSheet({
    questions,
    progressMap,
    ammoCards,
    maxPitfalls: 99,
    maxAmmo: 99
  });
  assert.equal(hugeSheet.redPitfalls.length, 5);
  assert.equal(hugeSheet.topAmmo.length, 5);

  const floatSheet = cheatMod.buildPreInterviewCheatSheet({
    questions,
    progressMap,
    ammoCards,
    maxPitfalls: 3.9,
    maxAmmo: 2.7
  });
  assert.equal(floatSheet.redPitfalls.length, 3);
  assert.equal(floatSheet.topAmmo.length, 2);
});

test("S13-ADV-07: copyTextSafely handles clipboard resolve and reject cleanly without throwing", async () => {
  const prevNav = Object.getOwnPropertyDescriptor(globalThis, "navigator");
  const prevDoc = Object.getOwnPropertyDescriptor(globalThis, "document");
  try {
    let captured = "";
    Object.defineProperty(globalThis, "navigator", {
      configurable: true,
      value: {
        clipboard: {
          writeText: async (txt) => {
            captured = txt;
          }
        }
      }
    });
    Object.defineProperty(globalThis, "document", {
      configurable: true,
      value: undefined
    });
    const okRes = await dailySprintMod.copyTextSafely("hello md");
    assert.equal(okRes.ok, true);
    assert.equal(captured, "hello md");

    Object.defineProperty(globalThis, "navigator", {
      configurable: true,
      value: {
        clipboard: {
          writeText: async () => {
            throw new Error("Blocked");
          }
        }
      }
    });
    const errRes = await dailySprintMod.copyTextSafely("hello md");
    assert.equal(errRes.ok, false);
  } finally {
    if (prevNav) Object.defineProperty(globalThis, "navigator", prevNav);
    if (prevDoc) Object.defineProperty(globalThis, "document", prevDoc);
  }
});

test("S13-ADV-08: version sync (>= 4.4.0) and static jhua-ui-ux/security checks on Stage 13 files", () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, "package.json"), "utf8"));
  const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, "manifest.json"), "utf8"));
  assert.equal(pkg.version, manifest.version);
  const [maj, min] = String(pkg.version).split(".").map(Number);
  assert.ok(maj > 4 || (maj === 4 && min >= 4), `Expected >= 4.4.0, got ${pkg.version}`);

  const files = [
    "src/cheatSheet.ts",
    "src/ui/CheatSheetModal.tsx",
    "src/shortcuts.ts",
    "src/ui/OralFrameworkDrawer.tsx",
    "src/ui/StudioTab.tsx",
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
  for (const rel of files) {
    const src = fs.readFileSync(path.join(ROOT, rel), "utf8");
    for (const re of forbidden) {
      assert.equal(re.test(src), false, `Forbidden pattern ${re} in ${rel}`);
    }
  }

  const modalSrc = fs.readFileSync(path.join(ROOT, "src/ui/CheatSheetModal.tsx"), "utf8");
  assert.match(modalSrc, /useDialogFocusTrap/);
  assert.match(modalSrc, /role="dialog"/);
  assert.match(modalSrc, /aria-modal="true"/);
  assert.match(modalSrc, /cd-tabular/);
});

test("S13-ADV-09: emoji/surrogate boundary check on clampText truncation", () => {
  // Put an emoji exactly spanning index 118..119 (maxLen=120 slices at 119)
  const prefix = "a".repeat(118);
  const sheet = cheatMod.buildPreInterviewCheatSheet({
    questions: [makeQuestion("Q-EMO")],
    progressMap: { "Q-EMO": makeProgress("Q-EMO", 2, 1) },
    ammoCards: [],
    guidesById: {
      "Q-EMO": {
        questionId: "Q-EMO",
        pitfallGuard: `${prefix}🚀suffix`
      }
    }
  });
  const text = sheet.redPitfalls[0].pitfallText;
  // Detect lone UTF-16 surrogates (high surrogate not followed by low surrogate)
  const hasLoneSurrogate = /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/.test(
    text
  );
  assert.equal(hasLoneSurrogate, false, `Lone UTF-16 surrogate found in clamped text: ${JSON.stringify(text)}`);
});

test("S13-ADV-10: NaN maxPitfalls / maxAmmo behavior check", () => {
  const sheet = cheatMod.buildPreInterviewCheatSheet({
    questions: [makeQuestion("Q-1")],
    progressMap: { "Q-1": makeProgress("Q-1", 1, 1) },
    ammoCards: [makeAmmoCard("S-1")],
    maxPitfalls: Number.NaN,
    maxAmmo: Number.NaN
  });
  // Contract check: NaN should fall back or return valid finite count (not crash)
  assert.ok(Array.isArray(sheet.redPitfalls));
  assert.ok(Array.isArray(sheet.topAmmo));
});

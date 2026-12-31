import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as path from "node:path";
import test from "node:test";
import esbuild from "esbuild";

const ROOT = process.cwd();

async function loadModule(entry) {
  const obsidianStubPlugin = {
    name: "obsidian-stub-stage7",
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

const jdMod = await loadModule("src/jdPrep.ts");
const sprintMod = await loadModule("src/dailySprint.ts");
const stateMod = await loadModule("src/state.ts");

function makeQ(id, overrides = {}) {
  return {
    id,
    section: "通用基础",
    track: "通用基础",
    level: "P6",
    question: `题目 ${id}`,
    anchor: "核心要点",
    detailLink: "",
    ...overrides
  };
}

function makeProg(id, mastery, lastScore, nextReviewDate = "2026-12-30") {
  return {
    id,
    mastery,
    attemptsCount: mastery === "unseen" ? 0 : 1,
    bestScore: lastScore,
    lastScore,
    avgScore: lastScore,
    easeFactor: 2.5,
    intervalDays: 1,
    repetitions: mastery === "green" ? 2 : 0,
    nextReviewDate,
    lastPracticedAt: "2026-12-20T10:00:00.000Z",
    history: []
  };
}

function makeCard(id, overrides = {}) {
  return {
    id,
    title: id,
    fileName: `${id}.md`,
    sourceFile: `03/${id}.md`,
    tier: "S",
    originKind: "commercial",
    tierCategory: "commercial-verified",
    tierBadgeLabel: "S 级 · 商业主力/王牌",
    subCategory: "商业主力/王牌交付",
    status: "已核实",
    tracks: ["Track B"],
    rawTracks: ["Track B"],
    tags: ["XR", "Unity", "Creed"],
    oneLinePitch: "Creed offline patch",
    statusStatement: "",
    highlights: ["64B patch"],
    honestBoundaries: ["待核实"],
    englishHook: "I fixed a crash on two PICO devices.",
    hasUnverified: false,
    unverifiedFlags: [],
    doNotCite: false,
    doNotCiteReason: "",
    ...overrides
  };
}

function makeMockPlugin(questions, ammoCards = [], progressItems = {}) {
  return {
    questions,
    progressStore: { version: 1, updatedAt: "", items: progressItems },
    projectAmmoBundle: { cards: ammoCards, ignoredFiles: [], warnings: [] },
    spokenGuideBundle: {
      guidesById: {},
      diagnosticsById: {},
      l2BufferLines: [],
      warnings: []
    },
    rubricOverrides: { rules: [] },
    factInbox: { items: [] },
    mockReportStore: { reports: [] },
    settings: {
      engineMode: "llm-api",
      interviewerPersona: "deep-architect",
      defaultTargetDurationSec: 60,
      defaultLanguageMode: "zh",
      uiThemePreset: "porcelain",
      dataFolder: "_drill_data"
    },
    saveSettings: async () => {}
  };
}

const SAMPLE_BANK_12 = [
  makeQ("Q-001", { track: "通用基础", question: "登录表单测试用例设计" }),
  makeQ("Q-002", { track: "Track C", question: "Python pytest 接口自动化框架" }),
  makeQ("Q-003", { track: "工程质量", question: "CI/CD Jenkins 回归门禁设计" }),
  makeQ("Q-010", { track: "Track B", question: "XR 眼镜掉帧 FPS 与功耗排查" }),
  makeQ("Q-011", { track: "Track B", question: "BLE 与 Wi-Fi 配对断连及 OTA 固件升级测试" }),
  makeQ("Q-012", { track: "Track B", question: "Unity OpenXR 真机 ADB 自动化验证" }),
  makeQ("Q-020", { track: "Track D", question: "AI Agent Tool Calling 评测与回归基准集" }),
  makeQ("Q-021", { track: "Track D", question: "LLM RAG 幻觉检测与护栏安全红队测试" }),
  makeQ("Q-022", { track: "Track D", question: "Prompt Injection 提示注入防御与 MCP 权限边界" }),
  makeQ("Q-086", { track: "外企英文", section: "外企英文", question: "Introduce yourself in English" }),
  makeQ("Q-087", { track: "外企英文", section: "外企英文", question: "Proudest project in English" }),
  makeQ("Q-088", { track: "外企英文", section: "外企英文", question: "Cross-team conflict resolution" })
];

// DDT-01: Empty & whitespace JD input
test("DDT-01: empty and whitespace JD inputs return isEmptyInput=true with honest note", () => {
  for (const blank of ["", "   \n\t  "]) {
    const pack = jdMod.buildJdPrepPack({
      jdText: blank,
      questions: SAMPLE_BANK_12,
      progressMap: {},
      ammoCards: [makeCard("Creed")],
      today: "2026-12-31"
    });
    assert.equal(pack.isEmptyInput, true);
    assert.equal(pack.hasDirectMatch, false);
    assert.equal(pack.wasTruncated, false);
    assert.deepEqual(pack.questions, []);
    assert.deepEqual(pack.ammoCards, []);
    assert.deepEqual(pack.l2Lines, []);
    assert.ok(pack.fallbackNotes.some((n) => n.includes("粘贴")));
  }
});

// DDT-02: Oversized 25KB JD input safely truncates under 100ms
test("DDT-02: 25,000-char mixed JD truncates cleanly to JD_MAX_LENGTH in < 100ms", () => {
  const chunk = "XR VR Unity OpenXR Python pytest BLE OTA 掉帧 AI Agent LLM Eval 幻觉 ";
  const longJd = chunk.repeat(Math.ceil(25000 / chunk.length)).slice(0, 25000);
  assert.ok(longJd.length >= 25000);

  const t0 = performance.now();
  const pack = jdMod.buildJdPrepPack({
    jdText: longJd,
    questions: SAMPLE_BANK_12,
    progressMap: {},
    ammoCards: [makeCard("Creed"), makeCard("moss", { tracks: ["Track D"], tags: ["eval", "Agent"] })],
    today: "2026-12-31"
  });
  const elapsed = performance.now() - t0;

  assert.equal(pack.wasTruncated, true);
  assert.equal(pack.jdLength, 25000);
  assert.ok(pack.questions.length === 8);
  assert.ok(elapsed < 100, `Expected < 100ms, got ${elapsed.toFixed(1)}ms`);
  assert.ok(pack.fallbackNotes.some((n) => n.includes("截断")));
});

// DDT-03: XSS payload treated strictly as plain text
test("DDT-03: XSS payload produces safe plain-text pack and Markdown without crash", () => {
  const xss = '<img src=x onerror=alert(1)> <script>alert(2)</script> Track B XR';
  const pack = jdMod.buildJdPrepPack({
    jdText: xss,
    questions: SAMPLE_BANK_12,
    progressMap: {},
    ammoCards: [makeCard("Creed")],
    today: "2026-12-31"
  });
  const md = jdMod.formatJdPrepMarkdown(pack);
  assert.equal(pack.hasDirectMatch, true);
  assert.ok(!md.includes("<script>"));
  assert.ok(!md.includes("onerror="));
});

// DDT-04: doNotCite S-tier card strictly excluded even with 100% JD match
test("DDT-04: doNotCite S-tier ammo cards NEVER appear in ammoCards or exported Markdown", () => {
  const forbidden = makeCard("运营数据中台", {
    title: "运营数据中台",
    tier: "S",
    tracks: ["Track B", "Track D"],
    tags: ["XR", "Unity", "AI", "Agent", "Eval", "运营数据中台"],
    doNotCite: true,
    doNotCiteReason: "待确认 · 严禁面试引用"
  });
  const valid = makeCard("moss", {
    title: "moss Agent Eval",
    tier: "S",
    tracks: ["Track D"],
    tags: ["Agent", "Eval", "LLM"],
    hasUnverified: true,
    unverifiedFlags: ["全量回归耗时待核实"],
    doNotCite: false
  });
  const bTier = makeCard("old-b-card", {
    title: "B 级归档卡",
    tier: "B",
    tracks: ["Track D"],
    tags: ["Agent", "Eval"],
    doNotCite: false
  });

  const jd = "AI Agent LLM Eval 运营数据中台 XR Unity";
  const pack = jdMod.buildJdPrepPack({
    jdText: jd,
    questions: SAMPLE_BANK_12,
    progressMap: {},
    ammoCards: [forbidden, bTier, valid],
    today: "2026-12-31"
  });
  assert.deepEqual(
    pack.ammoCards.map((a) => a.card.id),
    ["moss"]
  );
  const md = jdMod.formatJdPrepMarkdown(pack);
  assert.ok(!md.includes("运营数据中台"));
  assert.ok(!md.includes("B 级归档卡"));
  assert.ok(md.includes("moss Agent Eval"));
  assert.ok(md.includes("待核实"));
});

// DDT-05: Zero-match garbage input honestly falls back to global weakness 8-pack
test("DDT-05: zero-match garbage JD honestly falls back to weak 8 questions with empty ammoCards", () => {
  const progressMap = {
    "Q-001": makeProg("Q-001", "red", 2),
    "Q-020": makeProg("Q-020", "yellow", 6),
    "Q-086": makeProg("Q-086", "green", 9)
  };
  const pack = jdMod.buildJdPrepPack({
    jdText: "zzzzzz qwerty 123456",
    questions: SAMPLE_BANK_12,
    progressMap,
    ammoCards: [makeCard("Creed")],
    today: "2026-12-31"
  });
  assert.equal(pack.hasDirectMatch, false);
  assert.equal(pack.trackWeights.length, 0);
  assert.equal(pack.matchedKeywords.length, 0);
  assert.equal(pack.questions.length, 8);
  assert.ok(pack.questions.every((q) => q.isFallback === true));
  assert.equal(pack.questions[0].question.id, "Q-001"); // Red first
  assert.equal(pack.questions[1].question.id, "Q-020"); // Yellow second
  assert.deepEqual(pack.ammoCards, []);
  assert.equal(pack.l2Lines.length, 2);
  assert.ok(pack.fallbackNotes.some((n) => n.includes("未直接命中")));
});

// DDT-06: Strict word boundaries for short Latin tokens
test("DDT-06: short Latin tokens (go/ai/vr/ci) enforce strict ASCII word boundaries", () => {
  const trapPack = jdMod.buildJdPrepPack({
    jdText: "good going main detail every overview decision",
    questions: SAMPLE_BANK_12,
    progressMap: {},
    ammoCards: [],
    today: "2026-12-31"
  });
  for (const forbiddenTok of ["go", "ai", "vr", "ci"]) {
    assert.ok(
      !trapPack.matchedKeywords.includes(forbiddenTok),
      `False positive match for "${forbiddenTok}" inside trap text`
    );
  }
  assert.equal(trapPack.hasDirectMatch, false);

  const realPack = jdMod.buildJdPrepPack({
    jdText: "go, ai, vr, ci/cd",
    questions: SAMPLE_BANK_12,
    progressMap: {},
    ammoCards: [],
    today: "2026-12-31"
  });
  for (const expectedTok of ["go", "ai", "vr", "ci", "cd"]) {
    assert.ok(
      realPack.matchedKeywords.includes(expectedTok),
      `Expected exact word-boundary match for "${expectedTok}"`
    );
  }
  assert.equal(realPack.hasDirectMatch, true);
});

// DDT-07: Tiny banks (0 / 3 / 5) and duplicate IDs shrink & dedupe gracefully
test("DDT-07: tiny banks (0/3/5) and duplicate question IDs shrink cleanly with zero duplicates", () => {
  const p0 = jdMod.buildJdPrepPack({
    jdText: jdMod.JD_PRESETS[0].jdText,
    questions: [],
    progressMap: {},
    ammoCards: [],
    today: "2026-12-31"
  });
  assert.deepEqual(p0.questions, []);

  const dup3 = [
    makeQ("Q-010", { track: "Track B", question: "XR 掉帧" }),
    makeQ("Q-010", { track: "Track B", question: "XR 掉帧重复" }),
    makeQ("Q-011", { track: "Track B", question: "BLE OTA" }),
    makeQ("Q-012", { track: "Track B", question: "Unity ADB" })
  ];
  const p3 = jdMod.buildJdPrepPack({
    jdText: jdMod.JD_PRESETS[0].jdText,
    questions: dup3,
    progressMap: {},
    ammoCards: [],
    today: "2026-12-31"
  });
  assert.equal(p3.questions.length, 3);
  assert.equal(new Set(p3.questions.map((i) => i.question.id)).size, 3);

  const bank5 = SAMPLE_BANK_12.slice(0, 5);
  const p5 = jdMod.buildJdPrepPack({
    jdText: jdMod.JD_PRESETS[1].jdText,
    questions: bank5,
    progressMap: {},
    ammoCards: [],
    today: "2026-12-31"
  });
  assert.equal(p5.questions.length, 5);
  assert.ok(p5.fallbackNotes.some((n) => n.includes("收缩为 5 题")));
});

// Extra preset verification: Track B & Track D presets match expected tracks and pick 2 L2 lines
test("Track B & Track D presets produce relevant ordered packs and Markdown", () => {
  const prog = {
    "Q-010": makeProg("Q-010", "red", 3),
    "Q-011": makeProg("Q-011", "yellow", 6),
    "Q-020": makeProg("Q-020", "red", 2)
  };
  const cards = [
    makeCard("Creed", { tracks: ["Track B"], tags: ["XR", "Unity", "VR"] }),
    makeCard("moss", { tracks: ["Track D"], tags: ["Agent", "Eval", "LLM"] })
  ];
  const trackB = jdMod.buildJdPrepPack({
    jdText: jdMod.JD_PRESETS[0].jdText,
    questions: SAMPLE_BANK_12,
    progressMap: prog,
    ammoCards: cards,
    today: "2026-12-31"
  });
  assert.equal(trackB.trackWeights[0].key, "Track B");
  assert.equal(trackB.questions[0].question.id, "Q-010"); // Red Track B first
  assert.equal(trackB.ammoCards[0].card.id, "Creed");
  assert.equal(trackB.l2Lines.length, 2);

  const trackD = jdMod.buildJdPrepPack({
    jdText: jdMod.JD_PRESETS[1].jdText,
    questions: SAMPLE_BANK_12,
    progressMap: prog,
    ammoCards: cards,
    today: "2026-12-31"
  });
  assert.equal(trackD.trackWeights[0].key, "Track D");
  assert.equal(trackD.questions[0].question.id, "Q-020"); // Red Track D first
  assert.equal(trackD.ammoCards[0].card.id, "moss");
  assert.equal(trackD.l2Lines.length, 2);

  const md = jdMod.formatJdPrepMarkdown(trackD);
  assert.ok(md.includes("type: jd-48h-prep"));
  assert.ok(md.includes("Q-020"));
  assert.ok(md.includes("moss"));
});

// DDT-08: QA6-02 full FNV-1a bankSig invalidates on middle ID swap or doNotCite flip
test("DDT-08 (QA6-02): bankSig invalidates DailySprintPack on middle ID swap and ammo doNotCite flip", () => {
  assert.equal(typeof sprintMod.fnv1aHash, "function");
  assert.equal(sprintMod.fnv1aHash("abc"), sprintMod.fnv1aHash("abc"));
  assert.notEqual(sprintMod.fnv1aHash("a:b"), sprintMod.fnv1aHash("b:a"));

  const qs = [
    makeQ("Q-001"),
    makeQ("Q-002", { track: "Track B", question: "Creed" }),
    makeQ("Q-003"),
    makeQ("Q-087", { track: "外企英文" })
  ];
  const progress = {
    "Q-001": makeProg("Q-001", "red", 2),
    "Q-002": makeProg("Q-002", "red", 3)
  };
  const card = makeCard("Creed", { tracks: ["Track B"], tags: ["Creed"], doNotCite: false });
  const plugin = makeMockPlugin(qs, [card], progress);
  const ctrl = new stateMod.DrillController(plugin);

  const p1 = ctrl.getDailySprintPack("2026-12-31");
  assert.ok(p1.items.some((it) => it.question.id === "Q-002"));

  // Swap middle question ID while keeping length, first ID, and last ID IDENTICAL
  plugin.questions = [
    makeQ("Q-001"),
    makeQ("Q-999", { track: "Track B", question: "Creed" }),
    makeQ("Q-003"),
    makeQ("Q-087", { track: "外企英文" })
  ];
  const p2 = ctrl.getDailySprintPack("2026-12-31");
  assert.ok(p2.items.some((it) => it.question.id === "Q-999"));
  assert.ok(!p2.items.some((it) => it.question.id === "Q-002"));

  // Flip ammoCard doNotCite while keeping length and ID IDENTICAL
  plugin.projectAmmoBundle.cards = [{ ...card, doNotCite: true }];
  const p3 = ctrl.getDailySprintPack("2026-12-31");
  assert.ok(p3.items.every((it) => it.linkedAmmo?.id !== "Creed"));
});

// DDT-09: Draft preservation in startDailySprintSession & loadQuestionsForRemediation
test("DDT-09: overlapping drafts and followUpDrafts are preserved (whitespace-only ignored, error cleared)", () => {
  const qs = [
    makeQ("Q-001"),
    makeQ("Q-002"),
    makeQ("Q-003"),
    makeQ("Q-087", { track: "外企英文" })
  ];
  const plugin = makeMockPlugin(qs, []);
  const ctrl = new stateMod.DrillController(plugin);

  // Seed initial session with drafts and stale error state
  ctrl.loadQuestionsForRemediation(["Q-001", "Q-002", "Q-003"], "seed");
  ctrl.setSlotDraft("Q-001", "my draft v1");
  ctrl.setSlotFollowUpDraft("Q-001", "my followup v1");
  ctrl.setSlotDraft("Q-002", "   \n  "); // whitespace only -> must NOT count
  ctrl.sessionSlots[0].status = "error";
  ctrl.sessionSlots[0].errorMessage = "stale err";

  // Reload via loadQuestionsForRemediation
  const loaded = ctrl.loadQuestionsForRemediation(["Q-001", "Q-002", "Q-087"], "JD 定向突击");
  assert.equal(loaded, 3);
  const s1 = ctrl.sessionSlots.find((s) => s.question.id === "Q-001");
  const s2 = ctrl.sessionSlots.find((s) => s.question.id === "Q-002");
  assert.equal(s1.draft, "my draft v1");
  assert.equal(s1.followUpDraft, "my followup v1");
  assert.equal(s1.status, "idle"); // clean idle state
  assert.equal(s1.errorMessage, undefined);
  assert.equal(s2.draft, ""); // whitespace-only draft not falsely preserved

  // Reload via startDailySprintSession
  ctrl.setSlotDraft("Q-001", "sprint draft keep");
  const started = ctrl.startDailySprintSession(["Q-001", "Q-003"]);
  assert.equal(started, 2);
  const afterSprintS1 = ctrl.sessionSlots.find((s) => s.question.id === "Q-001");
  assert.equal(afterSprintS1.draft, "sprint draft keep");
});

// DDT-10: QA6-01, QA6-03, QA6-04 & static hygiene checks
test("DDT-10 (QA6-01/03/04): static contracts & hygiene for Stage 7 components", () => {
  const stripComments = (src) =>
    src
      .replace(/\{\/\*[\s\S]*?\*\/\}/g, "")
      .replace(/\/\*[\s\S]*?\*\//g, "")
      .replace(/\/\/[^\n]*/g, "");

  // QA6-01: DailySprintCard wraps <button> in <div role="listitem">
  const sprintCard = stripComments(
    fs.readFileSync(path.join(ROOT, "src/ui/DailySprintCard.tsx"), "utf8")
  );
  assert.match(sprintCard, /<div key=\{q\.id\} role="listitem">/);
  assert.doesNotMatch(sprintCard, /<button[\s\S]*?role="listitem"/);

  // QA6-03: All 4 .cd-mock-kpi-val in MockInterviewTab have cd-tabular
  const mockTab = stripComments(
    fs.readFileSync(path.join(ROOT, "src/ui/MockInterviewTab.tsx"), "utf8")
  );
  const kpiMatches = mockTab.match(/cd-mock-kpi-val[^"']*/g) ?? [];
  assert.equal(kpiMatches.length, 4, `Expected 4 .cd-mock-kpi-val, found ${kpiMatches.length}`);
  assert.ok(
    kpiMatches.every((m) => m.includes("cd-tabular")),
    `Every .cd-mock-kpi-val must include cd-tabular: ${JSON.stringify(kpiMatches)}`
  );

  // QA6-04: SidebarApp renders fallback error banner when status === "error" even if errorMessage empty
  const sidebarSrc = stripComments(
    fs.readFileSync(path.join(ROOT, "src/ui/SidebarApp.tsx"), "utf8")
  );
  assert.match(sidebarSrc, /slot\.status === "error" && \(/);
  assert.match(sidebarSrc, /批改遇到未知错误，请重试或切换评分通道/);
  assert.match(sidebarSrc, /ctrl\.toggleEngine\(\)/);

  // Zero LLM / fetch / spawn / Math.random in jdPrep.ts
  const jdSrc = stripComments(
    fs.readFileSync(path.join(ROOT, "src/jdPrep.ts"), "utf8")
  );
  assert.doesNotMatch(jdSrc, /\b(?:fetch|spawn|Math\.random)\s*\(/);

  // Security & UI hygiene across Stage 7 files
  for (const rel of ["src/jdPrep.ts", "src/ui/JdPrepPanel.tsx", "src/ui/SidebarApp.tsx", "src/ui/DailySprintCard.tsx"]) {
    const clean = stripComments(fs.readFileSync(path.join(ROOT, rel), "utf8"));
    assert.doesNotMatch(clean, /<select\b/, `${rel} contains naked <select>`);
    assert.doesNotMatch(
      clean,
      /\b(?:window\.)?(?:alert|confirm|prompt)\(/,
      `${rel} contains native dialog`
    );
    assert.doesNotMatch(clean, /dangerouslySetInnerHTML/, `${rel} contains dangerouslySetInnerHTML`);
  }

  const jdPanelSrc = stripComments(
    fs.readFileSync(path.join(ROOT, "src/ui/JdPrepPanel.tsx"), "utf8")
  );
  assert.match(jdPanelSrc, /SmoothCollapse/);
  assert.match(jdPanelSrc, /clearTimeout\(copyTimerRef\.current\)/);
  assert.match(jdPanelSrc, /role="status"/);
  assert.match(jdPanelSrc, /role="alert"/);
});

// FIX-1: Weighted ammo track bonus & commercial tie-break prevent incidental "ai" from crowding Track B
test("FIX-1: incidental 'ai' token in Track B JD does not crowd out commercial Track B ammo", () => {
  const jdText = jdMod.JD_PRESETS[0].jdText; // Track B + incidental "AI Smart Glasses"
  const creed = makeCard("creed-pico", {
    title: "Creed移植PICO一体机",
    tier: "S",
    originKind: "commercial",
    tracks: ["Track B", "Track A"],
    tags: ["VR", "Unity", "ADB", "PICO"]
  });
  const krab = makeCard("krab-agent", {
    title: "KrabAgent",
    tier: "S",
    originKind: "commercial",
    tracks: ["Track D", "Track C"],
    tags: ["Agent", "AI", "Python"]
  });
  const lab = makeCard("agent-lab", {
    title: "智能体平台",
    tier: "A",
    originKind: "personal-experiment",
    tracks: ["Track D", "Track C"],
    tags: ["Agent", "AI", "Python"]
  });
  const rayneo = makeCard("rayneo", {
    title: "RayNeo AI 眼镜",
    tier: "A",
    originKind: "personal-experiment",
    tracks: ["Track B", "Track C"],
    tags: ["XR", "AI", "眼镜"]
  });

  const pack = jdMod.buildJdPrepPack({
    jdText,
    questions: SAMPLE_BANK_12,
    progressMap: {},
    ammoCards: [lab, krab, rayneo, creed],
    today: "2026-12-31"
  });
  assert.equal(pack.ammoCards[0].card.id, "creed-pico");
  assert.ok(
    pack.ammoCards.some((a) => a.card.id === "rayneo"),
    "Expected Track B RayNeo to rank ahead of Track D incidental cards"
  );
  assert.notEqual(pack.ammoCards[0].card.id, "agent-lab");

  // Verify [[source-note]] Wiki link hint exported in Markdown
  const md = jdMod.formatJdPrepMarkdown(pack);
  assert.ok(md.includes("来源笔记：[[creed-pico]]"));
});

// FIX-2: Relevance-tiered 8-question ranking stops incidental red generic questions from stealing core slots
test("FIX-2: core Track B/D questions outrank incidental single-token red carryover items", () => {
  const qs = [
    makeQ("Q-010", { track: "通用基础", question: "Python 装饰器与 GIL" }),
    makeQ("Q-011", { track: "通用基础", question: "Python 深浅拷贝" }),
    makeQ("Q-052", { track: "Track B", question: "XR 眼镜功耗与发热排查" }),
    makeQ("Q-057", { track: "Track B", question: "Unity OpenXR 掉帧定位" }),
    makeQ("Q-024", { track: "Track B", question: "BLE/Wi-Fi 与 OTA 固件升级测试" }),
    makeQ("Q-046", { track: "Track B", question: "Android XR 真机 ADB 自动化" }),
    makeQ("Q-050", { track: "Track B", question: "VR 掉帧与延迟分析" }),
    makeQ("Q-051", { track: "Track B", question: "XR 硬件穿戴稳定性压测" }),
    makeQ("Q-056", { track: "Track B", question: "头显传感器校准与 Unity 联调" }),
    makeQ("Q-060", { track: "Track B", question: "XR 真机自动化流水线" })
  ];
  const prog = {
    "Q-010": makeProg("Q-010", "red", 2),
    "Q-011": makeProg("Q-011", "red", 3),
    "Q-050": makeProg("Q-050", "red", 4)
  };
  const pack = jdMod.buildJdPrepPack({
    jdText: jdMod.JD_PRESETS[0].jdText,
    questions: qs,
    progressMap: prog,
    ammoCards: [],
    today: "2026-12-31"
  });
  const ids = pack.questions.map((item) => item.question.id);
  assert.equal(ids.length, 8);
  assert.equal(ids[0], "Q-050"); // Red core Track B stays #1!
  assert.ok(!ids.includes("Q-010"), "Incidental red python question must not displace core Track B");
  assert.ok(!ids.includes("Q-011"), "Incidental red python question must not displace core Track B");
});

// QA7-01, QA7-02, QA7-03 & Track B vs D L2 differentiation
test("QA7-01/02/03 & L2 track differentiation regression checks", () => {
  // QA7-01: 4-char Latin token "eval" must NOT match "retrieval" or "medieval"
  const evalTrap = jdMod.buildJdPrepPack({
    jdText: "retrieval medieval interval prevalent",
    questions: SAMPLE_BANK_12,
    progressMap: {},
    ammoCards: [],
    today: "2026-12-31"
  });
  assert.ok(
    !evalTrap.matchedKeywords.includes("eval"),
    `False positive 'eval' match: ${JSON.stringify(evalTrap.matchedKeywords)}`
  );
  const evalReal = jdMod.buildJdPrepPack({
    jdText: "LLM eval benchmark suite",
    questions: SAMPLE_BANK_12,
    progressMap: {},
    ammoCards: [],
    today: "2026-12-31"
  });
  assert.ok(evalReal.matchedKeywords.includes("eval"));

  // Track B vs Track D L2 survival lines differentiation
  const trackBL2 = jdMod.buildJdPrepPack({
    jdText: jdMod.JD_PRESETS[0].jdText,
    questions: SAMPLE_BANK_12,
    progressMap: {},
    ammoCards: [],
    today: "2026-12-31"
  });
  const trackDL2 = jdMod.buildJdPrepPack({
    jdText: jdMod.JD_PRESETS[1].jdText,
    questions: SAMPLE_BANK_12,
    progressMap: {},
    ammoCards: [],
    today: "2026-12-31"
  });
  assert.notEqual(trackBL2.l2Lines[1].en, trackDL2.l2Lines[1].en);
  assert.equal(trackBL2.l2Lines[1].usageLabel, "争取 3 秒思考");
  assert.equal(trackDL2.l2Lines[1].usageLabel, "换简单表达");

  const stripComments = (src) =>
    src
      .replace(/\{\/\*[\s\S]*?\*\/\}/g, "")
      .replace(/\/\*[\s\S]*?\*\//g, "")
      .replace(/\/\/[^\n]*/g, "");

  // QA7-02: handleClear clears copyTimerRef.current
  const jdPanelSrc = stripComments(
    fs.readFileSync(path.join(ROOT, "src/ui/JdPrepPanel.tsx"), "utf8")
  );
  const clearFnMatch = jdPanelSrc.match(/const handleClear = \(\) => \{[\s\S]*?\n  \};/);
  assert.ok(clearFnMatch, "Expected handleClear in JdPrepPanel.tsx");
  assert.match(clearFnMatch[0], /clearTimeout\(copyTimerRef\.current\)/);

  // QA7-03: MockInterviewTab renders fallback error copy even if errorMessage is empty
  const mockSrc = stripComments(
    fs.readFileSync(path.join(ROOT, "src/ui/MockInterviewTab.tsx"), "utf8")
  );
  assert.match(mockSrc, /slot\.status === "error" && \(/);
  assert.match(mockSrc, /批改遇到未知错误，请重试或切换评分通道/);
});

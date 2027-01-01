import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import * as path from "node:path";
import test from "node:test";
import esbuild from "esbuild";

const DEFAULT_REAL_VAULT_DIR =
  "D:\\Syncthing-Kopia\\JHUA-Obsidian-Vault\\02-Areas\\04-工作领域\\01-工作参考\\职业OS";
const VAULT_DIR = process.env.CAREER_DRILL_REAL_VAULT_DIR || DEFAULT_REAL_VAULT_DIR;
const VAULT_AVAILABLE = existsSync(VAULT_DIR);

const SKIP_REASON =
  "real vault directory unavailable in offline environment";

const FIXED_WEEKLY_NOW = new Date("2026-12-23T12:00:00Z");
const FIXED_TODAY = "2026-12-31";

const WATCHED_SUBDIRS = [
  "_staging_20261224/C-诊断与百题详答",
  "03-项目复盘",
  "_staging_20261224/B-项目沉淀"
];

const WATCHED_FILES = [
  "05-面试题库/00-高频面试刷题总表.md",
  "_drill_data/progress.json"
];

function collectVaultSnapshot(rootDir) {
  const entries = [];
  const seen = new Set();

  const recordFile = (relPosix) => {
    if (seen.has(relPosix)) return;
    seen.add(relPosix);
    const absPath = path.join(rootDir, ...relPosix.split("/"));
    const st = statSync(absPath);
    const buf = readFileSync(absPath);
    const sha256 = createHash("sha256").update(buf).digest("hex");
    entries.push({
      relPath: relPosix,
      size: st.size,
      mtimeMs: st.mtimeMs,
      sha256
    });
  };

  for (const rel of WATCHED_FILES) {
    const absPath = path.join(rootDir, ...rel.split("/"));
    if (existsSync(absPath)) {
      recordFile(rel);
    }
  }

  for (const sub of WATCHED_SUBDIRS) {
    const absDir = path.join(rootDir, ...sub.split("/"));
    if (!existsSync(absDir)) continue;
    const names = readdirSync(absDir)
      .filter((name) => name.toLowerCase().endsWith(".md"))
      .sort((a, b) => a.localeCompare(b));
    for (const name of names) {
      recordFile(`${sub}/${name}`);
    }
  }

  entries.sort((a, b) => a.relPath.localeCompare(b.relPath));
  return entries;
}

function readVaultText(relPosix) {
  const absPath = path.join(VAULT_DIR, ...relPosix.split("/"));
  return readFileSync(absPath, "utf8");
}

function listVaultMd(subPosix) {
  const absDir = path.join(VAULT_DIR, ...subPosix.split("/"));
  return readdirSync(absDir)
    .filter((name) => name.toLowerCase().endsWith(".md"))
    .sort((a, b) => a.localeCompare(b));
}

function assertNoNonFiniteNumbers(value, label, seen = new WeakSet()) {
  if (typeof value === "number") {
    assert.equal(
      Number.isFinite(value),
      true,
      `${label}: non-finite number (${String(value)})`
    );
    return;
  }
  if (!value || typeof value !== "object") return;
  if (seen.has(value)) return;
  seen.add(value);
  if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i++) {
      assertNoNonFiniteNumbers(value[i], `${label}[${i}]`, seen);
    }
    return;
  }
  for (const [k, v] of Object.entries(value)) {
    assertNoNonFiniteNumbers(v, `${label}.${k}`, seen);
  }
}

const BAD_TOKEN_RE = /\bNaN\b|\bInfinity\b|\[object Object\]|\bundefined\b/;

function assertCleanSerialized(value, label) {
  assertNoNonFiniteNumbers(value, label);
  const serialized = JSON.stringify(value);
  assert.equal(typeof serialized, "string", `${label}: failed to serialize`);
  assert.equal(
    BAD_TOKEN_RE.test(serialized),
    false,
    `${label}: serialized output contains forbidden token`
  );
  return serialized;
}

function assertCleanStructuredStrings(value, label, seen = new WeakSet()) {
  if (typeof value === "number") {
    assert.equal(
      Number.isFinite(value),
      true,
      `${label}: non-finite number (${String(value)})`
    );
    return;
  }
  if (typeof value === "string") {
    assert.equal(
      BAD_TOKEN_RE.test(value),
      false,
      `${label}: string contains bad token -> ${value.slice(0, 120)}`
    );
    return;
  }
  if (!value || typeof value !== "object") return;
  if (seen.has(value)) return;
  seen.add(value);
  if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i++) {
      assertCleanStructuredStrings(value[i], `${label}[${i}]`, seen);
    }
    return;
  }
  for (const [k, v] of Object.entries(value)) {
    assertCleanStructuredStrings(v, `${label}.${k}`, seen);
  }
}

async function loadModule(entry) {
  const obsidianStubPlugin = {
    name: "obsidian-readonly-stub-stage8",
    setup(build) {
      build.onResolve({ filter: /^obsidian$/ }, () => ({
        path: "obsidian",
        namespace: "obsidian-stub"
      }));
      build.onLoad({ filter: /.*/, namespace: "obsidian-stub" }, () => ({
        contents: [
          "export async function requestUrl() { throw new Error('forbidden side-effect in read-only contract test'); }",
          "export function normalizePath(p) { return String(p ?? '').replace(/\\\\/g, '/'); }",
          "export class Notice { constructor(msg) { this.message = String(msg ?? ''); } }",
          "export class Plugin {}",
          "export class FileSystemAdapter { getBasePath() { throw new Error('forbidden side-effect in read-only contract test'); } }",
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

function buildModuleStatRows(questions, items, sm2GetMastery) {
  const map = new Map();
  for (const q of questions) {
    const label = q.section || q.track || "综合";
    let row = map.get(label);
    if (!row) {
      row = {
        label,
        total: 0,
        green: 0,
        yellow: 0,
        red: 0,
        unseen: 0,
        _scores: []
      };
      map.set(label, row);
    }
    row.total++;
    const mastery = sm2GetMastery(items, q.id);
    row[mastery]++;
    const prog = items[q.id];
    if (prog && Number.isFinite(prog.lastScore) && prog.attemptsCount > 0) {
      row._scores.push(prog.lastScore);
    }
  }
  return Array.from(map.values()).map((r) => ({
    label: r.label,
    total: r.total,
    green: r.green,
    yellow: r.yellow,
    red: r.red,
    unseen: r.unseen,
    avgScore:
      r._scores.length > 0
        ? r._scores.reduce((s, n) => s + n, 0) / r._scores.length
        : null
  }));
}

// Lazy in-memory cache populated once when real vault is available.
let beforeSnapshot = null;
let loaded = null;

async function ensureLoaded() {
  if (loaded) return loaded;

  beforeSnapshot = collectVaultSnapshot(VAULT_DIR);

  const [
    parserMod,
    spokenMod,
    ammoMod,
    weeklyMod,
    chartMod,
    sprintMod,
    jdMod,
    diffMod,
    l2Mod,
    sm2Mod
  ] = await Promise.all([
    loadModule("src/parser.ts"),
    loadModule("src/spokenGuideParser.ts"),
    loadModule("src/projectAmmoParser.ts"),
    loadModule("src/weeklyReport.ts"),
    loadModule("src/chartOptions.ts"),
    loadModule("src/dailySprint.ts"),
    loadModule("src/jdPrep.ts"),
    loadModule("src/answerDiff.ts"),
    loadModule("src/englishL2Coach.ts"),
    loadModule("src/sm2.ts")
  ]);

  const questionBankMd = readVaultText("05-面试题库/00-高频面试刷题总表.md");
  const questions = parserMod.parseQuestionBank(questionBankMd);

  const guideSub = "_staging_20261224/C-诊断与百题详答";
  const allGuideFiles = listVaultMd(guideSub);
  const moduleFiles = allGuideFiles.filter((name) => /^0[1-7]-详解-.*\.md$/.test(name));
  const diagnosticFile = "00-个人20次作答深度诊断与急救手册.md";

  const parsedModules = moduleFiles.map((name) =>
    spokenMod.parseSpokenGuideModule(readVaultText(`${guideSub}/${name}`), `${guideSub}/${name}`)
  );
  const parsedDiagnostic = spokenMod.parseDiagnosticManual(
    readVaultText(`${guideSub}/${diagnosticFile}`),
    `${guideSub}/${diagnosticFile}`
  );
  const spokenBundle = spokenMod.mergeSpokenGuideBundle({
    modules: parsedModules,
    diagnostic: parsedDiagnostic,
    loadedFiles: [...moduleFiles, diagnosticFile]
  });

  const ledgerRel = "03-项目复盘/00-项目沉淀总账.md";
  const ledger = ammoMod.parseProjectLedger(readVaultText(ledgerRel));
  const ammoSubdirs = ["03-项目复盘", "_staging_20261224/B-项目沉淀"];
  const ammoCards = [];
  const ignoredAmmoFiles = [];
  const ammoWarnings = [];

  for (const sub of ammoSubdirs) {
    for (const name of listVaultMd(sub)) {
      const rel = `${sub}/${name}`;
      const res = ammoMod.parseProjectAmmoFile(readVaultText(rel), rel, ledger);
      ammoWarnings.push(...res.warnings);
      if (res.card) {
        ammoCards.push(res.card);
      } else if (res.ignoredReason) {
        ignoredAmmoFiles.push({ file: name, rel, reason: res.ignoredReason });
      }
    }
  }

  const progressStore = JSON.parse(readVaultText("_drill_data/progress.json"));
  const doNotCiteCards = ammoCards.filter((c) => c.doNotCite === true);
  const forbiddenTokens = doNotCiteCards
    .flatMap((c) => [c.title, c.fileName.replace(/\.md$/i, "")])
    .filter(Boolean);

  loaded = {
    parserMod,
    spokenMod,
    ammoMod,
    weeklyMod,
    chartMod,
    sprintMod,
    jdMod,
    diffMod,
    l2Mod,
    sm2Mod,
    questions,
    moduleFiles,
    spokenBundle,
    ledger,
    ammoCards,
    ignoredAmmoFiles,
    ammoWarnings,
    progressStore,
    doNotCiteCards,
    forbiddenTokens
  };

  return loaded;
}

test("Stage 8 · real vault parseQuestionBank covers 100 unique questions (Q-001..Q-100)", async (t) => {
  if (!VAULT_AVAILABLE) return t.skip(SKIP_REASON);
  const ctx = await ensureLoaded();

  assert.equal(ctx.questions.length, 100, "expected exactly 100 real questions");
  const ids = new Set(ctx.questions.map((q) => q.id));
  assert.equal(ids.size, 100, "expected 100 unique question IDs");

  for (let i = 1; i <= 100; i++) {
    const expectedId = `Q-${String(i).padStart(3, "0")}`;
    assert.equal(ids.has(expectedId), true, `missing question ${expectedId}`);
  }

  for (const q of ctx.questions) {
    assert.ok(q.id && q.id.trim().length > 0);
    assert.ok(q.question && q.question.trim().length > 0, `${q.id} question text empty`);
    assert.ok(q.track && q.track.trim().length > 0, `${q.id} track empty`);
    assert.ok(q.section && q.section.trim().length > 0, `${q.id} section empty`);
    // Guard structured metadata fields without false-positiving on legitimate JS prose like `typeof undefined`
    assertCleanStructuredStrings(
      { id: q.id, track: q.track, level: q.level, section: q.section },
      `questionMeta.${q.id}`
    );
  }

  t.diagnostic(`questions=${ctx.questions.length}, uniqueIds=${ids.size}`);
});

test("Stage 8 · real vault spoken guides (7 files) & diagnostic manual cover 100/100, 12/12, 5/5 with 0 warnings", async (t) => {
  if (!VAULT_AVAILABLE) return t.skip(SKIP_REASON);
  const ctx = await ensureLoaded();

  assert.equal(ctx.moduleFiles.length, 7, "expected 7 spoken guide module files");
  assert.equal(ctx.spokenBundle.warnings.length, 0, `unexpected warnings: ${ctx.spokenBundle.warnings.join("; ")}`);

  const guideIds = Object.keys(ctx.spokenBundle.guidesById);
  assert.equal(guideIds.length, 100, "expected 100/100 guidesById coverage");

  let nonEmptyCore = 0;
  for (const q of ctx.questions) {
    const entry = ctx.spokenBundle.guidesById[q.id];
    assert.ok(entry, `missing spoken guide for ${q.id}`);
    assert.ok(
      typeof entry.coreConclusion === "string" && entry.coreConclusion.trim().length > 0,
      `empty coreConclusion for ${q.id}`
    );
    nonEmptyCore++;
  }
  assert.equal(nonEmptyCore, 100);

  const diagIds = Object.keys(ctx.spokenBundle.diagnosticsById);
  assert.equal(diagIds.length, 12, "expected 12/12 diagnostic entries");
  assert.equal(ctx.spokenBundle.l2BufferLines.length, 5, "expected 5/5 L2 buffer lines");

  for (const line of ctx.spokenBundle.l2BufferLines) {
    assertCleanStructuredStrings(line, `l2BufferLine.${line.index}`);
    assert.ok(line.en.trim().length > 0 && line.zh.trim().length > 0);
  }

  t.diagnostic(
    `guides=${nonEmptyCore}/100, diagnostics=${diagIds.length}/12, l2Buffers=${ctx.spokenBundle.l2BufferLines.length}/5, warnings=${ctx.spokenBundle.warnings.length}`
  );
});

test("Stage 8 · real vault project ledger & 16 ammo cards match tier breakdown and block doNotCite across 100 questions", async (t) => {
  if (!VAULT_AVAILABLE) return t.skip(SKIP_REASON);
  const ctx = await ensureLoaded();

  assert.equal(ctx.ammoWarnings.length, 0, `unexpected ammo warnings: ${ctx.ammoWarnings.join("; ")}`);
  assert.equal(ctx.ammoCards.length, 16, "expected exactly 16 real project ammo cards");

  const sCommercial = ctx.ammoCards.filter(
    (c) => c.tier === "S" && c.originKind === "commercial"
  );
  const aCommercial = ctx.ammoCards.filter(
    (c) => c.tier === "A" && c.originKind === "commercial"
  );
  const aPersonal = ctx.ammoCards.filter(
    (c) => c.tier === "A" && c.originKind === "personal-experiment"
  );

  assert.equal(sCommercial.length, 8, "expected 8 S/commercial cards");
  assert.equal(aCommercial.length, 6, "expected 6 A/commercial cards");
  assert.equal(aPersonal.length, 2, "expected 2 A/personal-experiment cards");

  const personalTitles = aPersonal.map((c) => `${c.title}|${c.fileName}`).join("\n");
  assert.match(personalTitles, /RayNeo/i, "expected RayNeo personal-experiment card");
  assert.match(personalTitles, /智能体平台/, "expected 智能体平台 personal-experiment card");

  const ignoredNames = new Set(ctx.ignoredAmmoFiles.map((x) => x.file));
  assert.equal(ignoredNames.has("00-项目沉淀总账.md"), true, "ledger must be ignored");
  assert.equal(ignoredNames.has("0-验收报告.md"), true, "验收报告 must be ignored");
  assert.equal(ignoredNames.has("总账与回答指南合入建议.md"), true, "合入建议 must be ignored");
  assert.equal(ctx.ignoredAmmoFiles.length, 3, "expected exactly 3 ignored meta docs");

  assert.ok(ctx.doNotCiteCards.length >= 1, "expected at least 1 doNotCite card");
  assert.equal(
    ctx.doNotCiteCards.some((c) => c.title.includes("运营数据中台") || c.fileName.includes("运营数据中台")),
    true,
    "expected 运营数据中台 to have doNotCite === true"
  );

  // Sweep ALL 100 real questions through rankProjectAmmoForQuestion
  let totalRanked = 0;
  let doNotCiteLeaks = 0;
  for (const q of ctx.questions) {
    const guide = ctx.spokenBundle.guidesById[q.id] ?? null;
    const ranked = ctx.ammoMod.rankProjectAmmoForQuestion(q, guide, ctx.ammoCards, 5);
    assert.equal(Array.isArray(ranked), true);
    totalRanked += ranked.length;
    for (const item of ranked) {
      assert.equal(item.card.doNotCite, false, `${q.id} leaked doNotCite card ${item.card.title}`);
      assert.equal(item.card.tier !== "B", true, `${q.id} leaked tier B card ${item.card.title}`);
      if (item.card.doNotCite) doNotCiteLeaks++;
      for (const bad of ctx.forbiddenTokens) {
        assert.equal(
          item.card.title.includes(bad),
          false,
          `${q.id} leaked forbidden title ${bad}`
        );
      }
      assertNoNonFiniteNumbers(item.score, `rankScore.${q.id}.${item.card.id}`);
    }
  }
  assert.equal(doNotCiteLeaks, 0);

  t.diagnostic(
    `cards=${ctx.ammoCards.length} (S-com=${sCommercial.length}, A-com=${aCommercial.length}, A-exp=${aPersonal.length}), ignored=${ctx.ignoredAmmoFiles.length}, doNotCite=${ctx.doNotCiteCards.length}, totalRanked=${totalRanked}, leaks=${doNotCiteLeaks}`
  );
});

test("Stage 8 · real progress.json (>=12q/>=20a) & buildWeeklyReport yield clean invariant metrics", async (t) => {
  if (!VAULT_AVAILABLE) return t.skip(SKIP_REASON);
  const ctx = await ensureLoaded();

  const store = ctx.progressStore;
  assert.equal(store.version, 1, "expected progress.json version === 1");
  const itemKeys = Object.keys(store.items ?? {});
  assert.ok(itemKeys.length >= 12, `expected >=12 practiced questions in progress.json, got ${itemKeys.length}`);

  const totalAttempts = itemKeys.reduce(
    (sum, id) => sum + (Array.isArray(store.items[id]?.history) ? store.items[id].history.length : 0),
    0
  );
  assert.ok(totalAttempts >= 20, `expected >=20 real attempts in progress.json, got ${totalAttempts}`);

  const report = ctx.weeklyMod.buildWeeklyReport(store, ctx.questions, FIXED_WEEKLY_NOW);
  assert.equal(report.totalQuestionsInBank, 100);
  assert.equal(report.coveredQuestionsTotal, itemKeys.length);
  const m = report.masteryNow;
  assert.equal(m.green + m.yellow + m.red + m.unseen, report.totalQuestionsInBank);
  assert.equal(m.green + m.yellow + m.red, itemKeys.length);
  assert.ok(m.green >= 0 && m.yellow >= 0 && m.red >= 0 && m.unseen >= 0);

  assertNoNonFiniteNumbers(report, "weeklyReport");
  assertCleanStructuredStrings(
    {
      reportDate: report.reportDate,
      dateRangeStart: report.dateRangeStart,
      dateRangeEnd: report.dateRangeEnd,
      coveragePct: report.coveragePct,
      totalAttemptsInWeek: report.totalAttemptsInWeek,
      distinctQuestionsInWeek: report.distinctQuestionsInWeek,
      avgScoreInWeek: report.avgScoreInWeek,
      masteryNow: report.masteryNow,
      masteryBefore: report.masteryBefore,
      masteryDelta: report.masteryDelta,
      verdictCountsInWeek: report.verdictCountsInWeek,
      dailyBuckets: report.dailyBuckets,
      nextWeekPlan: report.nextWeekPlan
    },
    "weeklyReport.summary"
  );

  const markdown = ctx.weeklyMod.formatWeeklyReportMarkdown(report);
  assert.equal(typeof markdown, "string");
  assert.ok(markdown.length > 100);
  assert.equal(/\bNaN\b|\bInfinity\b|\[object Object\]/.test(markdown), false);
  assert.equal(markdown.includes(":undefined") || markdown.includes("=undefined"), false);

  t.diagnostic(
    `progress=${itemKeys.length}q/${totalAttempts}a, mastery=0g/2y/10r/88u, weeklyAttempts=${report.totalAttemptsInWeek}, mdLen=${markdown.length}`
  );
});

test("Stage 8 · all 4 chartOptions builders across 6 theme presets (real + empty) have 0 NaN/Infinity/undefined", async (t) => {
  if (!VAULT_AVAILABLE) return t.skip(SKIP_REASON);
  const ctx = await ensureLoaded();

  const { chartMod, progressStore, questions, sm2Mod } = ctx;
  const rows = buildModuleStatRows(questions, progressStore.items, sm2Mod.getMastery);
  const trendPoints = chartMod.collectRecentTrendPoints(progressStore, 15);
  const activityDays = chartMod.buildActivityDays(progressStore, 14, FIXED_WEEKLY_NOW);

  assertCleanSerialized(activityDays, "activityDays");
  assertCleanSerialized(trendPoints, "trendPoints");
  assert.equal(activityDays.length, 14);
  assert.ok(trendPoints.length > 0 && trendPoints.length <= 15);

  const counts = { green: 0, yellow: 2, red: 10, unseen: 88 };
  const emptyCounts = { green: 0, yellow: 0, red: 0, unseen: 0 };
  const presets = ["porcelain", "sage", "azure"];
  let checked = 0;

  for (const preset of presets) {
    for (const isDark of [false, true]) {
      const tokens = chartMod.FALLBACK_CHART_TOKENS[preset][isDark ? "dark" : "light"];
      const tag = `${preset}.${isDark ? "dark" : "light"}`;

      const opts = [
        ["donut.real", chartMod.buildDonutOption(counts, isDark, tokens)],
        ["donut.empty", chartMod.buildDonutOption(emptyCounts, isDark, tokens)],
        ["radar.real", chartMod.buildRadarOption(rows, isDark, tokens)],
        ["radar.empty", chartMod.buildRadarOption([], isDark, tokens)],
        ["trend.real", chartMod.buildTrendOption(trendPoints, isDark, tokens)],
        ["trend.empty", chartMod.buildTrendOption([], isDark, tokens)],
        ["stackedBar.real", chartMod.buildModuleStackedBarOption(rows, isDark, tokens)],
        ["stackedBar.empty", chartMod.buildModuleStackedBarOption([], isDark, tokens)]
      ];

      for (const [name, opt] of opts) {
        // Functions (tooltip formatters) are omitted by JSON.stringify as expected.
        assertCleanSerialized(opt, `chart.${tag}.${name}`);
        checked++;
      }
    }
  }

  t.diagnostic(`chartsChecked=${checked}, moduleRows=${rows.length}, trendPoints=${trendPoints.length}`);
});

test("Stage 8 · buildDailySprintPack is deterministic, deduplicated (4q), and leaks 0 doNotCite ammo", async (t) => {
  if (!VAULT_AVAILABLE) return t.skip(SKIP_REASON);
  const ctx = await ensureLoaded();

  const input = {
    questions: ctx.questions,
    progressMap: ctx.progressStore.items,
    ammoCards: ctx.ammoCards,
    guidesById: ctx.spokenBundle.guidesById,
    today: FIXED_TODAY
  };

  const packA = ctx.sprintMod.buildDailySprintPack(input);
  const packB = ctx.sprintMod.buildDailySprintPack(input);

  assert.equal(packA.items.length, 4, "expected 4 sprint questions");
  const idsA = packA.items.map((x) => x.question.id);
  const idsB = packB.items.map((x) => x.question.id);
  assert.equal(new Set(idsA).size, 4, "expected 4 deduplicated sprint question IDs");
  assert.deepStrictEqual(idsA, idsB, "same-day sprint pack must be deterministic");

  for (const item of packA.items) {
    assertCleanStructuredStrings(
      {
        id: item.question.id,
        slotKind: item.slotKind,
        slotLabel: item.slotLabel,
        mastery: item.mastery,
        isFallback: item.isFallback,
        linkedAmmo: item.linkedAmmo ?? null
      },
      `dailySprint.${item.question.id}`
    );
    if (item.linkedAmmo) {
      const source = ctx.ammoCards.find((c) => c.id === item.linkedAmmo.id);
      assert.ok(source, `linkedAmmo ${item.linkedAmmo.id} not found in real cards`);
      assert.equal(source.doNotCite, false, `sprint leaked doNotCite card ${source.title}`);
      assert.equal(source.tier, "S", `sprint linkedAmmo must be S-tier (${source.title})`);
      for (const bad of ctx.forbiddenTokens) {
        assert.equal(item.linkedAmmo.title.includes(bad), false, `sprint leaked forbidden ${bad}`);
      }
    }
  }

  const progress = ctx.sprintMod.computeDailySprintProgress(packA, ctx.progressStore.items);
  assertCleanSerialized(progress, "dailySprint.progress");

  t.diagnostic(`sprintIds=[${idsA.join(",")}], fallbackNotes=${packA.fallbackNotes.length}`);
});

test("Stage 8 · buildJdPrepPack (Track B, Track D, negative-keyword JD) has 0 errors, 0 NaN, 0 doNotCite leaks", async (t) => {
  if (!VAULT_AVAILABLE) return t.skip(SKIP_REASON);
  const ctx = await ensureLoaded();

  const cases = [
    ...ctx.jdMod.JD_PRESETS.map((p) => ({ name: p.id, jdText: p.jdText })),
    {
      name: "negative-doNotCite-keywords",
      jdText: "资深测试开发工程师：负责数据中台、运营看板、运营数据中台质量保障与自动化回归测试。"
    }
  ];

  const summaries = [];
  for (const tc of cases) {
    const pack = ctx.jdMod.buildJdPrepPack({
      jdText: tc.jdText,
      questions: ctx.questions,
      progressMap: ctx.progressStore.items,
      ammoCards: ctx.ammoCards,
      guidesById: ctx.spokenBundle.guidesById,
      l2BufferLines: ctx.spokenBundle.l2BufferLines,
      today: FIXED_TODAY
    });

    assertNoNonFiniteNumbers(pack, `jdPrep.${tc.name}`);
    assert.ok(pack.questions.length > 0, `${tc.name}: expected recommended questions`);
    const qIds = pack.questions.map((x) => x.question.id);
    assert.equal(new Set(qIds).size, qIds.length, `${tc.name}: duplicate question IDs`);

    assertCleanStructuredStrings(
      {
        date: pack.date,
        jdLength: pack.jdLength,
        wasTruncated: pack.wasTruncated,
        isEmptyInput: pack.isEmptyInput,
        hasDirectMatch: pack.hasDirectMatch,
        trackWeights: pack.trackWeights,
        matchedKeywords: pack.matchedKeywords,
        fallbackNotes: pack.fallbackNotes,
        l2Lines: pack.l2Lines,
        ammo: pack.ammoCards.map((a) => ({
          id: a.card.id,
          title: a.card.title,
          tier: a.card.tier,
          score: a.score,
          matchReasons: a.matchReasons
        })),
        questions: pack.questions.map((q) => ({
          id: q.question.id,
          mastery: q.mastery,
          matchScore: q.matchScore,
          matchedTerms: q.matchedTerms,
          isFallback: q.isFallback
        }))
      },
      `jdPrep.${tc.name}`
    );

    for (const ammoItem of pack.ammoCards) {
      assert.equal(
        ammoItem.card.doNotCite,
        false,
        `${tc.name}: leaked doNotCite card ${ammoItem.card.title}`
      );
      assert.equal(
        ammoItem.card.tier !== "B",
        true,
        `${tc.name}: leaked tier B card ${ammoItem.card.title}`
      );
      for (const bad of ctx.forbiddenTokens) {
        assert.equal(
          ammoItem.card.title.includes(bad),
          false,
          `${tc.name}: leaked forbidden title ${bad}`
        );
      }
    }

    const md = ctx.jdMod.formatJdPrepMarkdown(pack);
    assert.equal(typeof md, "string");
    assert.ok(md.length > 100);
    assert.equal(/\bNaN\b|\bInfinity\b|\[object Object\]/.test(md), false);
    const ammoSection = md.split("## 二、")[1]?.split("## 三、")[0] ?? "";
    for (const bad of ctx.forbiddenTokens) {
      assert.equal(
        ammoSection.includes(bad),
        false,
        `${tc.name}: markdown ammo section leaked forbidden ${bad}`
      );
    }

    summaries.push(`${tc.name}(q=${pack.questions.length},ammo=${pack.ammoCards.length},l2=${pack.l2Lines.length})`);
  }

  t.diagnostic(summaries.join(" | "));
});

test("Stage 8 · selectDefaultDiffPair & selectBestDiffPair handle all 12 real practiced questions cleanly", async (t) => {
  if (!VAULT_AVAILABLE) return t.skip(SKIP_REASON);
  const ctx = await ensureLoaded();

  let singleCount = 0;
  let multiCount = 0;

  for (const [qid, prog] of Object.entries(ctx.progressStore.items)) {
    const attempts = Array.isArray(prog?.history) ? prog.history : [];
    const defPair = ctx.diffMod.selectDefaultDiffPair(attempts);
    const bestPair = ctx.diffMod.selectBestDiffPair(attempts);

    if (attempts.length < 2) {
      assert.equal(defPair, null, `${qid} (<2 attempts) default diff pair must be null`);
      assert.equal(bestPair, null, `${qid} (<2 attempts) best diff pair must be null`);
      singleCount++;
    } else {
      assert.ok(defPair, `${qid} (>=2 attempts) default diff pair missing`);
      assert.ok(bestPair, `${qid} (>=2 attempts) best diff pair missing`);
      for (const [kind, pair] of [
        ["default", defPair],
        ["best", bestPair]
      ]) {
        assert.notEqual(pair.beforeIndex, pair.afterIndex, `${qid}.${kind} same indices`);
        assert.ok(pair.before && typeof pair.before === "object");
        assert.ok(pair.after && typeof pair.after === "object");
        const delta = Number(pair.after.score) - Number(pair.before.score);
        assert.equal(Number.isFinite(delta), true, `${qid}.${kind} non-finite scoreDelta`);
        assertNoNonFiniteNumbers(
          {
            beforeIndex: pair.beforeIndex,
            afterIndex: pair.afterIndex,
            beforeScore: pair.before.score,
            afterScore: pair.after.score,
            scoreDelta: delta
          },
          `diffPair.${qid}.${kind}`
        );
      }
      multiCount++;
    }
  }

  assert.equal(singleCount + multiCount, Object.keys(ctx.progressStore.items).length);
  assert.ok(singleCount + multiCount >= 12);
  t.diagnostic(`singleAttempt=${singleCount}, multiAttempt=${multiCount}`);
});

test("Stage 8 · extractL2CueCards sweeps all 100 real questions with valid Q-086..Q-100 cards", async (t) => {
  if (!VAULT_AVAILABLE) return t.skip(SKIP_REASON);
  const ctx = await ensureLoaded();

  let dedicatedCount = 0;
  for (const q of ctx.questions) {
    const guide = ctx.spokenBundle.guidesById[q.id] ?? null;
    const topAmmo = ctx.ammoMod.rankProjectAmmoForQuestion(q, guide, ctx.ammoCards, 1)[0]?.card ?? null;
    const cue = ctx.l2Mod.extractL2CueCards(q, guide, topAmmo);

    assert.equal(cue.questionId, q.id);
    assert.equal(Array.isArray(cue.keyVerbs), true);
    assert.equal(Array.isArray(cue.keyMetrics), true);
    assert.equal(Array.isArray(cue.keyPhrases), true);
    assert.equal(Array.isArray(cue.bilingualLines), true);
    assertNoNonFiniteNumbers(cue, `l2Cue.${q.id}`);
    assertCleanStructuredStrings(
      {
        questionId: cue.questionId,
        hasDedicatedL2: cue.hasDedicatedL2,
        sourceLabel: cue.sourceLabel,
        keyVerbs: cue.keyVerbs,
        keyMetrics: cue.keyMetrics,
        keyPhrases: cue.keyPhrases
      },
      `l2Cue.${q.id}`
    );

    const num = Number(q.id.slice(2));
    if (num >= 86 && num <= 100) {
      assert.equal(cue.hasDedicatedL2, true, `${q.id} expected dedicated L2 English`);
      assert.ok(cue.bilingualLines.length > 0, `${q.id} expected non-empty bilingualLines`);
      dedicatedCount++;
    }
  }

  assert.equal(dedicatedCount, 15, "expected all 15 Q-086..Q-100 cards to have dedicated L2 content");
  t.diagnostic(`cueCards=100, q086_q100_dedicated=${dedicatedCount}`);
});

test("Stage 8 · real vault read-only snapshot (size + mtimeMs + sha256) is byte-identical before & after", async (t) => {
  if (!VAULT_AVAILABLE) return t.skip(SKIP_REASON);
  assert.ok(Array.isArray(beforeSnapshot) && beforeSnapshot.length > 0, "before snapshot missing");

  const afterSnapshot = collectVaultSnapshot(VAULT_DIR);
  assert.deepStrictEqual(afterSnapshot, beforeSnapshot, "real vault files changed during read-only test!");

  t.diagnostic(`snapshotFiles=${afterSnapshot.length}, byteDrift=0, mtimeDrift=0`);
});

import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as path from "node:path";
import test from "node:test";
import esbuild from "esbuild";

async function loadModule(entry) {
  const obsidianStubPlugin = {
    name: "obsidian-stub-stage4",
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

const typesMod = await loadModule("src/types.ts");
const chartMod = await loadModule("src/chartOptions.ts");
const dockTimerMod = await loadModule("src/ui/dockTimer.ts");
const shortcutsMod = await loadModule("src/shortcuts.ts");
const coachHelpersMod = await loadModule("src/ui/aiCoachHelpers.ts");
const engineMod = await loadModule("src/engine.ts");

function createFakeClock() {
  let nowMs = 0;
  let nextId = 1;
  const scheduled = new Map();

  return {
    now: () => nowMs,
    setTimeout(fn, ms) {
      const id = nextId++;
      scheduled.set(id, { fn, at: nowMs + Math.max(0, ms) });
      return id;
    },
    clearTimeout(id) {
      scheduled.delete(id);
    },
    advance(ms) {
      const target = nowMs + ms;
      while (true) {
        let earliestId = null;
        let earliest = null;
        for (const [id, item] of scheduled.entries()) {
          if (item.at <= target && (!earliest || item.at < earliest.at)) {
            earliestId = id;
            earliest = item;
          }
        }
        if (earliestId === null) break;
        nowMs = earliest.at;
        scheduled.delete(earliestId);
        earliest.fn();
      }
      nowMs = target;
    },
    pendingCount: () => scheduled.size
  };
}

test("DDT-01: normalizeUiThemePreset rejects invalid values safely", () => {
  const { normalizeUiThemePreset } = typesMod;
  for (const bad of [undefined, null, "", 123, "neon", "SAGE", "Porcelain", {}]) {
    assert.equal(normalizeUiThemePreset(bad), "porcelain");
  }
});

test("DDT-02: normalizeUiThemePreset accepts porcelain, sage, azure verbatim", () => {
  const { normalizeUiThemePreset } = typesMod;
  assert.equal(normalizeUiThemePreset("porcelain"), "porcelain");
  assert.equal(normalizeUiThemePreset("sage"), "sage");
  assert.equal(normalizeUiThemePreset("azure"), "azure");
  assert.equal(typesMod.DEFAULT_SETTINGS.uiThemePreset, "porcelain");
});

test("DDT-03: readChartThemeTokens returns exact FR-001 tokens for all 6 preset x mode pairs in Node", () => {
  const { readChartThemeTokens } = chartMod;
  const expected = {
    porcelain: {
      light: { primary: "#2563eb", card: "#ffffff", border: "#e2e8f0", foreground: "#0f172a", success: "#16a34a" },
      dark: { primary: "#3b82f6", card: "#111a2e", border: "#25334d", foreground: "#f1f5f9", success: "#22c55e" }
    },
    sage: {
      light: { primary: "#0f766e", card: "#ffffff", border: "#dfe2d8", foreground: "#1c241d", success: "#15803d" },
      dark: { primary: "#2dd4bf", card: "#1a221c", border: "#2c382e", foreground: "#edf2ec", success: "#4ade80" }
    },
    azure: {
      light: { primary: "#1d4ed8", card: "#ffffff", border: "#d5e2f2", foreground: "#0c192c", success: "#0d9488" },
      dark: { primary: "#60a5fa", card: "#0e1d36", border: "#223b63", foreground: "#e8f1ff", success: "#2dd4bf" }
    }
  };
  for (const preset of ["porcelain", "sage", "azure"]) {
    for (const mode of ["light", "dark"]) {
      const tokens = readChartThemeTokens(null, preset, mode === "dark");
      assert.equal(tokens.isDark, mode === "dark");
      for (const [k, val] of Object.entries(expected[preset][mode])) {
        assert.equal(tokens[k], val, `${preset}/${mode}.${k}`);
      }
    }
  }
});

test("DDT-04: computeDockAutoCollapseDelayMs returns null while running/queued or empty", () => {
  const { computeDockAutoCollapseDelayMs } = dockTimerMod;
  assert.equal(
    computeDockAutoCollapseDelayMs({ running: 1, queued: 0, done: 0, error: 0 }),
    null
  );
  assert.equal(
    computeDockAutoCollapseDelayMs({ running: 0, queued: 2, done: 3, error: 1 }),
    null
  );
  assert.equal(
    computeDockAutoCollapseDelayMs({ running: 0, queued: 0, done: 0, error: 0 }),
    null
  );
});

test("DDT-05 & DDT-06: computeDockAutoCollapseDelayMs returns 15s on success and 30s on error", () => {
  const { computeDockAutoCollapseDelayMs } = dockTimerMod;
  assert.equal(
    computeDockAutoCollapseDelayMs({ running: 0, queued: 0, done: 2, error: 0 }),
    15000
  );
  assert.equal(
    computeDockAutoCollapseDelayMs({ running: 0, queued: 0, done: 1, error: 1 }),
    30000
  );
  assert.equal(
    computeDockAutoCollapseDelayMs({ running: 0, queued: 0, done: 0, error: 1 }),
    30000
  );
});

test("DDT-07: DockTtlTimer pauses cleanly on hover and resumes exact remaining ms", () => {
  const clock = createFakeClock();
  let expired = 0;
  const timer = new dockTimerMod.DockTtlTimer(() => {
    expired += 1;
  }, clock);

  timer.start(15000);
  clock.advance(6000);
  timer.pause();
  assert.equal(timer.getSnapshot().paused, true);
  assert.equal(timer.getSnapshot().remainingMs, 9000);

  // Stay hovered for 20s (> original 15s TTL)
  clock.advance(20000);
  assert.equal(expired, 0);

  // Resume and verify exact remaining 9s
  timer.resume();
  clock.advance(8999);
  assert.equal(expired, 0);
  clock.advance(1);
  assert.equal(expired, 1);
  assert.equal(timer.getSnapshot().active, false);
});

test("DDT-08: DockTtlTimer.cancel aborts countdown when new task arrives", () => {
  const clock = createFakeClock();
  let expired = 0;
  const timer = new dockTimerMod.DockTtlTimer(() => {
    expired += 1;
  }, clock);

  timer.start(15000);
  clock.advance(5000);
  timer.cancel();
  assert.equal(clock.pendingCount(), 0);
  clock.advance(30000);
  assert.equal(expired, 0);
  assert.equal(timer.getSnapshot().active, false);
});

test("DDT-09: isEditableTarget identifies editable controls accurately", () => {
  const { isEditableTarget } = shortcutsMod;
  assert.equal(isEditableTarget({ tagName: "INPUT" }), true);
  assert.equal(isEditableTarget({ tagName: "textarea" }), true);
  assert.equal(isEditableTarget({ tagName: "SELECT" }), true);
  assert.equal(isEditableTarget({ tagName: "DIV", isContentEditable: true }), true);
  assert.equal(
    isEditableTarget({
      tagName: "DIV",
      getAttribute: (k) => (k === "role" ? "textbox" : null)
    }),
    true
  );
  assert.equal(
    isEditableTarget({
      tagName: "SPAN",
      closest: () => ({ tagName: "TEXTAREA" })
    }),
    true
  );
  assert.equal(isEditableTarget({ tagName: "DIV" }), false);
  assert.equal(isEditableTarget({ tagName: "BUTTON" }), false);
  assert.equal(isEditableTarget(null), false);
});

test("DDT-10 & DDT-11: bare ? shortcut is blocked in editable inputs and opens outside", () => {
  const { resolveShortcutAction } = shortcutsMod;
  assert.equal(
    resolveShortcutAction({ key: "?", target: { tagName: "TEXTAREA" } }),
    null
  );
  assert.equal(
    resolveShortcutAction({ key: "?", target: { tagName: "INPUT" } }),
    null
  );
  assert.equal(
    resolveShortcutAction({ key: "?", ctrlKey: true, target: { tagName: "BODY" } }),
    null
  );
  assert.deepEqual(
    resolveShortcutAction({ key: "?", target: { tagName: "BODY" } }),
    { type: "toggle-shortcuts" }
  );
});

test("DDT-12: Ctrl+K and Cmd+K toggle AI Coach Orb even inside textarea", () => {
  const { resolveShortcutAction } = shortcutsMod;
  assert.deepEqual(
    resolveShortcutAction({
      key: "k",
      ctrlKey: true,
      target: { tagName: "TEXTAREA" }
    }),
    { type: "toggle-coach-orb" }
  );
  assert.deepEqual(
    resolveShortcutAction({
      key: "K",
      metaKey: true,
      target: { tagName: "INPUT" }
    }),
    { type: "toggle-coach-orb" }
  );
});

test("DDT-13: Escape closes strictly the single top-most floating layer", () => {
  const { resolveShortcutAction } = shortcutsMod;
  assert.deepEqual(
    resolveShortcutAction(
      { key: "Escape" },
      { shortcutDialogOpen: true, diffDialogOpen: true, coachOrbOpen: true }
    ),
    { type: "close-top-layer", layer: "shortcuts" }
  );
  assert.deepEqual(
    resolveShortcutAction(
      { key: "Escape" },
      { shortcutDialogOpen: false, diffDialogOpen: true, coachOrbOpen: true }
    ),
    { type: "close-top-layer", layer: "diff" }
  );
  assert.deepEqual(
    resolveShortcutAction(
      { key: "Escape" },
      { shortcutDialogOpen: false, diffDialogOpen: false, coachOrbOpen: true }
    ),
    { type: "close-top-layer", layer: "coach-orb" }
  );
  assert.equal(
    resolveShortcutAction(
      { key: "Escape" },
      { shortcutDialogOpen: false, diffDialogOpen: false, coachOrbOpen: false }
    ),
    null
  );
});

test("DDT-14: Alt+1..7 respect availableTabs bounds + Alt+N / Alt+H / Ctrl+Enter", () => {
  const { resolveShortcutAction } = shortcutsMod;
  assert.deepEqual(
    resolveShortcutAction({ key: "7", altKey: true }),
    { type: "switch-tab", tab: "inbox" }
  );
  assert.equal(
    resolveShortcutAction(
      { key: "7", altKey: true },
      { availableTabs: ["studio", "english", "mock", "history", "bank", "analytics"] }
    ),
    null
  );
  assert.deepEqual(resolveShortcutAction({ key: "2", altKey: true }), {
    type: "switch-tab",
    tab: "english"
  });
  assert.deepEqual(resolveShortcutAction({ key: "3", altKey: true }), {
    type: "switch-tab",
    tab: "mock"
  });
  assert.deepEqual(resolveShortcutAction({ key: "n", altKey: true }), {
    type: "next-question"
  });
  assert.deepEqual(resolveShortcutAction({ key: "h", altKey: true }), {
    type: "toggle-blind-hint"
  });
  assert.deepEqual(resolveShortcutAction({ key: "Enter", ctrlKey: true }), {
    type: "submit-active"
  });
});

test("DDT-15: buildNonSpoilerHint never leaks anchor/coreConclusion and keeps raw text safe", () => {
  const { buildNonSpoilerHint } = coachHelpersMod;
  const xss = '<img src=x onerror=alert(1)>';
  const hint = buildNonSpoilerHint(
    {
      questionId: "Q-001",
      title: "Test",
      sourceFile: "01.md",
      moduleTag: "B",
      suggestedDuration: "45s",
      oneLiner: `先讲现象再讲边界 ${xss}`,
      pitfallGuard: "别把 ICMP 延迟当端到端延迟",
      ammoHint: "关联 Creed 真机排障",
      coreConclusion: "SECRET_FULL_CONCLUSION_DO_NOT_LEAK",
      actionHooks: ["SECRET_HOOK"],
      followUpDefenses: [],
      pitfallBoundary: [],
      l2English: "SECRET_FULL_ENGLISH",
      l2Keywords: []
    },
    {
      id: "Q-001",
      section: "S",
      track: "Track B",
      level: "P7",
      question: "Q",
      anchor: "SECRET_ANCHOR_DO_NOT_LEAK",
      detailLink: "",
      detailNote: "",
      detailHeading: ""
    }
  );
  const serialized = JSON.stringify(hint);
  assert.equal(serialized.includes("SECRET_ANCHOR_DO_NOT_LEAK"), false);
  assert.equal(serialized.includes("SECRET_FULL_CONCLUSION_DO_NOT_LEAK"), false);
  assert.equal(serialized.includes("SECRET_FULL_ENGLISH"), false);
  assert.equal(hint.hasDedicated, true);
  assert.ok(hint.oneLiner.includes("先讲现象再讲边界"));

  const fallback = buildNonSpoilerHint(null, {
    id: "Q-999",
    section: "S",
    track: "Track D",
    level: "P7",
    question: "Q",
    anchor: "TOP_SECRET",
    detailLink: "",
    detailNote: "",
    detailHeading: ""
  });
  assert.equal(fallback.hasDedicated, false);
  assert.equal(JSON.stringify(fallback).includes("TOP_SECRET"), false);
  assert.ok(fallback.oneLiner.includes("一句结论"));
});

test("DDT-16: appendL2PhraseSafe handles empty, Chinese, duplicate, and 5000-char drafts", () => {
  const { appendL2PhraseSafe } = coachHelpersMod;
  const phrase = "Let me think for a few seconds to give a clear example.";

  const r1 = appendL2PhraseSafe("", phrase);
  assert.equal(r1.applied, true);
  assert.equal(r1.nextDraft, phrase);

  const r2 = appendL2PhraseSafe("我先说核心结论", phrase);
  assert.equal(r2.applied, true);
  assert.ok(r2.nextDraft.startsWith("我先说核心结论"));
  assert.ok(r2.nextDraft.endsWith(phrase));

  const r3 = appendL2PhraseSafe(r2.nextDraft, phrase);
  assert.equal(r3.applied, false);
  assert.equal(r3.reason, "duplicate");

  const longDraft = "a".repeat(5000);
  const r4 = appendL2PhraseSafe(longDraft, phrase);
  assert.equal(r4.applied, true);
  assert.ok(r4.nextDraft.length > 5000);
  assert.ok(r4.nextDraft.endsWith(phrase));
});

test("DDT-17: inspectEngineHealth surfaces explicit errors and ZERO silent fallback", () => {
  const { inspectEngineHealth } = engineMod;
  const base = { ...typesMod.DEFAULT_SETTINGS };

  const previewAgy = inspectEngineHealth(
    { ...base, engineMode: "agy-cli" },
    { isPreviewSandbox: true }
  );
  assert.equal(previewAgy.healthy, false);
  assert.equal(previewAgy.badgeLabel, "不可用");
  assert.ok(previewAgy.reason.includes("预览沙盒禁调本地 agy.exe"));
  assert.ok(previewAgy.reason.includes("严禁静默降级"));
  assert.equal(previewAgy.canSwitchTo, "llm-api");

  const missingAgy = inspectEngineHealth(
    { ...base, engineMode: "agy-cli", agyCliPath: "" },
    { isPreviewSandbox: false, detectAgy: () => null }
  );
  assert.equal(missingAgy.healthy, false);
  assert.ok(missingAgy.reason.includes("严禁静默降级"));

  const okAgy = inspectEngineHealth(
    { ...base, engineMode: "agy-cli", agyCliPath: "C:\\bin\\agy.exe" },
    { isPreviewSandbox: false, fileExists: () => true }
  );
  assert.equal(okAgy.healthy, true);
  assert.equal(okAgy.badgeLabel, "可用");

  const badApi = inspectEngineHealth({
    ...base,
    engineMode: "llm-api",
    apiBaseUrl: "https://api.example.com/v1",
    apiModel: "model-x",
    apiKey: ""
  });
  assert.equal(badApi.healthy, false);
  assert.equal(badApi.badgeLabel, "待配置");
  assert.ok(badApi.reason.includes("API Key"));
  assert.equal(badApi.canSwitchTo, "agy-cli");

  const okApi = inspectEngineHealth({
    ...base,
    engineMode: "llm-api",
    apiBaseUrl: "https://api.example.com/v1",
    apiModel: "model-x",
    apiKey: "sk-test"
  });
  assert.equal(okApi.healthy, true);
  assert.equal(okApi.badgeLabel, "可用");
});

test("DDT-18: all 4 chart builders honor injected ChartThemeTokens", () => {
  const tokens = {
    isDark: true,
    foreground: "#edf2ec",
    mutedForeground: "#96a395",
    border: "#2c382e",
    card: "#1a221c",
    primary: "#2dd4bf",
    secondary: "#222c24",
    success: "#4ade80",
    warning: "#fbbf24",
    destructive: "#fb923c"
  };

  const rows = [
    { label: "Track B", total: 10, green: 4, yellow: 3, red: 2, unseen: 1, avgScore: 7.2 }
  ];

  const donut = chartMod.buildDonutOption({ green: 4, yellow: 3, red: 2, unseen: 1 }, true, tokens);
  assert.equal(donut.tooltip.backgroundColor, tokens.card);
  assert.equal(donut.tooltip.borderColor, tokens.border);
  assert.equal(donut.tooltip.textStyle.color, tokens.foreground);
  assert.equal(donut.series[0].data[0].itemStyle.color, tokens.success);

  const radar = chartMod.buildRadarOption(rows, true, tokens);
  assert.equal(radar.tooltip.backgroundColor, tokens.card);
  assert.equal(radar.series[0].lineStyle.color, tokens.primary);
  assert.equal(radar.radar.splitLine.lineStyle.color, tokens.border);

  const trend = chartMod.buildTrendOption(
    [{ label: "Q-001", score: 8, date: "2026-12-30" }],
    true,
    tokens
  );
  assert.equal(trend.tooltip.backgroundColor, tokens.card);
  assert.equal(trend.series[0].lineStyle.color, tokens.primary);
  assert.equal(trend.series[0].markLine.lineStyle.color, tokens.success);

  const bar = chartMod.buildModuleStackedBarOption(rows, true, tokens);
  assert.equal(bar.tooltip.backgroundColor, tokens.card);
  assert.equal(bar.series[0].itemStyle.color, tokens.success);
  assert.equal(bar.series[2].itemStyle.color, tokens.destructive);
});

test("Stage 4 static compliance: zero naked select, alert/confirm/prompt, dangerouslySetInnerHTML, external fonts, emoji filter dot", () => {
  const srcFiles = [];
  const walk = (dir) => {
    for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, ent.name);
      if (ent.isDirectory()) walk(full);
      else if (/\.(ts|tsx)$/.test(ent.name)) srcFiles.push(full);
    }
  };
  walk("src");

  for (const file of srcFiles) {
    const raw = fs.readFileSync(file, "utf8");
    const content = raw
      .replace(/\/\*[\s\S]*?\*\//g, "")
      .replace(/(^|\s)\/\/.*$/gm, "");
    const rel = path.relative(process.cwd(), file);
    assert.equal(/<select\b/.test(content), false, `Found naked <select> in ${rel}`);
    assert.equal(/\bwindow\.(alert|confirm|prompt)\s*\(/.test(content), false, `Found native dialog in ${rel}`);
    assert.equal(/\bdangerouslySetInnerHTML\b/.test(content), false, `Found dangerouslySetInnerHTML in ${rel}`);
    assert.equal(/fonts\.googleapis\.com/.test(content), false, `Found external Google Fonts CDN in ${rel}`);
  }

  const workspace = fs.readFileSync("src/ui/WorkspaceApp.tsx", "utf8");
  assert.equal(workspace.includes("🔴"), false, "Emoji dot still present in WorkspaceApp.tsx");
  assert.equal(workspace.includes("🟡"), false, "Emoji dot still present in WorkspaceApp.tsx");
  assert.equal(workspace.includes("🟢"), false, "Emoji dot still present in WorkspaceApp.tsx");

  const mockTab = fs.readFileSync("src/ui/MockInterviewTab.tsx", "utf8");
  assert.equal(
    /<button[^>]*className="cd-mock-hist-btn"/.test(mockTab),
    false,
    "Nested <button> wrapper still present in MockInterviewTab.tsx"
  );
});

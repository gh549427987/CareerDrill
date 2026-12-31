import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as path from "node:path";
import test from "node:test";
import esbuild from "esbuild";

async function loadModule(entry) {
  const obsidianStubPlugin = {
    name: "obsidian-stub-stage4-adv",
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
    jumpClockOnly(ms) {
      nowMs += ms;
    },
    pendingCount: () => scheduled.size
  };
}

test("Adv-1: normalizeUiThemePreset rejects prototype-pollution & hostile inputs", () => {
  const { normalizeUiThemePreset } = typesMod;
  const hostile = [
    "__proto__",
    "constructor",
    "prototype",
    "toString",
    "valueOf",
    "hasOwnProperty",
    "",
    "   ",
    null,
    undefined,
    "neon",
    "SAGE",
    "PORCELAIN",
    "Azure",
    " porcelain ",
    "sage\n",
    "azure\u0000",
    0,
    1,
    NaN,
    Infinity,
    true,
    false,
    {},
    ["sage"],
    Object.create(null),
    Symbol("azure")
  ];
  for (const bad of hostile) {
    let label = "";
    try {
      label = typeof bad === "symbol" ? bad.toString() : Object.prototype.toString.call(bad) + ":" + (bad && typeof bad === "object" ? "obj" : String(bad));
    } catch {
      label = "unstringifiable";
    }
    assert.equal(normalizeUiThemePreset(bad), "porcelain", `Failed for ${label}`);
  }
  assert.equal(normalizeUiThemePreset("porcelain"), "porcelain");
  assert.equal(normalizeUiThemePreset("sage"), "sage");
  assert.equal(normalizeUiThemePreset("azure"), "azure");
});

test("Adv-2: DockTtlTimer edge cases (double-pause, resume without pause, cancel during pause, zero/negative/NaN delays, re-entrancy)", () => {
  const clock = createFakeClock();
  let expired = 0;
  const snapshots = [];
  const timer = new dockTimerMod.DockTtlTimer(
    () => {
      expired += 1;
    },
    clock,
    (s) => snapshots.push(s)
  );

  // Resume without pause / start is a safe no-op
  timer.resume();
  timer.pause();
  timer.cancel();
  assert.equal(expired, 0);
  assert.equal(clock.pendingCount(), 0);

  // Zero / negative / NaN / Infinity delays cancel cleanly and never fire
  for (const badDelay of [0, -1, -15000, NaN, Infinity, -Infinity]) {
    timer.start(15000);
    assert.equal(timer.getSnapshot().active, true);
    timer.start(badDelay);
    assert.equal(timer.getSnapshot().active, false);
    assert.equal(clock.pendingCount(), 0);
    clock.advance(60000);
    assert.equal(expired, 0);
  }

  // Rapid double-pause preserves original remaining ms accurately
  timer.start(15000);
  clock.advance(4000);
  timer.pause();
  const snapAfterFirstPause = timer.getSnapshot();
  assert.equal(snapAfterFirstPause.paused, true);
  assert.equal(snapAfterFirstPause.remainingMs, 11000);
  clock.advance(9000);
  timer.pause();
  const snapAfterSecondPause = timer.getSnapshot();
  assert.equal(snapAfterSecondPause.paused, true);
  assert.equal(snapAfterSecondPause.remainingMs, 11000);
  assert.equal(clock.pendingCount(), 0);

  // Cancel during pause clears state completely
  timer.cancel();
  assert.equal(timer.getSnapshot().active, false);
  assert.equal(timer.getSnapshot().paused, false);
  assert.equal(timer.getSnapshot().remainingMs, 0);
  timer.resume(); // must be no-op
  clock.advance(60000);
  assert.equal(expired, 0);

  // Clock jump past deadline before pause clamps remainingMs to 0 and fires on resume
  timer.start(15000);
  clock.jumpClockOnly(20000);
  timer.pause();
  assert.equal(timer.getSnapshot().remainingMs, 0);
  timer.resume();
  assert.equal(expired, 1);
  assert.equal(timer.getSnapshot().active, false);

  // Error vs clean delay contract
  assert.equal(
    dockTimerMod.computeDockAutoCollapseDelayMs({ running: 0, queued: 0, done: 5, error: 0 }),
    15000
  );
  assert.equal(
    dockTimerMod.computeDockAutoCollapseDelayMs({ running: 0, queued: 0, done: 5, error: 1 }),
    30000
  );
  assert.equal(
    dockTimerMod.computeDockAutoCollapseDelayMs({ running: 0, queued: 1, done: 5, error: 1 }),
    null
  );
  assert.equal(
    dockTimerMod.computeDockAutoCollapseDelayMs({ running: 1, queued: 0, done: 5, error: 0 }),
    null
  );
});

test("Adv-3: DockTtlTimer restart while paused resets to unpaused and clears old handle", () => {
  const clock = createFakeClock();
  let expired = 0;
  const timer = new dockTimerMod.DockTtlTimer(() => {
    expired += 1;
  }, clock);

  timer.start(15000);
  clock.advance(5000);
  timer.pause();
  assert.equal(clock.pendingCount(), 0);
  // New finish state with error -> restart at 30s
  timer.start(30000);
  assert.equal(timer.getSnapshot().paused, false);
  assert.equal(timer.getSnapshot().totalMs, 30000);
  assert.equal(clock.pendingCount(), 1);
  clock.advance(15000);
  assert.equal(expired, 0);
  clock.advance(15000);
  assert.equal(expired, 1);
});

test("Adv-4: shortcuts.ts editable guards, Escape layering, Alt+1..7 bounds", () => {
  const { isEditableTarget, resolveShortcutAction } = shortcutsMod;

  // Editable target variants
  assert.equal(isEditableTarget({ tagName: "input" }), true);
  assert.equal(isEditableTarget({ tagName: "TEXTAREA" }), true);
  assert.equal(isEditableTarget({ tagName: "select" }), true);
  assert.equal(isEditableTarget({ tagName: "DIV", isContentEditable: true }), true);
  assert.equal(
    isEditableTarget({ tagName: "DIV", getAttribute: (k) => (k === "contenteditable" ? "" : null) }),
    true
  );
  assert.equal(
    isEditableTarget({ tagName: "DIV", getAttribute: (k) => (k === "contenteditable" ? "TRUE" : null) }),
    true
  );
  assert.equal(
    isEditableTarget({ tagName: "DIV", getAttribute: (k) => (k === "contenteditable" ? "plaintext-only" : null) }),
    true
  );
  assert.equal(
    isEditableTarget({ tagName: "DIV", getAttribute: (k) => (k === "contenteditable" ? "false" : null) }),
    false
  );
  assert.equal(
    isEditableTarget({ tagName: "DIV", getAttribute: (k) => (k === "role" ? "TEXTBOX" : null) }),
    true
  );
  assert.equal(
    isEditableTarget({
      tagName: "SPAN",
      closest: () => {
        throw new Error("bad selector mock");
      }
    }),
    false
  );

  // Bare "?" blocked in all editable targets
  for (const target of [
    { tagName: "INPUT" },
    { tagName: "TEXTAREA" },
    { tagName: "SELECT" },
    { tagName: "DIV", isContentEditable: true },
    { tagName: "DIV", getAttribute: (k) => (k === "role" ? "textbox" : null) },
    { tagName: "SPAN", closest: () => ({ tagName: "TEXTAREA" }) }
  ]) {
    assert.equal(resolveShortcutAction({ key: "?", target }), null);
  }

  // Alt+1..7 bounds
  for (const outOfBounds of ["0", "8", "9", "x"]) {
    assert.equal(resolveShortcutAction({ key: outOfBounds, altKey: true }), null);
  }
  assert.deepEqual(
    resolveShortcutAction({ key: "1", altKey: true }),
    { type: "switch-tab", tab: "studio" }
  );
  assert.deepEqual(
    resolveShortcutAction({ key: "2", altKey: true }),
    { type: "switch-tab", tab: "english" }
  );
  assert.deepEqual(
    resolveShortcutAction({ key: "7", altKey: true }),
    { type: "switch-tab", tab: "inbox" }
  );
  // Missing inbox in availableTabs
  assert.equal(
    resolveShortcutAction(
      { key: "7", altKey: true },
      { availableTabs: ["studio", "english", "mock", "history", "bank", "analytics"] }
    ),
    null
  );
  // Alt+7 when availableTabs length is 7 but does not include "inbox"
  assert.equal(
    resolveShortcutAction(
      { key: "7", altKey: true },
      { availableTabs: ["studio", "english", "mock", "history", "bank", "analytics", "other"] }
    ),
    null
  );

  // Escape layering priority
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
});

test("Adv-5: shortcuts.ts checks IME composition safety (records defect if isComposing is ignored)", () => {
  const { resolveShortcutAction } = shortcutsMod;
  const imeRes = resolveShortcutAction({
    key: "?",
    isComposing: true,
    target: { tagName: "BODY" }
  });
  // Flagging whether IME composing is explicitly guarded in pure resolver
  const wsSource = fs.readFileSync("src/ui/WorkspaceApp.tsx", "utf8");
  const hasImeGuardInWs = wsSource.includes("isComposing");
  assert.equal(
    imeRes === null || hasImeGuardInWs,
    true,
    "DEFECT CONFIRMED: Neither resolveShortcutAction() nor WorkspaceApp keydown checks event.isComposing!"
  );
});

test("Adv-6: buildNonSpoilerHint strict non-spoiler, XSS inertness, unicode/emoji & 20KB payload", () => {
  const { buildNonSpoilerHint, appendL2PhraseSafe } = coachHelpersMod;
  const huge = "🚀🔥" + "A".repeat(20_000) + '<img src=x onerror=alert(1)>';
  const hint = buildNonSpoilerHint(
    {
      questionId: "Q-001",
      title: "SECRET_TITLE",
      sourceFile: "01.md",
      moduleTag: "B",
      suggestedDuration: "X".repeat(200),
      oneLiner: huge,
      pitfallGuard: "<script>alert(1)</script> 别虚报",
      ammoHint: "javascript:alert(1) 关联真实项目",
      coreConclusion: "SPOILER_CORE_CONCLUSION_123",
      actionHooks: ["SPOILER_ACTION_HOOK_456"],
      followUpDefenses: [{ question: "SPOILER_Q", answer: "SPOILER_A" }],
      pitfallBoundary: ["SPOILER_BOUNDARY_789"],
      l2English: "SPOILER_L2_ENGLISH_000",
      l2Keywords: ["SPOILER_KW"]
    },
    {
      id: "Q-001",
      section: "S",
      track: "Track B",
      level: "P7",
      question: "Q",
      anchor: "SPOILER_ANCHOR_XYZ",
      detailLink: "",
      detailNote: "",
      detailHeading: ""
    }
  );

  const json = JSON.stringify(hint);
  for (const secret of [
    "SPOILER_CORE_CONCLUSION_123",
    "SPOILER_ACTION_HOOK_456",
    "SPOILER_Q",
    "SPOILER_A",
    "SPOILER_BOUNDARY_789",
    "SPOILER_L2_ENGLISH_000",
    "SPOILER_KW",
    "SPOILER_ANCHOR_XYZ"
  ]) {
    assert.equal(json.includes(secret), false, `Spoiler leaked: ${secret}`);
  }
  assert.ok(hint.oneLiner.length <= 180, "oneLiner must be bounded");
  assert.ok(hint.pitfallGuard.length <= 180, "pitfallGuard must be bounded");
  assert.ok(hint.ammoHint.length <= 140, "ammoHint must be bounded");
  assert.ok(hint.suggestedDuration.length <= 32, "suggestedDuration must be bounded");

  // 20KB draft append with unicode/emoji & XSS phrase stays non-destructive and exact
  const xssPhrase = '<img src=x onerror=alert(1)> Let me clarify.';
  const res = appendL2PhraseSafe("中文开头😊\n" + "x".repeat(20_000), xssPhrase);
  assert.equal(res.applied, true);
  assert.ok(res.nextDraft.startsWith("中文开头😊\n"));
  assert.ok(res.nextDraft.endsWith(xssPhrase));
  assert.equal(appendL2PhraseSafe(res.nextDraft, xssPhrase).applied, false);
});

test("Adv-7: inspectEngineHealth explicit failure across all broken states (zero silent fallback)", () => {
  const { inspectEngineHealth } = engineMod;
  const base = { ...typesMod.DEFAULT_SETTINGS };

  // Configured agy path missing
  const badPath = inspectEngineHealth(
    { ...base, engineMode: "agy-cli", agyCliPath: "Z:\\definitely\\missing\\agy.exe" },
    { isPreviewSandbox: false, fileExists: () => false }
  );
  assert.equal(badPath.healthy, false);
  assert.equal(badPath.badgeLabel, "不可用");
  assert.ok(badPath.reason.includes("严禁静默降级"));
  assert.equal(badPath.canSwitchTo, "llm-api");

  // Empty configured path + detector returns null
  const noDetect = inspectEngineHealth(
    { ...base, engineMode: "agy-cli", agyCliPath: "   " },
    { isPreviewSandbox: false, detectAgy: () => null }
  );
  assert.equal(noDetect.healthy, false);
  assert.equal(noDetect.badgeLabel, "不可用");
  assert.ok(noDetect.reason.includes("严禁静默降级"));

  // fileExists throws -> must not crash inspectEngineHealth if default exists is used;
  // check llm-api all combinations of missing whitespace-only fields
  const apiAllMissing = inspectEngineHealth({
    ...base,
    engineMode: "llm-api",
    apiBaseUrl: "   ",
    apiModel: "",
    apiKey: "\t\n"
  });
  assert.equal(apiAllMissing.healthy, false);
  assert.equal(apiAllMissing.badgeLabel, "待配置");
  assert.ok(apiAllMissing.reason.includes("API Base URL"));
  assert.ok(apiAllMissing.reason.includes("模型名"));
  assert.ok(apiAllMissing.reason.includes("API Key"));
  assert.ok(apiAllMissing.reason.includes("严禁静默降级"));
  assert.equal(apiAllMissing.canSwitchTo, "agy-cli");
});

test("Adv-8: readChartThemeTokens & chart builders handle corrupt CSS vars / NaN-free fallback", () => {
  const prevGetCS = globalThis.getComputedStyle;
  try {
    // Mock DOM element with corrupt CSS variables
    const corruptVars = {
      "--foreground": "not-a-color",
      "--muted-foreground": "",
      "--border": "#12",
      "--card": "#zzzzzz",
      "--primary": "rgb(1, 2, 3)",
      "--secondary": "   ",
      "--success": "NaN",
      "--warning": "undefined",
      "--destructive": "javascript:alert(1)"
    };
    globalThis.getComputedStyle = () => ({
      getPropertyValue: (name) => corruptVars[name] ?? ""
    });

    const mockEl = {
      getAttribute: (k) => (k === "data-theme" ? "sage" : null),
      closest: () => null
    };
    const rows = [
      { label: "Track B", total: 10, green: 3, yellow: 3, red: 2, unseen: 2, avgScore: 6.5 }
    ];
    const tokens = chartMod.readChartThemeTokens(mockEl, undefined, true);
    // Empty/whitespace vars fall back cleanly to sage/dark
    assert.equal(tokens.mutedForeground, "#96a395");
    assert.equal(tokens.secondary, "#222c24");
    assert.equal(tokens.isDark, true);

    // Corrupt 4-digit hex "#1234" exposes regex /^[0-9a-fA-F]{3,6}$/ bug producing rgba(...,NaN,...)!
    const fourDigitVars = { ...corruptVars, "--primary": "#1234", "--success": "#16a34a" };
    globalThis.getComputedStyle = () => ({
      getPropertyValue: (name) => fourDigitVars[name] ?? ""
    });
    const tokens4 = chartMod.readChartThemeTokens(mockEl, undefined, true);
    const radar4 = JSON.stringify(chartMod.buildRadarOption(rows, true, tokens4));
    assert.equal(
      radar4.includes("NaN"),
      false,
      `DEFECT CONFIRMED: hexToRgba regex /^[0-9a-fA-F]{3,6}$/ accepted #1234 and emitted NaN RGBA: ${radar4.match(/rgba\([^)]*\)/)?.[0]}`
    );

    // Chart builders must NEVER throw or emit NaN even with corrupt token strings
    const tokensClean = chartMod.readChartThemeTokens(
      { getAttribute: () => "sage", closest: () => null },
      undefined,
      true
    );
    for (const opt of [
      chartMod.buildDonutOption({ green: 3, yellow: 3, red: 2, unseen: 2 }, true, tokensClean),
      chartMod.buildRadarOption(rows, true, tokensClean),
      chartMod.buildTrendOption([{ label: "Q-001", score: 8, date: "2026-12-31" }], true, tokensClean),
      chartMod.buildModuleStackedBarOption(rows, true, tokensClean)
    ]) {
      const s = JSON.stringify(opt);
      assert.equal(s.includes("NaN"), false, "Chart option contained NaN");
    }

    // Corrupt CSS token "NaN" / "#zzzzzz" should be rejected or sanitized by readChartThemeTokens
    assert.equal(
      tokens.success === "NaN" || tokens.card === "#zzzzzz",
      false,
      "MINOR: readChartThemeTokens() accepts corrupt non-color CSS vars (NaN / #zzzzzz) without fallback validation"
    );

    // Corrupt data-theme attribute falls back to porcelain
    const badPresetTokens = chartMod.readChartThemeTokens(
      { getAttribute: () => "__proto__", closest: () => null },
      undefined,
      false
    );
    assert.equal(badPresetTokens.mutedForeground, "#64748b");
  } finally {
    if (prevGetCS === undefined) delete globalThis.getComputedStyle;
    else globalThis.getComputedStyle = prevGetCS;
  }
});

test("Adv-9: Static check for hoverPausedRef reset on dock unmount/collapse in TaskQueueDock.tsx", () => {
  const dockSrc = fs.readFileSync("src/ui/TaskQueueDock.tsx", "utf8");
  const resetsOnCollapse =
    /if\s*\(\s*!hasTasks\s*\|\|\s*ctrl\.dockCollapsed\s*\)\s*\{[\s\S]{0,160}hoverPausedRef\.current\s*=\s*false/.test(
      dockSrc
    );
  assert.equal(
    resetsOnCollapse,
    true,
    "DEFECT CONFIRMED: TaskQueueDock.tsx does not reset hoverPausedRef.current when collapsed/unmounted; clicking × while hovered permanently stalls TTL auto-collapse on next task completion!"
  );
});

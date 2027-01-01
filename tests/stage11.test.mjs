import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as path from "node:path";
import test from "node:test";
import esbuild from "esbuild";

const ROOT = process.cwd();

async function loadModule(entry) {
  const obsidianStubPlugin = {
    name: "obsidian-stub-stage11",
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

const typesMod = await loadModule("src/types.ts");
const stateMod = await loadModule("src/state.ts");
const engineMod = await loadModule("src/engine.ts");

function makeMockPlugin() {
  return {
    questions: [
      {
        id: "Q-001",
        section: "通用基础",
        track: "Track B",
        level: "P6",
        question: "测试题 1",
        anchor: "要点",
        detailLink: "",
        detailNote: "",
        detailHeading: ""
      }
    ],
    progressStore: { version: 1, updatedAt: "", items: {} },
    projectAmmoBundle: { cards: [], ignoredFiles: [], warnings: [] },
    spokenGuideBundle: {
      guidesById: {},
      diagnosticsById: {},
      l2BufferLines: [],
      warnings: []
    },
    rubricOverrides: { version: 1, updatedAt: "", rules: [] },
    factInbox: { version: 1, updatedAt: "", items: [] },
    mockReportStore: { version: 1, updatedAt: "", reports: [] },
    settings: {
      engineMode: "llm-api",
      apiFormat: "openai-compatible",
      apiBaseUrl: "http://localhost:0/v1",
      apiKey: "test-key",
      apiModel: "test-model",
      apiTemperature: 0.2,
      interviewerPersona: "friendly-lead",
      defaultTargetDurationSec: 60,
      defaultLanguageMode: "zh",
      uiThemePreset: "porcelain",
      autoSyncDashboard: false,
      autoWriteDailyLog: false,
      dataFolder: "_drill_data"
    },
    manifest: { id: "career-drill" },
    app: {
      vault: { adapter: { exists: async () => false } },
      workspace: { openLinkText: () => {} }
    },
    getPluginAbsDir: () => ROOT,
    getVaultBasePath: () => "",
    saveSettings: async () => {},
    persistProgress: async () => {},
    persistInbox: async () => {},
    persistRubricOverrides: async () => {},
    persistMockReports: async () => {},
    reloadAllData: async () => {}
  };
}

test("S11-01: WorkspaceApp.tsx is strictly under 1,000 lines after modular extraction", () => {
  const src = fs.readFileSync(
    path.join(ROOT, "src/ui/WorkspaceApp.tsx"),
    "utf8"
  );
  const lineCount = src.split(/\r?\n/).length;
  assert.ok(
    lineCount < 1000,
    `Expected src/ui/WorkspaceApp.tsx < 1000 lines, got ${lineCount}`
  );
});

test("S11-02: All Wave 3 modular files exist and pass static security/UI checks", () => {
  const expectedFiles = [
    "src/ui/HistoryReviewTab.tsx",
    "src/ui/QuestionBankTab.tsx",
    "src/ui/AnalyticsTab.tsx",
    "src/ui/FactInboxTab.tsx",
    "src/ui/StudioTab.tsx",
    "src/ui/StudioFloatingControls.tsx",
    "src/ui/useDialogFocusTrap.ts",
    "src/ui/WorkspaceApp.tsx",
    "src/ui/AnswerDiffPanel.tsx",
    "src/ui/ShortcutCheatDialog.tsx"
  ];

  for (const rel of expectedFiles) {
    const abs = path.join(ROOT, rel);
    assert.ok(fs.existsSync(abs), `Missing expected module: ${rel}`);
    const src = fs.readFileSync(abs, "utf8");
    const codeOnly = src
      .replace(/\/\*[\s\S]*?\*\//g, "")
      .replace(/\/\/[^\r\n]*/g, "");
    assert.ok(
      !codeOnly.includes("dangerouslySetInnerHTML"),
      `${rel} must not use dangerouslySetInnerHTML`
    );
    assert.ok(
      !/<select[\s>]/i.test(codeOnly),
      `${rel} must not render naked <select>`
    );
    assert.ok(
      !/\b(window\.)?(alert|confirm|prompt)\s*\(/.test(codeOnly),
      `${rel} must not call native alert/confirm/prompt`
    );
  }
});

test("S11-03: WorkspaceTab enum guard validates legal tabs and rejects dirty values", () => {
  for (const tab of [
    "studio",
    "english",
    "mock",
    "history",
    "bank",
    "analytics",
    "inbox"
  ]) {
    assert.equal(typesMod.isWorkspaceTab(tab), true, `Expected valid tab: ${tab}`);
  }
  for (const bad of ["", "settings", "STUDIO", null, undefined, 123, {}]) {
    assert.equal(typesMod.isWorkspaceTab(bad), false, `Expected invalid tab: ${String(bad)}`);
  }
});

test("S11-04: ctrl.requestWorkspaceTab & consumeRequestedWorkspaceTab are idempotent and avoid redundant notify()", () => {
  const ctrl = new stateMod.DrillController(makeMockPlugin());
  let notifyCount = 0;
  ctrl.subscribe(() => {
    notifyCount++;
  });

  assert.equal(ctrl.requestedWorkspaceTab, null);
  assert.equal(ctrl.consumeRequestedWorkspaceTab(), null);
  assert.equal(notifyCount, 0);

  // Invalid values are ignored
  ctrl.requestWorkspaceTab("bogus");
  assert.equal(ctrl.requestedWorkspaceTab, null);
  assert.equal(notifyCount, 0);

  // Valid request writes field and notifies once
  ctrl.requestWorkspaceTab("studio");
  assert.equal(ctrl.requestedWorkspaceTab, "studio");
  assert.equal(notifyCount, 1);

  // First consume returns target tab, clears immediately, zero extra notify()
  assert.equal(ctrl.consumeRequestedWorkspaceTab(), "studio");
  assert.equal(ctrl.requestedWorkspaceTab, null);
  assert.equal(notifyCount, 1);

  // Second consume is idempotent
  assert.equal(ctrl.consumeRequestedWorkspaceTab(), null);
  assert.equal(notifyCount, 1);

  // Directly corrupted dirty value is safely cleared and returns null
  ctrl.requestedWorkspaceTab = "evil-tab";
  assert.equal(ctrl.consumeRequestedWorkspaceTab(), null);
  assert.equal(ctrl.requestedWorkspaceTab, null);
  assert.equal(notifyCount, 1);
});

test("S11-05: useDialogFocusTrap contract and wiring in AnswerDiffPanel & ShortcutCheatDialog", () => {
  const hookSrc = fs.readFileSync(
    path.join(ROOT, "src/ui/useDialogFocusTrap.ts"),
    "utf8"
  );
  assert.ok(
    hookSrc.includes('window.addEventListener("keydown", onKeyDown, true)'),
    "useDialogFocusTrap must listen in capture phase"
  );
  assert.ok(
    hookSrc.includes("e.isComposing"),
    "useDialogFocusTrap must guard IME composition on Escape"
  );
  assert.ok(
    hookSrc.includes("e.stopPropagation()"),
    "useDialogFocusTrap must stopPropagation on Escape"
  );
  assert.ok(
    hookSrc.includes("onCloseRef"),
    "useDialogFocusTrap must ref-stabilize onClose"
  );
  assert.ok(
    hookSrc.includes("focusables.length === 0"),
    "useDialogFocusTrap must guard empty containers"
  );
  assert.ok(
    hookSrc.includes("isConnected"),
    "useDialogFocusTrap must check isConnected before restoring focus"
  );

  for (const rel of [
    "src/ui/AnswerDiffPanel.tsx",
    "src/ui/ShortcutCheatDialog.tsx"
  ]) {
    const src = fs.readFileSync(path.join(ROOT, rel), "utf8");
    assert.ok(
      src.includes("useDialogFocusTrap("),
      `${rel} must wire useDialogFocusTrap`
    );
    assert.ok(
      !src.includes('window.addEventListener("keydown"'),
      `${rel} must not keep duplicate manual Escape window listeners`
    );
  }
});

test("S11-06: Sidebar sprint badge requests studio tab & WorkspaceApp preserves lifted JD state", () => {
  const sbSrc = fs.readFileSync(
    path.join(ROOT, "src/ui/SidebarApp.tsx"),
    "utf8"
  );
  assert.ok(
    sbSrc.includes('ctrl.requestWorkspaceTab("studio")'),
    "SidebarApp sprint badge must call ctrl.requestWorkspaceTab('studio')"
  );
  assert.ok(
    sbSrc.includes("onClick={handleOpenSprintWorkspace}"),
    "SidebarApp sprint badge must use handleOpenSprintWorkspace"
  );

  const wsSrc = fs.readFileSync(
    path.join(ROOT, "src/ui/WorkspaceApp.tsx"),
    "utf8"
  );
  for (const token of [
    "consumeRequestedWorkspaceTab",
    "jdPanelOpen",
    "jdText",
    "jdActivePresetId",
    "<StudioTab",
    "<HistoryReviewTab",
    "<QuestionBankTab",
    "<AnalyticsTab",
    "<FactInboxTab"
  ]) {
    assert.ok(
      wsSrc.includes(token),
      `WorkspaceApp.tsx must contain ${token}`
    );
  }
});

test("S11-07: Wave 4 prompt polish enforces concise L2 English word-count bounds in rule #5", () => {
  assert.ok(
    engineMod.SYSTEM_RUBRIC_PROMPT.includes(
      "每条短句严控 ≤ 18 词、总长 ≤ 100 词（方便 L2 直接脱口而出，禁止 25+ 词嵌套长难句）"
    ),
    "SYSTEM_RUBRIC_PROMPT rule #5 must contain concise L2 English length constraint"
  );
});

test("S11-08: package.json and manifest.json version parity >= 4.2.5", () => {
  const pkg = JSON.parse(
    fs.readFileSync(path.join(ROOT, "package.json"), "utf8")
  );
  const manifest = JSON.parse(
    fs.readFileSync(path.join(ROOT, "manifest.json"), "utf8")
  );
  assert.equal(pkg.version, manifest.version);
  const [maj, min, pat] = String(pkg.version).split(".").map(Number);
  const ok =
    maj > 4 ||
    (maj === 4 && min > 2) ||
    (maj === 4 && min === 2 && pat >= 5);
  assert.ok(ok, `Expected version >= 4.2.5, got ${pkg.version}`);
});

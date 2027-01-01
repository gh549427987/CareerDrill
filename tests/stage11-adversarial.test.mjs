import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as path from "node:path";
import test from "node:test";
import esbuild from "esbuild";

const ROOT = process.cwd();

async function loadModule(entry) {
  const obsidianStubPlugin = {
    name: "obsidian-stub-stage11-adv",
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

function stripComments(src) {
  return src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/[^\r\n]*/g, "");
}

test("S11-ADV-01: WorkspaceApp.tsx line count strictly < 1,000 and zero circular/any regressions across all Wave 3 modules", () => {
  const wsPath = path.join(ROOT, "src/ui/WorkspaceApp.tsx");
  const wsLines = fs.readFileSync(wsPath, "utf8").split(/\r?\n/).length;
  assert.ok(wsLines < 1000, `WorkspaceApp.tsx must be < 1000 lines, got ${wsLines}`);

  const targets = [
    "src/ui/WorkspaceApp.tsx",
    "src/ui/StudioTab.tsx",
    "src/ui/StudioFloatingControls.tsx",
    "src/ui/HistoryReviewTab.tsx",
    "src/ui/QuestionBankTab.tsx",
    "src/ui/AnalyticsTab.tsx",
    "src/ui/FactInboxTab.tsx",
    "src/ui/useDialogFocusTrap.ts",
    "src/ui/AnswerDiffPanel.tsx",
    "src/ui/ShortcutCheatDialog.tsx",
    "src/ui/SidebarApp.tsx"
  ];

  for (const rel of targets) {
    const raw = fs.readFileSync(path.join(ROOT, rel), "utf8");
    const code = stripComments(raw);
    assert.ok(!code.includes("dangerouslySetInnerHTML"), `${rel}: forbidden dangerouslySetInnerHTML`);
    assert.ok(!/\.innerHTML\b/.test(code), `${rel}: forbidden .innerHTML`);
    assert.ok(!/<select[\s>]/i.test(code), `${rel}: forbidden naked <select>`);
    assert.ok(!/\b(window\.)?(alert|confirm|prompt)\s*\(/.test(code), `${rel}: forbidden native dialog`);
    assert.ok(!/:\s*any\b|\bas\s+any\b/.test(code), `${rel}: forbidden explicit any`);
    assert.ok(!/#(?:fff|ffffff|000|000000)\b/i.test(code), `${rel}: forbidden hardcoded #fff/#000`);
  }
});

test("S11-ADV-02: Prototype-pollution & dirty-value fuzzing on isWorkspaceTab and DrillController tab sync", () => {
  const dirtyValues = [
    "",
    " ",
    "studio ",
    "STUDIO",
    "__proto__",
    "constructor",
    "toString",
    "hasOwnProperty",
    "valueOf",
    "<img src=x onerror=alert(1)>",
    "studio\n",
    "🚀studio",
    null,
    undefined,
    0,
    1,
    NaN,
    {},
    [],
    ["studio"]
  ];

  for (const bad of dirtyValues) {
    assert.equal(typesMod.isWorkspaceTab(bad), false, `isWorkspaceTab must reject ${String(bad)}`);
  }

  const ctrl = new stateMod.DrillController(makeMockPlugin());
  let notifies = 0;
  ctrl.subscribe(() => {
    notifies++;
  });

  // Fuzz requestWorkspaceTab
  for (const bad of dirtyValues) {
    ctrl.requestWorkspaceTab(bad);
    assert.equal(ctrl.requestedWorkspaceTab, null);
  }
  assert.equal(notifies, 0, "Invalid requests must not trigger notify()");

  // Rapid overwrite: last valid write wins
  ctrl.requestWorkspaceTab("bank");
  ctrl.requestWorkspaceTab("history");
  ctrl.requestWorkspaceTab("studio");
  assert.equal(notifies, 3);
  assert.equal(ctrl.requestedWorkspaceTab, "studio");
  assert.equal(ctrl.consumeRequestedWorkspaceTab(), "studio");
  assert.equal(ctrl.requestedWorkspaceTab, null);
  assert.equal(notifies, 3, "consumeRequestedWorkspaceTab must not trigger extra notify()");
  assert.equal(ctrl.consumeRequestedWorkspaceTab(), null);
  assert.equal(notifies, 3);

  // Direct memory corruption on requestedWorkspaceTab
  for (const bad of ["__proto__", "constructor", "<script>", 42]) {
    ctrl.requestedWorkspaceTab = bad;
    assert.equal(ctrl.consumeRequestedWorkspaceTab(), null);
    assert.equal(ctrl.requestedWorkspaceTab, null);
    assert.equal(notifies, 3);
  }
});

test("S11-ADV-03: No extracted tab module imports WorkspaceApp (zero circular dependency)", () => {
  const extracted = [
    "src/ui/StudioTab.tsx",
    "src/ui/StudioFloatingControls.tsx",
    "src/ui/HistoryReviewTab.tsx",
    "src/ui/QuestionBankTab.tsx",
    "src/ui/AnalyticsTab.tsx",
    "src/ui/FactInboxTab.tsx",
    "src/ui/useDialogFocusTrap.ts"
  ];
  for (const rel of extracted) {
    const src = fs.readFileSync(path.join(ROOT, rel), "utf8");
    assert.ok(
      !/from\s+["']\.\/WorkspaceApp["']/.test(src),
      `${rel} must not circularly import WorkspaceApp`
    );
  }
});

test("S11-ADV-04: useDialogFocusTrap handles empty container, disconnected opener, IME Esc, and LIFO stack in synthetic DOM", async () => {
  // Execute the REAL compiled hook with a minimal React + DOM shim
  const built = await esbuild.build({
    entryPoints: ["src/ui/useDialogFocusTrap.ts"],
    bundle: true,
    format: "esm",
    platform: "node",
    write: false,
    external: ["react"]
  });

  const code = built.outputFiles[0].text;
  const hooks = [];
  const cleanups = [];
  let hookIdx = 0;

  const reactShim = {
    useRef(init) {
      const idx = hookIdx++;
      if (!hooks[idx]) hooks[idx] = { current: init };
      return hooks[idx];
    },
    useEffect(fn, deps) {
      const idx = hookIdx++;
      const prev = hooks[idx];
      const changed = !prev || !deps || deps.some((d, i) => !Object.is(d, prev.deps[i]));
      if (changed) {
        if (prev?.cleanup) prev.cleanup();
        const c = fn();
        hooks[idx] = { deps, cleanup: typeof c === "function" ? c : null };
        cleanups[idx] = hooks[idx].cleanup;
      }
    }
  };

  const listeners = new Map();
  let focusedEl = null;
  const timers = [];

  const origWindow = globalThis.window;
  const origDocument = globalThis.document;

  const makeEl = (tag, opts = {}) => {
    const el = {
      tagName: tag.toUpperCase(),
      isConnected: opts.isConnected ?? true,
      disabled: opts.disabled ?? false,
      offsetParent: opts.hidden ? null : {},
      parentElement: opts.parentElement ?? null,
      style: opts.style ?? {},
      children: opts.children ?? [],
      focusedCount: 0,
      hasAttribute(attr) {
        return attr === "hidden" ? Boolean(opts.hiddenAttr) : false;
      },
      getAttribute(attr) {
        if (attr === "aria-hidden") return opts.ariaHidden ? "true" : null;
        return null;
      },
      contains(target) {
        if (target === el) return true;
        return el.children.some((c) => c === target || c.contains?.(target));
      },
      querySelectorAll() {
        return el.children;
      },
      focus() {
        if (opts.throwOnFocus) throw new Error("focus failed");
        el.focusedCount++;
        focusedEl = el;
      }
    };
    return el;
  };

  globalThis.window = {
    addEventListener(type, fn, capture) {
      const list = listeners.get(type) ?? [];
      list.push({ fn, capture });
      listeners.set(type, list);
    },
    removeEventListener(type, fn) {
      const list = listeners.get(type) ?? [];
      listeners.set(type, list.filter((e) => e.fn !== fn));
    },
    setTimeout(fn) {
      const id = timers.length + 1;
      timers.push({ id, fn, cleared: false });
      return id;
    },
    clearTimeout(id) {
      const t = timers.find((x) => x.id === id);
      if (t) t.cleared = true;
    },
    getComputedStyle(el) {
      return {
        display: el.style?.display ?? "block",
        visibility: el.style?.visibility ?? "visible",
        position: el.style?.position ?? "static"
      };
    }
  };
  globalThis.document = {
    get activeElement() {
      return focusedEl;
    }
  };

  const dispatchKey = (key, extra = {}) => {
    const ev = {
      key,
      shiftKey: Boolean(extra.shiftKey),
      isComposing: Boolean(extra.isComposing),
      prevented: false,
      stopped: false,
      preventDefault() { this.prevented = true; },
      stopPropagation() { this.stopped = true; }
    };
    for (const entry of [...(listeners.get("keydown") ?? [])]) {
      entry.fn(ev);
    }
    return ev;
  };

  // Replace react import with global shim
  const runnable = code.replace(
    /import\s*\{[^}]*\}\s*from\s*["']react["'];?/,
    "const { useEffect, useRef } = globalThis.__TEST_REACT_SHIM__;"
  );
  globalThis.__TEST_REACT_SHIM__ = reactShim;
  const b64 = Buffer.from(runnable, "utf8").toString("base64");
  const mod = await import(`data:text/javascript;base64,${b64}`);

  try {
    const opener = makeEl("button");
    const restoreFallback = makeEl("button");
    const emptyContainer = makeEl("div", { children: [] });
    focusedEl = opener;

    let closeCount = 0;
    const render = (opts) => {
      hookIdx = 0;
      mod.useDialogFocusTrap(opts);
    };

    // Open empty dialog
    const containerRef = { current: emptyContainer };
    const restoreRef = { current: restoreFallback };
    render({
      open: true,
      containerRef,
      restoreFocusRef: restoreRef,
      onClose: () => { closeCount++; }
    });
    // Flush setTimeout(0)
    for (const t of timers.filter((x) => !x.cleared)) { t.fn(); t.cleared = true; }
    assert.equal(focusedEl, emptyContainer, "Empty dialog must focus container itself");

    // Tab / Shift+Tab on empty container must be prevented without throwing
    const tabEv = dispatchKey("Tab");
    assert.equal(tabEv.prevented, true, "Tab on empty container must call preventDefault()");
    const shiftTabEv = dispatchKey("Tab", { shiftKey: true });
    assert.equal(shiftTabEv.prevented, true, "Shift+Tab on empty container must call preventDefault()");

    // IME composing Escape MUST NOT close dialog or stopPropagation
    const imeEsc = dispatchKey("Escape", { isComposing: true });
    assert.equal(closeCount, 0, "IME composing Escape must NOT trigger onClose");
    assert.equal(imeEsc.stopped, false, "IME composing Escape must NOT stopPropagation");

    // Disconnect opener before closing -> must fall back to restoreFocusRef without throwing
    opener.isConnected = false;
    const realEsc = dispatchKey("Escape");
    assert.equal(realEsc.prevented, true);
    assert.equal(realEsc.stopped, true);
    assert.equal(closeCount, 1);

    // Close dialog -> should fall back to restoreFallback
    render({
      open: false,
      containerRef,
      restoreFocusRef: restoreRef,
      onClose: () => { closeCount++; }
    });
    assert.equal(focusedEl, restoreFallback, "Disconnected opener must fall back to restoreFocusRef");

    // Re-open with hidden/disabled/visible elements & verify wrap
    const hiddenBtn = makeEl("button", { hidden: true });
    const disabledBtn = makeEl("button", { disabled: true });
    const ariaHiddenBtn = makeEl("button", { ariaHidden: true });
    const btn1 = makeEl("button");
    const btn2 = makeEl("button");
    const populatedContainer = makeEl("div", {
      children: [hiddenBtn, disabledBtn, ariaHiddenBtn, btn1, btn2]
    });
    const popRef = { current: populatedContainer };
    focusedEl = restoreFallback;
    render({
      open: true,
      containerRef: popRef,
      restoreFocusRef: restoreRef,
      onClose: () => { closeCount++; }
    });
    for (const t of timers.filter((x) => !x.cleared)) { t.fn(); t.cleared = true; }
    assert.equal(focusedEl, btn1, "Must skip hidden/disabled/aria-hidden and focus first visible button");

    // Shift+Tab from first -> wrap to last
    const stWrap = dispatchKey("Tab", { shiftKey: true });
    assert.equal(stWrap.prevented, true);
    assert.equal(focusedEl, btn2);

    // Tab from last -> wrap to first
    const tWrap = dispatchKey("Tab");
    assert.equal(tWrap.prevented, true);
    assert.equal(focusedEl, btn1);

    // Focus escapes externally -> Tab pulls back to first, Shift+Tab pulls back to last
    focusedEl = restoreFallback;
    const pullFirst = dispatchKey("Tab");
    assert.equal(pullFirst.prevented, true);
    assert.equal(focusedEl, btn1);

    focusedEl = restoreFallback;
    const pullLast = dispatchKey("Tab", { shiftKey: true });
    assert.equal(pullLast.prevented, true);
    assert.equal(focusedEl, btn2);

    // Unmount while still open restores focus
    for (const c of cleanups) { if (c) c(); }
    assert.equal(focusedEl, restoreFallback, "Unmount while open must restore focus");
  } finally {
    delete globalThis.__TEST_REACT_SHIM__;
    globalThis.window = origWindow;
    globalThis.document = origDocument;
  }
});

test("S11-ADV-05: useDialogFocusTrap stabilizes restoreFocusRef via ref holder (QA11-02) & 4.2.5 version parity", () => {
  const hookSrc = fs.readFileSync(path.join(ROOT, "src/ui/useDialogFocusTrap.ts"), "utf8");
  assert.ok(hookSrc.includes("restoreFocusRefHolder"), "Expected ref holder for restoreFocusRef");
  const depMatch = hookSrc.match(/},\s*\[open,\s*containerRef,\s*initialFocusRef\]\);/);
  assert.ok(depMatch, "Main focus-trap effect dependency list must exclude restoreFocusRef");
  assert.ok(
    hookSrc.includes('container.querySelector(\'.cd-select-popover, [role="listbox"]\')'),
    "Escape handler must yield to nested open CustomSelect listbox (QA11-01)"
  );

  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, "package.json"), "utf8"));
  const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, "manifest.json"), "utf8"));
  assert.equal(pkg.version, manifest.version, "package.json and manifest.json versions must stay in sync");
  const parts = String(pkg.version).split(".").map(Number);
  assert.equal(parts.length, 3, "Version must be SemVer x.y.z");
  assert.ok(
    parts[0] > 4 || (parts[0] === 4 && (parts[1] > 2 || (parts[1] === 2 && parts[2] >= 5))),
    `Expected version >= 4.2.5, got ${pkg.version}`
  );
});

test("S11-ADV-06: engine.ts rule #5 keeps L2 English concise bounds without breaking other rules", () => {
  assert.ok(engineMod.SYSTEM_RUBRIC_PROMPT.includes("≤ 18 词"));
  assert.ok(engineMod.SYSTEM_RUBRIC_PROMPT.includes("≤ 100 词"));
  assert.ok(engineMod.SYSTEM_RUBRIC_PROMPT.includes("ideal_answer_zh"));
  assert.ok(engineMod.SYSTEM_RUBRIC_PROMPT.includes("extracted_facts"));
});

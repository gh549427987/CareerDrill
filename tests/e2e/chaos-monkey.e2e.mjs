import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import * as fs from "node:fs";
import * as path from "node:path";
import { chromium } from "playwright-core";

const ROOT = process.cwd();
const CHROME_PATH =
  process.env.CHROME_PATH ||
  "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const DIST_BUNDLE = path.join(ROOT, "preview", "dist", "bundle.js");

const DEFAULT_REAL_VAULT_DIR =
  "D:\\Syncthing-Kopia\\JHUA-Obsidian-Vault\\02-Areas\\04-工作领域\\01-工作参考\\职业OS";
const VAULT_DIR = process.env.CAREER_DRILL_REAL_VAULT_DIR || DEFAULT_REAL_VAULT_DIR;
const VAULT_AVAILABLE = fs.existsSync(VAULT_DIR);

const WATCHED_SUBDIRS = [
  "_staging_20261224/C-诊断与百题详答",
  "03-项目复盘",
  "_staging_20261224/B-项目沉淀"
];

const WATCHED_FILES = [
  "05-面试题库/00-高频面试刷题总表.md",
  "_drill_data/progress.json"
];

const ALT_TAB_ORDER = [
  "studio",
  "english",
  "mock",
  "history",
  "bank",
  "analytics",
  "inbox"
];

const TAB_LABELS = {
  studio: "刷题工作台",
  english: "外企英语",
  mock: "模拟面试",
  history: "作答记录",
  bank: "题库总览",
  analytics: "数据仪表盘",
  inbox: "经验与校准"
};

const THEME_PRESETS = ["porcelain", "sage", "azure"];
const THEME_MODES = ["light", "dark"];

const CHAOS_SEED = Number(process.env.CHAOS_SEED ?? "20261231") >>> 0;

function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function collectVaultSnapshot(rootDir) {
  const entries = [];
  const seen = new Set();

  const recordFile = (relPosix) => {
    if (seen.has(relPosix)) return;
    seen.add(relPosix);
    const absPath = path.join(rootDir, ...relPosix.split("/"));
    const st = fs.statSync(absPath);
    const buf = fs.readFileSync(absPath);
    const sha256 = createHash("sha256").update(buf).digest("hex");
    entries.push({ relPath: relPosix, size: st.size, sha256 });
  };

  for (const rel of WATCHED_FILES) {
    const absPath = path.join(rootDir, ...rel.split("/"));
    if (fs.existsSync(absPath)) recordFile(rel);
  }

  for (const sub of WATCHED_SUBDIRS) {
    const absDir = path.join(rootDir, ...sub.split("/"));
    if (!fs.existsSync(absDir)) continue;
    const names = fs
      .readdirSync(absDir)
      .filter((name) => name.toLowerCase().endsWith(".md"))
      .sort((a, b) => a.localeCompare(b));
    for (const name of names) recordFile(`${sub}/${name}`);
  }

  entries.sort((a, b) => a.relPath.localeCompare(b.relPath));
  return entries;
}

function startServeProcess() {
  return new Promise((resolve, reject) => {
    const child = spawn(
      process.execPath,
      [path.join(ROOT, "preview", "serve.mjs"), "--port", "0"],
      { cwd: ROOT, stdio: ["ignore", "pipe", "pipe"] }
    );

    let stderr = "";
    const timer = setTimeout(() => {
      child.kill();
      reject(new Error(`Timed out waiting for preview server. stderr=${stderr}`));
    }, 10000);

    child.stdout.on("data", (chunk) => {
      const text = chunk.toString("utf8");
      const match = text.match(/http:\/\/127\.0\.0\.1:(\d+)/);
      if (match) {
        clearTimeout(timer);
        resolve({ child, port: Number(match[1]), url: match[0] });
      }
    });

    child.stderr.on("data", (chunk) => {
      stderr += chunk.toString("utf8");
    });

    child.once("exit", (code) => {
      clearTimeout(timer);
      reject(new Error(`Preview server exited early (${code}): ${stderr}`));
    });
  });
}

async function clickTabById(page, tabId) {
  const label = TAB_LABELS[tabId];
  const tabBtn = page.getByRole("tab", { name: new RegExp(label) }).first();
  await tabBtn.click();
  await page.waitForTimeout(80);
}

async function verifyModalFocusTrap(page, dialogLocator, label) {
  const isInside = () =>
    dialogLocator.evaluate((el) => {
      const active = document.activeElement;
      return Boolean(active && (el === active || el.contains(active)));
    });

  await page.waitForTimeout(60);
  for (let i = 0; i < 6; i++) {
    await page.keyboard.press("Tab");
    const inside = await isInside();
    assert.equal(inside, true, `${label}: Tab step ${i + 1} escaped dialog`);
  }
  for (let i = 0; i < 6; i++) {
    await page.keyboard.press("Shift+Tab");
    const inside = await isInside();
    assert.equal(
      inside,
      true,
      `${label}: Shift+Tab step ${i + 1} escaped dialog`
    );
  }
}

async function main() {
  const startedAt = Date.now();
  assert.ok(
    fs.existsSync(DIST_BUNDLE),
    `Missing ${DIST_BUNDLE}. Run "npm run build:preview" first.`
  );
  assert.ok(
    fs.existsSync(CHROME_PATH),
    `Chrome executable not found at ${CHROME_PATH}. Set CHROME_PATH env var.`
  );

  const beforeSnapshot = VAULT_AVAILABLE ? collectVaultSnapshot(VAULT_DIR) : null;
  if (!VAULT_AVAILABLE) {
    console.log(
      `[chaos] SKIP read-only vault snapshot: ${VAULT_DIR} unavailable offline.`
    );
  }

  const rng = mulberry32(CHAOS_SEED);
  const { child: serverProc, url } = await startServeProcess();
  let browser = null;

  const consoleErrors = [];
  const pageErrors = [];
  const nativeDialogs = [];

  const summary = {
    seed: CHAOS_SEED,
    totalActions: 0,
    tabsVisited: 0,
    themeVariantsChecked: 0,
    viewSwitches: 0,
    shortcutBursts: 0,
    mockFlips: 0,
    dialogsTested: 0,
    analyticsMaxCanvases: 0,
    finalCanvasCount: 0,
    vaultCheck: VAULT_AVAILABLE ? "pending" : "SKIP",
    durationMs: 0
  };

  try {
    browser = await chromium.launch({
      executablePath: CHROME_PATH,
      headless: true,
      args: ["--no-sandbox", "--disable-setuid-sandbox"]
    });

    const context = await browser.newContext({
      viewport: { width: 1440, height: 900 }
    });
    const page = await context.newPage();

    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });
    page.on("pageerror", (err) => {
      pageErrors.push(String(err));
    });
    page.on("dialog", async (dlg) => {
      nativeDialogs.push(`${dlg.type()}: ${dlg.message()}`);
      await dlg.dismiss().catch(() => {});
    });

    await page.goto(url, { waitUntil: "networkidle" });
    await page.waitForSelector(".cd-app", { timeout: 10000 });
    await page.evaluate(() => window.__CAREER_DRILL_PREVIEW__.resetVault());
    await page.waitForTimeout(150);

    // ------------------------------------------------------------------
    // Phase A: All 7 Tabs × 6 Theme Variants + Workspace/Sidebar switches
    // ------------------------------------------------------------------
    for (const preset of THEME_PRESETS) {
      for (const mode of THEME_MODES) {
        await page.evaluate(
          ({ p, m }) => {
            window.__CAREER_DRILL_PREVIEW__.setThemePreset(p);
            window.__CAREER_DRILL_PREVIEW__.setTheme(m);
          },
          { p: preset, m: mode }
        );
        await page.waitForTimeout(60);
        const state = await page.evaluate(() => {
          const app = document.querySelector(".cd-app");
          return {
            dataTheme: app?.getAttribute("data-theme"),
            bodyDark: document.body.classList.contains("theme-dark"),
            bodyLight: document.body.classList.contains("theme-light"),
            overflow:
              document.documentElement.scrollWidth >
              document.documentElement.clientWidth + 2
          };
        });
        assert.equal(
          state.dataTheme,
          preset,
          `Theme preset mismatch: expected ${preset}, got ${state.dataTheme}`
        );
        if (mode === "dark") {
          assert.equal(state.bodyDark, true, "body must carry theme-dark");
        } else {
          assert.equal(state.bodyLight, true, "body must carry theme-light");
        }
        assert.equal(
          state.overflow,
          false,
          `Horizontal overflow detected under ${preset}/${mode}`
        );
        summary.themeVariantsChecked++;
        summary.totalActions++;
      }
    }

    // Reset to default porcelain/light
    await page.evaluate(() => {
      window.__CAREER_DRILL_PREVIEW__.setThemePreset("porcelain");
      window.__CAREER_DRILL_PREVIEW__.setTheme("light");
    });

    // Sweep all 7 tabs via click + Alt+1..7
    for (let i = 0; i < ALT_TAB_ORDER.length; i++) {
      await clickTabById(page, ALT_TAB_ORDER[i]);
      summary.tabsVisited++;
      summary.totalActions++;
    }
    for (let i = 0; i < ALT_TAB_ORDER.length; i++) {
      await page.keyboard.press(`Alt+${i + 1}`);
      await page.waitForTimeout(60);
      summary.tabsVisited++;
      summary.totalActions++;
    }

    // ViewMode Workspace <-> Sidebar >= 6 switches
    for (let i = 0; i < 6; i++) {
      const nextView = i % 2 === 0 ? "sidebar" : "workspace";
      await page.evaluate((v) => {
        window.__CAREER_DRILL_PREVIEW__.setViewMode(v);
      }, nextView);
      await page.waitForTimeout(90);
      const rendered = await page.locator(".cd-app").count();
      assert.ok(rendered >= 1, `View ${nextView} failed to render .cd-app`);
      summary.viewSwitches++;
      summary.totalActions++;
    }
    // Ensure back on workspace & studio
    await page.evaluate(() => {
      window.__CAREER_DRILL_PREVIEW__.setViewMode("workspace");
    });
    await page.waitForTimeout(120);
    await clickTabById(page, "studio");

    // ------------------------------------------------------------------
    // Phase B: Editable "?" guard + high-frequency shortcut barrage
    // ------------------------------------------------------------------
    const textarea = page.locator("textarea.cd-textarea").first();
    await textarea.click();
    await page.keyboard.type("?");
    await page.waitForTimeout(60);
    const shortcutOpenAfterTyping = await page
      .locator("#cd-shortcut-dialog-title")
      .count();
    assert.equal(
      shortcutOpenAfterTyping,
      0,
      "Pressing '?' inside <textarea> must NEVER open ShortcutCheatDialog"
    );
    await textarea.fill("");
    await page.keyboard.press("Tab"); // leave textarea safely

    const shortcutPool = [
      "Control+k",
      "?",
      "Escape",
      "Alt+h",
      "Alt+n",
      "Alt+1",
      "Alt+2",
      "Alt+3",
      "Alt+4",
      "Alt+5",
      "Alt+6",
      "Alt+7"
    ];
    for (let i = 0; i < 36; i++) {
      const key = shortcutPool[Math.floor(rng() * shortcutPool.length)];
      await page.keyboard.press(key);
      await page.waitForTimeout(25);
      summary.shortcutBursts++;
      summary.totalActions++;
    }
    // Clear any open overlays via Escape
    for (let i = 0; i < 4; i++) {
      await page.keyboard.press("Escape");
      await page.waitForTimeout(30);
    }

    // ------------------------------------------------------------------
    // Phase C: Modal focus traps & CheatSheetModal interactive checks
    // ------------------------------------------------------------------
    await clickTabById(page, "studio");

    // C1. ShortcutCheatDialog
    const shortcutBtn = page.getByRole("button", { name: "快捷键速查 (?)" });
    await shortcutBtn.click();
    const shortcutDlg = page.locator('[role="dialog"][aria-modal="true"]').first();
    await shortcutDlg.waitFor({ state: "visible", timeout: 3000 });
    await verifyModalFocusTrap(page, shortcutDlg, "ShortcutCheatDialog");
    await page.keyboard.press("Escape");
    await shortcutDlg.waitFor({ state: "hidden", timeout: 3000 });
    summary.dialogsTested++;
    summary.totalActions++;

    // C2. CheatSheetModal (direct button + drawer button + layered Escape over AiCoachOrb)
    await page.keyboard.press("Control+k");
    await page.locator("#cd-ai-coach-panel").waitFor({ state: "visible", timeout: 3000 });

    const openCheatBtn = page.getByTestId("studio-open-cheatsheet-btn");
    await openCheatBtn.click();
    const cheatModal = page.getByTestId("cheat-sheet-modal");
    await cheatModal.waitFor({ state: "visible", timeout: 3000 });

    // Check 4 cards visible & no horizontal overflow inside modal
    for (const id of [
      "cheat-sheet-pitfalls",
      "cheat-sheet-ammo",
      "cheat-sheet-l2",
      "cheat-sheet-softrules"
    ]) {
      await page.getByTestId(id).waitFor({ state: "visible", timeout: 2000 });
    }
    const modalOverflow = await cheatModal.evaluate(
      (el) => el.scrollWidth > el.clientWidth + 1
    );
    assert.equal(modalOverflow, false, "CheatSheetModal must not overflow horizontally");

    // Focus trap
    await verifyModalFocusTrap(page, cheatModal, "CheatSheetModal");

    // Copy Markdown button inline feedback (never throws / never alerts)
    await page.getByTestId("cheat-sheet-copy-md").click();
    await page.waitForTimeout(100);
    const copyLabel = await page.getByTestId("cheat-sheet-copy-md").innerText();
    assert.match(
      copyLabel,
      /已复制|复制失败|复制 Markdown/,
      "Copy Markdown button must stay responsive with inline state"
    );

    // Layered Escape closes ONLY CheatSheetModal, keeping AiCoachOrb open
    await page.keyboard.press("Escape");
    await cheatModal.waitFor({ state: "hidden", timeout: 3000 });
    assert.equal(
      await page.locator("#cd-ai-coach-panel").isVisible(),
      true,
      "Layered Escape must NOT close AiCoachOrb beneath CheatSheetModal"
    );
    await page.keyboard.press("Escape"); // now close AiCoachOrb
    await page.locator("#cd-ai-coach-panel").waitFor({ state: "hidden", timeout: 3000 });
    summary.dialogsTested += 2;
    summary.totalActions++;

    // Also test OralFrameworkDrawer button trigger
    await page.getByRole("button", { name: /口语框架/ }).first().click();
    await page.getByTestId("drawer-open-cheatsheet-btn").click();
    await cheatModal.waitFor({ state: "visible", timeout: 3000 });
    await page.keyboard.press("Escape");
    await cheatModal.waitFor({ state: "hidden", timeout: 3000 });
    summary.dialogsTested++;
    summary.totalActions++;

    // C3. AnswerDiffPanel (if available on a question with >= 2 attempts)
    await page.evaluate(() => {
      window.__CAREER_DRILL_PREVIEW__.jumpToQuestion("Q-001");
    });
    await page.waitForTimeout(100);
    const diffBtn = page.getByRole("button", { name: /对比历史演进/ }).first();
    if ((await diffBtn.count()) > 0 && (await diffBtn.isVisible())) {
      await diffBtn.click();
      const diffDlg = page.getByTestId("answer-diff-panel");
      await diffDlg.waitFor({ state: "visible", timeout: 3000 });
      await verifyModalFocusTrap(page, diffDlg, "AnswerDiffPanel");
      await page.keyboard.press("Escape");
      await diffDlg.waitFor({ state: "hidden", timeout: 3000 });
      summary.dialogsTested++;
      summary.totalActions++;
    }

    // ------------------------------------------------------------------
    // Phase D: Slow / Error / Normal mock flip stress test
    // ------------------------------------------------------------------
    await page.evaluate(() => {
      window.__CAREER_DRILL_PREVIEW__.jumpToQuestion("Q-003");
      window.__CAREER_DRILL_PREVIEW__.setMockMode("slow");
      window.__CAREER_DRILL_PREVIEW__.setMockDelayMs(700);
    });
    await page.locator("textarea.cd-textarea").first().fill("冒烟先卡提测门禁，回归保历史核心主干。");
    const submitBtn = page.getByRole("button", { name: /提交/ }).first();
    await submitBtn.click();
    summary.mockFlips++;
    summary.totalActions++;

    // Mid-flight tab thrash
    await clickTabById(page, "bank");
    await clickTabById(page, "history");
    await clickTabById(page, "studio");

    // Flip to error mode and submit another question
    await page.evaluate(() => {
      window.__CAREER_DRILL_PREVIEW__.jumpToQuestion("Q-004");
      window.__CAREER_DRILL_PREVIEW__.setMockMode("error");
    });
    await page.locator("textarea.cd-textarea").first().fill("缺陷单含复现步骤、环境版本、日志录屏与严重度。");
    await page.getByRole("button", { name: /提交/ }).first().click();
    await page.waitForTimeout(300);
    summary.mockFlips++;
    summary.totalActions++;

    // Restore normal mode and let queues settle
    await page.evaluate(() => {
      window.__CAREER_DRILL_PREVIEW__.setMockMode("normal");
      window.__CAREER_DRILL_PREVIEW__.setMockDelayMs(80);
    });
    await page.waitForTimeout(1000);
    summary.mockFlips++;
    summary.totalActions++;

    // ------------------------------------------------------------------
    // Phase E: ECharts Canvas Leak Sweep (>= 4 rounds)
    // ------------------------------------------------------------------
    for (let round = 0; round < 4; round++) {
      await clickTabById(page, "analytics");
      await page.waitForTimeout(220);
      const insideCount = await page.evaluate(
        () => document.querySelectorAll("canvas").length
      );
      summary.analyticsMaxCanvases = Math.max(
        summary.analyticsMaxCanvases,
        insideCount
      );
      assert.ok(
        insideCount <= 4,
        `Analytics tab canvas leak on round ${round + 1}: found ${insideCount} (> 4)`
      );

      await clickTabById(page, round % 2 === 0 ? "studio" : "bank");
      await page.waitForTimeout(200);
      const outsideCount = await page.evaluate(
        () => document.querySelectorAll("canvas").length
      );
      assert.equal(
        outsideCount,
        0,
        `Canvas leaked after leaving analytics on round ${round + 1}: found ${outsideCount}`
      );
      summary.totalActions += 2;
    }

    // ------------------------------------------------------------------
    // Phase F: Seeded random chaos walk (3 rounds)
    // ------------------------------------------------------------------
    for (let round = 0; round < 3; round++) {
      const steps = 10;
      for (let s = 0; s < steps; s++) {
        const roll = rng();
        if (roll < 0.55) {
          await page.evaluate(() => {
            if (window.__CAREER_DRILL_PREVIEW__.getViewMode() !== "workspace") {
              window.__CAREER_DRILL_PREVIEW__.setViewMode("workspace");
            }
          });
          await page.waitForTimeout(50);
          const t = ALT_TAB_ORDER[Math.floor(rng() * ALT_TAB_ORDER.length)];
          await clickTabById(page, t);
          summary.tabsVisited++;
        } else if (roll < 0.72) {
          const p = THEME_PRESETS[Math.floor(rng() * THEME_PRESETS.length)];
          const m = THEME_MODES[Math.floor(rng() * THEME_MODES.length)];
          await page.evaluate(
            ({ preset, mode }) => {
              window.__CAREER_DRILL_PREVIEW__.setThemePreset(preset);
              window.__CAREER_DRILL_PREVIEW__.setTheme(mode);
            },
            { preset: p, mode: m }
          );
          summary.themeVariantsChecked++;
        } else if (roll < 0.85) {
          const vm = rng() < 0.5 ? "sidebar" : "workspace";
          await page.evaluate((v) => {
            window.__CAREER_DRILL_PREVIEW__.setViewMode(v);
          }, vm);
          await page.waitForTimeout(50);
          summary.viewSwitches++;
        } else {
          await page.keyboard.press("?");
          await page.waitForTimeout(40);
          await page.keyboard.press("Escape");
          await page.waitForTimeout(40);
          summary.shortcutBursts += 2;
        }
        summary.totalActions++;
      }
    }

    // Final settle: workspace / studio / clean canvas count
    await page.evaluate(() => {
      window.__CAREER_DRILL_PREVIEW__.setViewMode("workspace");
      window.__CAREER_DRILL_PREVIEW__.setThemePreset("porcelain");
      window.__CAREER_DRILL_PREVIEW__.setTheme("light");
    });
    await page.keyboard.press("Escape");
    await clickTabById(page, "studio");
    await page.waitForTimeout(250);
    summary.finalCanvasCount = await page.evaluate(
      () => document.querySelectorAll("canvas").length
    );

    // ------------------------------------------------------------------
    // Hard Assertions
    // ------------------------------------------------------------------
    assert.equal(
      consoleErrors.length,
      0,
      `console.error detected (${consoleErrors.length}): ${consoleErrors.join(" | ")}`
    );
    assert.equal(
      pageErrors.length,
      0,
      `pageerror detected (${pageErrors.length}): ${pageErrors.join(" | ")}`
    );
    assert.equal(
      nativeDialogs.length,
      0,
      `Native browser dialog detected: ${nativeDialogs.join(" | ")}`
    );
    assert.equal(
      summary.finalCanvasCount,
      0,
      `Leaked canvas remaining on studio tab: ${summary.finalCanvasCount}`
    );

    if (VAULT_AVAILABLE && beforeSnapshot) {
      const afterSnapshot = collectVaultSnapshot(VAULT_DIR);
      assert.deepEqual(
        afterSnapshot,
        beforeSnapshot,
        "READ-ONLY VIOLATION: 职业OS/ vault SHA-256 drift detected!"
      );
      summary.vaultCheck = `PASS (${afterSnapshot.length} files, 0 byte drift)`;
    }

    summary.durationMs = Date.now() - startedAt;
    console.log(JSON.stringify({ status: "PASS", ...summary }, null, 2));
  } finally {
    if (browser) await browser.close().catch(() => {});
    if (serverProc) serverProc.kill();
  }
}

main().catch((err) => {
  console.error("[chaos] FAILED:", err);
  process.exit(1);
});

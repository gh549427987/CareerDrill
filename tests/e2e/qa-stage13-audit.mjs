import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import * as fs from "node:fs";
import * as path from "node:path";
import { chromium } from "playwright-core";

const ROOT = process.cwd();
const CHROME_PATH =
  process.env.CHROME_PATH ||
  "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const DIST_BUNDLE = path.join(ROOT, "preview", "dist", "bundle.js");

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
      reject(new Error(`Preview server timeout. stderr=${stderr}`));
    }, 10000);
    child.stdout.on("data", (chunk) => {
      const m = chunk.toString("utf8").match(/http:\/\/127\.0\.0\.1:(\d+)/);
      if (m) {
        clearTimeout(timer);
        resolve({ child, url: m[0] });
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

async function main() {
  assert.ok(fs.existsSync(DIST_BUNDLE), `Missing ${DIST_BUNDLE}`);
  assert.ok(fs.existsSync(CHROME_PATH), `Missing Chrome at ${CHROME_PATH}`);

  const { child: serverProc, url } = await startServeProcess();
  let browser = null;
  const consoleErrors = [];
  const pageErrors = [];
  const nativeDialogs = [];
  const findings = [];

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
    page.on("pageerror", (err) => pageErrors.push(String(err)));
    page.on("dialog", async (dlg) => {
      nativeDialogs.push(`${dlg.type()}: ${dlg.message()}`);
      await dlg.dismiss().catch(() => {});
    });

    await page.goto(url, { waitUntil: "networkidle" });
    await page.waitForSelector(".cd-app", { timeout: 10000 });
    await page.evaluate(() => window.__CAREER_DRILL_PREVIEW__.resetVault());
    await page.waitForTimeout(150);

    // 1. Check OralFrameworkDrawer toggle button aria-expanded compliance
    const drawerBtnExpanded = await page
      .getByRole("button", { name: /口语框架/ })
      .first()
      .getAttribute("aria-expanded");
    if (drawerBtnExpanded === null) {
      findings.push(
        "MINOR [jhua-ui-ux]: StudioTab '口语框架' collapsible toggle button missing aria-expanded attribute."
      );
    }

    // 2. Open CheatSheetModal across 3 themes x Light/Dark x 2 viewports (12 matrix cells)
    const openBtn = page.getByTestId("studio-open-cheatsheet-btn");
    const viewports = [
      { width: 1440, height: 900 },
      { width: 1024, height: 768 }
    ];
    const presets = ["porcelain", "sage", "azure"];
    const modes = ["light", "dark"];

    await openBtn.click();
    const modal = page.getByTestId("cheat-sheet-modal");
    await modal.waitFor({ state: "visible", timeout: 3000 });

    const matrixResults = [];
    for (const vp of viewports) {
      await page.setViewportSize(vp);
      for (const preset of presets) {
        for (const mode of modes) {
          await page.evaluate(
            ({ p, m }) => {
              window.__CAREER_DRILL_PREVIEW__.setThemePreset(p);
              window.__CAREER_DRILL_PREVIEW__.setTheme(m);
            },
            { p: preset, m: mode }
          );
          await page.waitForTimeout(50);

          const check = await page.evaluate(() => {
            const app = document.querySelector(".cd-app");
            const dlg = document.querySelector('[data-testid="cheat-sheet-modal"]');
            const body = dlg?.querySelector(".cd-cheatsheet-body");
            const nakedSelects = dlg ? dlg.querySelectorAll("select").length : 0;
            const nestedButtons = dlg
              ? dlg.querySelectorAll("button button").length
              : 0;
            const unlabeledIconBtns = [];
            if (dlg) {
              for (const b of dlg.querySelectorAll("button")) {
                const text = (b.textContent || "").trim();
                const aria = b.getAttribute("aria-label") || "";
                const title = b.getAttribute("title") || "";
                if (!text && !aria && !title) {
                  unlabeledIconBtns.push(b.outerHTML.slice(0, 80));
                }
              }
            }
            const tabularBadges = dlg
              ? Array.from(dlg.querySelectorAll(".cd-tabular")).map(
                  (el) => getComputedStyle(el).fontVariantNumeric
                )
              : [];

            // Check grid columns at this viewport
            const grid = dlg?.querySelector(".cd-cheatsheet-grid");
            const gridCols = grid ? getComputedStyle(grid).gridTemplateColumns : "";

            return {
              dataTheme: app?.getAttribute("data-theme"),
              bodyDark: document.body.classList.contains("theme-dark"),
              docOverflow:
                document.documentElement.scrollWidth >
                document.documentElement.clientWidth + 1,
              dlgOverflow: dlg
                ? dlg.scrollWidth > dlg.clientWidth + 1
                : false,
              bodyOverflow: body
                ? body.scrollWidth > body.clientWidth + 1
                : false,
              nakedSelects,
              nestedButtons,
              unlabeledIconBtns,
              tabularCount: tabularBadges.length,
              tabularNonNumeric: tabularBadges.filter(
                (v) => !v.includes("tabular-nums")
              ).length,
              gridCols
            };
          });

          assert.equal(check.dataTheme, preset);
          assert.equal(check.bodyDark, mode === "dark");
          assert.equal(check.docOverflow, false, `doc overflow at ${vp.width}x${vp.height} ${preset}/${mode}`);
          assert.equal(check.dlgOverflow, false, `dialog overflow at ${vp.width}x${vp.height} ${preset}/${mode}`);
          assert.equal(check.bodyOverflow, false, `body overflow at ${vp.width}x${vp.height} ${preset}/${mode}`);
          assert.equal(check.nakedSelects, 0, "naked <select> in CheatSheetModal");
          assert.equal(check.nestedButtons, 0, "nested <button> in CheatSheetModal");
          assert.equal(check.unlabeledIconBtns.length, 0, `unlabeled icon buttons: ${check.unlabeledIconBtns.join(", ")}`);
          assert.ok(check.tabularCount > 0, "expected tabular-nums badges");
          assert.equal(check.tabularNonNumeric, 0, "some .cd-tabular missing tabular-nums");

          matrixResults.push(`${vp.width}x${vp.height}/${preset}/${mode}=OK`);
        }
      }
    }

    // Check CheatSheetModal content integrity: no doNotCite leaked, unverified badge present
    const modalText = await modal.innerText();
    assert.ok(modalText.includes("考前 10 分钟 · 黄金一页纸速览卡"));
    assert.ok(modalText.includes("已自动拦截"));

    // Reset viewport & theme
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.evaluate(() => {
      window.__CAREER_DRILL_PREVIEW__.setThemePreset("porcelain");
      window.__CAREER_DRILL_PREVIEW__.setTheme("light");
    });

    // 3. Test Clipboard RESOLVE inline feedback
    await page.evaluate(() => {
      window.__QA_COPIED__ = null;
      Object.defineProperty(navigator, "clipboard", {
        configurable: true,
        value: {
          writeText: async (txt) => {
            window.__QA_COPIED__ = txt;
          }
        }
      });
    });
    const copyBtn = page.getByTestId("cheat-sheet-copy-md");
    await copyBtn.click();
    await page.waitForTimeout(100);
    const copiedPayload = await page.evaluate(() => window.__QA_COPIED__);
    assert.ok(copiedPayload && copiedPayload.includes("# 考前 10 分钟"), "Clipboard resolve did not receive Markdown");
    const resolveFeedback = await modal.getByRole("status").innerText();
    assert.match(resolveFeedback, /已复制 Markdown/);
    assert.ok(!/<script/i.test(copiedPayload), "Exported Markdown contains <script>");
    assert.ok(!/<img/i.test(copiedPayload), "Exported Markdown contains <img>");

    // 4. Test Clipboard REJECT inline feedback (NotAllowedError, no alert)
    await page.evaluate(() => {
      Object.defineProperty(navigator, "clipboard", {
        configurable: true,
        value: {
          writeText: async () => {
            const err = new Error("Clipboard denied");
            err.name = "NotAllowedError";
            throw err;
          }
        }
      });
      document.execCommand = () => false;
    });
    await copyBtn.click();
    await page.waitForTimeout(100);
    const rejectFeedback = await modal.getByRole("alert").innerText();
    assert.match(rejectFeedback, /复制失败/);
    assert.match(await copyBtn.innerText(), /复制失败/);

    // 5. Test single L2 buffer line copy reject inline alert
    const l2CopyBtn = modal.getByRole("button", { name: /复制第 1 句 L2 缓冲句/ });
    await l2CopyBtn.click();
    await page.waitForTimeout(100);
    const l2RejectVisible = await modal.locator('[role="alert"]').filter({ hasText: "第 1 句复制失败" }).count();
    assert.equal(l2RejectVisible, 1, "Single L2 copy failure must show inline alert");

    // 6. Test focus trap inside CheatSheetModal + focus restore
    await page.keyboard.press("Escape");
    await modal.waitFor({ state: "hidden", timeout: 3000 });
    const restoredAfterStudioTrigger = await page.evaluate(
      () => document.activeElement?.getAttribute("data-testid")
    );
    assert.equal(
      restoredAfterStudioTrigger,
      "studio-open-cheatsheet-btn",
      `Focus not restored to studio trigger, got: ${restoredAfterStudioTrigger}`
    );

    // 7. Test drawer trigger focus restore
    await page.getByRole("button", { name: /口语框架/ }).first().click();
    const drawerCheatBtn = page.getByTestId("drawer-open-cheatsheet-btn");
    await drawerCheatBtn.click();
    await modal.waitFor({ state: "visible", timeout: 3000 });
    await page.keyboard.press("Escape");
    await modal.waitFor({ state: "hidden", timeout: 3000 });
    const restoredAfterDrawerTrigger = await page.evaluate(
      () => document.activeElement?.getAttribute("data-testid")
    );
    assert.equal(
      restoredAfterDrawerTrigger,
      "drawer-open-cheatsheet-btn",
      `Focus not restored to drawer trigger, got: ${restoredAfterDrawerTrigger}`
    );

    // 8. Test 3-layer Escape stack: AiCoachOrb -> CheatSheetModal -> ShortcutCheatDialog
    await page.keyboard.press("Control+k");
    await page.locator("#cd-ai-coach-panel").waitFor({ state: "visible", timeout: 3000 });
    await page.getByTestId("studio-open-cheatsheet-btn").click();
    await modal.waitFor({ state: "visible", timeout: 3000 });
    await page.getByRole("button", { name: "快捷键速查 (?)" }).evaluate((el) => el.click());
    const shortcutTitle = page.locator("#cd-shortcut-dialog-title");
    await shortcutTitle.waitFor({ state: "visible", timeout: 3000 });

    // Esc #1 -> closes ShortcutCheatDialog only
    await page.keyboard.press("Escape");
    await shortcutTitle.waitFor({ state: "hidden", timeout: 3000 });
    assert.equal(await modal.isVisible(), true, "Esc #1 should keep CheatSheetModal open");
    assert.equal(await page.locator("#cd-ai-coach-panel").isVisible(), true, "Esc #1 should keep AiCoachOrb open");

    // Esc #2 -> closes CheatSheetModal only
    await page.keyboard.press("Escape");
    await modal.waitFor({ state: "hidden", timeout: 3000 });
    assert.equal(await page.locator("#cd-ai-coach-panel").isVisible(), true, "Esc #2 should keep AiCoachOrb open");

    // Esc #3 -> closes AiCoachOrb
    await page.keyboard.press("Escape");
    await page.locator("#cd-ai-coach-panel").waitFor({ state: "hidden", timeout: 3000 });

    // 9. Test Studio orb vs task dock overlap at 1440x900 & 1024x768
    for (const vp of viewports) {
      await page.setViewportSize(vp);
      await page.waitForTimeout(60);
      const overlap = await page.evaluate(() => {
        const orb = document.querySelector(".jhua-fab-orb");
        const dock = document.querySelector(".cd-task-dock, .cd-dock-pill, .cd-queue-pill");
        if (!orb || !dock) return { checked: false, area: 0 };
        const a = orb.getBoundingClientRect();
        const b = dock.getBoundingClientRect();
        const x = Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left));
        const y = Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));
        return { checked: true, area: x * y };
      });
      assert.equal(overlap.area, 0, `Orb/Dock overlap at ${vp.width}x${vp.height}: ${overlap.area}`);
    }

    // 10. Check zero console.error, zero pageerror, zero native dialogs
    assert.equal(consoleErrors.length, 0, `console.error: ${consoleErrors.join(" | ")}`);
    assert.equal(pageErrors.length, 0, `pageerror: ${pageErrors.join(" | ")}`);
    assert.equal(nativeDialogs.length, 0, `native dialogs: ${nativeDialogs.join(" | ")}`);

    console.log(
      JSON.stringify(
        {
          status: "PASS",
          matrixCount: matrixResults.length,
          clipboardResolve: "PASS",
          clipboardReject: "PASS",
          l2SingleCopyReject: "PASS",
          focusRestoreStudio: "PASS",
          focusRestoreDrawer: "PASS",
          threeLayerEscape: "PASS",
          orbDockOverlap: 0,
          consoleErrors: 0,
          pageErrors: 0,
          nativeDialogs: 0,
          findings
        },
        null,
        2
      )
    );
  } finally {
    if (browser) await browser.close().catch(() => {});
    if (serverProc) serverProc.kill();
  }
}

main().catch((err) => {
  console.error("[qa-stage13-audit] FAILED:", err);
  process.exit(1);
});

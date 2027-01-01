import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import * as fs from "node:fs";
import * as path from "node:path";
import { chromium } from "playwright-core";

const ROOT = process.cwd();
const CHROME_PATH =
  process.env.CHROME_PATH ||
  "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";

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
      reject(new Error(`Timed out waiting for preview server: ${stderr}`));
    }, 10000);
    child.stdout.on("data", (chunk) => {
      const text = chunk.toString("utf8");
      const m = text.match(/http:\/\/127\.0\.0\.1:(\d+)/);
      if (m) {
        clearTimeout(timer);
        resolve({ child, port: Number(m[1]), url: m[0] });
      }
    });
    child.stderr.on("data", (c) => (stderr += c.toString("utf8")));
    child.once("exit", (code) => {
      clearTimeout(timer);
      reject(new Error(`Preview server exited early ${code}: ${stderr}`));
    });
  });
}

const findings = [];

async function main() {
  assert.ok(fs.existsSync(CHROME_PATH), `Chrome missing: ${CHROME_PATH}`);
  const server = await startServeProcess();
  let browser;
  const consoleErrors = [];
  const pageErrors = [];
  const dialogs = [];

  try {
    browser = await chromium.launch({
      executablePath: CHROME_PATH,
      headless: true,
      args: ["--no-sandbox", "--disable-gpu"]
    });
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await context.newPage();

    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });
    page.on("pageerror", (err) => pageErrors.push(String(err)));
    page.on("dialog", async (d) => {
      dialogs.push(d.message());
      await d.dismiss();
    });

    await page.goto(server.url, { waitUntil: "networkidle" });
    await page.locator(".cd-workspace-shell").waitFor({ state: "visible", timeout: 10000 });

    // 1) IME isComposing Escape safety on ShortcutCheatDialog
    const shortcutBtn = page.getByRole("button", { name: "快捷键速查 (?)" });
    await shortcutBtn.click();
    const shortcutDlg = page.locator(".cd-shortcut-dialog");
    await shortcutDlg.waitFor({ state: "visible", timeout: 3000 });
    await page.waitForTimeout(80);
    await page.evaluate(() => {
      const ev = new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true });
      Object.defineProperty(ev, "isComposing", { get: () => true });
      window.dispatchEvent(ev);
    });
    await page.waitForTimeout(80);
    assert.equal(await shortcutDlg.isVisible(), true, "IME isComposing Escape MUST NOT close ShortcutCheatDialog");
    // Now real Escape closes and restores focus
    await page.keyboard.press("Escape");
    await shortcutDlg.waitFor({ state: "hidden", timeout: 3000 });
    await page.waitForTimeout(60);
    assert.equal(
      await shortcutBtn.evaluate((el) => document.activeElement === el),
      true,
      "ShortcutCheatDialog Escape must restore focus to opener"
    );
    console.log("[adv-e2e] ShortcutCheatDialog IME Esc & restore OK");

    // 2) AnswerDiffPanel opened from HistoryReviewTab + IME Esc + CustomSelect Esc interaction
    await page.evaluate(() => {
      window.__CAREER_DRILL_PREVIEW__.seedStreakProgressFixture();
    });
    await page.getByRole("tab", { name: "作答记录" }).click();
    const diffBtn = page.getByRole("button", { name: /对比演进/ }).first();
    await diffBtn.waitFor({ state: "visible", timeout: 3000 });
    await diffBtn.click();
    const diffPanel = page.getByTestId("answer-diff-panel");
    await diffPanel.waitFor({ state: "visible", timeout: 3000 });
    await page.waitForTimeout(80);

    // Verify IME isComposing Escape does NOT close AnswerDiffPanel
    await page.evaluate(() => {
      const ev = new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true });
      Object.defineProperty(ev, "isComposing", { get: () => true });
      window.dispatchEvent(ev);
    });
    await page.waitForTimeout(80);
    assert.equal(await diffPanel.isVisible(), true, "IME isComposing Escape MUST NOT close AnswerDiffPanel");

    // Cycle Tab / Shift+Tab inside AnswerDiffPanel from HistoryReviewTab
    for (let i = 0; i < 12; i++) {
      await page.keyboard.press("Tab");
      const inside = await page.evaluate(() =>
        Boolean(document.querySelector('[data-testid="answer-diff-panel"]')?.contains(document.activeElement))
      );
      assert.equal(inside, true, `History->AnswerDiffPanel Tab #${i + 1} leaked`);
    }
    for (let i = 0; i < 12; i++) {
      await page.keyboard.press("Shift+Tab");
      const inside = await page.evaluate(() =>
        Boolean(document.querySelector('[data-testid="answer-diff-panel"]')?.contains(document.activeElement))
      );
      assert.equal(inside, true, `History->AnswerDiffPanel Shift+Tab #${i + 1} leaked`);
    }

    // REAL-BROWSER CHECK: Open CustomSelect inside AnswerDiffPanel, press Tab (must stay inside) & press Escape!
    const selTrigger = diffPanel.locator(".cd-select-trigger").first();
    await selTrigger.click();
    const listbox = diffPanel.locator(".cd-select-popover");
    await listbox.waitFor({ state: "visible", timeout: 3000 });
    await page.keyboard.press("Tab");
    const insideWithSelectOpen = await page.evaluate(() =>
      Boolean(document.querySelector('[data-testid="answer-diff-panel"]')?.contains(document.activeElement))
    );
    assert.equal(insideWithSelectOpen, true, "Tab with CustomSelect open leaked outside AnswerDiffPanel");

    // Now press Escape while CustomSelect dropdown is open!
    await page.keyboard.press("Escape");
    await page.waitForTimeout(100);
    const panelStillVisible = await diffPanel.isVisible();
    const listboxStillVisible = (await listbox.count()) > 0 && (await listbox.isVisible());
    if (!panelStillVisible) {
      findings.push({
        id: "QA11-01",
        severity: "MAJOR",
        desc: "Pressing Escape while a CustomSelect dropdown is open inside AnswerDiffPanel closes the ENTIRE AnswerDiffPanel dialog instead of only closing the open dropdown listbox (capture-phase useDialogFocusTrap intercepts Escape before CustomSelect's document bubble listener)."
      });
      console.log("[adv-e2e] REPRODUCED QA11-01: Escape closed entire AnswerDiffPanel while CustomSelect was open!");
    } else {
      assert.equal(listboxStillVisible, false, "Dropdown should close on Escape");
      await page.keyboard.press("Escape");
      await diffPanel.waitFor({ state: "hidden", timeout: 3000 });
      console.log("[adv-e2e] CustomSelect Escape layered cleanly");
    }

    // Re-open from HistoryReviewTab and confirm plain Escape restores focus to that exact button
    if (await diffPanel.isVisible()) {
      await page.keyboard.press("Escape");
      await diffPanel.waitFor({ state: "hidden", timeout: 3000 });
    }
    await diffBtn.click();
    await diffPanel.waitFor({ state: "visible", timeout: 3000 });
    await page.waitForTimeout(80);
    await page.keyboard.press("Escape");
    await diffPanel.waitFor({ state: "hidden", timeout: 3000 });
    await page.waitForTimeout(80);
    assert.equal(
      await diffBtn.evaluate((el) => document.activeElement === el),
      true,
      "Closing AnswerDiffPanel opened from HistoryReviewTab must restore focus to its opener button"
    );
    console.log("[adv-e2e] HistoryReviewTab -> AnswerDiffPanel focus trap & restore OK");

    // 3) Invalid requestWorkspaceTab does NOT crash or switch tabs
    await page.getByRole("tab", { name: "经验与校准" }).click();
    await page.waitForTimeout(100);
    await page.evaluate(() => {
      window.__CAREER_DRILL_PREVIEW__.requestWorkspaceTab("__proto__");
      window.__CAREER_DRILL_PREVIEW__.requestWorkspaceTab("INVALID_TAB");
      window.__CAREER_DRILL_PREVIEW__.requestWorkspaceTab("");
    });
    await page.waitForTimeout(120);
    assert.equal(
      await page.getByRole("tab", { name: "经验与校准" }).getAttribute("aria-selected"),
      "true",
      "Invalid requestWorkspaceTab values must not switch active tab"
    );
    console.log("[adv-e2e] Invalid requestWorkspaceTab guard OK");

    // 4) JD state survives Bank -> Studio -> History -> Bank
    await page.getByRole("tab", { name: "题库总览" }).click();
    await page.waitForTimeout(120);
    const jdCard = page.getByTestId("jd-prep-panel");
    await jdCard.waitFor({ state: "visible", timeout: 3000 });
    const jdToggle = jdCard.locator('button[aria-expanded]').first();
    if ((await jdToggle.getAttribute("aria-expanded")) === "false") {
      await jdToggle.click();
      await page.waitForTimeout(150);
    }
    const presetBtn = jdCard.getByRole("button", { name: /Track B|XR|智能硬件/ }).first();
    let clickedPreset = false;
    if ((await presetBtn.count()) > 0) {
      await presetBtn.click();
      clickedPreset = true;
      await page.waitForTimeout(100);
    }
    const jdTextarea = jdCard.locator("textarea.cd-jd-textarea").first();
    const sentinel = "\n[QA11_PERSIST_CHECK_智能硬件测试]";
    await jdTextarea.fill((await jdTextarea.inputValue()) + sentinel);
    const savedBefore = await jdTextarea.inputValue();

    await page.getByRole("tab", { name: "刷题工作台" }).click();
    await page.waitForTimeout(100);
    await page.getByRole("tab", { name: "作答记录" }).click();
    await page.waitForTimeout(100);
    await page.getByRole("tab", { name: "题库总览" }).click();
    await page.waitForTimeout(120);
    const savedAfter = await jdTextarea.inputValue();
    assert.equal(savedAfter, savedBefore, "jdText must survive Bank -> Studio -> History -> Bank");
    if (clickedPreset) {
      const pressedState = await presetBtn.getAttribute("aria-pressed");
      console.log(`[adv-e2e] JD preset aria-pressed after round-trip: ${pressedState}`);
    }
    console.log("[adv-e2e] JD state round-trip persistence OK");

    // 5) Full DOM & layout matrix across extracted tabs x 3 themes x Light/Dark x 2 viewports
    const tabs = ["刷题工作台", "作答记录", "题库总览", "数据仪表盘", "经验与校准"];
    const themes = ["porcelain", "sage", "azure"];
    const viewports = [
      { width: 1440, height: 900 },
      { width: 1024, height: 768 }
    ];
    let matrixCount = 0;

    for (const vp of viewports) {
      await page.setViewportSize(vp);
      for (const mode of ["light", "dark"]) {
        await page.evaluate((m) => {
          document.body.classList.toggle("theme-dark", m === "dark");
          document.body.classList.toggle("theme-light", m === "light");
        }, mode);
        for (const theme of themes) {
          await page.locator(`[data-theme-option="${theme}"]`).click();
          await page.waitForTimeout(40);
          for (const tabName of tabs) {
            await page.getByRole("tab", { name: tabName }).click();
            await page.waitForTimeout(60);
            const audit = await page.evaluate(() => {
              const scrollEl = document.querySelector(".cd-workspace-scroll");
              const htmlOverflow = document.documentElement.scrollWidth - document.documentElement.clientWidth;
              const bodyOverflow = scrollEl ? scrollEl.scrollWidth - scrollEl.clientWidth : 0;
              const nakedSelects = document.querySelectorAll("select").length;
              const unlabeledIconBtns = Array.from(document.querySelectorAll("button"))
                .filter((b) => {
                  const text = (b.textContent || "").trim();
                  if (text.length > 0) return false;
                  return !b.getAttribute("aria-label") && !b.getAttribute("title");
                })
                .map((b) => b.outerHTML.slice(0, 120));
              // Check floating orb vs task dock overlap
              const orb = document.querySelector(".cd-coach-orb-btn, button[aria-controls='cd-ai-coach-panel']");
              const dock = document.querySelector(".cd-dock");
              let overlapArea = 0;
              if (orb && dock) {
                const r1 = orb.getBoundingClientRect();
                const r2 = dock.getBoundingClientRect();
                if (r1.width > 0 && r2.width > 0) {
                  const x = Math.max(0, Math.min(r1.right, r2.right) - Math.max(r1.left, r2.left));
                  const y = Math.max(0, Math.min(r1.bottom, r2.bottom) - Math.max(r1.top, r2.top));
                  overlapArea = x * y;
                }
              }
              return { htmlOverflow, bodyOverflow, nakedSelects, unlabeledIconBtns, overlapArea };
            });
            assert.equal(audit.nakedSelects, 0, `Naked <select> on ${tabName}/${theme}/${mode}/${vp.width}`);
            assert.deepEqual(audit.unlabeledIconBtns, [], `Unlabeled icon btns on ${tabName}: ${JSON.stringify(audit.unlabeledIconBtns)}`);
            assert.equal(audit.overlapArea, 0, `Orb/Dock overlap on ${tabName}/${theme}/${mode}/${vp.width}`);
            if (audit.htmlOverflow > 1 || audit.bodyOverflow > 1) {
              findings.push({
                id: "QA11-OVERFLOW",
                severity: "MAJOR",
                desc: `Overflow on ${tabName} (${theme}/${mode}/${vp.width}x${vp.height}): html=${audit.htmlOverflow}, body=${audit.bodyOverflow}`
              });
            }
            matrixCount++;
          }
        }
      }
    }
    console.log(`[adv-e2e] Audited ${matrixCount} matrix cells (5 tabs x 3 themes x 2 modes x 2 viewports)`);

    // 6) Check console/page errors & native dialogs
    assert.deepEqual(dialogs, [], `Unexpected native dialogs: ${JSON.stringify(dialogs)}`);
    assert.deepEqual(consoleErrors, [], `Console errors: ${JSON.stringify(consoleErrors)}`);
    assert.deepEqual(pageErrors, [], `Page errors: ${JSON.stringify(pageErrors)}`);

    console.log("[adv-e2e] FINDINGS:", JSON.stringify(findings, null, 2));
  } finally {
    if (browser) await browser.close();
    server.child.kill();
  }
}

main().catch((err) => {
  console.error("[adv-e2e] FAILED:", err);
  process.exit(1);
});

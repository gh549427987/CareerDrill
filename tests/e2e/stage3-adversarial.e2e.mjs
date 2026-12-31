import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import * as fs from "node:fs";
import * as path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..", "..");
const CHROME_PATH = "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";

async function startServer() {
  const child = spawn(process.execPath, [path.join(ROOT, "preview", "serve.mjs")], {
    env: { ...process.env, PORT: "0" },
    stdio: ["ignore", "pipe", "pipe"]
  });
  return new Promise((resolve, reject) => {
    let out = "";
    const timer = setTimeout(() => {
      child.kill();
      reject(new Error(`Server startup timeout. Output: ${out}`));
    }, 8000);
    child.stdout.on("data", (chunk) => {
      out += chunk.toString("utf8");
      const m = out.match(/http:\/\/127\.0\.0\.1:(\d+)/);
      if (m) {
        clearTimeout(timer);
        resolve({ child, url: m[0] });
      }
    });
    child.stderr.on("data", (chunk) => {
      out += chunk.toString("utf8");
    });
    child.on("error", (err) => {
      clearTimeout(timer);
      reject(err);
    });
  });
}

async function waitForMockDone(page, expectedCount) {
  await page.waitForFunction(
    (n) => {
      const cards = document.querySelectorAll('[data-testid="english-l2-tab"] .cd-eval-card');
      return cards.length >= n;
    },
    expectedCount,
    { timeout: 10000 }
  );
}

async function main() {
  assert.ok(fs.existsSync(CHROME_PATH), `Chrome not found at ${CHROME_PATH}`);
  const { child, url } = await startServer();
  let browser;
  const findings = [];
  const consoleErrors = [];
  const pageErrors = [];
  const externalRequests = [];

  try {
    browser = await chromium.launch({
      executablePath: CHROME_PATH,
      headless: true,
      args: ["--no-sandbox", "--disable-gpu"]
    });
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await context.newPage();

    page.on("dialog", async (d) => {
      findings.push({ severity: "BLOCKER", id: "NATIVE_DIALOG", detail: `Unexpected dialog: ${d.type()} ${d.message()}` });
      await d.dismiss();
    });
    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });
    page.on("pageerror", (err) => pageErrors.push(err.message));
    page.on("request", (req) => {
      const u = req.url();
      if (!u.startsWith("http://127.0.0.1") && !u.startsWith("data:") && !u.startsWith("blob:")) {
        externalRequests.push(u);
      }
    });

    await page.goto(url, { waitUntil: "networkidle" });
    await page.waitForSelector(".cd-workspace-shell", { timeout: 10000 });
    await page.evaluate(() => {
      window.__CAREER_DRILL_PREVIEW__.setMockDelayMs(150);
      window.__CAREER_DRILL_PREVIEW__.setMockMode("normal");
      return window.__CAREER_DRILL_PREVIEW__.resetVault();
    });
    await page.waitForTimeout(200);

    // Open 外企英语 tab
    await page.getByRole("tab", { name: /外企英语/ }).click();
    await page.getByTestId("english-l2-tab").waitFor({ timeout: 5000 });

    // Select Q-087
    await page.getByRole("button", { name: "外企行为面 Q-086~Q-100" }).click();
    await page.locator(".cd-l2-deck-item", { hasText: "Q-087" }).click();
    await page.waitForTimeout(200);

    // 1. Verify SmoothCollapse aria-expanded + aria-controls targets exist
    const collapseChecks = await page.evaluate(() => {
      const triggers = Array.from(document.querySelectorAll('[data-testid="english-l2-tab"] button[aria-expanded]'));
      return triggers.map((btn) => {
        const ctrlId = btn.getAttribute("aria-controls");
        const target = ctrlId ? document.getElementById(ctrlId) : null;
        return {
          text: btn.textContent?.trim().slice(0, 40),
          ariaExpanded: btn.getAttribute("aria-expanded"),
          ariaControls: ctrlId,
          targetExists: Boolean(target),
          targetDataOpen: target?.getAttribute("data-open") ?? null
        };
      });
    });
    for (const c of collapseChecks) {
      if (!c.ariaControls || !c.targetExists) {
        findings.push({ severity: "MAJOR", id: "ARIA_CONTROLS_BROKEN", detail: JSON.stringify(c) });
      }
    }

    // Check computed font-variant-numeric on .cd-tabular elements
    const tabularInfo = await page.evaluate(() => {
      const els = Array.from(document.querySelectorAll('[data-testid="english-l2-tab"] .cd-tabular'));
      const nonTabular = els.filter((el) => !getComputedStyle(el).fontVariantNumeric.includes("tabular-nums"));
      return { total: els.length, nonTabularCount: nonTabular.length };
    });

    // 2. Check 3 progressive modes + aria-expanded sync
    const modeStates = {};
    for (const mode of ["bilingual", "cue-cards", "blind"]) {
      await page.locator(`button[data-l2-step="${mode}"]`).click();
      await page.waitForTimeout(280);
      modeStates[mode] = await page.evaluate(() => ({
        bilingualExpanded: document.querySelector('[data-testid="english-l2-tab"] button[aria-controls^="cd-l2-bilingual-"]')?.getAttribute("aria-expanded"),
        cueExpanded: document.querySelector('[data-testid="english-l2-tab"] button[aria-controls^="cd-l2-cues-"]')?.getAttribute("aria-expanded")
      }));
    }

    // 3. Phrase copy ok + reject + insert + undo + XSS safety
    await page.locator('button[data-l2-step="bilingual"]').click();
    await page.getByRole("button", { name: /L2 句式库与救命缓冲句/ }).click();
    await page.waitForTimeout(280);

    await page.evaluate(() => {
      window.__CD_COPIED__ = [];
      Object.defineProperty(navigator, "clipboard", {
        configurable: true,
        value: { writeText: async (t) => window.__CD_COPIED__.push(t) }
      });
    });
    const firstFrame = page.locator(".cd-l2-frame-item").first();
    await firstFrame.getByRole("button", { name: "复制" }).click();
    await page.waitForTimeout(120);
    const copyOkText = await firstFrame.innerText();

    // Non-destructive insert + undo
    const ta = page.getByTestId("l2-answer-textarea");
    const xssDraft = 'My intro. <img src=x onerror="window.__xss_fired=1">';
    await ta.fill(xssDraft);
    await firstFrame.getByRole("button", { name: "插入草稿" }).click();
    await page.waitForTimeout(120);
    const afterInsert = await ta.inputValue();
    await page.getByRole("button", { name: "撤销" }).click();
    await page.waitForTimeout(120);
    const afterUndo = await ta.inputValue();
    assert.equal(afterUndo, xssDraft, "Undo must restore exact prior draft");

    // Rejected clipboard
    await page.evaluate(() => {
      Object.defineProperty(navigator, "clipboard", {
        configurable: true,
        value: { writeText: async () => { throw new Error("clipboard denied"); } }
      });
    });
    await firstFrame.getByRole("button", { name: "复制" }).click();
    await page.waitForTimeout(120);
    const copyFailBanner = await page.getByTestId("l2-copy-note").innerText();

    // 4. Submit Round 1, verify L2 英语校准 badge + ideal defaulting to "en"
    await ta.fill("First, I led the offline game port from v45 to v70. I tested a 64-byte patch on two PICO devices.");
    await page.getByRole("button", { name: "按 L2 标准评分" }).click();
    await waitForMockDone(page, 1);
    await page.waitForTimeout(150);

    const r1Check = await page.evaluate(() => {
      const card = document.querySelector('[data-testid="english-l2-tab"] .cd-eval-card');
      const activeMiniTab = card?.querySelector(".cd-mini-tab.is-active")?.textContent?.trim() ?? "";
      return {
        hasL2Badge: card?.textContent?.includes("L2 英语校准") ?? false,
        activeMiniTab,
        xssFired: window.__xss_fired === 1
      };
    });

    // 5. Test clicking "切到下一题" inside EvalFeedbackCard on 外企英语 tab
    const activeQBeforeNext = await page.locator(".cd-l2-question-title").innerText();
    await page.locator('[data-testid="english-l2-tab"] .cd-eval-card').first().getByRole("button", { name: /切到下一题/ }).click();
    await page.waitForTimeout(250);
    const activeQAfterNext = await page.locator(".cd-l2-question-title").innerText();
    if (activeQBeforeNext === activeQAfterNext) {
      findings.push({
        severity: "MAJOR",
        id: "L2_NEXT_QUESTION_DEAD_BUTTON",
        detail: `Clicking "切到下一题" inside EvalFeedbackCard on 外企英语 tab did NOT advance selectedQuestionId (remained "${activeQAfterNext}"). Cause: EnglishL2Tab.tsx omits onNextQuestion prop, so shared.tsx falls back to ctrl.drawNext() which only changes Studio's activeSlotIndex.`
      });
    }

    // 6. Test MAX_ROUNDS_PER_SLOT = 3 hard cap on 外企英语 tab (return to Q-087 since "切到下一题" now advances!)
    await page.locator(".cd-l2-deck-item", { hasText: "Q-087" }).click();
    await page.waitForTimeout(150);
    const followUpTa = page.locator('[data-testid="english-l2-tab"] .cd-eval-card textarea').last();
    await followUpTa.fill("Round 2 follow-up: I kept the change small and checked logs on two PICO headsets.");
    await page.locator('[data-testid="english-l2-tab"] .cd-eval-card').last().getByRole("button", { name: /提交追问/ }).click();
    await waitForMockDone(page, 2);

    const followUpTa3 = page.locator('[data-testid="english-l2-tab"] .cd-eval-card textarea').last();
    await followUpTa3.fill("Round 3 follow-up: the trade-off was we tested the core flow first.");
    await page.locator('[data-testid="english-l2-tab"] .cd-eval-card').last().getByRole("button", { name: /提交追问/ }).click();
    await waitForMockDone(page, 3);
    await page.waitForTimeout(200);

    const capState = await page.evaluate(() => {
      const tab = document.querySelector('[data-testid="english-l2-tab"]');
      const submitBtn = Array.from(tab.querySelectorAll("button")).find((b) =>
        b.textContent?.includes("已达 3 轮上限") || b.textContent?.includes("按 L2 标准评分")
      );
      return {
        cardCount: tab.querySelectorAll(".cd-eval-card").length,
        submitText: submitBtn?.textContent?.trim() ?? "",
        submitDisabled: submitBtn?.disabled ?? false,
        has3of3Badge: tab.textContent?.includes("3/3") ?? false
      };
    });

    // 7. DOM-level jhua-ui-ux & overflow + .cd-dock overlap audit across 1440x900 & 1024x768 x Light & Dark
    const matrix = [];
    for (const vp of [{ width: 1440, height: 900 }, { width: 1024, height: 768 }]) {
      await page.setViewportSize(vp);
      for (const theme of ["light", "dark"]) {
        await page.evaluate((t) => window.__CAREER_DRILL_PREVIEW__.setTheme(t), theme);
        await page.waitForTimeout(180);
        // Scroll workspace container to bottom to verify dock clearance
        const info = await page.evaluate(() => {
          const scrollEl = document.querySelector(".cd-workspace-scroll");
          if (scrollEl) scrollEl.scrollTop = scrollEl.scrollHeight;
          const dock = document.querySelector(".cd-dock, .cd-dock-pill");
          const dockRect = dock ? dock.getBoundingClientRect() : null;
          const composerSubmit = Array.from(document.querySelectorAll('[data-testid="english-l2-tab"] button')).find((b) =>
            b.textContent?.includes("已达 3 轮上限") || b.textContent?.includes("按 L2 标准评分")
          );
          const btnRect = composerSubmit ? composerSubmit.getBoundingClientRect() : null;
          const overlaps = (a, b) =>
            Boolean(a && b && a.width > 0 && b.width > 0 && a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top);
          const tabRoot = document.querySelector('[data-testid="english-l2-tab"]');
          const unlabeledButtons = Array.from(tabRoot.querySelectorAll("button")).filter((b) => {
            const hasText = (b.textContent ?? "").trim().length > 0;
            const hasAria = Boolean(b.getAttribute("aria-label") || b.getAttribute("title"));
            return !hasText && !hasAria;
          }).length;
          // Check last eval card bottom relative to dock top when scrolled to bottom
          const cards = tabRoot.querySelectorAll(".cd-eval-card");
          const lastCard = cards[cards.length - 1];
          const lastCardRect = lastCard ? lastCard.getBoundingClientRect() : null;
          const lastCardBottomCleared = !dockRect || !lastCardRect ? true : lastCardRect.bottom <= dockRect.top + 2;
          return {
            scrollWidth: document.documentElement.scrollWidth,
            innerWidth: window.innerWidth,
            overflowX: document.documentElement.scrollWidth > window.innerWidth + 1,
            nakedSelectCount: document.querySelectorAll("select").length,
            unlabeledButtons,
            dockExists: Boolean(dock),
            dockRect: dockRect ? { top: Math.round(dockRect.top), left: Math.round(dockRect.left), right: Math.round(dockRect.right), bottom: Math.round(dockRect.bottom) } : null,
            composerSubmitOverlapsDock: overlaps(btnRect, dockRect),
            lastCardBottomCleared
          };
        });
        matrix.push({ viewport: `${vp.width}x${vp.height}`, theme, ...info });
      }
    }

    // Check unlabeled icon-only buttons globally
    const globalUnlabeled = await page.evaluate(() => {
      return Array.from(document.querySelectorAll("button"))
        .filter((b) => !(b.textContent ?? "").trim() && !b.getAttribute("aria-label") && !b.getAttribute("title"))
        .length;
    });

    // Check if the "切到下一题" button in FollowUpCompleteCard also fails
    const completeNextCheck = await page.evaluate(() => {
      const btn = Array.from(document.querySelectorAll('[data-testid="english-l2-tab"] button')).find((b) =>
        b.textContent?.includes("切换下一题") || b.textContent?.includes("切到下一题")
      );
      return btn ? btn.textContent?.trim() : null;
    });

    // Also test clicking the global tab "刷题工作台" and coming back to verify draft persistence observation
    const summary = {
      collapseChecks,
      tabularInfo,
      modeStates,
      copyOkHasBadge: copyOkText.includes("已复制"),
      insertPreservedPrefix: afterInsert.startsWith(xssDraft),
      copyFailHasGuidance: copyFailBanner.includes("Ctrl+C"),
      r1Check,
      activeQBeforeNext,
      activeQAfterNext,
      capState,
      completeNextCheck,
      matrix,
      globalUnlabeled,
      consoleErrors,
      pageErrors,
      externalRequests,
      findings
    };

    console.log(JSON.stringify(summary, null, 2));
  } finally {
    if (browser) await browser.close().catch(() => {});
    child.kill();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as http from "node:http";
import * as path from "node:path";
import { chromium } from "playwright-core";
import { startPreviewServer } from "../../preview/serve.mjs";

const CHROME_CANDIDATES = [
  "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
  "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
  "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
  "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe"
];

function findChrome() {
  for (const p of CHROME_CANDIDATES) {
    if (fs.existsSync(p)) return p;
  }
  return undefined;
}

const VIEWPORTS = [
  { width: 1440, height: 900, label: "1440x900" },
  { width: 1024, height: 768, label: "1024x768" }
];

const THEMES = ["light", "dark"];

async function runDomHygieneScan(page, ctxLabel) {
  const result = await page.evaluate(() => {
    const scrollOverflow =
      document.documentElement.scrollWidth -
      document.documentElement.clientWidth;
    const nakedSelects = document.querySelectorAll("select").length;
    const nestedButtons = Array.from(document.querySelectorAll("button button")).length;
    const unlabeledIconButtons = [];
    for (const btn of document.querySelectorAll("button")) {
      const text = (btn.textContent || "").trim();
      const aria = btn.getAttribute("aria-label") || "";
      const title = btn.getAttribute("title") || "";
      if (!text && !aria && !title) {
        unlabeledIconButtons.push(btn.outerHTML.slice(0, 120));
      }
    }
    const overriddenButtonRoles = [];
    for (const btn of document.querySelectorAll("button[role]")) {
      const role = btn.getAttribute("role");
      if (role && role !== "button" && role !== "tab" && role !== "radio" && role !== "option" && role !== "switch") {
        overriddenButtonRoles.push({ role, text: (btn.textContent || "").trim().slice(0, 40) });
      }
    }
    const sprintCounter = document.querySelector('[data-testid="daily-sprint-counter"]');
    const sprintCounterFontVariant = sprintCounter
      ? getComputedStyle(sprintCounter).fontVariantNumeric
      : null;

    return {
      scrollOverflow,
      nakedSelects,
      nestedButtons,
      unlabeledIconButtons,
      overriddenButtonRoles,
      sprintCounterFontVariant
    };
  });

  assert.ok(
    result.scrollOverflow <= 1,
    `[${ctxLabel}] horizontal overflow: ${result.scrollOverflow}px`
  );
  assert.equal(result.nakedSelects, 0, `[${ctxLabel}] found naked <select>`);
  assert.equal(result.nestedButtons, 0, `[${ctxLabel}] found nested <button>`);
  assert.equal(
    result.unlabeledIconButtons.length,
    0,
    `[${ctxLabel}] unlabeled icon buttons: ${JSON.stringify(result.unlabeledIconButtons)}`
  );
  return result;
}

async function main() {
  const executablePath = findChrome();
  const { server, url: baseUrl } = await startPreviewServer({ port: 0 });

  const browser = await chromium.launch({
    headless: true,
    executablePath,
    args: ["--no-sandbox", "--disable-dev-shm-usage"]
  });

  const consoleErrors = [];
  const pageErrors = [];
  const externalRequests = [];
  const dialogTriggered = [];
  const findings = [];

  try {
    const context = await browser.newContext({
      viewport: { width: 1440, height: 900 }
    });
    const page = await context.newPage();

    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });
    page.on("pageerror", (err) => pageErrors.push(String(err)));
    page.on("dialog", async (d) => {
      dialogTriggered.push(`${d.type()}: ${d.message()}`);
      await d.dismiss();
    });
    page.on("request", (req) => {
      const u = req.url();
      if (
        !u.startsWith("http://127.0.0.1:") &&
        !u.startsWith("data:") &&
        !u.startsWith("blob:")
      ) {
        externalRequests.push(u);
      }
    });

    // Stub clipboard for resolved check first
    await page.addInitScript(() => {
      window.__cdCopiedText = "";
      window.__cdClipboardMode = "resolve";
      Object.defineProperty(navigator, "clipboard", {
        configurable: true,
        value: {
          writeText: async (text) => {
            if (window.__cdClipboardMode === "reject") {
              throw new Error("simulated clipboard denied");
            }
            window.__cdCopiedText = String(text ?? "");
          }
        }
      });
    });

    // 1. Load preview cleanly
    await page.goto(baseUrl, { waitUntil: "domcontentloaded" });
    await page.waitForSelector('[data-testid="daily-sprint-card"]', {
      timeout: 15000
    });

    // 2. Check DailySprintCard tabular-nums & ARIA button role finding across viewports & themes
    for (const vp of VIEWPORTS) {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      for (const theme of THEMES) {
        await page.evaluate((t) => {
          document.body.classList.remove("theme-light", "theme-dark");
          document.body.classList.add(t === "dark" ? "theme-dark" : "theme-light");
        }, theme);
        await page.waitForTimeout(80);
        const h = await runDomHygieneScan(page, `studio:${vp.label}:${theme}`);
        if (h.sprintCounterFontVariant !== null) {
          assert.ok(
            h.sprintCounterFontVariant.includes("tabular-nums"),
            `Expected tabular-nums on sprint counter, got ${h.sprintCounterFontVariant}`
          );
        }
        if (h.overriddenButtonRoles.length > 0 && vp.label === "1440x900" && theme === "light") {
          findings.push({
            id: "ROLE-OVERRIDE",
            details: h.overriddenButtonRoles
          });
        }
      }
    }

    // 3. Test CustomSelect ARIA (F-02)
    await page.setViewportSize({ width: 1440, height: 900 });
    const selectTrigger = page.locator(".cd-select-trigger").first();
    assert.equal(await selectTrigger.getAttribute("aria-haspopup"), "listbox");
    assert.equal(await selectTrigger.getAttribute("aria-expanded"), "false");
    await selectTrigger.click();
    assert.equal(await selectTrigger.getAttribute("aria-expanded"), "true");
    await page.keyboard.press("Escape");
    assert.equal(await selectTrigger.getAttribute("aria-expanded"), "false");

    // 4. Test DailySprintCard click "一键开练今日冲刺"
    const sprintBtn = page
      .locator('[data-testid="daily-sprint-card"] button')
      .filter({ hasText: /一键开练今日冲刺|继续今日冲刺|重刷今日冲刺/ })
      .first();
    await sprintBtn.click();
    await page.waitForTimeout(150);
    const pillCount = await page.locator(".cd-stepper-grid .cd-step-pill").count();
    assert.equal(pillCount, 4, `Expected 4 sprint slots loaded in Studio, got ${pillCount}`);

    // 5. Switch to Analytics and verify DailySprintAnalyticsBanner across viewports & themes
    await page.locator('[role="tab"]').filter({ hasText: "数据仪表盘" }).click();
    await page.waitForSelector('[data-testid="daily-sprint-analytics-banner"]');
    const bannerText = await page
      .locator('[data-testid="daily-sprint-analytics-banner"]')
      .innerText();
    assert.match(bannerText, /已完成\s+\d+\/4/);
    for (const vp of VIEWPORTS) {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await page.waitForTimeout(80);
      await runDomHygieneScan(page, `analytics:${vp.label}`);
    }
    await page
      .locator('[data-testid="daily-sprint-analytics-banner"] button')
      .click();
    await page.waitForSelector('[data-testid="daily-sprint-card"]');

    // 6. Test MockInterviewTab report copy (resolved & rejected) + single remediation jump
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.locator('[role="tab"]').filter({ hasText: "模拟面试" }).click();
    await page.waitForTimeout(200);

    // Ensure there's an expanded history report with weaknesses (or run quick mock if needed)
    let expandBtn = page.locator(".cd-mock-hist-btn .cd-history-toggle-main").first();
    if ((await expandBtn.count()) === 0) {
      // Trigger a quick mock interview and submit one weak answer (preview uses deterministic mock grader)
      const startMock = page.locator(".cd-mock-start-btn").first();
      await startMock.click();
      await page.waitForSelector(".cd-textarea--lg");
      // Submit weak short answer using mock error/low score or just finish
      await page.fill(".cd-textarea--lg", "短答");
      await page.locator("button").filter({ hasText: /提交并下一题|提交本题评分/ }).first().click();
      await page.waitForTimeout(800);
      await page.locator("button").filter({ hasText: "提前交卷" }).first().click();
      await page.waitForTimeout(1200);
      if ((await page.locator("button").filter({ hasText: "立即快照生成报告" }).count()) > 0) {
        await page.locator("button").filter({ hasText: "立即快照生成报告" }).first().click();
        await page.waitForTimeout(500);
      }
    } else {
      await expandBtn.click();
      await page.waitForTimeout(200);
    }

    const copyBtn = page
      .locator("button")
      .filter({ hasText: /复制复盘 Markdown|已复制 Markdown/ })
      .first();
    if ((await copyBtn.count()) > 0) {
      // Resolved clipboard path
      await page.evaluate(() => {
        window.__cdClipboardMode = "resolve";
        window.__cdCopiedText = "";
      });
      await copyBtn.click();
      await page.waitForSelector('.cd-copy-feedback.is-ok[role="status"]');
      const copied = await page.evaluate(() => window.__cdCopiedText);
      assert.ok(copied.startsWith("---\n"), "Expected YAML frontmatter in copied Markdown");

      // Rejected clipboard path (also stub execCommand -> false)
      await page.evaluate(() => {
        window.__cdClipboardMode = "reject";
        document.execCommand = () => false;
      });
      await copyBtn.click();
      await page.waitForSelector('.cd-copy-feedback.is-error[role="alert"]');
      const errText = await page.locator('.cd-copy-feedback.is-error[role="alert"]').innerText();
      assert.ok(errText.includes("打开 Markdown 报告"), `Unexpected error text: ${errText}`);
    } else {
      findings.push({ id: "MOCK-NO-REPORT", details: "No mock report rendered for copy test" });
    }

    // Single weakness remediation jump (if weakness exists)
    const singleRemBtn = page
      .locator("button")
      .filter({ hasText: "带入精练台定向复刷" })
      .first();
    if ((await singleRemBtn.count()) > 0) {
      const ariaLabel = await singleRemBtn.getAttribute("aria-label");
      assert.ok(ariaLabel && ariaLabel.includes("带入精练台定向复刷"));
      await singleRemBtn.click();
      await page.waitForSelector('[data-testid="daily-sprint-card"]');
    }

    // 7. Check Mock tab hygiene across viewports
    await page.locator('[role="tab"]').filter({ hasText: "模拟面试" }).click();
    for (const vp of VIEWPORTS) {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await page.waitForTimeout(80);
      await runDomHygieneScan(page, `mock:${vp.label}`);
    }

    // 8. Check Sidebar view (if preview exposes sidebar route or toggle)
    const sbToggle = page.locator("button").filter({ hasText: /侧栏|快栏|Sidebar/i }).first();
    if ((await sbToggle.count()) > 0) {
      await sbToggle.click();
      await page.waitForTimeout(200);
      const sbEl = page.locator('[data-testid="sidebar-app"]');
      if ((await sbEl.count()) > 0) {
        await runDomHygieneScan(page, "sidebar:default");
      }
    }

    // 9. Verify F-01 Sidebar persistent inline .cd-callout--red error banner on slot.status === "error"
    await page.evaluate(() => {
      window.__CAREER_DRILL_PREVIEW__.setMockMode("error");
      window.__CAREER_DRILL_PREVIEW__.setViewMode("sidebar");
    });
    await page.waitForSelector('[data-testid="sidebar-app"]', { timeout: 5000 });
    const sbTextarea = page.locator('[data-testid="sidebar-app"] textarea');
    await sbTextarea.fill("触发侧栏持久错误提示测试");
    await page
      .locator('[data-testid="sidebar-app"] button')
      .filter({ hasText: "提交看拍板" })
      .click();
    const errBanner = page.locator(
      '[data-testid="sidebar-app"] .cd-callout--red[role="alert"]'
    );
    await errBanner.waitFor({ timeout: 8000 });
    const errBannerText = await errBanner.innerText();
    assert.ok(
      errBannerText.includes("上次批改失败"),
      `Expected persistent sidebar error message, got: ${errBannerText}`
    );
    // Wait 3.5s to ensure banner is persistent (not auto-dismissed like a toast)
    await page.waitForTimeout(3500);
    assert.equal(await errBanner.isVisible(), true, "Sidebar error banner must stay visible");
    // Ensure draft preserved on error
    assert.equal(
      await sbTextarea.inputValue(),
      "触发侧栏持久错误提示测试",
      "Sidebar draft must be preserved after grading error"
    );
    await page.evaluate(() => {
      window.__CAREER_DRILL_PREVIEW__.setMockMode("normal");
      window.__CAREER_DRILL_PREVIEW__.setViewMode("workspace");
    });
    console.log("[stage6-adv-e2e] F-01 Sidebar persistent inline .cd-callout--red error banner verified.");

    assert.equal(consoleErrors.length, 0, `console.error: ${consoleErrors.join(" | ")}`);
    assert.equal(pageErrors.length, 0, `pageerror: ${pageErrors.join(" | ")}`);
    assert.equal(externalRequests.length, 0, `external requests: ${externalRequests.join(" | ")}`);
    assert.equal(dialogTriggered.length, 0, `native dialogs: ${dialogTriggered.join(" | ")}`);

    console.log(
      JSON.stringify(
        {
          ok: true,
          consoleErrors: consoleErrors.length,
          pageErrors: pageErrors.length,
          externalRequests: externalRequests.length,
          dialogTriggered: dialogTriggered.length,
          findings
        },
        null,
        2
      )
    );
  } finally {
    await browser.close();
    server.close();
  }
}

main().catch((err) => {
  console.error("[stage6-adv-e2e] FAILED:", err);
  process.exit(1);
});

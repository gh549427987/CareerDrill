import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import * as fs from "node:fs";
import * as path from "node:path";
import { chromium } from "playwright-core";
import { startPreviewServer } from "../../preview/serve.mjs";

const CHROME_CANDIDATES = [
  "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
  "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
  "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe"
];

function findBrowser() {
  for (const c of CHROME_CANDIDATES) {
    if (fs.existsSync(c)) return c;
  }
  throw new Error("No local Chrome/Edge executable found.");
}

function overlapArea(a, b) {
  if (!a || !b) return 0;
  const x = Math.max(0, Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x));
  const y = Math.max(0, Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y));
  return Math.round(x * y);
}

const EXPECTED_TOKENS = {
  porcelain: {
    light: { "--background": "#ffffff", "--primary": "#2563eb", "--card": "#ffffff", "--border": "#e2e8f0" },
    dark: { "--background": "#0b1120", "--primary": "#3b82f6", "--card": "#111a2e", "--border": "#25334d" }
  },
  sage: {
    light: { "--background": "#faf9f5", "--primary": "#0f766e", "--card": "#ffffff", "--border": "#dfe2d8" },
    dark: { "--background": "#121713", "--primary": "#2dd4bf", "--card": "#1a221c", "--border": "#2c382e" }
  },
  azure: {
    light: { "--background": "#f8fbff", "--primary": "#1d4ed8", "--card": "#ffffff", "--border": "#d5e2f2" },
    dark: { "--background": "#07101f", "--primary": "#60a5fa", "--card": "#0e1d36", "--border": "#223b63" }
  }
};

const ALL_TABS = [
  "刷题工作台",
  "外企英语",
  "模拟面试",
  "作答记录",
  "题库总览",
  "数据仪表盘",
  "经验与校准"
];

async function runDomComplianceScan(page, tabName) {
  return page.evaluate((tName) => {
    const app = document.querySelector(".cd-app") ?? document.body;
    const nakedSelects = app.querySelectorAll("select").length;
    const nestedButtons = [];
    for (const btn of app.querySelectorAll("button")) {
      if (btn.querySelector("button")) {
        nestedButtons.push(btn.className || btn.textContent?.slice(0, 30) || "button");
      }
    }

    const unlabeledIconButtons = [];
    for (const btn of app.querySelectorAll("button")) {
      const style = getComputedStyle(btn);
      if (style.display === "none" || style.visibility === "hidden") continue;
      const text = (btn.innerText || btn.textContent || "").replace(/\s+/g, "").trim();
      const hasSvg = Boolean(btn.querySelector("svg"));
      const ariaLabel = (btn.getAttribute("aria-label") || "").trim();
      const title = (btn.getAttribute("title") || "").trim();
      if (hasSvg && text.length === 0) {
        if (!ariaLabel || !title) {
          unlabeledIconButtons.push({
            cls: btn.className,
            ariaLabel,
            title
          });
        }
      }
    }

    const missingAriaExpanded = [];
    for (const el of app.querySelectorAll("button")) {
      const cls = String(el.className || "");
      if (
        cls.includes("collapse") ||
        cls.includes("chevron") ||
        cls.includes("drawer-head") ||
        cls.includes("accordion")
      ) {
        if (!el.hasAttribute("aria-expanded")) {
          missingAriaExpanded.push({ cls, text: (el.textContent || "").trim().slice(0, 30) });
        }
      }
    }

    const emojiButtons = [];
    const emojiRe = /[\u{1F534}\u{1F7E1}\u{1F7E2}\u{26AA}\u{26AB}\u{2B1C}\u{1F680}\u{1F525}\u{26A1}\u{1F310}\u{1F4C4}\u{2705}\u{274C}]/u;
    for (const btn of app.querySelectorAll("button")) {
      const txt = (btn.textContent || "").trim();
      if (emojiRe.test(txt)) {
        emojiButtons.push({ cls: btn.className, text: txt.slice(0, 40) });
      }
    }

    const googleFontLinks = Array.from(document.querySelectorAll("link[href]"))
      .map((l) => l.getAttribute("href") || "")
      .filter((h) => h.includes("fonts.googleapis.com") || h.includes("fonts.gstatic.com"));

    const tabularCheck = [];
    for (const sel of [".cd-timer-text", ".cd-orb-badge", ".cd-tabs-badge", ".cd-tabular"]) {
      for (const el of app.querySelectorAll(sel)) {
        const fvn = getComputedStyle(el).fontVariantNumeric;
        if (!fvn.includes("tabular-nums")) {
          tabularCheck.push({ sel, cls: el.className, fvn, text: (el.textContent || "").trim().slice(0, 20) });
        }
      }
    }

    const scrollEl = document.querySelector(".cd-workspace-scroll");
    const hOverflow = {
      docScroll: document.documentElement.scrollWidth,
      docClient: window.innerWidth,
      paneScroll: scrollEl ? scrollEl.scrollWidth : 0,
      paneClient: scrollEl ? scrollEl.clientWidth : 0
    };

    return {
      tab: tName,
      nakedSelects,
      nestedButtons,
      unlabeledIconButtons,
      missingAriaExpanded,
      emojiButtons,
      googleFontLinks,
      tabularCheck,
      hOverflow
    };
  }, tabName);
}

async function main() {
  const { server, url } = await startPreviewServer({ port: 0, host: "127.0.0.1" });
  const browser = await chromium.launch({
    executablePath: findBrowser(),
    headless: true,
    args: ["--no-sandbox", "--disable-dev-shm-usage"]
  });

  const consoleErrors = [];
  const pageErrors = [];
  const externalReqs = [];
  const dialogEvents = [];
  const findings = {
    domIssues: [],
    matrixFailures: [],
    echartDigests: {},
    hoverPausedStaleBug: null,
    escapeLayering: null,
    orbFocusRestore: null,
    nonSpoilerCheck: null,
    reducedMotion: null
  };

  try {
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await context.newPage();

    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });
    page.on("pageerror", (err) => pageErrors.push(String(err)));
    page.on("dialog", async (d) => {
      dialogEvents.push({ type: d.type(), message: d.message() });
      await d.dismiss();
    });
    page.on("request", (req) => {
      const reqUrl = req.url();
      if (!reqUrl.startsWith("http://127.0.0.1") && !reqUrl.startsWith("data:") && !reqUrl.startsWith("blob:")) {
        externalReqs.push(reqUrl);
      }
    });

    await page.goto(url, { waitUntil: "networkidle" });
    await page.waitForSelector(".cd-app", { timeout: 10000 });
    await page.evaluate(() => {
      window.__CAREER_DRILL_PREVIEW__.setMockMode("normal");
      window.__CAREER_DRILL_PREVIEW__.setMockDelayMs(8000);
      window.__CAREER_DRILL_PREVIEW__.setEngineMode("llm-api");
    });

    // -------------------------------------------------------------------------
    // 1. ALL 7 TABS DOM COMPLIANCE SCAN (1440x900 light/porcelain)
    // -------------------------------------------------------------------------
    for (const tabName of ALL_TABS) {
      await page.getByRole("tab", { name: new RegExp(tabName) }).click();
      await page.waitForTimeout(250);
      const report = await runDomComplianceScan(page, tabName);
      if (
        report.nakedSelects > 0 ||
        report.nestedButtons.length > 0 ||
        report.unlabeledIconButtons.length > 0 ||
        report.missingAriaExpanded.length > 0 ||
        report.emojiButtons.length > 0 ||
        report.googleFontLinks.length > 0 ||
        report.tabularCheck.length > 0 ||
        report.hOverflow.docScroll > report.hOverflow.docClient + 1 ||
        report.hOverflow.paneScroll > report.hOverflow.paneClient + 1
      ) {
        findings.domIssues.push(report);
      }
    }
    console.log("[qa-audit] 7-tab DOM scan complete. Issues:", JSON.stringify(findings.domIssues, null, 2));

    // Also expand a mock report item in MockInterviewTab if any exist to check nested buttons
    await page.getByRole("tab", { name: /模拟面试/ }).click();
    await page.waitForTimeout(200);
    const mockHistToggle = page.locator(".cd-mock-hist-main");
    if ((await mockHistToggle.count()) > 0) {
      await mockHistToggle.first().click();
      await page.waitForTimeout(150);
      const mockScan = await runDomComplianceScan(page, "模拟面试(展开历史报告)");
      if (mockScan.nestedButtons.length > 0 || mockScan.unlabeledIconButtons.length > 0) {
        findings.domIssues.push(mockScan);
      }
    }

    // -------------------------------------------------------------------------
    // 2. ECHARTS LIVE RE-THEMING PIXEL DIGEST (porcelain/light -> sage/dark -> azure/light -> azure/dark)
    // -------------------------------------------------------------------------
    await page.getByRole("tab", { name: /数据仪表盘/ }).click();
    await page.waitForTimeout(400);
    const combosChart = [
      { preset: "porcelain", mode: "light" },
      { preset: "sage", mode: "dark" },
      { preset: "azure", mode: "light" },
      { preset: "azure", mode: "dark" }
    ];
    for (const { preset, mode } of combosChart) {
      await page.evaluate(
        ({ p, m }) => {
          window.__CAREER_DRILL_PREVIEW__.setThemePreset(p);
          window.__CAREER_DRILL_PREVIEW__.setTheme(m);
        },
        { p: preset, m: mode }
      );
      await page.waitForTimeout(450);
      const canvases = page.locator(".cd-app canvas");
      const count = await canvases.count();
      assert.ok(count >= 3, `Expected >=3 ECharts canvases on analytics tab, got ${count}`);
      const buf = await canvases.first().screenshot();
      const digest = createHash("sha256").update(buf).digest("hex").slice(0, 12);
      findings.echartDigests[`${preset}/${mode}`] = { count, digest };
    }
    const uniqueDigests = new Set(Object.values(findings.echartDigests).map((v) => v.digest));
    console.log("[qa-audit] ECharts digests:", JSON.stringify(findings.echartDigests));
    assert.ok(uniqueDigests.size === 4, `Expected 4 distinct ECharts digests, got ${uniqueDigests.size}`);

    // -------------------------------------------------------------------------
    // 3. 12-MATRIX AUDIT: 3 themes x 2 modes x 2 viewports on Studio AND 外企英语
    //    with expanded .cd-dock & scrolled to bottom!
    // -------------------------------------------------------------------------
    await page.getByRole("tab", { name: /刷题工作台/ }).click();
    await page.waitForTimeout(250);
    // Start a slow background task so .cd-dock is expanded!
    const studioTextarea = page.locator("textarea.cd-textarea").first();
    await studioTextarea.fill("这是用于 12 矩阵 QA 审计的测试作答：先说结论，再举真实项目动作，最后说明边界。");
    await page.getByRole("button", { name: /仅提交留在本题|提交本题/ }).first().click();
    await page.waitForSelector(".cd-dock", { timeout: 5000 });
    await page.waitForTimeout(200);

    const viewports = [
      { width: 1440, height: 900 },
      { width: 1024, height: 768 }
    ];
    let matrixCount = 0;
    for (const vp of viewports) {
      await page.setViewportSize(vp);
      for (const preset of ["porcelain", "sage", "azure"]) {
        for (const mode of ["light", "dark"]) {
          matrixCount++;
          await page.evaluate(
            ({ p, m }) => {
              window.__CAREER_DRILL_PREVIEW__.setThemePreset(p);
              window.__CAREER_DRILL_PREVIEW__.setTheme(m);
            },
            { p: preset, m: mode }
          );
          await page.waitForTimeout(160);

          // Check Studio tab scrolled to bottom
          await page.getByRole("tab", { name: /刷题工作台/ }).click();
          await page.waitForTimeout(160);
          await page.evaluate(() => {
            const sc = document.querySelector(".cd-workspace-scroll");
            if (sc) sc.scrollTop = sc.scrollHeight;
          });
          await page.waitForTimeout(100);

          // Ensure dock is still visible/expanded (re-trigger if slow task finished)
          if ((await page.locator(".cd-dock").count()) === 0) {
            await page.evaluate(() => window.__CAREER_DRILL_PREVIEW__.setMockDelayMs(8000));
            const ta = page.locator("textarea.cd-textarea").first();
            await ta.fill("再触发一条长任务确保 12 矩阵检查时左下角任务队列处于展开状态。");
            const pill = page.locator(".cd-dock-pill");
            if ((await pill.count()) > 0) await pill.click();
            else {
              await page.getByRole("button", { name: /仅提交留在本题|提交本题|提交追问/ }).first().click();
              await page.waitForSelector(".cd-dock", { timeout: 5000 });
            }
            await page.evaluate(() => {
              const sc = document.querySelector(".cd-workspace-scroll");
              if (sc) sc.scrollTop = sc.scrollHeight;
            });
            await page.waitForTimeout(120);
          }

          const tokenSnap = await page.evaluate(() => {
            const app = document.querySelector(".cd-app");
            const cs = getComputedStyle(app);
            const sc = document.querySelector(".cd-workspace-scroll");
            return {
              bg: cs.getPropertyValue("--background").trim().toLowerCase(),
              primary: cs.getPropertyValue("--primary").trim().toLowerCase(),
              card: cs.getPropertyValue("--card").trim().toLowerCase(),
              border: cs.getPropertyValue("--border").trim().toLowerCase(),
              docOverflow: document.documentElement.scrollWidth - window.innerWidth,
              paneOverflow: sc ? sc.scrollWidth - sc.clientWidth : 0
            };
          });

          const exp = EXPECTED_TOKENS[preset][mode];
          for (const [k, v] of Object.entries(exp)) {
            const key = k.slice(2);
            const got = key === "background" ? tokenSnap.bg : tokenSnap[key];
            if (got !== v) {
              findings.matrixFailures.push({ vp, preset, mode, tab: "studio", issue: `token ${k} got ${got} expected ${v}` });
            }
          }
          if (tokenSnap.docOverflow > 1 || tokenSnap.paneOverflow > 1) {
            findings.matrixFailures.push({ vp, preset, mode, tab: "studio", issue: `overflow doc=${tokenSnap.docOverflow} pane=${tokenSnap.paneOverflow}` });
          }

          const dockRect = await page.locator(".cd-dock").boundingBox();
          const orbRect = await page.locator(".jhua-fab-orb").boundingBox();
          if (!dockRect || !orbRect) {
            findings.matrixFailures.push({ vp, preset, mode, tab: "studio", issue: `missing dock=${Boolean(dockRect)} or orb=${Boolean(orbRect)}` });
          } else {
            if (overlapArea(dockRect, orbRect) > 0) {
              findings.matrixFailures.push({ vp, preset, mode, tab: "studio", issue: `dock vs orb overlap=${overlapArea(dockRect, orbRect)}` });
            }
            if (dockRect.x > 32) {
              findings.matrixFailures.push({ vp, preset, mode, tab: "studio", issue: `dock not bottom-left x=${dockRect.x}` });
            }
            if (vp.width - (orbRect.x + orbRect.width) > 32) {
              findings.matrixFailures.push({ vp, preset, mode, tab: "studio", issue: `orb not bottom-right rightGap=${vp.width - (orbRect.x + orbRect.width)}` });
            }
            if (Math.round(orbRect.width) !== 48 || Math.round(orbRect.height) !== 48) {
              findings.matrixFailures.push({ vp, preset, mode, tab: "studio", issue: `orb size ${orbRect.width}x${orbRect.height}` });
            }
            // Check overlap against submit buttons on Studio
            const submitBtns = page.locator("button").filter({ hasText: /提交并下一题|仅提交留在本题|提交追问评分/ });
            const nBtns = await submitBtns.count();
            for (let i = 0; i < nBtns; i++) {
              const b = submitBtns.nth(i);
              if (!(await b.isVisible())) continue;
              const r = await b.boundingBox();
              const ovDock = overlapArea(dockRect, r);
              const ovOrb = overlapArea(orbRect, r);
              if (ovDock > 0 || ovOrb > 0) {
                findings.matrixFailures.push({
                  vp, preset, mode, tab: "studio",
                  issue: `btn "${await b.textContent()}" overlap dock=${ovDock} orb=${ovOrb}`
                });
              }
            }
          }

          // Check 外企英语 tab scrolled to bottom
          await page.getByRole("tab", { name: /外企英语/ }).click();
          await page.waitForTimeout(160);
          await page.evaluate(() => {
            const sc = document.querySelector(".cd-workspace-scroll");
            if (sc) sc.scrollTop = sc.scrollHeight;
          });
          await page.waitForTimeout(100);
          const engOverflow = await page.evaluate(() => {
            const sc = document.querySelector(".cd-workspace-scroll");
            return {
              docOverflow: document.documentElement.scrollWidth - window.innerWidth,
              paneOverflow: sc ? sc.scrollWidth - sc.clientWidth : 0
            };
          });
          if (engOverflow.docOverflow > 1 || engOverflow.paneOverflow > 1) {
            findings.matrixFailures.push({ vp, preset, mode, tab: "english", issue: `overflow doc=${engOverflow.docOverflow} pane=${engOverflow.paneOverflow}` });
          }
          const dockRectE = (await page.locator(".cd-dock").count()) > 0 ? await page.locator(".cd-dock").boundingBox() : null;
          const orbRectE = await page.locator(".jhua-fab-orb").boundingBox();
          const engSubmitBtns = page.locator("button").filter({ hasText: /提交英文作答|提交 L2 评分|提交并评分|提交评分/ });
          const nEngBtns = await engSubmitBtns.count();
          for (let i = 0; i < nEngBtns; i++) {
            const b = engSubmitBtns.nth(i);
            if (!(await b.isVisible())) continue;
            const r = await b.boundingBox();
            const ovDock = dockRectE ? overlapArea(dockRectE, r) : 0;
            const ovOrb = orbRectE ? overlapArea(orbRectE, r) : 0;
            if (ovDock > 0 || ovOrb > 0) {
              findings.matrixFailures.push({
                vp, preset, mode, tab: "english",
                issue: `btn "${await b.textContent()}" overlap dock=${ovDock} orb=${ovOrb}`
              });
            }
          }
        }
      }
    }
    console.log(`[qa-audit] 12-matrix completed (${matrixCount} combos). Failures: ${findings.matrixFailures.length}`);

    // -------------------------------------------------------------------------
    // 4. AiCoachOrb (Ctrl+K, context chips, non-spoiler, agy-cli zero silent fallback, Esc focus return)
    // -------------------------------------------------------------------------
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.getByRole("tab", { name: /刷题工作台/ }).click();
    await page.evaluate(() => {
      window.__CAREER_DRILL_PREVIEW__.setEngineMode("agy-cli");
    });
    await page.waitForTimeout(150);
    await page.keyboard.press("Control+k");
    await page.waitForSelector("#cd-ai-coach-panel", { timeout: 3000 });

    const healthCard = await page.locator("[data-testid='coach-engine-health']").innerText();
    assert.ok(healthCard.includes("预览沙盒禁调本地 agy.exe"), "Missing explicit agy-cli error reason");
    assert.ok(healthCard.includes("严禁静默降级"), "Missing non-fallback warning");
    assert.ok(
      await page.evaluate(() => window.__CAREER_DRILL_PREVIEW__.getEngineMode() === "agy-cli"),
      "Engine silently switched away from agy-cli!"
    );
    // Open non-spoiler hint & ensure not leaking full answer markers
    await page.locator(".cd-coach-collapse-btn").click();
    await page.waitForTimeout(180);
    const hintText = await page.locator("[data-testid='coach-hint-box']").innerText();
    findings.nonSpoilerCheck = { opened: hintText.length > 0, len: hintText.length };

    // Escape closes ShortcutCheatDialog first, then AiCoachOrb (returning focus to orb button)
    await page.locator("body").click({ position: { x: 10, y: 10 } });
    // Re-open orb if closed
    if ((await page.locator("#cd-ai-coach-panel").count()) === 0) {
      await page.keyboard.press("Control+k");
      await page.waitForSelector("#cd-ai-coach-panel", { timeout: 3000 });
    }
    await page.keyboard.press("?");
    await page.waitForSelector("[aria-labelledby='cd-shortcut-dialog-title']", { timeout: 3000 });
    // First Escape closes only ShortcutCheatDialog
    await page.keyboard.press("Escape");
    await page.waitForTimeout(120);
    const afterFirstEsc = {
      shortcutOpen: (await page.locator("[aria-labelledby='cd-shortcut-dialog-title']").count()) > 0,
      orbOpen: (await page.locator("#cd-ai-coach-panel").count()) > 0
    };
    // Second Escape closes AiCoachOrb and returns focus
    await page.keyboard.press("Escape");
    await page.waitForTimeout(150);
    const afterSecondEsc = {
      shortcutOpen: (await page.locator("[aria-labelledby='cd-shortcut-dialog-title']").count()) > 0,
      orbOpen: (await page.locator("#cd-ai-coach-panel").count()) > 0,
      activeElIsOrb: await page.evaluate(() => document.activeElement?.classList?.contains("jhua-fab-orb") ?? false)
    };
    findings.escapeLayering = { afterFirstEsc, afterSecondEsc };
    findings.orbFocusRestore = afterSecondEsc.activeElIsOrb;

    // Verify typing "?" inside textarea does NOT open ShortcutCheatDialog
    const ta = page.locator("textarea.cd-textarea").first();
    await ta.click();
    await ta.type("Why? Really?");
    await page.waitForTimeout(120);
    assert.equal(await page.locator("[aria-labelledby='cd-shortcut-dialog-title']").count(), 0, "? opened dialog while typing in textarea!");

    // -------------------------------------------------------------------------
    // 5. LIVE REPRO: TaskQueueDock hoverPausedRef stale bug when clicking × while hovered
    // -------------------------------------------------------------------------
    await page.evaluate(() => {
      window.__CAREER_DRILL_PREVIEW__.setEngineMode("llm-api");
      window.__CAREER_DRILL_PREVIEW__.setMockMode("normal");
      window.__CAREER_DRILL_PREVIEW__.setMockDelayMs(150);
    });
    await ta.fill("测试 hoverPausedRef bug 第一轮作答。");
    await page.getByRole("button", { name: /仅提交留在本题|提交本题/ }).first().click();
    await page.waitForSelector(".cd-dock[data-ttl-active='true']", { timeout: 5000 });
    // Hover dock so hoverPausedRef = true
    await page.locator(".cd-dock").hover();
    await page.waitForTimeout(150);
    const pausedWhileHover = await page.locator(".cd-dock").getAttribute("data-ttl-paused");
    // Click × while STILL hovered (unmounts dock so onMouseLeave never fires!)
    await page.getByRole("button", { name: "收起任务队列" }).click();
    await page.waitForTimeout(150);
    // Move mouse far away from bottom-left dock area
    await page.mouse.move(900, 120);
    await page.waitForTimeout(100);
    // Submit another task and wait for it to finish
    await page.evaluate(() => window.__CAREER_DRILL_PREVIEW__.setMockDelayMs(150));
    await ta.fill("测试 hoverPausedRef bug 第二轮作答。");
    await page.getByRole("button", { name: /仅提交留在本题|提交本题/ }).first().click();
    await page.waitForSelector(".cd-dock[data-ttl-active='true']", { timeout: 5000 });
    await page.waitForTimeout(200);
    const pausedWithoutHover = await page.locator(".cd-dock").getAttribute("data-ttl-paused");
    findings.hoverPausedStaleBug = {
      pausedWhileHover,
      pausedWithoutHover,
      reproduced: pausedWhileHover === "true" && pausedWithoutHover === "true"
    };
    console.log("[qa-audit] hoverPausedRef stale bug repro:", JSON.stringify(findings.hoverPausedStaleBug));

    // -------------------------------------------------------------------------
    // 6. Reduced-motion media query check
    // -------------------------------------------------------------------------
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.waitForTimeout(150);
    findings.reducedMotion = await page.evaluate(() => {
      const orb = document.querySelector(".jhua-fab-orb");
      const app = document.querySelector(".cd-app");
      return {
        orbTransition: orb ? getComputedStyle(orb).transitionDuration : null,
        appTransition: app ? getComputedStyle(app).transitionDuration : null
      };
    });

    // Print summary
    console.log("[qa-audit] SUMMARY:", JSON.stringify({
      consoleErrors,
      pageErrors,
      externalReqs,
      dialogEvents,
      matrixFailuresCount: findings.matrixFailures.length,
      matrixFailuresSample: findings.matrixFailures.slice(0, 5),
      domIssuesCount: findings.domIssues.length,
      escapeLayering: findings.escapeLayering,
      orbFocusRestore: findings.orbFocusRestore,
      nonSpoilerCheck: findings.nonSpoilerCheck,
      hoverPausedStaleBug: findings.hoverPausedStaleBug,
      reducedMotion: findings.reducedMotion
    }, null, 2));

    assert.equal(consoleErrors.length, 0, `console.error: ${consoleErrors.join("; ")}`);
    assert.equal(pageErrors.length, 0, `pageerror: ${pageErrors.join("; ")}`);
    assert.equal(externalReqs.length, 0, `external requests: ${externalReqs.join("; ")}`);
    assert.equal(dialogEvents.length, 0, `native dialog fired: ${JSON.stringify(dialogEvents)}`);
    assert.equal(findings.matrixFailures.length, 0, `matrix failures: ${JSON.stringify(findings.matrixFailures)}`);
    assert.equal(findings.domIssues.length, 0, `DOM compliance issues: ${JSON.stringify(findings.domIssues)}`);
  } finally {
    await browser.close();
    server.close();
  }
}

main().catch((err) => {
  console.error("[qa-audit] FAILED:", err);
  process.exit(1);
});

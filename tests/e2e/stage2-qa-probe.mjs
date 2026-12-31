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
      reject(new Error(`Preview server timeout: ${stderr}`));
    }, 10000);
    child.stdout.on("data", (chunk) => {
      const m = chunk.toString("utf8").match(/http:\/\/127\.0\.0\.1:(\d+)/);
      if (m) {
        clearTimeout(timer);
        resolve({ child, url: m[0] });
      }
    });
    child.stderr.on("data", (c) => (stderr += c.toString("utf8")));
  });
}

async function runDomAudit(page, label) {
  return page.evaluate((ctx) => {
    const findings = [];
    // 1. Naked <select>
    const selects = document.querySelectorAll("select").length;
    if (selects > 0) findings.push({ kind: "naked_select", count: selects });

    // 2. Nested <button>
    const nestedButtons = [];
    for (const btn of document.querySelectorAll("button")) {
      const inner = btn.querySelector("button");
      if (inner) {
        nestedButtons.push(btn.className || btn.outerHTML.slice(0, 80));
      }
    }
    if (nestedButtons.length > 0) {
      findings.push({ kind: "nested_button", items: nestedButtons });
    }

    // 3. Icon-only buttons missing aria-label and title
    const unlabeledIconBtns = [];
    for (const btn of document.querySelectorAll("button")) {
      const text = (btn.textContent || "").trim();
      const aria = (btn.getAttribute("aria-label") || "").trim();
      const title = (btn.getAttribute("title") || "").trim();
      if (!text && !aria && !title) {
        unlabeledIconBtns.push(btn.outerHTML.slice(0, 100));
      }
    }
    if (unlabeledIconBtns.length > 0) {
      findings.push({ kind: "unlabeled_icon_btn", items: unlabeledIconBtns });
    }

    // 4. Horizontal overflow
    const sw = document.documentElement.scrollWidth;
    const iw = window.innerWidth;
    if (sw > iw + 1) {
      findings.push({ kind: "horizontal_overflow", sw, iw });
    }

    // 5. tabular-nums check on Stage 2 numeric elements
    const nonTabular = [];
    const selectors = [
      ".cd-pacing-readout",
      ".cd-round-counter",
      ".cd-round-score",
      ".cd-diff-kpi-val",
      ".cd-diff-kpi-meta"
    ];
    for (const sel of selectors) {
      for (const el of document.querySelectorAll(sel)) {
        const cs = getComputedStyle(el);
        if (!cs.fontVariantNumeric.includes("tabular-nums")) {
          nonTabular.push({ sel, val: cs.fontVariantNumeric });
        }
      }
    }
    if (nonTabular.length > 0) {
      findings.push({ kind: "missing_tabular_nums", items: nonTabular });
    }

    // 6. Check dock overlap with Studio action buttons if dock is visible
    const dock = document.querySelector(".cd-dock");
    if (dock) {
      const dr = dock.getBoundingClientRect();
      const actionSelectors = [
        "button.cd-btn--default",
        ".cd-followup-q"
      ];
      for (const sel of actionSelectors) {
        for (const el of document.querySelectorAll(sel)) {
          const er = el.getBoundingClientRect();
          if (er.width === 0 || er.height === 0) continue;
          const overlaps =
            !(er.right <= dr.left || er.left >= dr.right || er.bottom <= dr.top || er.top >= dr.bottom);
          if (overlaps && er.top >= 0 && er.bottom <= window.innerHeight) {
            findings.push({
              kind: "dock_overlap",
              btnText: (el.textContent || "").trim().slice(0, 40),
              dockRect: { x: Math.round(dr.x), y: Math.round(dr.y), w: Math.round(dr.width), h: Math.round(dr.height) },
              elRect: { x: Math.round(er.x), y: Math.round(er.y), w: Math.round(er.width), h: Math.round(er.height) }
            });
          }
        }
      }
    }

    return { ctx, findings };
  }, label);
}

async function main() {
  const { child, url } = await startServeProcess();
  let browser;
  const consoleErrors = [];
  const pageErrors = [];
  const dialogs = [];
  const externalRequests = [];
  const allReports = [];

  try {
    browser = await chromium.launch({
      executablePath: CHROME_PATH,
      headless: true,
      args: ["--no-sandbox", "--disable-gpu-sandbox"]
    });
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await ctx.newPage();

    await page.route("**/*", (route) => {
      const u = route.request().url();
      if (u.startsWith("http://127.0.0.1:") || u.startsWith("data:") || u.startsWith("blob:")) {
        route.continue();
      } else {
        externalRequests.push(u);
        route.abort("blockedbyclient");
      }
    });
    page.on("console", (m) => { if (m.type() === "error") consoleErrors.push(m.text()); });
    page.on("pageerror", (e) => pageErrors.push(e.message));
    page.on("dialog", async (d) => { dialogs.push(`${d.type()}: ${d.message()}`); await d.dismiss(); });

    await page.goto(url, { waitUntil: "domcontentloaded" });
    await page.getByRole("tab", { name: /刷题工作台/ }).waitFor({ timeout: 10000 });

    // Setup Q-001 with Stage 2 components active + XSS payload
    await page.evaluate(() => window.__CAREER_DRILL_PREVIEW__.jumpToQuestion("Q-001"));
    await page.waitForTimeout(200);

    // Test pacing live update + non-empty scaffold inline SmoothCollapse
    const ta = page.locator("textarea.cd-textarea--lg").first();
    await ta.fill("测试十个字输入看看呀");
    await page.waitForTimeout(100);
    const insertBtn = page.getByRole("button", { name: "插入三段骨架" });
    const ariaExpandedBefore = await insertBtn.getAttribute("aria-expanded");
    assert.equal(ariaExpandedBefore, "false", "insertBtn aria-expanded should be false initially");
    await insertBtn.click();
    await page.waitForTimeout(220);
    const ariaExpandedAfter = await insertBtn.getAttribute("aria-expanded");
    assert.equal(ariaExpandedAfter, "true", "insertBtn aria-expanded should be true after click");
    await page.getByRole("button", { name: "追加到末尾" }).click();
    await page.waitForTimeout(120);
    assert.ok((await ta.inputValue()).startsWith("测试十个字输入看看呀"));
    await page.getByRole("button", { name: "撤销" }).click();
    assert.equal(await ta.inputValue(), "测试十个字输入看看呀");

    // Submit Round 1 with XSS payload in answer to verify Diff DOM escaping later
    await ta.fill('<img src=x onerror="window.__QA_XSS__=1"> 【核心结论】等价类、边界值、状态迁移，Creed 项目验了 37/38 条，诚实边界待核实。');
    await page.locator('button[data-persona="bar-raiser"]').click();
    const stayBtn = page.getByRole("button", { name: "仅提交留在本题" });
    if ((await stayBtn.count()) > 0 && (await stayBtn.first().isVisible())) {
      await stayBtn.first().click();
    } else {
      await page.getByRole("button", { name: /提交本题评分/ }).first().click();
    }
    await page.getByRole("button", { name: "提交追问（后台批改）" }).waitFor({ timeout: 6000 });

    // Audit Studio in 4-matrix
    for (const vp of [{ width: 1440, height: 900 }, { width: 1024, height: 768 }]) {
      await page.setViewportSize(vp);
      for (const theme of ["light", "dark"]) {
        await page.evaluate((t) => window.__CAREER_DRILL_PREVIEW__.setTheme(t), theme);
        await page.waitForTimeout(150);
        allReports.push(await runDomAudit(page, `studio_${vp.width}x${vp.height}_${theme}`));
      }
    }

    // Complete Round 2 & Round 3
    await page.locator(".cd-textarea--sm").first().fill("R2 补充幂等键与 409/429 限流。");
    await page.getByRole("button", { name: "提交追问（后台批改）" }).click();
    await page.waitForTimeout(350);
    await page.locator(".cd-textarea--sm").first().fill("R3 补充弱网回查 DB 证据与冷启边界。");
    await page.getByRole("button", { name: "提交追问（后台批改）" }).click();
    await page.getByTestId("followup-complete-card").waitFor({ timeout: 6000 });

    // TEST: Clicking "重新练本题" -> submitting a new draft via main composer!
    const roundInfoBeforeRetry = await page.evaluate(() =>
      window.__CAREER_DRILL_PREVIEW__.getSlotRoundInfo("Q-001")
    );
    await page.getByTestId("followup-complete-card").getByRole("button", { name: "重新练本题" }).click();
    await page.waitForTimeout(200);
    await ta.fill("点击重新练本题后提交的第4轮测试作答。");
    const stayBtn2 = page.getByRole("button", { name: "仅提交留在本题" });
    if ((await stayBtn2.count()) > 0 && (await stayBtn2.first().isVisible())) {
      await stayBtn2.first().click();
    } else {
      await page.getByRole("button", { name: /提交本题评分/ }).first().click();
    }
    await page.waitForTimeout(500);
    const roundInfoAfterRetry = await page.evaluate(() =>
      window.__CAREER_DRILL_PREVIEW__.getSlotRoundInfo("Q-001")
    );

    // Open Diff Panel and verify XSS didn't fire + audit 4-matrix
    await page.getByRole("button", { name: /对比历史演进/ }).click();
    await page.getByTestId("answer-diff-panel").waitFor({ timeout: 3000 });
    const xssFired = await page.evaluate(() => Boolean(window.__QA_XSS__));
    assert.equal(xssFired, false, "XSS MUST NOT execute in AnswerDiffPanel");
    for (const vp of [{ width: 1440, height: 900 }, { width: 1024, height: 768 }]) {
      await page.setViewportSize(vp);
      for (const theme of ["light", "dark"]) {
        await page.evaluate((t) => window.__CAREER_DRILL_PREVIEW__.setTheme(t), theme);
        await page.waitForTimeout(150);
        allReports.push(await runDomAudit(page, `diff_${vp.width}x${vp.height}_${theme}`));
      }
    }
    // Verify diff panel renders +/- markers for accessibility
    const diffHtmlText = await page.getByTestId("answer-diff-panel").innerText();
    assert.ok(diffHtmlText.includes("+ ") || diffHtmlText.includes("− "), "Diff panel should render +/- markers");
    await page.keyboard.press("Escape");
    await page.waitForTimeout(150);
    assert.equal(await page.getByTestId("answer-diff-panel").count(), 0);

    // Audit History Tab
    await page.getByRole("tab", { name: /作答记录/ }).click();
    await page.waitForTimeout(200);
    for (const vp of [{ width: 1440, height: 900 }, { width: 1024, height: 768 }]) {
      await page.setViewportSize(vp);
      for (const theme of ["light", "dark"]) {
        await page.evaluate((t) => window.__CAREER_DRILL_PREVIEW__.setTheme(t), theme);
        await page.waitForTimeout(150);
        allReports.push(await runDomAudit(page, `history_${vp.width}x${vp.height}_${theme}`));
      }
    }

    // Audit Mock Tab nested button / unlabeled buttons
    await page.getByRole("tab", { name: /模拟面试/ }).click();
    await page.waitForTimeout(200);
    allReports.push(await runDomAudit(page, "mock_1440x900_dark"));

    // Print structured JSON summary
    console.log(JSON.stringify({
      consoleErrors,
      pageErrors,
      dialogs,
      externalRequests,
      roundInfoBeforeRetry,
      roundInfoAfterRetry,
      xssFired,
      findingsSummary: allReports.filter((r) => r.findings.length > 0)
    }, null, 2));
  } finally {
    if (browser) await browser.close().catch(() => {});
    if (child && !child.killed) child.kill();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

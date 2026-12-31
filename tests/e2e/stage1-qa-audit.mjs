import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs";
import { chromium } from "playwright-core";

const CHROME_CANDIDATES = [
  "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
  "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe"
];
const chromePath = CHROME_CANDIDATES.find((p) => fs.existsSync(p));
assert.ok(chromePath, "Chrome binary not found");

const server = spawn(process.execPath, ["preview/serve.mjs", "--port", "0"], {
  cwd: process.cwd(),
  stdio: ["ignore", "pipe", "pipe"]
});

const url = await new Promise((resolve, reject) => {
  const timer = setTimeout(() => reject(new Error("serve timeout")), 8000);
  let buf = "";
  server.stdout.on("data", (chunk) => {
    buf += chunk.toString("utf8");
    const m = buf.match(/http:\/\/127\.0\.0\.1:\d+/);
    if (m) {
      clearTimeout(timer);
      resolve(m[0]);
    }
  });
  server.on("exit", (code) => reject(new Error(`server exited ${code}`)));
});

const consoleErrors = [];
const pageErrors = [];
const extRequests = [];
let browser;

try {
  browser = await chromium.launch({
    executablePath: chromePath,
    headless: true,
    args: ["--no-sandbox", "--disable-gpu"]
  });
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();

  const failedUrls = [];
  page.on("response", (res) => {
    if (res.status() >= 400) failedUrls.push(`${res.status()} ${res.url()}`);
  });
  page.on("console", (msg) => {
    if (msg.type() === "error") consoleErrors.push(msg.text());
  });
  page.on("pageerror", (err) => pageErrors.push(err.message));
  page.on("request", (req) => {
    const u = req.url();
    if (!u.startsWith("http://127.0.0.1") && !u.startsWith("data:") && !u.startsWith("blob:")) {
      extRequests.push(u);
    }
  });

  await page.goto(url, { waitUntil: "networkidle" });
  await page.waitForSelector(".cd-app", { timeout: 10000 });

  const results = {};

  // 1. Check RedRescueBanner presence for Q-001 & Q-007, absence for Q-003 (yellow), Q-087, Q-053
  const bannerCheck = {};
  for (const qid of ["Q-001", "Q-007", "Q-003", "Q-087", "Q-053"]) {
    await page.evaluate((id) => window.__CAREER_DRILL_PREVIEW__.jumpToQuestion(id), qid);
    await page.waitForTimeout(150);
    const count = await page.locator(".cd-rescue-banner").count();
    const text = count > 0 ? await page.locator(".cd-rescue-banner").first().innerText() : "";
    bannerCheck[qid] = { count, text: text.replace(/\n+/g, " | ").slice(0, 90) };
  }
  results.bannerCheck = bannerCheck;

  // 2. Verify SmoothCollapse CSS transition property & aria-expanded on Q-007
  await page.evaluate(() => window.__CAREER_DRILL_PREVIEW__.jumpToQuestion("Q-007"));
  await page.waitForTimeout(150);
  const collapseInfo = await page.evaluate(() => {
    const sc = document.querySelector(".cd-smooth-collapse");
    const cs = sc ? getComputedStyle(sc) : null;
    const triggers = Array.from(document.querySelectorAll("[aria-expanded]")).map((el) => ({
      text: (el.textContent || "").trim().slice(0, 32),
      expanded: el.getAttribute("aria-expanded"),
      hasControls: el.hasAttribute("aria-controls"),
      controls: el.getAttribute("aria-controls")
    }));
    const preSubmitHiddenText = document.querySelector(".preview-workspace-mount")?.textContent || "";
    return {
      transitionProperty: cs?.transitionProperty,
      transitionDuration: cs?.transitionDuration,
      gridTemplateRows: cs?.gridTemplateRows,
      dataOpen: sc?.getAttribute("data-open"),
      triggers,
      leaksCoreConclusion: preSubmitHiddenText.includes("这 6 个高频状态码直接决定排障第一跳去哪查"),
      leaksP7Rewrite: preSubmitHiddenText.includes("排障 6 个码张嘴定界")
    };
  });
  results.collapseInfo = collapseInfo;

  // 3. Submit Q-007 & check post-submit guide + ammo + XSS freedom
  await page.locator("textarea.cd-textarea--lg").first().fill("401 未认证 403 禁止 409 冲突 429 限流 502 无效响应 504 超时");
  await page.evaluate(() => window.__CAREER_DRILL_PREVIEW__.setMockMode("normal"));
  await page.getByRole("button", { name: /仅提交留在本题|提交本题评分/ }).first().click();
  await page.locator(".cd-guide-card").first().waitFor({ timeout: 8000 });
  await page.waitForTimeout(350);

  // Check Q-087 pre-submit L2 leak
  await page.evaluate(() => window.__CAREER_DRILL_PREVIEW__.jumpToQuestion("Q-087"));
  await page.waitForTimeout(150);
  const q87PreText = await page.locator(".preview-workspace-mount").innerText();
  results.q87LeakL2 = q87PreText.includes("64-byte patch") && q87PreText.includes("I diagnosed");

  // 4. Check Q-053 ammo panel + S vs A + 待核实 badges
  await page.evaluate(() => window.__CAREER_DRILL_PREVIEW__.jumpToQuestion("Q-053"));
  await page.waitForTimeout(150);
  results.ammoInfo = await page.evaluate(() => {
    const items = Array.from(document.querySelectorAll(".cd-ammo-item")).map((el) => ({
      id: el.getAttribute("data-ammo-id"),
      tier: el.getAttribute("data-ammo-tier"),
      text: (el.textContent || "").replace(/\s+/g, " ").trim().slice(0, 110)
    }));
    return { items };
  });

  // 5. DOM jhua-ui-ux audit across 4 viewport/theme combinations
  const matrix = [];
  for (const vp of [{ width: 1440, height: 900 }, { width: 1024, height: 768 }]) {
    await page.setViewportSize(vp);
    for (const theme of ["light", "dark"]) {
      await page.evaluate((t) => window.__CAREER_DRILL_PREVIEW__.setTheme(t), theme);
      await page.waitForTimeout(150);
      const audit = await page.evaluate(() => {
        const selects = document.querySelectorAll("select").length;
        const buttons = Array.from(document.querySelectorAll("button"));
        const unlabeledIconButtons = buttons
          .filter((b) => {
            const txt = (b.textContent || "").trim();
            const aria = (b.getAttribute("aria-label") || "").trim();
            const title = (b.getAttribute("title") || "").trim();
            const hasSvg = Boolean(b.querySelector("svg"));
            return hasSvg && !txt && !aria && !title;
          })
          .map((b) => b.className);
        const tabularEls = Array.from(document.querySelectorAll(".cd-tabular, .cd-stopwatch-time, .cd-score-num")).map((el) => ({
          cls: el.className,
          fvn: getComputedStyle(el).fontVariantNumeric
        }));
        const dock = document.querySelector(".cd-queue-float");
        const dockRect = dock ? dock.getBoundingClientRect() : null;
        return {
          sw: document.documentElement.scrollWidth,
          iw: window.innerWidth,
          overflow: document.documentElement.scrollWidth > window.innerWidth + 1,
          selects,
          unlabeledIconButtons,
          tabularCount: tabularEls.length,
          tabularBad: tabularEls.filter((x) => !x.fvn.includes("tabular-nums")).slice(0, 5),
          hasDock: Boolean(dock),
          dockRect
        };
      });
      matrix.push({ vp: `${vp.width}x${vp.height}`, theme, ...audit });
    }
  }
  results.matrix = matrix;

  // 6. Bank tab check
  await page.getByRole("tab", { name: /题库总览/ }).click();
  await page.waitForTimeout(200);
  results.bankAudit = await page.evaluate(() => {
    const badges = Array.from(document.querySelectorAll(".cd-bank-micro-badge")).map((b) => b.textContent?.trim());
    const counts = badges.reduce((acc, k) => ((acc[k] = (acc[k] || 0) + 1), acc), {});
    const tableWrap = document.querySelector(".cd-table-wrap");
    return {
      sw: document.documentElement.scrollWidth,
      iw: window.innerWidth,
      tableWrapScrollW: tableWrap?.scrollWidth,
      tableWrapClientW: tableWrap?.clientWidth,
      badgeCounts: counts,
      hasRescuePill: Array.from(document.querySelectorAll("button")).some((b) => b.textContent?.trim() === "有急救"),
      hasL2Pill: Array.from(document.querySelectorAll("button")).some((b) => b.textContent?.trim() === "有 L2")
    };
  });

  console.log(JSON.stringify({ results, failedUrls, consoleErrors, pageErrors, extRequests }, null, 2));

  assert.equal(consoleErrors.length, 0, "console errors detected");
  assert.equal(pageErrors.length, 0, "page errors detected");
  assert.equal(extRequests.length, 0, "external requests detected");
} finally {
  if (browser) await browser.close().catch(() => {});
  server.kill("SIGTERM");
}

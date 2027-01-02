import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import * as fs from "node:fs";
import * as http from "node:http";
import * as path from "node:path";
import { chromium } from "playwright-core";

const ROOT = process.cwd();
const CHROME_PATH =
  process.env.CHROME_PATH ||
  "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const DIST_BUNDLE = path.join(ROOT, "preview", "dist", "bundle.js");

function rawHttpGetStatus(port, rawPath) {
  return new Promise((resolve, reject) => {
    const req = http.request(
      {
        host: "127.0.0.1",
        port,
        method: "GET",
        path: rawPath
      },
      (res) => {
        res.resume();
        res.on("end", () => resolve(res.statusCode || 0));
      }
    );
    req.on("error", reject);
    req.end();
  });
}

function startServeProcess() {
  return new Promise((resolve, reject) => {
    const child = spawn(
      process.execPath,
      [path.join(ROOT, "preview", "serve.mjs"), "--port", "0"],
      {
        cwd: ROOT,
        stdio: ["ignore", "pipe", "pipe"]
      }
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
      reject(
        new Error(`Preview server exited early with code ${code}: ${stderr}`)
      );
    });
  });
}

async function submitCurrentAnswer(page) {
  const stayBtn = page.getByRole("button", { name: "仅提交留在本题" });
  if ((await stayBtn.count()) > 0 && (await stayBtn.first().isVisible())) {
    await stayBtn.first().click();
    return;
  }
  await page.getByRole("button", { name: /提交本题评分/ }).first().click();
}

async function main() {
  assert.ok(
    fs.existsSync(DIST_BUNDLE),
    `Missing ${DIST_BUNDLE}. Run "npm run build:preview" first.`
  );
  assert.ok(
    fs.existsSync(CHROME_PATH),
    `Chrome executable not found at ${CHROME_PATH}. Set CHROME_PATH env var.`
  );

  const bundleText = fs.readFileSync(DIST_BUNDLE, "utf8");
  const leakedRequire = bundleText.match(
    /require\(["'](?:obsidian|fs|child_process|os|path|node:[^"']+)["']\)/g
  );
  assert.equal(
    leakedRequire,
    null,
    `preview/dist/bundle.js leaked unresolved requires: ${String(leakedRequire)}`
  );

  const { child: serverProc, port, url } = await startServeProcess();
  let browser = null;

  const consoleErrors = [];
  const pageErrors = [];
  const externalRequests = [];
  const dialogs = [];

  try {
    // 1. Security: HTTP path traversal checks (sent verbatim over raw HTTP)
    const traversalPaths = [
      "/../../package.json",
      "/%2e%2e/main.js",
      "/%252e%252e/package.json",
      "/..\\..\\package.json",
      "/%2e%2e%5cmain.js"
    ];
    for (const badPath of traversalPaths) {
      const status = await rawHttpGetStatus(port, badPath);
      assert.equal(
        status,
        403,
        `Expected 403 for traversal path "${badPath}", got ${status}`
      );
    }
    console.log("[e2e] Path traversal checks passed (all 403).");

    // 2. Launch Chrome headless via playwright-core
    browser = await chromium.launch({
      executablePath: CHROME_PATH,
      headless: true,
      args: ["--no-sandbox", "--disable-gpu-sandbox"]
    });

    const context = await browser.newContext({
      viewport: { width: 1440, height: 900 }
    });
    const page = await context.newPage();

    // Block and record any external non-loopback network request
    await page.route("**/*", (route) => {
      const reqUrl = route.request().url();
      if (
        reqUrl.startsWith("http://127.0.0.1:") ||
        reqUrl.startsWith("data:") ||
        reqUrl.startsWith("blob:")
      ) {
        route.continue();
      } else {
        externalRequests.push(reqUrl);
        route.abort("blockedbyclient");
      }
    });

    page.on("console", (msg) => {
      if (msg.type() === "error") {
        consoleErrors.push(msg.text());
      }
    });
    page.on("pageerror", (err) => {
      pageErrors.push(err.message);
    });
    page.on("dialog", async (dlg) => {
      dialogs.push(`${dlg.type()}: ${dlg.message()}`);
      await dlg.dismiss();
    });

    await page.goto(url, { waitUntil: "domcontentloaded" });
    await page.getByText("预览沙盒 · 确定性 Mock").waitFor({ timeout: 10000 });
    await page.getByRole("tab", { name: /刷题工作台/ }).waitFor({ timeout: 10000 });

    // Confirm no naked <select> anywhere on the page
    const nakedSelectCount = await page.locator("select").count();
    assert.equal(nakedSelectCount, 0, "Expected zero naked <select> elements");

    // Confirm preview topbar icon-only buttons have aria-label or title
    const missingLabelBtns = await page.evaluate(() => {
      const bar = document.querySelector(".preview-topbar");
      if (!bar) return ["missing .preview-topbar"];
      const bad = [];
      for (const btn of bar.querySelectorAll("button")) {
        const text = (btn.textContent || "").trim();
        const aria = btn.getAttribute("aria-label") || "";
        const title = btn.getAttribute("title") || "";
        if (!text && !aria && !title) {
          bad.push(btn.outerHTML.slice(0, 80));
        }
      }
      return bad;
    });
    assert.deepEqual(missingLabelBtns, [], `Buttons missing a11y labels: ${missingLabelBtns}`);

    // Initial vault snapshot check
    const initialSnap = await page.evaluate(() =>
      window.__CAREER_DRILL_PREVIEW__.getVaultSnapshot()
    );
    assert.equal(
      initialSnap.totalAttempts,
      20,
      `Expected 20 seeded attempts, got ${initialSnap.totalAttempts}`
    );
    assert.equal(initialSnap.progress.items["Q-001"]?.mastery, "red");
    assert.equal(initialSnap.progress.items["Q-002"]?.avgScore, 4.75);

    // 3. GJ-01: Smoke-test all 6 main tabs
    const tabChecks = [
      { label: /刷题工作台/, mustContain: "我的作答" },
      { label: /模拟面试/, mustContain: "Track B" },
      { label: /作答记录/, mustContain: "Q-001" },
      { label: /题库总览/, mustContain: "TOP 24 高频题库总览" },
      { label: /数据仪表盘/, mustContain: "" },
      { label: /经验与校准/, mustContain: "KrabAgent" }
    ];

    for (const tc of tabChecks) {
      await page.getByRole("tab", { name: tc.label }).click();
      await page.waitForTimeout(180);
      const bodyText = (await page.locator(".preview-workspace-mount").innerText()).trim();
      assert.ok(bodyText.length > 50, `Tab ${tc.label} rendered empty content`);
      if (tc.mustContain) {
        assert.ok(
          bodyText.includes(tc.mustContain),
          `Tab ${tc.label} missing expected text "${tc.mustContain}"`
        );
      }
    }
    console.log("[e2e] GJ-01 all 6 tabs rendered with real content.");

    // 4. GJ-02: Light / Dark toggle + ECharts + 4 viewport/mode overflow matrix
    await page.getByRole("tab", { name: /数据仪表盘/ }).click();
    await page.waitForTimeout(350);

    const viewports = [
      { width: 1440, height: 900 },
      { width: 1024, height: 768 }
    ];
    for (const vp of viewports) {
      await page.setViewportSize(vp);
      for (const theme of ["light", "dark"]) {
        await page.evaluate((t) => window.__CAREER_DRILL_PREVIEW__.setTheme(t), theme);
        await page.waitForTimeout(250);

        const bodyClassOk = await page.evaluate(
          (t) => document.body.classList.contains(`theme-${t}`),
          theme
        );
        assert.ok(bodyClassOk, `Expected body class theme-${theme}`);

        const canvasInfo = await page.evaluate(() => {
          const canvases = Array.from(document.querySelectorAll("canvas"));
          return canvases.map((c) => {
            const r = c.getBoundingClientRect();
            return { w: r.width, h: r.height };
          });
        });
        assert.ok(
          canvasInfo.some((c) => c.w > 100 && c.h > 100),
          `Expected non-zero ECharts canvas on ${vp.width}x${vp.height} ${theme}, got ${JSON.stringify(canvasInfo)}`
        );

        const overflow = await page.evaluate(() => ({
          scrollWidth: document.documentElement.scrollWidth,
          innerWidth: window.innerWidth
        }));
        assert.ok(
          overflow.scrollWidth <= overflow.innerWidth + 1,
          `Horizontal overflow at ${vp.width}x${vp.height} ${theme}: ${overflow.scrollWidth} > ${overflow.innerWidth}`
        );
      }
    }
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.evaluate(() => window.__CAREER_DRILL_PREVIEW__.setTheme("light"));
    console.log("[e2e] GJ-02 Light/Dark toggle, ECharts, and 4-matrix overflow checks passed.");

    // 5. GJ-03: Normal Mock grading flow + blank-answer guard
    await page.getByRole("tab", { name: /刷题工作台/ }).click();
    await page.evaluate(() => window.__CAREER_DRILL_PREVIEW__.jumpToQuestion("Q-001"));
    await page.waitForTimeout(150);

    const textarea = page.locator("textarea.cd-textarea--lg").first();
    await textarea.fill("   \n  ");
    await submitCurrentAnswer(page);
    await page.waitForTimeout(200);
    const afterBlankSnap = await page.evaluate(() =>
      window.__CAREER_DRILL_PREVIEW__.getVaultSnapshot()
    );
    assert.equal(afterBlankSnap.totalAttempts, 20, "Blank answer must not create an attempt");

    await textarea.fill(
      "我会按等价类、边界值、状态迁移三层来测试登录表单，并补充弱网重试幂等与防刷安全校验。"
    );
    await submitCurrentAnswer(page);

    await page.locator(".cd-eval-card").first().waitFor({ timeout: 8000 });
    const evalCardText = await page.locator(".cd-eval-card").first().innerText();
    assert.ok(evalCardText.includes("/10"), "Expected score /10 in eval card");
    assert.ok(evalCardText.includes("预览 Mock"), "Expected Mock marker in eval card");

    // Toggle EN L2 ideal answer
    await page.getByRole("button", { name: "英文 L2 口语" }).first().click();
    const enText = await page.locator(".cd-ideal-body").first().innerText();
    assert.ok(enText.includes("Core takeaway"), "Expected L2 EN takeaway in ideal answer");

    const afterNormalSnap = await page.evaluate(() =>
      window.__CAREER_DRILL_PREVIEW__.getVaultSnapshot()
    );
    assert.equal(afterNormalSnap.totalAttempts, 21, "Expected totalAttempts to increment to 21");

    await page.getByRole("tab", { name: /作答记录/ }).click();
    await page.waitForTimeout(200);
    const historyCount = await page.locator(".cd-history-card, .cd-history-head").count();
    assert.ok(historyCount >= 21, `Expected >= 21 history entries rendered, got ${historyCount}`);
    console.log("[e2e] GJ-03 normal deterministic Mock grading flow passed (20 -> 21).");

    // 6. GJ-04: Slow mode (TaskQueueDock + completion) & Error mode (draft preserved)
    await page.getByRole("tab", { name: /刷题工作台/ }).click();
    await page.locator('.preview-mode-btn[data-mode="slow"]').click();
    await page.evaluate(() => {
      window.__CAREER_DRILL_PREVIEW__.setMockDelayMs(1800);
      window.__CAREER_DRILL_PREVIEW__.jumpToQuestion("Q-002");
    });
    await page.waitForTimeout(150);
    await page.locator("textarea.cd-textarea--lg").first().fill(
      "结合 CI 白盒单测、接口灰盒与核心主链路黑盒冒烟做分层覆盖，兼顾安全与维护成本。"
    );
    await submitCurrentAnswer(page);

    // Must show TaskQueueDock and pending banner immediately while slow mock runs
    await page.getByRole("region", { name: "后台批改队列" }).waitFor({ timeout: 2000 });
    await page.locator(".cd-queue-banner").waitFor({ timeout: 2000 });

    // Eventually completes and increments to 22
    await page.locator(".cd-eval-card").first().waitFor({ timeout: 8000 });
    const afterSlowSnap = await page.evaluate(() =>
      window.__CAREER_DRILL_PREVIEW__.getVaultSnapshot()
    );
    assert.equal(afterSlowSnap.totalAttempts, 22, "Expected totalAttempts to reach 22 after slow mock");

    // Switch to error mode and verify draft retention + explicit error UI
    await page.locator('.preview-mode-btn[data-mode="error"]').click();
    await page.evaluate(() => window.__CAREER_DRILL_PREVIEW__.jumpToQuestion("Q-003"));
    await page.waitForTimeout(150);
    const keepDraft = "保留草稿验证：401 未认证、403 无权限、502 上游异常、504 超时。";
    await page.locator("textarea.cd-textarea--lg").first().fill(keepDraft);
    await submitCurrentAnswer(page);

    await page.locator(".cd-callout--red").getByText(/上次批改失败/).waitFor({ timeout: 6000 });
    const actualDraft = await page.locator("textarea.cd-textarea--lg").first().inputValue();
    assert.equal(actualDraft, keepDraft, "Draft text MUST be preserved on grading error");
    console.log("[e2e] GJ-04 slow & error Mock flows passed (draft preserved).");

    // 7. DDT: XSS + 5000-char boundary check in normal mode
    // Collapse expanded v3.0 bottom-right TaskQueueDock so it doesn't overlap submit buttons
    const collapseDockBtn = page.getByRole("button", { name: "收起队列" });
    if ((await collapseDockBtn.count()) > 0 && (await collapseDockBtn.isVisible())) {
      await collapseDockBtn.click();
      await page.locator(".cd-dock-pill").waitFor({ timeout: 3000 });
    }
    await page.locator('.preview-mode-btn[data-mode="normal"]').click();
    await page.evaluate(() => window.__CAREER_DRILL_PREVIEW__.jumpToQuestion("Q-004"));
    await page.waitForTimeout(150);
    const xssPayload =
      '<img src=x onerror="window.__XSS_FIRED__=true"> 边界与状态迁移。' +
      "分析堆栈并做二分定位与回归护栏。".repeat(320);
    assert.ok(xssPayload.length >= 5000, "Payload should be >= 5000 chars");
    await page.locator("textarea.cd-textarea--lg").first().fill(xssPayload);
    await submitCurrentAnswer(page);
    await page.locator(".cd-eval-card").first().waitFor({ timeout: 8000 });

    const xssFired = await page.evaluate(() => Boolean(window.__XSS_FIRED__));
    assert.equal(xssFired, false, "XSS payload MUST NOT execute");
    await page.setViewportSize({ width: 1024, height: 768 });
    await page.waitForTimeout(200);
    const longOverflow = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth
    }));
    assert.ok(
      longOverflow.scrollWidth <= longOverflow.innerWidth + 1,
      `Overflow after 5000-char XSS answer: ${longOverflow.scrollWidth} > ${longOverflow.innerWidth}`
    );
    console.log("[e2e] DDT XSS + 5000-char boundary checks passed.");

    // 8. GJ-05: Reset fixture + spawn() explicit rejection check
    await page.getByRole("button", { name: "重置夹具" }).click();
    await page.waitForTimeout(350);
    const afterResetSnap = await page.evaluate(() =>
      window.__CAREER_DRILL_PREVIEW__.getVaultSnapshot()
    );
    assert.equal(
      afterResetSnap.totalAttempts,
      20,
      `Expected reset vault to restore 20 attempts, got ${afterResetSnap.totalAttempts}`
    );

    const spawnCheck = await page.evaluate(() =>
      window.__CAREER_DRILL_PREVIEW__.invokeSpawnCheck()
    );
    assert.equal(spawnCheck.threw, true, "mock-node spawn() MUST throw");
    assert.ok(
      spawnCheck.message.includes("预览沙盒禁调本地"),
      `Unexpected spawn error message: ${spawnCheck.message}`
    );
    console.log("[e2e] GJ-05 reset fixture & spawn() explicit rejection passed.");

    // =========================================================================
    // Stage 1 Golden Journeys (002-spoken-guides-and-project-ammo)
    // =========================================================================
    const roBefore = await page.evaluate(() => {
      const files = window.__CAREER_DRILL_PREVIEW__.getVaultSnapshot().files;
      const out = {};
      for (const [k, v] of Object.entries(files)) {
        if (
          k.includes("C-诊断与百题详答/") ||
          k.includes("03-项目复盘/") ||
          k.includes("B-项目沉淀/")
        ) {
          out[k] = v;
        }
      }
      return out;
    });
    assert.ok(
      Object.keys(roBefore).length >= 9,
      `Expected >= 9 read-only Stage 1 fixture files, got ${Object.keys(roBefore).length}`
    );

    // Stage 1 GJ-01: Q-007 blind-first non-spoiler -> red rescue -> post-submit 4 sections + P7 rewrite
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.evaluate(() => window.__CAREER_DRILL_PREVIEW__.setTheme("light"));
    await page.getByRole("tab", { name: /刷题工作台/ }).click();
    await page.evaluate(() => window.__CAREER_DRILL_PREVIEW__.jumpToQuestion("Q-007"));
    await page.waitForTimeout(200);

    const rescueBanner = page.locator(".cd-rescue-banner").first();
    await rescueBanner.waitFor({ timeout: 4000 });
    const rescueText = await rescueBanner.innerText();
    assert.ok(rescueText.includes("概念硬伤高危"), `Expected critical rescue badge, got: ${rescueText}`);

    // Pre-submit hint must start collapsed and NOT leak full answer
    const hintBtn = page.getByRole("button", { name: /破题口诀与防踩雷/ });
    assert.equal(await hintBtn.getAttribute("aria-expanded"), "false");
    const preSubmitStudioText = await page.locator(".preview-workspace-mount").innerText();
    assert.ok(
      !preSubmitStudioText.includes("这 6 个高频状态码直接决定排障第一跳去哪查"),
      "Pre-submit DOM MUST NOT expose coreConclusion spoiler"
    );
    assert.ok(
      !preSubmitStudioText.includes("排障 6 个码张嘴定界"),
      "Pre-submit DOM MUST NOT expose p7Rewrite spoiler"
    );

    await hintBtn.click();
    await page.waitForTimeout(250);
    assert.equal(await hintBtn.getAttribute("aria-expanded"), "true");
    const hintBoxText = await page.locator(".cd-blind-hint-box").innerText();
    assert.ok(hintBoxText.includes("一句话口诀"), "Expected oneLiner inside blind hint");
    assert.ok(hintBoxText.includes("高频痛点防线"), "Expected pitfallGuard inside blind hint");
    assert.ok(
      hintBoxText.includes("轻量口诀提示（含核心骨架，看过建议重刷纯盲答）"),
      "Expected honest blind-hint copy"
    );

    // Submit answer -> unlock 4-section spoken guide + P7 rewrite
    await page.locator("textarea.cd-textarea--lg").first().fill(
      "401 未认证，403 无权限，409 冲突，429 限流，502 上游无效响应，504 网关超时。"
    );
    await submitCurrentAnswer(page);
    await page.locator(".cd-guide-card").first().waitFor({ timeout: 8000 });
    const guideText = await page.locator(".cd-guide-card").first().innerText();
    for (const sectionTitle of ["核心结论", "实战抓手", "高频追问与接招", "避坑 / 诚实边界", "P7 急救改写话术"]) {
      assert.ok(guideText.includes(sectionTitle), `Post-submit guide missing "${sectionTitle}"`);
    }
    console.log("[e2e] Stage 1 GJ-01 (Q-007 blind-first & post-submit 4-section guide) passed.");

    // Stage 1 GJ-02: Q-087 L2 English buffers pre-submit & L2 blockquote + vocab + Creed post-submit
    await page.evaluate(() => window.__CAREER_DRILL_PREVIEW__.jumpToQuestion("Q-087"));
    await page.waitForTimeout(200);
    const l2BufBtn = page.getByRole("button", { name: /外企 L2 开口救命缓冲句/ });
    assert.equal(await l2BufBtn.getAttribute("aria-expanded"), "false");
    await l2BufBtn.click();
    await page.waitForTimeout(220);
    const l2BufRows = await page.locator(".cd-l2-buffer-item").count();
    assert.equal(l2BufRows, 5, `Expected 5 L2 survival buffer lines, got ${l2BufRows}`);
    const preL2Text = await page.locator(".preview-workspace-mount").innerText();
    assert.ok(
      !preL2Text.includes("My proudest project is moving a VR game from v45 to v70"),
      "Pre-submit DOM MUST NOT leak L2 English full answer"
    );

    await page.locator("textarea.cd-textarea--lg").first().fill(
      "My proudest project is Creed v70 offline patch, 64-byte patch verified on two PICO headsets."
    );
    await submitCurrentAnswer(page);
    await page.locator(".cd-guide-l2-quote").first().waitFor({ timeout: 8000 });
    const l2QuoteText = await page.locator(".cd-guide-l2-quote").first().innerText();
    assert.ok(l2QuoteText.includes("64-byte patch"), "Expected L2 English answer text");
    const vocabText = await page.locator(".cd-l2-vocab-wrap").first().innerText();
    assert.ok(vocabText.includes("64-byte patch"), "Expected vocab chip 64-byte patch");
    const ammoFirst = await page.locator(".cd-ammo-item").first().innerText();
    assert.ok(ammoFirst.includes("Creed"), "Expected Creed ranked #1 for Q-087");
    assert.ok(ammoFirst.includes("S 级 · 商业主力/王牌"), "Expected S-tier commercial badge on Creed");
    console.log("[e2e] Stage 1 GJ-02 (Q-087 L2 buffers, English answer & vocab chips) passed.");

    // Stage 1 FixR1: nonBlindRevealed persists across question/tab switches and stamps attempt
    await page.evaluate(() => window.__CAREER_DRILL_PREVIEW__.jumpToQuestion("Q-001"));
    await page.waitForTimeout(180);
    await page.getByRole("button", { name: /急救展开完整详答/ }).click();
    await page.waitForTimeout(200);
    await page.getByRole("button", { name: /确认展开（非盲答）/ }).click();
    await page.waitForTimeout(220);
    assert.ok(
      (await page.locator(".cd-guide-card").first().innerText()).includes("非盲答"),
      "Expected 非盲答 badge after manual reveal"
    );
    // Switch away to Bank and back to Studio -> nonBlind state MUST persist!
    await page.getByRole("tab", { name: /题库总览/ }).click();
    await page.waitForTimeout(150);
    await page.getByRole("tab", { name: /刷题工作台/ }).click();
    await page.evaluate(() => window.__CAREER_DRILL_PREVIEW__.jumpToQuestion("Q-001"));
    await page.waitForTimeout(180);
    assert.ok(
      (await page.locator(".cd-guide-card").first().innerText()).includes("非盲答"),
      "nonBlindRevealed MUST persist across tab switches"
    );
    await page.locator("textarea.cd-textarea--lg").first().fill("等价类、边界值、判定表、正交、状态迁移、错误推测。");
    await submitCurrentAnswer(page);
    await page.locator(".cd-eval-card").first().waitFor({ timeout: 8000 });
    assert.ok(
      (await page.locator(".cd-eval-card").first().innerText()).includes("非盲答"),
      "Submitted attempt after manual reveal MUST carry 非盲答 badge"
    );
    console.log("[e2e] Stage 1 FixR1 (nonBlindRevealed persistence & stamping) passed.");

    // Stage 1 GJ-03: Project Ammo S vs A (commercial vs personal) separation, doNotCite & 待核实 badge
    await page.evaluate(() => window.__CAREER_DRILL_PREVIEW__.jumpToQuestion("Q-053"));
    await page.waitForTimeout(200);
    const ammoPanel = page.getByTestId("project-ammo-panel");
    const ammoPanelText = await ammoPanel.innerText();
    assert.ok(!ammoPanelText.includes("项目沉淀总账"), "Index file MUST be excluded from project ammo");
    assert.ok(!ammoPanelText.includes("运营数据中台"), "doNotCite card MUST be excluded from auto-ranking");
    const ammoItems = ammoPanel.locator(".cd-ammo-item");
    assert.ok((await ammoItems.count()) >= 3, "Expected Creed (S), BB (A-comm), RayNeo (A-personal) on Q-053");
    assert.equal(await ammoItems.nth(0).getAttribute("data-ammo-tier"), "S");
    assert.equal(await ammoItems.nth(0).getAttribute("data-ammo-origin"), "commercial");
    // Commercial A-tier (勇拳冲锋) must NOT show 个人预研 disclaimer
    const bbCardText = await ammoItems.nth(1).innerText();
    assert.equal(await ammoItems.nth(1).getAttribute("data-ammo-origin"), "commercial");
    assert.ok(bbCardText.includes("A 级 · 商业实战/支撑"), `Expected commercial A-tier label, got: ${bbCardText}`);
    assert.ok(!bbCardText.includes("非商业交付项目"), "Commercial A-tier card MUST NOT show personal disclaimer");
    // Personal A-tier (RayNeo) must show personal badge, disclaimer, and 待核实 badge
    assert.equal(await ammoItems.nth(2).getAttribute("data-ammo-tier"), "A");
    assert.equal(await ammoItems.nth(2).getAttribute("data-ammo-origin"), "personal-experiment");
    const rayneoText = await ammoItems.nth(2).innerText();
    assert.ok(rayneoText.includes("A 级 · 个人预研/实验"), "Expected A-tier personal label on RayNeo");
    assert.ok(rayneoText.includes("待核实"), "Expected amber 待核实 badge on RayNeo");
    await ammoItems.nth(2).locator(".cd-ammo-item-head").click();
    await page.waitForTimeout(220);
    await ammoItems.nth(2).locator(".cd-ammo-unverified-toggle").click();
    await page.waitForTimeout(220);
    const rayneoExpanded = await ammoItems.nth(2).innerText();
    assert.ok(rayneoExpanded.includes("queqiao-rayneo"), "Expected queqiao-rayneo inside RayNeo unverified details");

    // Browse-all -> verify doNotCite banner on 运营数据中台 & Track D order
    await ammoPanel.getByRole("button", { name: "浏览全部弹药库" }).click();
    await page.waitForTimeout(180);
    const allAmmoText = await ammoPanel.innerText();
    assert.ok(allAmmoText.includes("运营数据中台"), "doNotCite card should be inspectable in browse-all");
    assert.ok(allAmmoText.includes("待确认 · 严禁面试引用"), "Uncollapsed doNotCite banner MUST be visible");
    await ammoPanel.getByRole("button", { name: "Track D" }).click();
    await page.waitForTimeout(180);
    const trackDCards = ammoPanel.locator(".cd-ammo-item");
    assert.ok((await trackDCards.count()) >= 2, "Expected moss and 智能体平台 in Track D filter");
    assert.equal(await trackDCards.nth(0).getAttribute("data-ammo-tier"), "S");
    assert.ok((await trackDCards.nth(0).innerText()).includes("moss"));
    assert.equal(await trackDCards.nth(1).getAttribute("data-ammo-tier"), "A");
    assert.ok((await trackDCards.nth(1).innerText()).includes("智能体平台"));
    console.log("[e2e] Stage 1 GJ-03 (S/A/originKind separation, doNotCite banner & 待核实 badges) passed.");

    // Stage 1 GJ-04: Bank filter pills (有急救 / 有 L2) & Light/Dark 1440x900 + 1024x768 overflow
    await page.getByRole("tab", { name: /题库总览/ }).click();
    await page.waitForTimeout(200);
    const bankText = await page.locator(".cd-table").innerText();
    assert.ok(bankText.includes("详答"), "Expected 详答 micro-badge in Bank table");
    assert.ok(bankText.includes("急救"), "Expected 急救 micro-badge in Bank table");

    await page.getByRole("button", { name: "有 L2" }).click();
    await page.waitForTimeout(150);
    const l2Rows = await page.locator(".cd-table tbody tr").count();
    assert.ok(l2Rows >= 3 && l2Rows <= 5, `Expected only L2 rows (3-5), got ${l2Rows}`);

    await page.getByRole("button", { name: "有急救" }).click();
    await page.waitForTimeout(150);
    const rescueRows = await page.locator(".cd-table tbody tr").count();
    assert.ok(rescueRows >= 5 && rescueRows <= 12, `Expected rescue rows (5-12), got ${rescueRows}`);

    // Overflow matrix on Bank & Studio (Light/Dark x 1440x900 / 1024x768)
    for (const vp of viewports) {
      await page.setViewportSize(vp);
      for (const theme of ["light", "dark"]) {
        await page.evaluate((t) => window.__CAREER_DRILL_PREVIEW__.setTheme(t), theme);
        await page.waitForTimeout(160);
        const ovBank = await page.evaluate(() => ({
          sw: document.documentElement.scrollWidth,
          iw: window.innerWidth
        }));
        assert.ok(ovBank.sw <= ovBank.iw + 1, `Bank overflow at ${vp.width}x${vp.height} ${theme}: ${ovBank.sw} > ${ovBank.iw}`);
      }
    }
    await page.getByRole("tab", { name: /刷题工作台/ }).click();
    for (const vp of viewports) {
      await page.setViewportSize(vp);
      for (const theme of ["light", "dark"]) {
        await page.evaluate((t) => window.__CAREER_DRILL_PREVIEW__.setTheme(t), theme);
        await page.waitForTimeout(160);
        const ovStudio = await page.evaluate(() => ({
          sw: document.documentElement.scrollWidth,
          iw: window.innerWidth
        }));
        assert.ok(ovStudio.sw <= ovStudio.iw + 1, `Studio overflow at ${vp.width}x${vp.height} ${theme}: ${ovStudio.sw} > ${ovStudio.iw}`);
      }
    }
    console.log("[e2e] Stage 1 GJ-04 (Bank pills/badges & Light/Dark overflow matrix) passed.");

    // Stage 1 carry-over check: Q-053 englishHook copy button exists when expanded
    await page.getByRole("tab", { name: /刷题工作台/ }).click();
    await page.evaluate(() => window.__CAREER_DRILL_PREVIEW__.jumpToQuestion("Q-053"));
    await page.waitForTimeout(180);
    // Ensure green/absent rescue diagnostic doesn't render RedRescueBanner
    assert.equal(await page.locator(".cd-rescue-banner").count(), 0, "No rescue banner on green/non-red question");
    // Friction tooltip on 查看得分锚点
    const anchorBtn = page.getByRole("button", { name: /查看得分锚点/ });
    if ((await anchorBtn.count()) > 0) {
      const anchorTitle = await anchorBtn.first().getAttribute("title");
      assert.ok(anchorTitle && anchorTitle.includes("盲答"), "Expected blind-answer friction tooltip on 查看得分锚点");
    }

    // Stage 2 GJ-01: Pacing trainer + non-destructive scaffold + undo + self-check pills
    await page.evaluate(() => window.__CAREER_DRILL_PREVIEW__.resetVault());
    await page.waitForTimeout(200);
    await page.evaluate(() => window.__CAREER_DRILL_PREVIEW__.jumpToQuestion("Q-001"));
    await page.waitForTimeout(220);

    const mainTextarea = page.locator(".cd-textarea--lg").first();
    const initialDraft = "测试输入十个字看看呀";
    await mainTextarea.fill(initialDraft);
    await page.waitForTimeout(120);
    const barTextShort = await page.getByTestId("oral-scaffold-bar").innerText();
    assert.ok(barTextShort.includes("偏短 · 易像抢答"), `Expected short pacing label, got: ${barTextShort}`);

    // Click insert scaffold on non-empty draft -> inline SmoothCollapse strip (NO confirm dialog!)
    await page.getByRole("button", { name: "插入三段骨架" }).click();
    await page.waitForTimeout(250);
    await page.getByRole("button", { name: "追加到开头" }).click();
    await page.waitForTimeout(150);
    const afterPrepend = await mainTextarea.inputValue();
    assert.ok(afterPrepend.startsWith("【核心结论】"), "Expected scaffold prepended");
    assert.ok(afterPrepend.endsWith(initialDraft), "Expected original 10 chars preserved verbatim");

    // Undo restores exact original 10 chars
    await page.getByRole("button", { name: "撤销" }).click();
    await page.waitForTimeout(120);
    assert.equal(await mainTextarea.inputValue(), initialDraft, "Undo must restore exact original draft");

    // Risk word triggers warning pill, deleting clears it
    await mainTextarea.fill("这个 bug 是开发那边没做好，我在 Creed 项目验了 37/38 条。");
    await page.waitForTimeout(120);
    assert.ok(
      (await page.getByTestId("oral-scaffold-bar").innerText()).includes("检测到风险词"),
      "Expected risk word warning on blame phrase"
    );
    await mainTextarea.fill("【核心结论】先按等价类、边界值、状态迁移分层。我在 Creed 项目验了 37/38 条。");
    await page.waitForTimeout(120);
    const barTextClean = await page.getByTestId("oral-scaffold-bar").innerText();
    assert.ok(barTextClean.includes("无甩锅/无自贬"), "Risk pill should recover once blame words removed");

    // Target duration toggle to 90s recomputes
    await page.getByRole("button", { name: "90s", exact: true }).click();
    await page.waitForTimeout(120);
    assert.ok(
      (await page.getByTestId("oral-scaffold-bar").innerText()).includes("目标 90s"),
      "Expected pacing target readout updated to 90s"
    );
    console.log("[e2e] Stage 2 GJ-01 (pacing + non-destructive scaffold + undo + self-checks) passed.");

    // Stage 2 GJ-02: 3 persona selector + 3-round follow-up chain hard cap
    await page.locator('button[data-persona="bar-raiser"]').click();
    await page.waitForTimeout(120);
    const savedPersona = await page.evaluate(() => window.__CAREER_DRILL_PREVIEW__.getPersona());
    assert.equal(savedPersona, "bar-raiser", "Persona selection must persist");
    assert.equal(await page.locator("select").count(), 0, "Zero naked <select> after Stage 2 controls");

    // Submit Round 1 with high-scoring answer (Red -> Green for Q-001!)
    await mainTextarea.fill(
      "【核心结论】先按等价类、边界值、状态迁移和弱网安全分层覆盖。我在 Creed 项目中用双 PICO 真机验证了 37/38 条核心路径，诚实边界是冷启数据待核实。"
    );
    await page.evaluate(() => window.__CAREER_DRILL_PREVIEW__.setMockMode("normal"));
    await submitCurrentAnswer(page);
    await page.getByRole("button", { name: "提交追问（后台批改）" }).waitFor({ timeout: 5000 });
    assert.ok(
      (await page.getByTestId("followup-chain-bar").innerText()).includes("Round 1 / 3"),
      "Expected Round 1 / 3 stepper state"
    );

    // Submit Round 2
    await page.locator(".cd-textarea--sm").first().fill("弱网下我用幂等键和 409/429 限流验证状态迁移。");
    await page.getByRole("button", { name: "提交追问（后台批改）" }).click();
    await page.waitForTimeout(350);
    assert.ok(
      (await page.getByTestId("followup-chain-bar").innerText()).includes("Round 2 / 3"),
      "Expected Round 2 / 3 stepper state"
    );

    // Submit Round 3 (hits multiple deterministic Mock signals -> green 8-10)
    await page
      .locator(".cd-textarea--sm")
      .first()
      .fill("高并发和弱网下用等价类、边界值、状态迁移、幂等键与 409/429 安全限流回查库验证，诚实边界是未做全量压测。");
    await page.getByRole("button", { name: "提交追问（后台批改）" }).click();
    await page.getByTestId("followup-complete-card").waitFor({ timeout: 5000 });
    assert.ok(
      (await page.getByTestId("followup-complete-card").innerText()).includes("已完成本轮 3/3 追问链"),
      "Expected 3/3 completion card"
    );
    assert.equal(
      await page.getByRole("button", { name: "提交追问（后台批改）" }).count(),
      0,
      "Follow-up submit button must be gone after Round 3"
    );

    // Direct controller submit attempt for Round 4 MUST be rejected
    const capCheck = await page.evaluate(() =>
      window.__CAREER_DRILL_PREVIEW__.tryDirectFollowUpSubmit("Q-001")
    );
    assert.equal(capCheck.tasksAfter, capCheck.tasksBefore, "Direct Round 4 submit MUST be rejected");
    console.log("[e2e] Stage 2 GJ-02 (bar-raiser persona + 3-round hard cap) passed.");

    // Stage 2 GJ-03: Red-to-Green Diff Panel from BOTH Studio & History Tab
    await page.getByTestId("followup-complete-card").getByRole("button", { name: /查看红转绿对比/ }).click();
    await page.getByTestId("answer-diff-panel").waitFor({ timeout: 3000 });
    const diffText = await page.getByTestId("answer-diff-panel").innerText();
    assert.ok(diffText.includes("红 → 绿"), `Expected 红 → 绿 transition in diff panel, got: ${diffText.slice(0, 300)}`);
    assert.ok(diffText.includes("已清雷区"), "Expected cleared red flag section");
    assert.ok(diffText.includes("已补漏点"), "Expected resolved missing points section");
    // Check split toggle works and no overflow at 1024x768 + dark/light
    await page.getByRole("button", { name: /左右对照/ }).click();
    await page.waitForTimeout(120);
    for (const vp of viewports) {
      await page.setViewportSize(vp);
      for (const theme of ["light", "dark"]) {
        await page.evaluate((t) => window.__CAREER_DRILL_PREVIEW__.setTheme(t), theme);
        await page.waitForTimeout(120);
        const ovDiff = await page.evaluate(() => ({
          sw: document.documentElement.scrollWidth,
          iw: window.innerWidth
        }));
        assert.ok(ovDiff.sw <= ovDiff.iw + 1, `Diff overflow at ${vp.width}x${vp.height} ${theme}`);
      }
    }
    await page.keyboard.press("Escape");
    await page.waitForTimeout(150);
    assert.equal(await page.getByTestId("answer-diff-panel").count(), 0, "Esc should close diff panel");

    // Open same diff panel from History Tab
    await page.getByRole("tab", { name: /作答记录/ }).click();
    await page.waitForTimeout(200);
    const compareBtns = page.getByRole("button", { name: "对比演进" });
    assert.ok((await compareBtns.count()) >= 1, "Expected 对比演进 button in History tab");
    await compareBtns.first().click();
    await page.getByTestId("answer-diff-panel").waitFor({ timeout: 3000 });
    await page.keyboard.press("Escape");
    await page.waitForTimeout(150);
    console.log("[e2e] Stage 2 GJ-03 (Red->Green diff from Studio & History + Esc + overflow) passed.");

    // Stage 2 GJ-04: .cd-dock relief under slow multi-task queue at 1440x900
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.evaluate(() => window.__CAREER_DRILL_PREVIEW__.setTheme("light"));
    await page.getByRole("tab", { name: /刷题工作台/ }).click();
    await page.evaluate(() => {
      window.__CAREER_DRILL_PREVIEW__.setMockDelayMs(2500);
      window.__CAREER_DRILL_PREVIEW__.setMockMode("slow");
      window.__CAREER_DRILL_PREVIEW__.jumpToQuestion("Q-002");
    });
    await page.waitForTimeout(180);
    await page.locator(".cd-textarea--lg").first().fill("慢速队列任务一测试文本。");
    await submitCurrentAnswer(page);
    await page.evaluate(() => window.__CAREER_DRILL_PREVIEW__.jumpToQuestion("Q-003"));
    await page.waitForTimeout(120);
    await page.locator(".cd-textarea--lg").first().fill("慢速队列任务二测试文本。");
    await submitCurrentAnswer(page);
    await page.waitForTimeout(250);

    const dockList = page.locator(".cd-dock-list.is-capped");
    assert.ok((await dockList.count()) >= 1, "Expected capped dock list when >=2 tasks active");
    const dockBox = await page.locator(".cd-dock").boundingBox();
    assert.ok(dockBox && dockBox.height <= 300, `Expected capped dock height <= 300, got ${dockBox?.height}`);
    // Collapse dock -> becomes pill
    await page.getByRole("button", { name: "收起任务队列" }).click();
    await page.waitForTimeout(150);
    assert.ok((await page.locator(".cd-dock-pill").count()) === 1, "Expected collapsed dock pill");
    await page.evaluate(() => {
      window.__CAREER_DRILL_PREVIEW__.setMockMode("normal");
      window.__CAREER_DRILL_PREVIEW__.setMockDelayMs(1800);
    });
    console.log("[e2e] Stage 2 GJ-04 (.cd-dock relief & collapse pill) passed.");

    // =========================================================================
    // Stage 3 Golden Journeys (004-foreign-l2-english-coach)
    // =========================================================================
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.evaluate(() => {
      window.__CAREER_DRILL_PREVIEW__.setTheme("light");
      return window.__CAREER_DRILL_PREVIEW__.resetVault();
    });
    await page.waitForTimeout(250);

    await page.getByRole("tab", { name: /外企英语/ }).click();
    await page.getByTestId("english-l2-tab").waitFor({ timeout: 5000 });
    assert.equal(await page.locator("select").count(), 0, "Zero naked <select> in EnglishL2Tab");

    // Stage 3 GJ-01: Q-087 3-step progressive speaking mode (bilingual -> cue-cards -> blind)
    await page.getByRole("button", { name: "外企行为面 Q-086~Q-100" }).click();
    await page.waitForTimeout(150);
    await page.locator(".cd-l2-deck-item", { hasText: "Q-087" }).click();
    await page.waitForTimeout(200);

    const bilingualTrigger = page.getByRole("button", { name: /双语逐句拆解/ });
    const cueTrigger = page.getByRole("button", { name: /Cue-Cards 关键词提示/ });
    assert.equal(await bilingualTrigger.getAttribute("aria-expanded"), "true");
    assert.equal(await cueTrigger.getAttribute("aria-expanded"), "true");
    const bilingualText = await page.getByTestId("l2-bilingual-lines").innerText();
    assert.ok(bilingualText.includes("64-byte patch"), "Expected 64-byte patch in bilingual lines");
    assert.ok(bilingualText.includes("libUE4.so"), "Expected intact libUE4.so in bilingual lines");
    assert.ok(bilingualText.includes("中文思路对应"), "Expected Chinese idea hint label");

    await page.locator('button[data-l2-step="cue-cards"]').click();
    await page.waitForTimeout(300);
    assert.equal(await bilingualTrigger.getAttribute("aria-expanded"), "false");
    assert.equal(await cueTrigger.getAttribute("aria-expanded"), "true");
    const cuesText = await page.getByTestId("l2-cue-cards").innerText();
    assert.ok(cuesText.includes("64-byte"), "Expected 64-byte metric chip");
    assert.ok(cuesText.includes("offline single-player"), "Expected l2Keywords phrase chip");

    await page.locator('button[data-l2-step="blind"]').click();
    await page.waitForTimeout(300);
    assert.equal(await bilingualTrigger.getAttribute("aria-expanded"), "false");
    assert.equal(await cueTrigger.getAttribute("aria-expanded"), "false");
    console.log("[e2e] Stage 3 GJ-01 (Q-087 3-step progressive speaking mode) passed.");

    // Stage 3 GJ-02: Survival buffer drawer, copy (ok + failure fallback), non-destructive insert & undo
    await page.getByRole("button", { name: /L2 句式库与救命缓冲句/ }).click();
    await page.waitForTimeout(280);
    const frameItemsCount = await page.locator(".cd-l2-frame-item").count();
    assert.equal(frameItemsCount, 5, `Expected 5 survival buffer lines, got ${frameItemsCount}`);

    // Stub clipboard writeText success
    await page.evaluate(() => {
      window.__CD_COPIED__ = [];
      Object.defineProperty(navigator, "clipboard", {
        configurable: true,
        value: {
          writeText: async (text) => {
            window.__CD_COPIED__.push(text);
          }
        }
      });
    });
    const firstFrame = page.locator(".cd-l2-frame-item").first();
    await firstFrame.getByRole("button", { name: "复制" }).click();
    await page.waitForTimeout(150);
    assert.ok(
      (await firstFrame.innerText()).includes("已复制"),
      "Expected inline 已复制 badge on successful copy"
    );

    // Non-destructive insert + custom text + second insert + undo
    const l2Textarea = page.getByTestId("l2-answer-textarea");
    await l2Textarea.fill("My intro.");
    await firstFrame.getByRole("button", { name: "插入草稿" }).click();
    await page.waitForTimeout(150);
    const afterFirstInsert = await l2Textarea.inputValue();
    assert.ok(afterFirstInsert.startsWith("My intro."), "Original draft must stay verbatim");
    assert.ok(afterFirstInsert.includes("speak slowly and clearly"), "Expected inserted buffer line");
    assert.ok((await firstFrame.innerText()).includes("已插入草稿"), "Expected inline 已插入草稿 badge");

    // Duplicate insert must NOT duplicate
    await firstFrame.getByRole("button", { name: "插入草稿" }).click();
    await page.waitForTimeout(120);
    assert.equal(await l2Textarea.inputValue(), afterFirstInsert, "Duplicate phrase must not append twice");

    // Undo restores exact prior draft
    await page.getByTestId("english-l2-tab").getByRole("button", { name: "撤销" }).click();
    await page.waitForTimeout(120);
    assert.equal(await l2Textarea.inputValue(), "My intro.", "Undo must restore exact original draft");

    // Clipboard failure fallback (no alert, no console.error)
    await page.evaluate(() => {
      Object.defineProperty(navigator, "clipboard", {
        configurable: true,
        value: {
          writeText: async () => {
            throw new Error("denied");
          }
        }
      });
    });
    await firstFrame.getByRole("button", { name: "复制" }).click();
    await page.waitForTimeout(150);
    await page.getByTestId("l2-copy-note").waitFor({ timeout: 2000 });
    assert.ok(
      (await page.getByTestId("l2-copy-note").innerText()).includes("Ctrl+C"),
      "Expected graceful inline clipboard-failure guidance"
    );
    console.log("[e2e] Stage 3 GJ-02 (buffer lines, copy ok/fail, non-destructive insert & undo) passed.");

    // Stage 3 GJ-03: Track B/D question lacking dedicated L2 paragraph renders safe fallback
    await page.getByRole("button", { name: "Track D · AI Agent 英文" }).click();
    await page.waitForTimeout(150);
    await page.locator(".cd-l2-deck-item", { hasText: "Q-072" }).click();
    await page.waitForTimeout(200);
    const fbNotice = await page.getByTestId("l2-fallback-notice").innerText();
    assert.ok(
      fbNotice.includes("本题暂无专属 L2 英文范文"),
      `Expected safe fallback notice for Q-072, got: ${fbNotice}`
    );
    console.log("[e2e] Stage 3 GJ-03 (Track D fallback without dedicated L2) passed.");

    // Stage 3 GJ-04: 120-word WPM calculation (55-65s, sweet) + en-l2 calibrated grading submit
    await page.getByRole("button", { name: "外企行为面 Q-086~Q-100" }).click();
    await page.waitForTimeout(150);
    await page.locator(".cd-l2-deck-item", { hasText: "Q-087" }).click();
    await page.waitForTimeout(150);
    const oneTwentyWords = Array.from({ length: 120 }, (_, i) =>
      i === 0 ? "First," : i === 10 ? "64-byte" : i === 20 ? "PICO" : "word"
    ).join(" ");
    await l2Textarea.fill(oneTwentyWords);
    await page.waitForTimeout(150);
    const wpmReadout = await page.getByTestId("l2-wpm-readout").innerText();
    assert.ok(wpmReadout.includes("120 words"), `Expected 120 words readout, got: ${wpmReadout}`);
    assert.ok(wpmReadout.includes("55–65s"), `Expected 55–65s range, got: ${wpmReadout}`);
    assert.ok(
      (await page.getByTestId("english-l2-tab").innerText()).includes("黄金节奏"),
      "Expected 黄金节奏 semantic band label"
    );

    await page.getByRole("button", { name: "按 L2 标准评分" }).click();
    await page.getByTestId("english-l2-tab").locator(".cd-eval-card").first().waitFor({ timeout: 8000 });
    const l2EvalText = await page.getByTestId("english-l2-tab").locator(".cd-eval-card").first().innerText();
    assert.ok(l2EvalText.includes("en-l2 校准"), `Expected en-l2 marker in eval card, got: ${l2EvalText}`);
    assert.ok(l2EvalText.includes("L2 英语校准"), "Expected L2 英语校准 badge");
    const lastLangMode = await page.evaluate(() =>
      window.__CAREER_DRILL_PREVIEW__.getLastTaskLanguageMode()
    );
    const lastPrompt = await page.evaluate(() =>
      window.__CAREER_DRILL_PREVIEW__.getLastMockPrompt()
    );
    assert.equal(lastLangMode, "en-l2", "Expected task.languageMode === en-l2");
    assert.ok(lastPrompt.includes("languageMode: en-l2"), "Expected en-l2 directive sent to grader");

    // Stage 3 Overflow matrix: 1440x900 & 1024x768 x Light & Dark (with drawer expanded)
    await page.locator('button[data-l2-step="bilingual"]').click();
    await page.waitForTimeout(260);
    for (const vp of viewports) {
      await page.setViewportSize(vp);
      for (const theme of ["light", "dark"]) {
        await page.evaluate((t) => window.__CAREER_DRILL_PREVIEW__.setTheme(t), theme);
        await page.waitForTimeout(180);
        const ovL2 = await page.evaluate(() => ({
          sw: document.documentElement.scrollWidth,
          iw: window.innerWidth
        }));
        assert.ok(
          ovL2.sw <= ovL2.iw + 1,
          `EnglishL2Tab overflow at ${vp.width}x${vp.height} ${theme}: ${ovL2.sw} > ${ovL2.iw}`
        );
      }
    }
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.evaluate(() => window.__CAREER_DRILL_PREVIEW__.setTheme("light"));
    console.log("[e2e] Stage 3 GJ-04 (120w WPM, en-l2 round-trip & 4-matrix overflow) passed.");

    // =========================================================================
    // Stage 4 Golden Journeys (005-jhua-ui-ux-signature-upgrade)
    // =========================================================================
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.evaluate(() => {
      window.__CAREER_DRILL_PREVIEW__.setMockMode("normal");
      window.__CAREER_DRILL_PREVIEW__.setMockDelayMs(1800);
      window.__CAREER_DRILL_PREVIEW__.setTheme("light");
      window.__CAREER_DRILL_PREVIEW__.setThemePreset("porcelain");
      window.__CAREER_DRILL_PREVIEW__.setEngineMode("llm-api");
    });
    await page.getByRole("tab", { name: /刷题工作台/ }).click();
    await page.waitForTimeout(200);

    // Stage 4 GJ-01: 3 Themes x 2 Modes exact CSS token verification & persistence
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

    for (const preset of ["porcelain", "sage", "azure"]) {
      await page.locator(`button[data-theme-option="${preset}"]`).click();
      for (const mode of ["light", "dark"]) {
        await page.evaluate((m) => window.__CAREER_DRILL_PREVIEW__.setTheme(m), mode);
        await page.waitForTimeout(160);
        const snap = await page.evaluate(() => {
          const app = document.querySelector(".cd-app");
          const cs = getComputedStyle(app);
          return {
            dataTheme: app.getAttribute("data-theme"),
            docDataTheme: document.documentElement.getAttribute("data-theme"),
            presetState: window.__CAREER_DRILL_PREVIEW__.getThemePreset(),
            tokens: {
              "--background": cs.getPropertyValue("--background").trim().toLowerCase(),
              "--primary": cs.getPropertyValue("--primary").trim().toLowerCase(),
              "--card": cs.getPropertyValue("--card").trim().toLowerCase(),
              "--border": cs.getPropertyValue("--border").trim().toLowerCase()
            }
          };
        });
        assert.equal(snap.dataTheme, preset);
        assert.equal(snap.docDataTheme, preset);
        assert.equal(snap.presetState, preset);
        for (const [k, expectedVal] of Object.entries(EXPECTED_TOKENS[preset][mode])) {
          assert.equal(snap.tokens[k], expectedVal, `Token mismatch for ${preset}/${mode} ${k}`);
        }
      }
    }
    console.log("[e2e] Stage 4 GJ-01 (3 themes x 2 modes exact CSS tokens) passed.");

    // Stage 4 GJ-02: ECharts live re-theming across porcelain/light -> sage/dark -> azure/light
    await page.getByRole("tab", { name: /数据仪表盘/ }).click();
    await page.waitForTimeout(300);
    const chartDigests = [];
    for (const [preset, mode] of [
      ["porcelain", "light"],
      ["sage", "dark"],
      ["azure", "light"]
    ]) {
      await page.evaluate(
        ([p, m]) => {
          window.__CAREER_DRILL_PREVIEW__.setThemePreset(p);
          window.__CAREER_DRILL_PREVIEW__.setTheme(m);
        },
        [preset, mode]
      );
      await page.waitForTimeout(320);
      const info = await page.evaluate(() => {
        const canvases = Array.from(document.querySelectorAll("canvas"));
        return canvases.map((c) => {
          const r = c.getBoundingClientRect();
          const dataUrl = c.toDataURL();
          return { w: r.width, h: r.height, sig: `${dataUrl.length}:${dataUrl.slice(-80)}` };
        });
      });
      assert.ok(info.length >= 4, `Expected >=4 ECharts canvases, got ${info.length}`);
      for (const c of info) {
        assert.ok(c.w > 0 && c.h > 0, `Canvas has zero size under ${preset}/${mode}`);
      }
      chartDigests.push(info.map((c) => c.sig).join("|"));
    }
    assert.notEqual(chartDigests[0], chartDigests[1], "Expected ECharts to re-theme porcelain/light -> sage/dark");
    assert.notEqual(chartDigests[1], chartDigests[2], "Expected ECharts to re-theme sage/dark -> azure/light");
    console.log("[e2e] Stage 4 GJ-02 (ECharts live re-theming) passed.");

    // Stage 4 GJ-03: Bottom-left TaskQueueDock TTL pause-on-hover & resume + manual close
    await page.getByRole("tab", { name: /刷题工作台/ }).click();
    await page.evaluate(() => {
      window.__CAREER_DRILL_PREVIEW__.setThemePreset("porcelain");
      window.__CAREER_DRILL_PREVIEW__.setTheme("light");
      window.__CAREER_DRILL_PREVIEW__.setMockMode("normal");
      window.__CAREER_DRILL_PREVIEW__.jumpToQuestion("Q-005");
    });
    await page.waitForTimeout(180);
    await page.locator(".cd-textarea--lg").first().fill("验证左下角任务队列自动收起与悬停暂停。");
    await submitCurrentAnswer(page);
    await page.locator('[data-testid="dock-ttl-bar"]').waitFor({ timeout: 8000 });
    const dockEl = page.locator(".cd-dock");
    await dockEl.hover();
    await page.waitForTimeout(150);
    assert.equal(await dockEl.getAttribute("data-ttl-paused"), "true", "TTL MUST pause on hover");
    const pausedText1 = await page.getByTestId("dock-ttl-bar").innerText();
    assert.ok(pausedText1.includes("已暂停自动收起"), `Expected pause hint, got: ${pausedText1}`);
    await page.waitForTimeout(1600);
    const pausedText2 = await page.getByTestId("dock-ttl-bar").innerText();
    assert.equal(pausedText2, pausedText1, "Remaining countdown must stay frozen while hovered");
    // Move mouse away -> resumes
    await page.mouse.move(720, 300);
    await page.waitForTimeout(150);
    assert.equal(await dockEl.getAttribute("data-ttl-paused"), "false", "TTL should resume on mouseleave");
    // Manual close via × button
    await page.getByRole("button", { name: "收起任务队列" }).click();
    await page.locator(".cd-dock-pill").waitFor({ timeout: 3000 });
    console.log("[e2e] Stage 4 GJ-03 (TaskQueueDock TTL hover-pause & manual close) passed.");

    // Stage 4 GJ-04: AiCoachOrb Ctrl+K, non-spoiler hint, L2 phrase insert, explicit non-silent CLI error
    await page.evaluate(() => window.__CAREER_DRILL_PREVIEW__.jumpToQuestion("Q-001"));
    await page.waitForTimeout(160);
    await page.keyboard.press("Control+k");
    await page.locator("#cd-ai-coach-panel").waitFor({ timeout: 3000 });
    const coachText = await page.locator("#cd-ai-coach-panel").innerText();
    assert.ok(coachText.includes("Q-001"), "Expected active question chip Q-001 in AiCoachOrb");
    assert.ok(coachText.includes("刷题工作台"), "Expected active tab label in AiCoachOrb");
    // Expand non-spoiler hint
    await page.getByRole("button", { name: /不剧透破题提示/ }).click();
    await page.waitForTimeout(260);
    const hintText = await page.getByTestId("coach-hint-box").innerText();
    assert.ok(hintText.length > 0, "Expected non-empty non-spoiler hint");
    // Insert L2 survival phrase non-destructively
    await page.locator("textarea.cd-textarea--lg").first().fill("先说核心结论：");
    await page.getByRole("button", { name: "插入第 1 条缓冲句到草稿" }).click();
    await page.waitForTimeout(150);
    const mergedDraft = await page.locator("textarea.cd-textarea--lg").first().inputValue();
    assert.ok(mergedDraft.startsWith("先说核心结论："), "Original Chinese draft must be preserved");
    assert.ok(mergedDraft.includes("spoken English"), "Expected L2 buffer sentence appended");

    // Switch explicitly to agy-cli in sandbox -> MUST show explicit error, ZERO silent fallback!
    await page.evaluate(() => window.__CAREER_DRILL_PREVIEW__.setEngineMode("agy-cli"));
    await page.waitForTimeout(200);
    const healthText = await page.getByTestId("coach-engine-health").innerText();
    assert.ok(
      healthText.includes("预览沙盒禁调本地 agy.exe"),
      `Expected explicit sandbox CLI error, got: ${healthText}`
    );
    assert.ok(
      healthText.includes("严禁静默降级"),
      `Expected explicit zero-silent-fallback notice, got: ${healthText}`
    );
    assert.equal(
      await page.evaluate(() => window.__CAREER_DRILL_PREVIEW__.getEngineMode()),
      "agy-cli",
      "Engine mode MUST NOT silently revert to llm-api"
    );
    const orbHasError = await page.locator(".jhua-fab-orb.has-error").count();
    assert.equal(orbHasError, 1, "Expected red error halo on orb when agy-cli unavailable");
    // User manually switches back to llm-api
    await page.getByRole("button", { name: "手动切换到 LLM API" }).click();
    await page.waitForTimeout(160);
    assert.equal(
      await page.evaluate(() => window.__CAREER_DRILL_PREVIEW__.getEngineMode()),
      "llm-api"
    );
    // Esc closes coach orb and restores focus to orb button
    await page.keyboard.press("Escape");
    await page.locator("#cd-ai-coach-panel").waitFor({ state: "detached", timeout: 1500 });
    assert.equal(await page.locator("#cd-ai-coach-panel").count(), 0);
    console.log("[e2e] Stage 4 GJ-04 (AiCoachOrb, non-spoiler hint, L2 insert, zero silent fallback) passed.");

    // Stage 4 GJ-05: ShortcutCheatDialog (?) focus safety + Alt+1..7 + Alt+H
    const studioTextarea = page.locator("textarea.cd-textarea--lg").first();
    await studioTextarea.click();
    await studioTextarea.type("Why? Really?");
    await page.waitForTimeout(120);
    assert.equal(
      await page.locator(".cd-shortcut-dialog").count(),
      0,
      "Bare '?' inside textarea MUST NOT open ShortcutCheatDialog"
    );
    await studioTextarea.blur();
    await page.locator(".cd-logo-title").click();
    await page.keyboard.press("Shift+?");
    await page.locator(".cd-shortcut-dialog").waitFor({ timeout: 3000 });
    assert.equal(
      await page.locator(".cd-shortcut-dialog").getAttribute("role"),
      "dialog"
    );
    await page.keyboard.press("Escape");
    await page.waitForTimeout(150);
    assert.equal(await page.locator(".cd-shortcut-dialog").count(), 0);
    await page.keyboard.press("Alt+2");
    await page.waitForTimeout(150);
    assert.ok((await page.getByTestId("english-l2-tab").count()) === 1, "Alt+2 should switch to EnglishL2Tab");
    await page.keyboard.press("Alt+1");
    await page.waitForTimeout(150);
    console.log("[e2e] Stage 4 GJ-05 (ShortcutCheatDialog focus safety & Alt+1..7) passed.");

    // Stage 4 12-Combination QA0-01 Matrix: 3 themes x 2 modes x 2 viewports
    // Dock EXPANDED + slow running task + AiCoachOrb visible + scrolled to bottom
    await page.evaluate(() => {
      window.__CAREER_DRILL_PREVIEW__.setMockDelayMs(6000);
      window.__CAREER_DRILL_PREVIEW__.setMockMode("slow");
      window.__CAREER_DRILL_PREVIEW__.jumpToQuestion("Q-006");
    });
    await page.waitForTimeout(150);
    await page.locator("textarea.cd-textarea--lg").first().fill("12 组合矩阵几何非重叠测试。");
    await submitCurrentAnswer(page);
    await page.locator(".cd-dock").waitFor({ timeout: 4000 });

    const allPresets = ["porcelain", "sage", "azure"];
    for (const vp of [
      { width: 1440, height: 900 },
      { width: 1024, height: 768 }
    ]) {
      await page.setViewportSize(vp);
      for (const preset of allPresets) {
        for (const mode of ["light", "dark"]) {
          await page.evaluate(
            ([p, m]) => {
              window.__CAREER_DRILL_PREVIEW__.setThemePreset(p);
              window.__CAREER_DRILL_PREVIEW__.setTheme(m);
              const sc = document.querySelector(".cd-workspace-scroll");
              if (sc) sc.scrollTop = sc.scrollHeight;
            },
            [preset, mode]
          );
          await page.waitForTimeout(140);

          const geom = await page.evaluate(() => {
            function overlapArea(a, b) {
              const x = Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left));
              const y = Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));
              return x * y;
            }
            const dock = document.querySelector(".cd-dock");
            const orb = document.querySelector(".jhua-fab-orb");
            const sc = document.querySelector(".cd-workspace-scroll");
            const btns = Array.from(document.querySelectorAll("button"));
            const stayBtn = btns.find((b) => b.textContent?.includes("仅提交留在本题"));
            const nextBtn = btns.find((b) =>
              /提交并下一题|提交本题评分|后台批改中/.test(b.textContent || "")
            );
            const dR = dock ? dock.getBoundingClientRect() : null;
            const oR = orb ? orb.getBoundingClientRect() : null;
            const sR = stayBtn ? stayBtn.getBoundingClientRect() : null;
            const nR = nextBtn ? nextBtn.getBoundingClientRect() : null;
            return {
              hasDock: Boolean(dR),
              hasOrb: Boolean(oR),
              dockLeft: dR?.left ?? -1,
              orbRightGap: oR ? window.innerWidth - oR.right : -1,
              orbW: oR ? Math.round(oR.width) : 0,
              orbH: oR ? Math.round(oR.height) : 0,
              dockVsOrb: dR && oR ? overlapArea(dR, oR) : 0,
              dockVsStay: dR && sR ? overlapArea(dR, sR) : 0,
              dockVsNext: dR && nR ? overlapArea(dR, nR) : 0,
              orbVsStay: oR && sR ? overlapArea(oR, sR) : 0,
              orbVsNext: oR && nR ? overlapArea(oR, nR) : 0,
              docScrollW: document.documentElement.scrollWidth,
              winW: window.innerWidth,
              scScrollW: sc?.scrollWidth ?? 0,
              scClientW: sc?.clientWidth ?? 0,
              nestedBtns: document.querySelectorAll("button button").length,
              nakedSelects: document.querySelectorAll("select").length
            };
          });

          const tag = `${vp.width}x${vp.height} ${preset}/${mode}`;
          assert.equal(geom.hasDock, true, `Dock must be open in ${tag}`);
          assert.equal(geom.hasOrb, true, `Orb must be visible in ${tag}`);
          assert.ok(geom.dockLeft <= 32, `Dock not bottom-left in ${tag}: left=${geom.dockLeft}`);
          assert.ok(geom.orbRightGap <= 32, `Orb not bottom-right in ${tag}: gap=${geom.orbRightGap}`);
          assert.equal(geom.orbW, 48, `Orb width != 48 in ${tag}`);
          assert.equal(geom.orbH, 48, `Orb height != 48 in ${tag}`);
          assert.equal(geom.dockVsOrb, 0, `dock overlaps orb in ${tag}: ${geom.dockVsOrb}`);
          assert.equal(geom.dockVsStay, 0, `QA0-01 dock overlaps stay btn in ${tag}: ${geom.dockVsStay}`);
          assert.equal(geom.dockVsNext, 0, `QA0-01 dock overlaps next btn in ${tag}: ${geom.dockVsNext}`);
          assert.equal(geom.orbVsStay, 0, `orb overlaps stay btn in ${tag}: ${geom.orbVsStay}`);
          assert.equal(geom.orbVsNext, 0, `orb overlaps next btn in ${tag}: ${geom.orbVsNext}`);
          assert.ok(geom.docScrollW <= geom.winW + 1, `Horizontal overflow in ${tag}: ${geom.docScrollW} > ${geom.winW}`);
          assert.ok(geom.scScrollW <= geom.scClientW + 1, `Scroll container overflow in ${tag}: ${geom.scScrollW} > ${geom.scClientW}`);
          assert.equal(geom.nestedBtns, 0, `Found nested <button> in ${tag}`);
          assert.equal(geom.nakedSelects, 0, `Found naked <select> in ${tag}`);
        }
      }
    }
    await page.evaluate(() => {
      window.__CAREER_DRILL_PREVIEW__.setMockMode("normal");
      window.__CAREER_DRILL_PREVIEW__.setMockDelayMs(1800);
      window.__CAREER_DRILL_PREVIEW__.setThemePreset("porcelain");
      window.__CAREER_DRILL_PREVIEW__.setTheme("light");
    });
    console.log("[e2e] Stage 4 12-combination QA0-01 overlapArea===0 matrix PASSED!");

    // Stage 4 Reduced-motion emulation check
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.waitForTimeout(100);
    const reducedOk = await page.evaluate(() => {
      const orb = document.querySelector(".jhua-fab-orb");
      if (!orb) return false;
      const td = getComputedStyle(orb).transitionDuration;
      return td.split(",").every((s) => parseFloat(s) <= 0.001);
    });
    assert.equal(reducedOk, true, "Expected reduced motion transitionDuration <= 0.01ms");
    await page.emulateMedia({ reducedMotion: "no-preference" });
    console.log("[e2e] Stage 4 prefers-reduced-motion check passed.");

    // Stage 4 Check MockInterviewTab also has 0 nested buttons
    await page.getByRole("tab", { name: /模拟面试/ }).click();
    await page.waitForTimeout(150);
    assert.equal(
      await page.locator("button button").count(),
      0,
      "Expected 0 nested <button> in MockInterviewTab"
    );

    // =========================================================================
    // Stage 5 Golden Journeys (006-candidate-deep-calibration-and-polish)
    // =========================================================================
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.evaluate(() => {
      window.__CAREER_DRILL_PREVIEW__.setTheme("light");
      window.__CAREER_DRILL_PREVIEW__.setThemePreset("porcelain");
      window.__CAREER_DRILL_PREVIEW__.setMockMode("normal");
      return window.__CAREER_DRILL_PREVIEW__.resetVault();
    });
    await page.waitForTimeout(220);

    // Stage 5 GJ-01: Dual-view switcher + SidebarApp v4.0 themes + BlindHintCollapse + Takeaway + 360px/380px zero overflow
    await page.getByRole("button", { name: "右侧精练快栏" }).click();
    await page.getByTestId("sidebar-app").waitFor({ timeout: 4000 });
    assert.equal(
      await page.evaluate(() => window.__CAREER_DRILL_PREVIEW__.getViewMode()),
      "sidebar"
    );
    assert.equal(await page.locator("select").count(), 0, "Zero naked <select> in SidebarApp");

    const sbBox = page.getByTestId("preview-sidebar-frame");
    const themePrimarySet = new Set();
    for (const preset of ["porcelain", "sage", "azure"]) {
      for (const mode of ["light", "dark"]) {
        await page.evaluate(
          ([p, m]) => {
            window.__CAREER_DRILL_PREVIEW__.setThemePreset(p);
            window.__CAREER_DRILL_PREVIEW__.setTheme(m);
          },
          [preset, mode]
        );
        await page.waitForTimeout(110);
        const sbTheme = await page.evaluate(() => {
          const el = document.querySelector('[data-testid="sidebar-app"]');
          const frame = document.querySelector('[data-testid="preview-sidebar-frame"]');
          if (!el || !frame) return null;
          const cs = getComputedStyle(el);
          return {
            attr: el.getAttribute("data-theme"),
            bg: cs.getPropertyValue("--background").trim(),
            primary: cs.getPropertyValue("--primary").trim(),
            card: cs.getPropertyValue("--card").trim(),
            sw: frame.scrollWidth,
            cw: frame.clientWidth
          };
        });
        assert.ok(sbTheme, `Missing sidebar app in ${preset}/${mode}`);
        assert.equal(sbTheme.attr, preset, `Sidebar data-theme mismatch for ${preset}`);
        assert.ok(sbTheme.bg.length > 0 && sbTheme.primary.length > 0 && sbTheme.card.length > 0);
        assert.ok(
          sbTheme.sw <= sbTheme.cw + 1,
          `Sidebar 380px overflow in ${preset}/${mode}: ${sbTheme.sw} > ${sbTheme.cw}`
        );
        if (mode === "light") themePrimarySet.add(sbTheme.primary);
      }
    }
    assert.equal(themePrimarySet.size, 3, "Expected 3 distinct --primary colors across porcelain/sage/azure in SidebarApp");

    // Verify 360px narrow viewport zero overflow too
    await page.setViewportSize({ width: 360, height: 780 });
    await page.evaluate(() => {
      window.__CAREER_DRILL_PREVIEW__.setThemePreset("porcelain");
      window.__CAREER_DRILL_PREVIEW__.setTheme("light");
    });
    await page.waitForTimeout(140);
    const narrowOv = await page.evaluate(() => {
      const frame = document.querySelector('[data-testid="preview-sidebar-frame"]');
      return { sw: frame?.scrollWidth ?? 999, cw: frame?.clientWidth ?? 0 };
    });
    assert.ok(narrowOv.sw <= narrowOv.cw + 1, `Sidebar 360px overflow: ${narrowOv.sw} > ${narrowOv.cw}`);

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.evaluate(() => window.__CAREER_DRILL_PREVIEW__.jumpToQuestion("Q-001"));
    await page.waitForTimeout(180);

    // Pacing badge tabular-nums check
    const pacingTabular = await page.evaluate(() => {
      const badge = document.querySelector('[data-testid="sidebar-pacing-badge"]');
      const sw = document.querySelector(".cd-stopwatch-time");
      return {
        badgeFn: badge ? getComputedStyle(badge).fontVariantNumeric : "",
        swFn: sw ? getComputedStyle(sw).fontVariantNumeric : "",
        badgeText: badge?.textContent ?? ""
      };
    });
    assert.ok(pacingTabular.badgeFn.includes("tabular-nums"), `Sidebar pacing badge must use tabular-nums, got ${pacingTabular.badgeFn}`);
    assert.ok(pacingTabular.swFn.includes("tabular-nums"), `Stopwatch time must use tabular-nums, got ${pacingTabular.swFn}`);

    // BlindHintCollapse default collapsed & anti-spoiler
    const sbHintBtn = page.getByTestId("sidebar-app").getByRole("button", { name: /破题口诀与防踩雷/ });
    assert.equal(await sbHintBtn.getAttribute("aria-expanded"), "false", "BlindHintCollapse must start collapsed in SidebarApp");
    await sbHintBtn.click();
    await page.waitForTimeout(240);
    assert.equal(await sbHintBtn.getAttribute("aria-expanded"), "true");

    // Verify textarea aria-label & submit staying on slot -> Spoken Master Takeaway unlocks
    const sbTextarea = page.getByLabel("右侧精练快栏作答输入框");
    await sbTextarea.fill("先按等价类、边界值、状态迁移分层覆盖，再补弱网与权限测试。");
    await page.getByRole("button", { name: "仅提交本题留在此页" }).click();
    await page.getByTestId("sidebar-takeaway-strip").waitFor({ timeout: 4000 });
    const takeawayText = await page.getByTestId("sidebar-takeaway-strip").innerText();
    assert.ok(takeawayText.includes("Spoken Master Takeaway"), "Expected Spoken Master Takeaway header");
    assert.ok(takeawayText.includes("核心拍板"), "Expected coreConclusion label");

    // Check clicking "大屏" returns to WorkspaceApp cleanly
    await page.getByTestId("sidebar-app").getByRole("button", { name: "展开大屏主工作台" }).click();
    await page.getByRole("tab", { name: /刷题工作台/ }).waitFor({ timeout: 4000 });
    assert.equal(
      await page.evaluate(() => window.__CAREER_DRILL_PREVIEW__.getViewMode()),
      "workspace"
    );
    console.log("[e2e] Stage 5 GJ-01 (dual-view switcher + SidebarApp v4.0 + 360px/380px zero overflow) passed.");

    // Stage 5 GJ-02: SidebarApp non-blind emergency gate inline confirm (zero window.confirm)
    await page.evaluate(() => window.__CAREER_DRILL_PREVIEW__.jumpToQuestion("Q-002"));
    await page.waitForTimeout(160);
    await page.getByRole("button", { name: "右侧精练快栏" }).click();
    await page.getByTestId("sidebar-app").waitFor({ timeout: 3000 });
    await page.getByRole("button", { name: "急救看拍板（标非盲）" }).click();
    await page.waitForTimeout(240);
    await page.getByRole("button", { name: "确认展开（非盲答）" }).click();
    await page.getByTestId("sidebar-takeaway-strip").waitFor({ timeout: 3000 });
    assert.ok(
      (await page.getByTestId("sidebar-takeaway-strip").innerText()).includes("非盲答"),
      "Expected 非盲答 badge after inline reveal confirm"
    );
    await page.getByTestId("sidebar-app").getByRole("button", { name: "展开大屏主工作台" }).click();
    await page.getByRole("tab", { name: /刷题工作台/ }).waitFor({ timeout: 3000 });
    console.log("[e2e] Stage 5 GJ-02 (SidebarApp non-blind inline confirm synced) passed.");

    // Stage 5 GJ-03: AnswerDiffPanel split inline highlighting + "红题基线 vs 历史最高" + role="note"
    await page.evaluate(() => {
      window.__CAREER_DRILL_PREVIEW__.setMockMode("normal");
      return window.__CAREER_DRILL_PREVIEW__.resetVault();
    });
    await page.waitForTimeout(200);
    await page.evaluate(() => window.__CAREER_DRILL_PREVIEW__.jumpToQuestion("Q-001"));
    await page.waitForTimeout(180);

    // Submit 1 high-scoring answer (green) then 1 brief low-scoring answer (regression)
    const wsTextarea = page.locator("textarea.cd-textarea--lg").first();
    await wsTextarea.fill("【核心结论】等价类、边界值、状态迁移和弱网安全分层。在 Creed 项目用双 PICO 真机验证 37/38 条，诚实边界待核实。");
    await submitCurrentAnswer(page);
    await page.waitForTimeout(350);
    await page.getByRole("button", { name: "提交追问（后台批改）" }).waitFor({ timeout: 4000 });
    await page.locator(".cd-textarea--sm").first().fill("随便说一句测试。");
    await page.getByRole("button", { name: "提交追问（后台批改）" }).click();
    await page.waitForTimeout(400);

    await page.getByRole("button", { name: /对比历史演进|对比演进|查看红转绿对比/ }).first().click();
    await page.getByTestId("answer-diff-panel").waitFor({ timeout: 3000 });
    const diffPanel = page.getByTestId("answer-diff-panel");
    assert.ok(
      (await diffPanel.locator('[role="note"]').innerText()).includes("基于模型原话与原文精确对比"),
      "Expected exact-match precision note"
    );
    await diffPanel.getByRole("button", { name: /红题基线 vs 历史最高/ }).click();
    await page.waitForTimeout(150);
    assert.equal(
      await diffPanel.getByRole("button", { name: /红题基线 vs 历史最高/ }).getAttribute("aria-pressed"),
      "true",
      "Expected best-pair button aria-pressed=true"
    );
    await diffPanel.getByRole("button", { name: /左右对照/ }).click();
    await page.waitForTimeout(150);
    const splitCheck = await page.evaluate(() => {
      const before = document.querySelector('[data-testid="diff-split-before"]');
      const after = document.querySelector('[data-testid="diff-split-after"]');
      return {
        beforeDel: before?.querySelectorAll(".cd-diff-seg-del").length ?? 0,
        beforeAdd: before?.querySelectorAll(".cd-diff-seg-add").length ?? 0,
        afterDel: after?.querySelectorAll(".cd-diff-seg-del").length ?? 0,
        afterAdd: after?.querySelectorAll(".cd-diff-seg-add").length ?? 0
      };
    });
    assert.ok(splitCheck.beforeDel > 0, "Split left column must highlight deleted segments");
    assert.equal(splitCheck.beforeAdd, 0, "Split left column must NOT contain added segments");
    assert.ok(splitCheck.afterAdd > 0, "Split right column must highlight added segments");
    assert.equal(splitCheck.afterDel, 0, "Split right column must NOT contain deleted segments");
    await page.keyboard.press("Escape");
    await page.waitForTimeout(150);
    console.log("[e2e] Stage 5 GJ-03 (AnswerDiffPanel split highlights + best-pair + precision note) passed.");

    // Stage 5 GJ-04: EnglishL2Tab Q-087 6 vs 5 misaligned hooks rendered in standalone strip
    await page.evaluate(() => {
      window.__CAREER_DRILL_PREVIEW__.patchSpokenGuide("Q-087", {
        coreConclusion: "紧排期下先用最小补丁保核心离线主流程。",
        actionHooks: [
          "在 Creed 项目里升级引擎前出现崩溃。",
          "用 64-byte libUE4.so 补丁控制改动范围。",
          "明确把多人联机排到下一阶段验证。",
          "备选弹药：moss 37/38 eval 门禁校验。"
        ],
        l2English:
          "In the Creed project, we hit a release crash. The main problem was inside libUE4.so. To keep the change safe, I only used a 64-byte patch. We focused on the offline single-player flow first. I ran full acceptance tests on two PICO devices before shipping. We noted the remaining risk honestly."
      });
    });
    await page.getByRole("tab", { name: /外企英语/ }).click();
    await page.getByTestId("english-l2-tab").waitFor({ timeout: 4000 });
    await page.locator(".cd-l2-deck-item", { hasText: "Q-087" }).click();
    await page.waitForTimeout(200);

    const inlineMossCount = await page.locator(".cd-l2-sentence-zh", { hasText: "moss" }).count();
    assert.equal(inlineMossCount, 0, "Misaligned 'moss' hint MUST NOT attach to an unrelated EN sentence row");
    const standaloneEl = page.getByTestId("l2-standalone-zh-hooks");
    await standaloneEl.waitFor({ timeout: 3000 });
    const standaloneText = await standaloneEl.innerText();
    assert.ok(standaloneText.includes("5 条 · 独立对照，英文共 6 句"), `Unexpected standalone header: ${standaloneText}`);
    assert.ok(standaloneText.includes("moss"), "Standalone strip must preserve 'moss' hook");

    // Collapse via cue-cards step -> standalone strip collapses inside SmoothCollapse
    await page.locator('button[data-l2-step="cue-cards"]').click();
    await page.waitForTimeout(260);
    const l2BilingualExpanded = await page.getByRole("button", { name: /双语逐句拆解/ }).getAttribute("aria-expanded");
    assert.equal(l2BilingualExpanded, "false", "Standalone strip must collapse with SmoothCollapse in cue-cards step");

    // Restore fixture vault after temporary in-memory Q-087 override
    await page.evaluate(() => window.__CAREER_DRILL_PREVIEW__.resetVault());
    await page.waitForTimeout(180);
    console.log("[e2e] Stage 5 GJ-04 (Q-087 6v5 standalone zh hooks strip & anti-spoiler collapse) passed.");

    // Stage 5 GJ-06: 5-round view/tab switching leak & ResizeObserver check
    for (let round = 1; round <= 5; round++) {
      await page.evaluate(() => window.__CAREER_DRILL_PREVIEW__.setViewMode("workspace"));
      await page.getByRole("tab", { name: /刷题工作台/ }).click();
      await page.waitForTimeout(80);
      assert.equal(await page.locator("canvas").count(), 0, `Round ${round} Studio should have 0 canvas`);

      await page.getByRole("tab", { name: /数据仪表盘/ }).click();
      await page.waitForTimeout(220);
      assert.ok((await page.locator("canvas").count()) >= 1, `Round ${round} Analytics should mount ECharts canvas`);

      await page.getByRole("tab", { name: /外企英语/ }).click();
      await page.waitForTimeout(80);
      assert.equal(await page.locator("canvas").count(), 0, `Round ${round} EnglishL2 should dispose all canvas`);

      await page.evaluate(() => window.__CAREER_DRILL_PREVIEW__.setViewMode("sidebar"));
      await page.waitForTimeout(80);
      assert.equal(await page.locator("canvas").count(), 0, `Round ${round} Sidebar should have 0 canvas`);
    }
    await page.evaluate(() => window.__CAREER_DRILL_PREVIEW__.setViewMode("workspace"));
    await page.waitForTimeout(120);
    const roErrors = [...consoleErrors, ...pageErrors].filter((m) =>
      /ResizeObserver loop/i.test(m)
    );
    assert.deepEqual(roErrors, [], `Unexpected ResizeObserver loop errors: ${JSON.stringify(roErrors)}`);
    console.log("[e2e] Stage 5 GJ-06 (5-round view/tab switching 0 leaked canvas & 0 ResizeObserver loop) passed.");

    // Stage 1 DDT-13: Strict read-only immutability on FixtureVault spoken guides & project reviews
    const roAfter = await page.evaluate(() => {
      const files = window.__CAREER_DRILL_PREVIEW__.getVaultSnapshot().files;
      const out = {};
      for (const [k, v] of Object.entries(files)) {
        if (
          k.includes("C-诊断与百题详答/") ||
          k.includes("03-项目复盘/") ||
          k.includes("B-项目沉淀/")
        ) {
          out[k] = v;
        }
      }
      return out;
    });
    assert.deepEqual(
      Object.keys(roAfter).sort(),
      Object.keys(roBefore).sort(),
      "Read-only folder file list MUST NOT change"
    );
    for (const [k, beforeVal] of Object.entries(roBefore)) {
      assert.equal(roAfter[k], beforeVal, `Read-only file was mutated: ${k}`);
    }
    console.log("[e2e] Stage 1 DDT-13 (Vault read-only immutability) passed.");

    // =========================================================================
    // Stage 6 Golden Journeys (007-daily-sprint-and-mock-remediation)
    // =========================================================================
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.evaluate(() => {
      window.__CAREER_DRILL_PREVIEW__.setTheme("light");
      window.__CAREER_DRILL_PREVIEW__.setMockMode("normal");
      return window.__CAREER_DRILL_PREVIEW__.resetVault();
    });
    await page.waitForTimeout(220);

    // Stage 6 GJ-01: Daily Sprint Card deterministic 4 unique questions + tabular-nums + reload stability
    await page.getByRole("tab", { name: /刷题工作台/ }).click();
    await page.getByTestId("daily-sprint-card").waitFor({ timeout: 4000 });
    const sprintCard = page.getByTestId("daily-sprint-card");
    const sprintCounterText = await page.getByTestId("daily-sprint-counter").innerText();
    assert.ok(
      /\d+\s*\/\s*4/.test(sprintCounterText),
      `Expected X / 4 counter, got: ${sprintCounterText}`
    );
    const getPillIds = async () =>
      page.evaluate(() =>
        Array.from(document.querySelectorAll(".cd-sprint-pill .cd-mono.cd-bold")).map(
          (el) => el.textContent?.trim() || ""
        )
      );
    const firstOrder = await getPillIds();
    assert.equal(firstOrder.length, 4, `Expected 4 sprint items, got ${JSON.stringify(firstOrder)}`);
    assert.equal(new Set(firstOrder).size, 4, `Sprint items must be unique: ${JSON.stringify(firstOrder)}`);
    assert.ok(
      firstOrder.some((id) => /^Q-(08[6-9]|09\d|100)$/.test(id)),
      `Expected at least one L2 English question (Q-086..Q-100), got ${JSON.stringify(firstOrder)}`
    );
    const sprintCardText = await sprintCard.innerText();
    assert.ok(
      !sprintCardText.includes("运营数据中台"),
      "doNotCite card MUST NOT appear in Daily Sprint card"
    );

    // Reload page -> same-day determinism
    await page.reload({ waitUntil: "domcontentloaded" });
    await page.getByTestId("daily-sprint-card").waitFor({ timeout: 10000 });
    const secondOrder = await getPillIds();
    assert.deepEqual(secondOrder, firstOrder, "Same-day sprint pack order must be 100% deterministic across reload");
    console.log("[e2e] Stage 6 GJ-01 (Daily Sprint deterministic 4-item pack & zero doNotCite) passed.");

    // Stage 6 GJ-02: One-click start sprint -> submit 1 -> counter advances -> Analytics banner jumps back
    const beforeCounterMatch = (await page.getByTestId("daily-sprint-counter").innerText()).match(/(\d+)\s*\/\s*4/);
    const beforeDone = Number(beforeCounterMatch?.[1] ?? 0);
    await page.getByRole("button", { name: /一键开练今日冲刺|继续今日冲刺/ }).click();
    await page.waitForTimeout(180);
    // Submit current slot
    await page.locator("textarea.cd-textarea--lg").first().fill(
      "【核心结论】等价类、边界值、状态迁移和弱网幂等分层测试，真机双机验证。"
    );
    await submitCurrentAnswer(page);
    await page.waitForTimeout(450);
    const afterCounterText = await page.getByTestId("daily-sprint-counter").innerText();
    const afterCounterMatch = afterCounterText.match(/(\d+)\s*\/\s*4/);
    const afterDone = Number(afterCounterMatch?.[1] ?? 0);
    assert.ok(
      afterDone >= Math.min(4, beforeDone + 1),
      `Expected sprint done count to increment (${beforeDone} -> ${afterDone}), text=${afterCounterText}`
    );

    // Check Analytics compact banner
    await page.getByRole("tab", { name: /数据仪表盘/ }).click();
    const analyticsBanner = page.getByTestId("daily-sprint-analytics-banner");
    await analyticsBanner.waitFor({ timeout: 4000 });
    const bannerText = await analyticsBanner.innerText();
    assert.ok(
      bannerText.includes(`已完成 ${afterDone}/4`),
      `Expected "已完成 ${afterDone}/4" in Analytics banner, got: ${bannerText}`
    );
    await analyticsBanner.getByRole("button", { name: /去刷今日冲刺|回工作台复盘/ }).click();
    await page.getByTestId("daily-sprint-card").waitFor({ timeout: 4000 });

    // Verify F-02 CustomSelect aria-expanded & aria-haspopup="listbox"
    const selectTrigger = page.locator(".cd-select-trigger").first();
    assert.equal(await selectTrigger.getAttribute("aria-haspopup"), "listbox");
    assert.equal(await selectTrigger.getAttribute("aria-expanded"), "false");
    await selectTrigger.click();
    assert.equal(await selectTrigger.getAttribute("aria-expanded"), "true");
    await page.keyboard.press("Escape");
    assert.equal(await selectTrigger.getAttribute("aria-expanded"), "false");

    // Verify F-01 Sidebar mini badge & error-safe UI
    await page.evaluate(() => window.__CAREER_DRILL_PREVIEW__.setViewMode("sidebar"));
    await page.getByTestId("sidebar-app").waitFor({ timeout: 3000 });
    const sbSprintBadge = page.locator(".cd-sb-sprint-badge");
    await sbSprintBadge.waitFor({ timeout: 3000 });
    assert.ok(
      (await sbSprintBadge.innerText()).includes(`今日冲刺 ${afterDone}/4`),
      "Expected Sidebar read-only sprint mini badge"
    );
    await sbSprintBadge.click();
    await page.getByTestId("daily-sprint-card").waitFor({ timeout: 4000 });
    console.log("[e2e] Stage 6 GJ-02 (one-click sprint, live counter, Analytics banner, F-01/F-02 polish) passed.");

    // Stage 6 GJ-03 & GJ-04: Mock interview -> 2 weak items -> single & batch remediation back to Studio
    await page.getByRole("tab", { name: /模拟面试/ }).click();
    await page.waitForTimeout(200);
    await page.locator(".cd-mock-start-btn").first().click();
    await page.waitForTimeout(220);

    // Answer 2 questions briefly so deterministic Mock grades them <= 5 (high-risk weaknesses)
    await page.locator("textarea.cd-textarea--lg").first().fill("随便点点。");
    await page.getByRole("button", { name: /提交并下一题/ }).click();
    await page.waitForTimeout(220);
    await page.locator("textarea.cd-textarea--lg").first().fill("不太清楚。");
    await page.getByRole("button", { name: /仅提交留在本题|提交并下一题/ }).first().click();
    await page.waitForTimeout(220);
    await page.getByRole("button", { name: /提前交卷/ }).click();
    await page.locator(".cd-mock-report-detail").first().waitFor({ timeout: 8000 });

    const weakItems = page.locator(".cd-mock-weak-item");
    const weakCount = await weakItems.count();
    assert.ok(weakCount >= 2, `Expected >= 2 mock weakness items, got ${weakCount}`);

    // GJ-05a: Clipboard resolve path
    await page.evaluate(() => {
      window.__CLIPBOARD_LAST__ = null;
      Object.defineProperty(navigator, "clipboard", {
        configurable: true,
        value: {
          writeText: async (text) => {
            window.__CLIPBOARD_LAST__ = text;
          }
        }
      });
    });
    await page.getByRole("button", { name: "复制复盘 Markdown" }).click();
    await page.locator('.cd-copy-feedback.is-ok[role="status"]').waitFor({ timeout: 3000 });
    const copiedMd = await page.evaluate(() => window.__CLIPBOARD_LAST__);
    assert.ok(
      typeof copiedMd === "string" && copiedMd.startsWith("---\n") && copiedMd.includes("各题得分明细"),
      "Expected valid YAML frontmatter Markdown copied to clipboard"
    );

    // GJ-05b: Clipboard reject + execCommand unavailable path
    await page.evaluate(() => {
      Object.defineProperty(navigator, "clipboard", {
        configurable: true,
        value: {
          writeText: async () => {
            throw new Error("clipboard blocked");
          }
        }
      });
      document.execCommand = () => false;
    });
    await page.getByRole("button", { name: /已复制 Markdown|复制复盘 Markdown/ }).click();
    await page.locator('.cd-copy-feedback.is-error[role="alert"]').waitFor({ timeout: 3000 });
    console.log("[e2e] Stage 6 GJ-05 (copy review Markdown resolve & reject inline feedback) passed.");

    // GJ-03: Single weakness remediation -> jumps to Studio with matching question & guide/ammo
    const firstWeakQid = (await weakItems.nth(0).locator(".cd-mono.cd-bold").innerText()).trim();
    await weakItems.nth(0).getByRole("button", { name: /带入精练台定向复刷/ }).click();
    await page.getByTestId("daily-sprint-card").waitFor({ timeout: 4000 });
    const activeBadgeText = await page.locator(".cd-question-card").first().innerText();
    assert.ok(activeBadgeText.includes(firstWeakQid), `Expected Studio jumped to ${firstWeakQid}, got ${activeBadgeText.slice(0, 120)}`);

    // GJ-04: Batch remediation from report summary -> loads all weaknesses sorted lowest score first
    await page.getByRole("tab", { name: /模拟面试/ }).click();
    await page.getByRole("button", { name: new RegExp(`复刷全部 ${weakCount} 道高危短板题`) }).click();
    await page.getByTestId("daily-sprint-card").waitFor({ timeout: 4000 });
    const batchCount = await page.locator(".cd-step-pill").count();
    assert.equal(batchCount, weakCount, `Expected ${weakCount} remediation slots loaded in Studio`);
    console.log("[e2e] Stage 6 GJ-03 & GJ-04 (single & batch mock weakness remediation) passed.");

    // Stage 6 overflow matrix on Studio / Analytics / Mock report across Light/Dark x 1440x900 & 1024x768
    for (const tabName of [/刷题工作台/, /数据仪表盘/, /模拟面试/]) {
      await page.getByRole("tab", { name: tabName }).click();
      if (tabName.source.includes("数据仪表盘")) {
        const populatedCard = page.getByTestId("analytics-mock-readiness-card");
        await populatedCard.waitFor({ state: "visible", timeout: 3000 });
        const popText = await populatedCard.innerText();
        assert.ok(
          popText.includes("Mock Readiness") && popText.includes("总场次") && popText.includes("按模板统计"),
          `Expected populated Mock Readiness card in Stage 6, got: ${popText.slice(0, 140)}`
        );
      }
      for (const vp of viewports) {
        await page.setViewportSize(vp);
        for (const theme of ["light", "dark"]) {
          await page.evaluate((t) => window.__CAREER_DRILL_PREVIEW__.setTheme(t), theme);
          await page.waitForTimeout(140);
          const ov = await page.evaluate(() => ({
            sw: document.documentElement.scrollWidth,
            iw: window.innerWidth
          }));
          assert.ok(
            ov.sw <= ov.iw + 1,
            `Stage 6 overflow on ${tabName} at ${vp.width}x${vp.height} ${theme}: ${ov.sw} > ${ov.iw}`
          );
        }
      }
    }
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.evaluate(() => window.__CAREER_DRILL_PREVIEW__.setTheme("light"));
    console.log("[e2e] Stage 6 overflow matrix (Light/Dark x 1440x900 & 1024x768) passed.");

    // =========================================================================
    // Stage 7 Golden Journeys (008-jd-targeted-prep-and-a11y-closure)
    // =========================================================================
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.evaluate(() => {
      window.__CAREER_DRILL_PREVIEW__.setTheme("light");
      window.__CAREER_DRILL_PREVIEW__.setMockMode("normal");
      return window.__CAREER_DRILL_PREVIEW__.resetVault();
    });
    await page.waitForTimeout(220);

    // Stage 7 GJ-03a (QA6-01): DailySprintCard buttons preserve native button role inside listitem wrapper
    await page.getByRole("tab", { name: /刷题工作台/ }).click();
    await page.getByTestId("daily-sprint-card").waitFor({ timeout: 4000 });
    const sprintAriaCheck = await page.evaluate(() => {
      const btns = Array.from(document.querySelectorAll(".cd-sprint-pill"));
      return btns.map((btn) => ({
        tag: btn.tagName.toLowerCase(),
        btnRoleAttr: btn.getAttribute("role"),
        parentRoleAttr: btn.parentElement?.getAttribute("role")
      }));
    });
    assert.equal(sprintAriaCheck.length, 4, `Expected 4 sprint pill buttons, got ${sprintAriaCheck.length}`);
    for (const row of sprintAriaCheck) {
      assert.equal(row.tag, "button");
      assert.equal(row.btnRoleAttr, null, "Sprint <button> must NOT override its native button role");
      assert.equal(row.parentRoleAttr, "listitem", "Sprint <button> must sit inside role='listitem'");
    }
    console.log("[e2e] Stage 7 QA6-01 (DailySprintCard native button ARIA role inside listitem) passed.");

    // Stage 7 GJ-03b (QA6-03): MockInterviewTab report detail KPIs have tabular-nums
    await page.getByRole("tab", { name: /模拟面试/ }).click();
    await page.waitForTimeout(180);
    await page.locator(".cd-mock-start-btn").first().click();
    await page.waitForTimeout(180);
    await page.locator("textarea.cd-textarea--lg").first().fill("随便说一下。");
    await page.getByRole("button", { name: /提交并下一题/ }).click();
    await page.waitForTimeout(180);
    await page.getByRole("button", { name: /提前交卷/ }).click();
    await page.locator(".cd-mock-report-detail").first().waitFor({ timeout: 8000 });
    const mockKpiCheck = await page.evaluate(() => {
      const els = Array.from(document.querySelectorAll(".cd-mock-report-kpis .cd-mock-kpi-val"));
      return els.map((el) => ({
        hasClass: el.classList.contains("cd-tabular"),
        fvn: getComputedStyle(el).fontVariantNumeric
      }));
    });
    assert.equal(mockKpiCheck.length, 4, `Expected 4 mock KPI vals, got ${mockKpiCheck.length}`);
    for (const k of mockKpiCheck) {
      assert.equal(k.hasClass, true, "Expected cd-tabular class on .cd-mock-kpi-val");
      assert.ok(k.fvn.includes("tabular-nums"), `Expected tabular-nums computed style, got "${k.fvn}"`);
    }
    console.log("[e2e] Stage 7 QA6-03 (Mock KPI tabular-nums) passed.");

    // Stage 7 GJ-03c (QA6-04): SidebarApp empty errorMessage fallback + quick toggleEngine button preserving draft
    await page.evaluate(() => {
      window.__CAREER_DRILL_PREVIEW__.setEngineMode("llm-api");
      window.__CAREER_DRILL_PREVIEW__.setViewMode("sidebar");
    });
    await page.getByTestId("sidebar-app").waitFor({ timeout: 3000 });
    const sbDraft = "keep sidebar draft on engine toggle";
    await page.getByLabel("右侧精练快栏作答输入框").fill(sbDraft);
    await page.evaluate(() => window.__CAREER_DRILL_PREVIEW__.forceCurrentSlotError(""));
    await page.waitForTimeout(150);
    const sbErrBanner = page.locator(".cd-sb-error-banner[role='alert']");
    await sbErrBanner.waitFor({ timeout: 3000 });
    const sbErrText = await sbErrBanner.innerText();
    assert.ok(
      sbErrText.includes("批改遇到未知错误，请重试或切换评分通道"),
      `Expected fallback error copy, got: ${sbErrText}`
    );
    await sbErrBanner.getByRole("button", { name: /切换评分通道/ }).click();
    await page.waitForTimeout(150);
    assert.equal(
      await page.evaluate(() => window.__CAREER_DRILL_PREVIEW__.getEngineMode()),
      "agy-cli",
      "Expected quick toggleEngine button to flip engine mode"
    );
    assert.equal(
      await page.getByLabel("右侧精练快栏作答输入框").inputValue(),
      sbDraft,
      "Switching engine channel must preserve sidebar draft"
    );
    await page.evaluate(() => {
      window.__CAREER_DRILL_PREVIEW__.setEngineMode("llm-api");
      window.__CAREER_DRILL_PREVIEW__.setViewMode("workspace");
    });
    await page.getByRole("tab", { name: /刷题工作台/ }).waitFor({ timeout: 4000 });
    console.log("[e2e] Stage 7 QA6-04 (SidebarApp empty error fallback & quick toggleEngine) passed.");

    // Stage 7 GJ-01: Track B preset -> JD pack -> draft-safe load into Studio
    await page.evaluate(() => window.__CAREER_DRILL_PREVIEW__.jumpToQuestion("Q-001"));
    await page.waitForTimeout(120);
    await page.getByRole("tab", { name: /题库总览/ }).click();
    await page.getByTestId("jd-prep-panel").waitFor({ timeout: 4000 });
    await page.getByTestId("jd-prep-panel").getByRole("button", { name: /Track B · XR \/ AI 眼镜测开/ }).click();
    await page.waitForTimeout(260);
    await page.getByTestId("jd-track-pill-Track B").waitFor({ timeout: 3000 });
    const jdQCountB = await page.locator('[data-testid="jd-question-list"] .cd-jd-q-item').count();
    assert.ok(jdQCountB >= 1 && jdQCountB <= 8, `Expected 1..8 Track B JD questions, got ${jdQCountB}`);
    const jdAmmoB = page.locator('[data-testid="jd-ammo-list"] .cd-jd-ammo-item');
    const jdAmmoBCount = await jdAmmoB.count();
    assert.ok(jdAmmoBCount >= 1 && jdAmmoBCount <= 3, `Expected 1..3 Track B ammo cards, got ${jdAmmoBCount}`);
    const jdAmmoBText = await page.getByTestId("jd-ammo-list").innerText();
    assert.ok(!jdAmmoBText.includes("运营数据中台"), "doNotCite card MUST NOT appear in JD prep ammo list");
    const jdL2CountB = await page.locator('[data-testid="jd-l2-list"] .cd-jd-l2-item').count();
    assert.equal(jdL2CountB, 2, `Expected 2 L2 lines, got ${jdL2CountB}`);

    // Seed draft on the FIRST JD question id, then click load into Studio -> draft preserved!
    const firstJdQid = (await page.locator('[data-testid="jd-question-list"] .cd-jd-q-item .cd-mono.cd-bold').first().innerText()).trim();
    await page.evaluate((qid) => {
      window.__CAREER_DRILL_PREVIEW__.jumpToQuestion(qid);
      window.__CAREER_DRILL_PREVIEW__.setSlotDraftById(qid, "my draft v1");
    }, firstJdQid);
    await page.getByTestId("jd-prep-panel").getByRole("button", { name: /一键装入精练台开刷/ }).click();
    await page.getByTestId("daily-sprint-card").waitFor({ timeout: 4000 });
    const preservedDraft = await page.evaluate(
      (qid) => window.__CAREER_DRILL_PREVIEW__.getSlotDraftById(qid),
      firstJdQid
    );
    assert.equal(preservedDraft, "my draft v1", "Overlapping draft MUST be preserved when loading JD pack");
    // Returning to Bank tab MUST preserve expanded JdPrepPanel & pasted Track B preset
    await page.getByRole("tab", { name: /题库总览/ }).click();
    await page.getByTestId("jd-track-pill-Track B").waitFor({ timeout: 3000 });
    const preservedJdLen = (
      await page.getByLabel("目标岗位 JD 粘贴区").inputValue()
    ).length;
    assert.ok(preservedJdLen > 50, "Pasted JD text MUST persist across tab switches");
    console.log("[e2e] Stage 7 GJ-01 (Track B JD preset + draft-safe load + tab-switch persistence) passed.");

    // Stage 7 GJ-02: Track D preset -> copy 48h Markdown success & failure feedback + XSS check
    await page.getByTestId("jd-prep-panel").getByRole("button", { name: /Track D · AI Agent 评测与安全/ }).click();
    await page.waitForTimeout(240);
    await page.getByTestId("jd-track-pill-Track D").waitFor({ timeout: 3000 });

    await page.evaluate(() => {
      window.__JD_CLIPBOARD_LAST__ = null;
      Object.defineProperty(navigator, "clipboard", {
        configurable: true,
        value: {
          writeText: async (text) => {
            window.__JD_CLIPBOARD_LAST__ = text;
          }
        }
      });
    });
    await page.getByTestId("jd-prep-panel").getByRole("button", { name: /复制 48h 备战清单 Markdown/ }).click();
    await page.locator('[data-testid="jd-prep-panel"] .cd-copy-feedback.is-ok[role="status"]').waitFor({ timeout: 3000 });
    const jdCopiedMd = await page.evaluate(() => window.__JD_CLIPBOARD_LAST__);
    assert.ok(
      typeof jdCopiedMd === "string" &&
        jdCopiedMd.includes("type: jd-48h-prep") &&
        !jdCopiedMd.includes("运营数据中台"),
      "Expected valid JD 48h prep Markdown without doNotCite cards"
    );

    // Reject path
    await page.evaluate(() => {
      Object.defineProperty(navigator, "clipboard", {
        configurable: true,
        value: {
          writeText: async () => {
            throw new Error("clipboard denied");
          }
        }
      });
      document.execCommand = () => false;
    });
    await page.getByTestId("jd-prep-panel").getByRole("button", { name: /已复制 48h 清单|复制 48h 备战清单 Markdown/ }).click();
    await page.locator('[data-testid="jd-prep-panel"] .cd-copy-feedback.is-error[role="alert"]').waitFor({ timeout: 3000 });

    // Light/Dark 1440x900 & 1024x768 overflow check on Bank tab with JdPrepPanel expanded
    for (const vp of viewports) {
      await page.setViewportSize(vp);
      for (const theme of ["light", "dark"]) {
        await page.evaluate((t) => window.__CAREER_DRILL_PREVIEW__.setTheme(t), theme);
        await page.waitForTimeout(160);
        const ov = await page.evaluate(() => ({
          sw: document.documentElement.scrollWidth,
          iw: window.innerWidth
        }));
        assert.ok(
          ov.sw <= ov.iw + 1,
          `Stage 7 Bank+JdPrepPanel overflow at ${vp.width}x${vp.height} ${theme}: ${ov.sw} > ${ov.iw}`
        );
      }
    }
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.evaluate(() => window.__CAREER_DRILL_PREVIEW__.setTheme("light"));
    console.log("[e2e] Stage 7 GJ-02 (Track D copy resolve/reject & 4-matrix overflow) passed.");

    // =========================================================================
    // Stage 9 (Wave 1 / v4.1.0): Spoken Fluency, Streak Tracker & Draft Vault
    // =========================================================================
    await page.evaluate(async () => {
      await window.__CAREER_DRILL_PREVIEW__.resetVault();
    });
    await page.getByRole("tab", { name: /刷题工作台/ }).click();
    await page.getByTestId("oral-scaffold-bar").waitFor({ timeout: 4000 });

    // GJ-01: Clean draft produces 0 fillers; filler draft shows non-blocking pill & submit remains enabled
    const s9Textarea = page.locator("textarea.cd-textarea--lg").first();
    await s9Textarea.fill("先查 logcat 报错，然后做分桶复现。KrabAgent works like a proxy.");
    await page.waitForTimeout(120);
    const cleanPillText = await page.getByTestId("fluency-filler-pill").innerText();
    assert.ok(cleanPillText.includes("0 口头禅"), `Expected clean pill, got: ${cleanPillText}`);

    await s9Textarea.fill("呃那个，就是，然后呢，然后又查了日志，It was, like, um, really slow, you know.");
    await page.waitForTimeout(120);
    const warnPill = page.getByTestId("fluency-filler-pill");
    const warnPillText = await warnPill.innerText();
    assert.ok(warnPillText.includes("口头禅") && !warnPillText.includes("0 口头禅"), `Expected filler pill warning, got: ${warnPillText}`);
    await warnPill.click();
    await page.locator(".cd-fluency-tip[role='status']").waitFor({ timeout: 2500 });
    const submitBtnDisabled = await page.getByRole("button", { name: /提交并下一题|提交本题评分/ }).first().isDisabled();
    assert.equal(submitBtnDisabled, false, "Filler pill MUST be non-blocking (submit button stays enabled)");
    console.log("[e2e] Stage 9 GJ-01 (CN/EN filler detection zero-false-positive & non-blocking pill) passed.");

    // GJ-02: Measured speaking pace (>= 10s shown with tabular-nums, < 10s suppressed)
    const answer160 = "先说核心结论再给真实数据证据链与取舍边界。".repeat(8); // ~160 chars
    await page.evaluate((ans) => {
      window.__CAREER_DRILL_PREVIEW__.seedEvalRoundOnSlot("Q-001", ans, 45);
    }, answer160);
    const fluencyStrip45 = page.getByTestId("eval-fluency-strip").first();
    await fluencyStrip45.waitFor({ timeout: 3000 });
    const strip45Text = await fluencyStrip45.innerText();
    assert.ok(strip45Text.includes("字/分") && !strip45Text.includes("NaN"), `Expected measured CPM in EvalFeedbackCard, got: ${strip45Text}`);
    const paceFvn = await fluencyStrip45.evaluate((el) => {
      const target = el.querySelector(".cd-tabular");
      return target ? getComputedStyle(target).fontVariantNumeric : "";
    });
    assert.ok(paceFvn.includes("tabular-nums"), `Expected tabular-nums on pace readout, got "${paceFvn}"`);

    await page.evaluate((ans) => {
      window.__CAREER_DRILL_PREVIEW__.seedEvalRoundOnSlot("Q-001", ans, 6);
    }, answer160);
    await page.waitForTimeout(120);
    const strip6Text = await page.getByTestId("eval-fluency-strip").first().innerText();
    assert.ok(
      !strip6Text.includes("字/分") && !strip6Text.includes("WPM") && !strip6Text.includes("NaN"),
      `Duration < 10s MUST suppress measured pace, got: ${strip6Text}`
    );
    console.log("[e2e] Stage 9 GJ-02 (measured pace >=10s tabular-nums & <10s suppression) passed.");

    // GJ-03: Streak & Red-to-Green stats in DailySprintCard + Analytics 14-day bar
    await page.evaluate(() => {
      window.__CAREER_DRILL_PREVIEW__.seedStreakProgressFixture();
    });
    await page.waitForTimeout(150);
    const sprintStreakText = (
      await page.getByTestId("daily-sprint-streak-bar").innerText()
    ).replace(/\s+/g, " ").trim();
    assert.ok(
      sprintStreakText.includes("连练 3 天") && sprintStreakText.includes("红转绿 2 题"),
      `Expected streak=3 & redToGreen=2 in DailySprintCard, got: ${sprintStreakText}`
    );

    await page.getByRole("tab", { name: /数据仪表盘/ }).click();
    const analyticsStreakCard = page.getByTestId("analytics-streak-card");
    await analyticsStreakCard.waitFor({ timeout: 4000 });
    const analyticsStreakText = await analyticsStreakCard.innerText();
    assert.ok(
      analyticsStreakText.includes("3") && analyticsStreakText.includes("2"),
      `Expected streak numbers in Analytics card, got: ${analyticsStreakText}`
    );
    const dayCells = await page.evaluate(() => {
      const cells = Array.from(document.querySelectorAll('[data-testid="analytics-streak-card"] .cd-streak-day-cell'));
      return cells.map((c) => ({
        role: c.getAttribute("role"),
        aria: c.getAttribute("aria-label") || ""
      }));
    });
    assert.equal(dayCells.length, 14, `Expected exactly 14 streak day cells, got ${dayCells.length}`);
    for (const c of dayCells) {
      assert.equal(c.role, "img");
      assert.ok(/\d{4}-\d{2}-\d{2}/.test(c.aria) && c.aria.includes("作答"), `Invalid day aria-label: "${c.aria}"`);
    }

    // Overflow check on Analytics with streak card across Light/Dark & 1440/1024
    for (const vp of viewports) {
      await page.setViewportSize(vp);
      for (const theme of ["light", "dark"]) {
        await page.evaluate((t) => window.__CAREER_DRILL_PREVIEW__.setTheme(t), theme);
        await page.waitForTimeout(140);
        const ov = await page.evaluate(() => ({
          sw: document.documentElement.scrollWidth,
          iw: window.innerWidth
        }));
        assert.ok(
          ov.sw <= ov.iw + 1,
          `Stage 9 Analytics streak overflow at ${vp.width}x${vp.height} ${theme}: ${ov.sw} > ${ov.iw}`
        );
      }
    }
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.evaluate(() => window.__CAREER_DRILL_PREVIEW__.setTheme("light"));
    console.log("[e2e] Stage 9 GJ-03 (streak & red-to-green in DailySprintCard + Analytics 14-day aria-labels) passed.");

    // GJ-04: Universal draft vault survives all 4 batch replacement methods + auto-restore banner
    await page.getByRole("tab", { name: /刷题工作台/ }).click();
    await page.waitForTimeout(120);
    await page.evaluate(() => {
      window.__CAREER_DRILL_PREVIEW__.jumpToQuestion("Q-001");
      window.__CAREER_DRILL_PREVIEW__.setSlotDraftById("Q-001", "我在 Creed v45→v70 里先锁帧率基线");
      window.__CAREER_DRILL_PREVIEW__.startNewSessionBatch(5);
      window.__CAREER_DRILL_PREVIEW__.startRedDrillBatch();
      window.__CAREER_DRILL_PREVIEW__.startDailySprintBatch();
      window.__CAREER_DRILL_PREVIEW__.loadRemediationBatch(["Q-003"]);
      window.__CAREER_DRILL_PREVIEW__.jumpToQuestion("Q-001");
    });
    const restoredBanner = page.getByTestId("draft-restored-banner");
    await restoredBanner.waitFor({ timeout: 3000 });
    const restoredBannerRole = await restoredBanner.getAttribute("role");
    const restoredBannerText = await restoredBanner.innerText();
    assert.equal(restoredBannerRole, "status");
    assert.ok(restoredBannerText.includes("已自动恢复未提交草稿"), `Expected restore banner text, got: ${restoredBannerText}`);
    const restoredDraftVal = await page.locator("textarea.cd-textarea--lg").first().inputValue();
    assert.equal(restoredDraftVal, "我在 Creed v45→v70 里先锁帧率基线");
    await restoredBanner.getByRole("button", { name: /知道了/ }).click();
    await page.waitForTimeout(120);
    assert.equal(await page.getByTestId("draft-restored-banner").count(), 0);
    console.log("[e2e] Stage 9 GJ-04 (universal draft vault across all 4 batch methods + restore banner) passed.");

    // Verify 6 themes (porcelain/sage/azure × light/dark) Studio overflow
    for (const preset of ["porcelain", "sage", "azure"]) {
      for (const theme of ["light", "dark"]) {
        await page.evaluate(
          ({ p, t }) => {
            window.__CAREER_DRILL_PREVIEW__.setThemePreset(p);
            window.__CAREER_DRILL_PREVIEW__.setTheme(t);
          },
          { p: preset, t: theme }
        );
        await page.waitForTimeout(120);
        const ov = await page.evaluate(() => ({
          sw: document.documentElement.scrollWidth,
          iw: window.innerWidth
        }));
        assert.ok(
          ov.sw <= ov.iw + 1,
          `Stage 9 Studio overflow at ${preset}/${theme}: ${ov.sw} > ${ov.iw}`
        );
      }
    }
    await page.evaluate(() => {
      window.__CAREER_DRILL_PREVIEW__.setThemePreset("porcelain");
      window.__CAREER_DRILL_PREVIEW__.setTheme("light");
    });

    // ============================================================
    // Stage 10 (Wave 2): Case 8D Radar & Code-Tear Think-Aloud Mode
    // ============================================================

    // Wave 2 GJ-01: Q-028 (Text-to-SQL) prioritizes ID -> case-design + empty skeleton 0/8 + non-destructive insert/undo
    await page.evaluate(() => {
      window.__CAREER_DRILL_PREVIEW__.jumpToQuestion("Q-028");
      window.__CAREER_DRILL_PREVIEW__.setSlotDraftById("Q-028", "");
    });
    await page.waitForTimeout(150);

    const assistBar = page.getByTestId("case-code-assist-bar");
    await assistBar.waitFor({ timeout: 3000 });
    assert.equal(await assistBar.getAttribute("data-archetype"), "case-design", "Q-028 must auto-detect as case-design (not code-tear from SQL)");
    assert.equal((await page.getByTestId("assist-source-label").innerText()).trim(), "自动");
    assert.equal((await page.getByTestId("assist-readout").innerText()).trim(), "0 / 8 维已覆盖");

    // Verify tabular-nums on readout
    const readoutFvn = await page.getByTestId("assist-readout").evaluate((el) => getComputedStyle(el).fontVariantNumeric);
    assert.ok(readoutFvn.includes("tabular-nums"), `Expected tabular-nums on assist readout, got "${readoutFvn}"`);

    // Insert empty 8D matrix skeleton -> anti-false-positive MUST remain 0 / 8!
    await assistBar.getByRole("button", { name: "插入 8 维矩阵" }).click();
    await page.waitForTimeout(150);
    const matrixInsertedText = await page.locator("textarea.cd-textarea--lg").first().inputValue();
    assert.ok(matrixInsertedText.includes("【8维用例矩阵】"), "Expected 8D matrix marker inserted");
    assert.equal(
      (await page.getByTestId("assist-readout").innerText()).trim(),
      "0 / 8 维已覆盖",
      "Anti-false-positive: empty 8D matrix skeleton MUST stay at 0 / 8!"
    );

    // Fill genuine keywords covering all 8 dimensions -> 8 / 8
    const q028Textarea = page.locator("textarea.cd-textarea--lg").first();
    await q028Textarea.fill(
      "主流程；60s 临界；断网重试；双击幂等；越权 403；QPS 压测；Android 兼容日志；发版回滚"
    );
    await page.waitForTimeout(120);
    assert.equal((await page.getByTestId("assist-readout").innerText()).trim(), "8 / 8 维已覆盖");

    // Anti-false-positive check for "200" / "Q-016" / "502" not matching "0"
    await q028Textarea.fill("HTTP 200 OK Q-016 502");
    await page.waitForTimeout(120);
    const boundaryPressed = await assistBar.locator('[data-dimension-id="boundary"]').getAttribute("aria-pressed");
    assert.equal(boundaryPressed, "false", "HTTP 200 / Q-016 / 502 must NOT falsely trigger boundary '0'");

    // Non-destructive insert + undo on Q-024
    await page.evaluate(() => {
      window.__CAREER_DRILL_PREVIEW__.jumpToQuestion("Q-024");
      window.__CAREER_DRILL_PREVIEW__.setSlotDraftById("Q-024", "先看 OTA 签名");
    });
    await page.waitForTimeout(150);
    assert.equal(await assistBar.getAttribute("data-archetype"), "case-design");
    await assistBar.getByRole("button", { name: "插入 8 维矩阵" }).click();
    await page.waitForTimeout(180);
    await assistBar.getByRole("button", { name: "追加到开头" }).click();
    await page.waitForTimeout(150);
    const prependedQ024 = await page.locator("textarea.cd-textarea--lg").first().inputValue();
    assert.ok(prependedQ024.includes("【8维用例矩阵】") && prependedQ024.endsWith("先看 OTA 签名"));
    await assistBar.getByRole("button", { name: /撤销/ }).click();
    await page.waitForTimeout(120);
    assert.equal(
      await page.locator("textarea.cd-textarea--lg").first().inputValue(),
      "先看 OTA 签名",
      "Undo must restore exact original draft"
    );
    console.log("[e2e] Stage 10 GJ-01 (Q-028 archetype, empty 8D 0/8 anti-false-positive, non-destructive insert & undo) passed.");

    // Wave 2 GJ-02: Q-012 (SQL keyword -> code-tear) + mono + Tab indent + Shift+Tab + Esc immediate escape (WCAG 2.1.2) + 4 steps
    await page.evaluate(() => {
      window.__CAREER_DRILL_PREVIEW__.jumpToQuestion("Q-012");
      window.__CAREER_DRILL_PREVIEW__.setSlotDraftById("Q-012", "a\nb\nc");
    });
    await page.waitForTimeout(150);
    assert.equal(await assistBar.getAttribute("data-archetype"), "code-tear");
    const monoToggle = page.getByTestId("toggle-monospace");
    const indentToggle = page.getByTestId("toggle-tab-indent");
    assert.equal(await monoToggle.getAttribute("aria-pressed"), "true", "code-tear should default monospace ON");
    assert.equal(await indentToggle.getAttribute("aria-pressed"), "false", "Tab indent MUST default OFF");
    const codeTextarea = page.locator("textarea.cd-textarea--lg").first();
    assert.ok(
      await codeTextarea.evaluate((el) => el.classList.contains("cd-textarea--mono")),
      "Textarea should carry .cd-textarea--mono in code-tear mode"
    );

    // Enable Tab 2-space indent -> visible Esc hint appears
    await indentToggle.click();
    await page.waitForTimeout(120);
    assert.equal(await indentToggle.getAttribute("aria-pressed"), "true");
    const escHintText = (await page.getByTestId("tab-indent-esc-hint").innerText()).trim();
    assert.ok(escHintText.includes("按 Esc 退出缩进"), `Expected visible Esc hint, got "${escHintText}"`);

    // Multi-line Tab indent & Shift+Tab unindent
    await codeTextarea.focus();
    await codeTextarea.evaluate((el) => el.setSelectionRange(0, el.value.length));
    await page.keyboard.press("Tab");
    await page.waitForTimeout(80);
    assert.equal(await codeTextarea.inputValue(), "  a\n  b\n  c", "Tab should indent selected lines by 2 spaces");
    await page.keyboard.press("Shift+Tab");
    await page.waitForTimeout(80);
    assert.equal(await codeTextarea.inputValue(), "a\nb\nc", "Shift+Tab should unindent by 2 spaces");

    // WCAG 2.1.2: Esc exits indent mode immediately and Tab moves focus OUT
    await page.keyboard.press("Escape");
    await page.waitForTimeout(100);
    assert.equal(await indentToggle.getAttribute("aria-pressed"), "false", "Esc MUST disable Tab indent immediately");
    const exitNotice = (await page.getByTestId("code-tear-status").innerText()).trim();
    assert.ok(exitNotice.includes("已退出 Tab 缩进模式"), `Expected exit status notice, got "${exitNotice}"`);
    await page.keyboard.press("Tab");
    await page.waitForTimeout(80);
    const focusLeftTextarea = await codeTextarea.evaluate((el) => document.activeElement !== el);
    assert.equal(focusLeftTextarea, true, "After Esc, Tab MUST immediately move focus out of textarea (WCAG 2.1.2)");

    // 4-step Think-Aloud checklist
    assert.equal((await page.getByTestId("assist-readout").innerText()).trim(), "0 / 4 步已完成");
    for (const stepId of ["clarify", "approach", "implement", "dry-run"]) {
      await assistBar.locator(`[data-step-id="${stepId}"]`).click();
    }
    await page.waitForTimeout(120);
    assert.equal((await page.getByTestId("assist-readout").innerText()).trim(), "4 / 4 步已完成");
    const hintStripText = await page.getByTestId("code-step-hint").innerText();
    assert.ok(hintStripText.includes("dry-run"), `Expected L2 hint text, got "${hintStripText}"`);
    console.log("[e2e] Stage 10 GJ-02 (code-tear mono, Tab/Shift+Tab, Esc immediate escape WCAG 2.1.2, 4-step checklist) passed.");

    // Wave 2 GJ-03: Manual override, question switch reset, restore auto, XSS inert, 3 themes × Light/Dark × 1440/1024 overflow
    // Note: Q-001's fixture stem contains "用例设计", so Q-002 (no case/code keywords) is the true "general" fixture check.
    await page.evaluate(() => {
      window.__CAREER_DRILL_PREVIEW__.jumpToQuestion("Q-002");
    });
    await page.waitForTimeout(120);
    assert.equal(await assistBar.getAttribute("data-archetype"), "general");
    await assistBar.locator('[data-archetype-option="code-tear"]').click();
    await page.waitForTimeout(120);
    assert.equal(await assistBar.getAttribute("data-archetype"), "code-tear");
    assert.equal((await page.getByTestId("assist-source-label").innerText()).trim(), "手动");

    // Switching question clears manual override back to auto
    await page.evaluate(() => {
      window.__CAREER_DRILL_PREVIEW__.jumpToQuestion("Q-028");
    });
    await page.waitForTimeout(120);
    assert.equal(await assistBar.getAttribute("data-archetype"), "case-design");
    assert.equal((await page.getByTestId("assist-source-label").innerText()).trim(), "自动");

    // Manual override to general + Restore Auto button
    await assistBar.locator('[data-archetype-option="general"]').click();
    await page.waitForTimeout(120);
    assert.equal(await assistBar.getAttribute("data-archetype"), "general");
    await page.getByTestId("assist-reset-auto").click();
    await page.waitForTimeout(120);
    assert.equal(await assistBar.getAttribute("data-archetype"), "case-design");
    assert.equal((await page.getByTestId("assist-source-label").innerText()).trim(), "自动");

    // XSS payload inert check
    await page.locator("textarea.cd-textarea--lg").first().fill('<script>alert(1)</script><img src=x onerror=alert(2)>');
    await page.waitForTimeout(120);
    const xssNodeCount = await assistBar.locator("script, img").count();
    assert.equal(xssNodeCount, 0, "XSS payload must not inject DOM nodes inside CaseCodeAssistBar");

    // 3 themes × Light/Dark × 1440×900 & 1024×768 overflow with CaseCodeAssistBar expanded
    for (const vp of viewports) {
      await page.setViewportSize(vp);
      for (const preset of ["porcelain", "sage", "azure"]) {
        for (const theme of ["light", "dark"]) {
          await page.evaluate(
            ({ p, t }) => {
              window.__CAREER_DRILL_PREVIEW__.setThemePreset(p);
              window.__CAREER_DRILL_PREVIEW__.setTheme(t);
            },
            { p: preset, t: theme }
          );
          await page.waitForTimeout(100);
          const ov = await page.evaluate(() => ({
            sw: document.documentElement.scrollWidth,
            iw: window.innerWidth
          }));
          assert.ok(
            ov.sw <= ov.iw + 1,
            `Stage 10 overflow at ${vp.width}x${vp.height} ${preset}/${theme}: ${ov.sw} > ${ov.iw}`
          );
        }
      }
    }
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.evaluate(() => {
      window.__CAREER_DRILL_PREVIEW__.setThemePreset("porcelain");
      window.__CAREER_DRILL_PREVIEW__.setTheme("light");
    });
    console.log("[e2e] Stage 10 GJ-03 (manual override/reset, XSS inert, 3 themes × Light/Dark × 2 viewports) passed.");

    // Stage 11 (Wave 3): Focus Trap cycling & restore on ShortcutCheatDialog + AnswerDiffPanel + Cross-view tab sync
    // 1) ShortcutCheatDialog focus trap (Tab x5, Shift+Tab x5, Esc returns focus to trigger button)
    const s11ShortcutTrigger = page.getByRole("button", { name: "快捷键速查 (?)" });
    await s11ShortcutTrigger.click();
    const s11ShortcutDialog = page.locator(".cd-shortcut-dialog");
    await s11ShortcutDialog.waitFor({ state: "visible", timeout: 3000 });
    await page.waitForTimeout(80);
    assert.equal(
      await page.evaluate(() =>
        Boolean(document.querySelector(".cd-shortcut-dialog")?.contains(document.activeElement))
      ),
      true,
      "ShortcutCheatDialog must auto-focus inside dialog on open"
    );
    for (let i = 0; i < 5; i++) {
      await page.keyboard.press("Tab");
      const inside = await page.evaluate(() =>
        Boolean(document.querySelector(".cd-shortcut-dialog")?.contains(document.activeElement))
      );
      assert.equal(inside, true, `ShortcutCheatDialog Tab #${i + 1} leaked focus outside dialog`);
    }
    for (let i = 0; i < 5; i++) {
      await page.keyboard.press("Shift+Tab");
      const inside = await page.evaluate(() =>
        Boolean(document.querySelector(".cd-shortcut-dialog")?.contains(document.activeElement))
      );
      assert.equal(inside, true, `ShortcutCheatDialog Shift+Tab #${i + 1} leaked focus outside dialog`);
    }
    await page.keyboard.press("Escape");
    await s11ShortcutDialog.waitFor({ state: "hidden", timeout: 3000 });
    await page.waitForTimeout(60);
    assert.equal(
      await s11ShortcutTrigger.evaluate((el) => document.activeElement === el),
      true,
      "Closing ShortcutCheatDialog via Escape must restore focus to opener button"
    );

    // 2) AnswerDiffPanel focus trap (Tab wrap, Shift+Tab wrap, Esc returns focus & leaves AiCoachOrb open)
    await page.evaluate(() => {
      window.__CAREER_DRILL_PREVIEW__.seedStreakProgressFixture();
      window.__CAREER_DRILL_PREVIEW__.jumpToQuestion("Q-001");
    });
    await page.waitForTimeout(150);
    const s11DiffTrigger = page.getByRole("button", { name: /对比历史演进/ });
    await s11DiffTrigger.waitFor({ state: "visible", timeout: 3000 });

    // Open AiCoachOrb underneath to verify Escape only closes the top-most dialog
    const s11OrbBtn = page.locator('button[aria-controls="cd-ai-coach-panel"]').first();
    await s11OrbBtn.click();
    await page.waitForTimeout(150);
    const s11CoachPanel = page.locator("#cd-ai-coach-panel");
    await s11CoachPanel.waitFor({ state: "visible", timeout: 3000 });

    // Open AnswerDiffPanel on top
    await s11DiffTrigger.click();
    const s11DiffPanel = page.getByTestId("answer-diff-panel");
    await s11DiffPanel.waitFor({ state: "visible", timeout: 3000 });
    await page.waitForTimeout(80);
    assert.equal(
      await page.evaluate(() =>
        Boolean(document.querySelector('[data-testid="answer-diff-panel"]')?.contains(document.activeElement))
      ),
      true,
      "AnswerDiffPanel must auto-focus inside dialog on open"
    );
    for (let i = 0; i < 12; i++) {
      await page.keyboard.press("Tab");
      const inside = await page.evaluate(() =>
        Boolean(document.querySelector('[data-testid="answer-diff-panel"]')?.contains(document.activeElement))
      );
      assert.equal(inside, true, `AnswerDiffPanel Tab #${i + 1} leaked focus outside dialog`);
    }
    for (let i = 0; i < 12; i++) {
      await page.keyboard.press("Shift+Tab");
      const inside = await page.evaluate(() =>
        Boolean(document.querySelector('[data-testid="answer-diff-panel"]')?.contains(document.activeElement))
      );
      assert.equal(inside, true, `AnswerDiffPanel Shift+Tab #${i + 1} leaked focus outside dialog`);
    }
    await page.keyboard.press("Escape");
    await s11DiffPanel.waitFor({ state: "hidden", timeout: 3000 });
    await page.waitForTimeout(80);
    assert.equal(
      await s11CoachPanel.isVisible(),
      true,
      "Pressing Escape on AnswerDiffPanel must NOT close underlying AiCoachOrb"
    );
    assert.equal(
      await s11DiffTrigger.evaluate((el) => document.activeElement === el),
      true,
      "Closing AnswerDiffPanel via Escape must restore focus to opener button"
    );
    // Cleanly close AiCoachOrb
    await page.keyboard.press("Escape");
    await s11CoachPanel.waitFor({ state: "hidden", timeout: 3000 });
    console.log("[e2e] Stage 11 Focus Trap (ShortcutCheatDialog + AnswerDiffPanel + layered Esc) passed.");

    // 3) Cross-view Tab sync Scenario A: Sidebar sprint badge -> Workspace switches to studio & clears request
    await page.getByRole("tab", { name: "数据仪表盘" }).click();
    await page.getByTestId("analytics-streak-card").waitFor({ state: "visible", timeout: 3000 });
    await page.locator('.preview-mode-btn[data-view="sidebar"]').click();
    await page.getByTestId("sidebar-app").waitFor({ state: "visible", timeout: 3000 });
    const s11SprintBadge = page.locator(".cd-sb-sprint-badge");
    await s11SprintBadge.waitFor({ state: "visible", timeout: 3000 });
    await s11SprintBadge.click();
    await page.locator(".cd-workspace-shell").waitFor({ state: "visible", timeout: 3000 });
    await page.waitForTimeout(120);
    assert.equal(
      await page.getByRole("tab", { name: "刷题工作台" }).getAttribute("aria-selected"),
      "true",
      "Clicking Sidebar sprint badge must switch Workspace to studio tab"
    );
    assert.equal(
      await page.evaluate(() => window.__CAREER_DRILL_PREVIEW__.getRequestedWorkspaceTab()),
      null,
      "requestedWorkspaceTab must be consumed and cleared to null"
    );

    // 4) Cross-view Tab sync Scenario B: Live dual-pane request while Workspace stays mounted
    await page.getByRole("tab", { name: "数据仪表盘" }).click();
    await page.getByTestId("analytics-streak-card").waitFor({ state: "visible", timeout: 3000 });
    await page.evaluate(() => {
      window.__CAREER_DRILL_PREVIEW__.requestWorkspaceTab("studio");
    });
    await page.waitForTimeout(120);
    assert.equal(
      await page.getByRole("tab", { name: "刷题工作台" }).getAttribute("aria-selected"),
      "true",
      "Live requestWorkspaceTab('studio') must immediately switch mounted Workspace to studio"
    );
    assert.equal(
      await page.evaluate(() => window.__CAREER_DRILL_PREVIEW__.getRequestedWorkspaceTab()),
      null
    );
    // User switching to Bank afterwards MUST NOT be pulled back to Studio
    await page.getByRole("tab", { name: "题库总览" }).click();
    await page.waitForTimeout(150);
    assert.equal(
      await page.getByRole("tab", { name: "题库总览" }).getAttribute("aria-selected"),
      "true",
      "User must stay on bank tab after requestedWorkspaceTab has been consumed"
    );
    console.log("[e2e] Stage 11 Cross-view Tab Sync (Scenario A & B) passed.");

    // Stage 15 (Wave 7): AnalyticsTab Mock Readiness empty state + onGoMock + CheatSheetModal Q-ID jump to Studio
    await page.getByRole("tab", { name: "数据仪表盘" }).click();
    const mockReadinessCard = page.getByTestId("analytics-mock-readiness-card");
    await mockReadinessCard.waitFor({ state: "visible", timeout: 3000 });
    const mrText = await mockReadinessCard.innerText();
    assert.ok(
      mrText.includes("Mock Readiness") && mrText.includes("暂无模拟面试记录"),
      `Expected Mock Readiness empty-state guidance, got: ${mrText.slice(0, 140)}`
    );
    const mrOverflow = await page.evaluate(() => ({
      sw: document.documentElement.scrollWidth,
      iw: window.innerWidth
    }));
    assert.ok(
      mrOverflow.sw <= mrOverflow.iw + 1,
      `Stage 15 AnalyticsTab overflow: ${mrOverflow.sw} > ${mrOverflow.iw}`
    );
    await page.getByTestId("mock-readiness-go-mock").click();
    await page.waitForTimeout(100);
    assert.equal(
      await page.getByRole("tab", { name: /模拟面试/ }).getAttribute("aria-selected"),
      "true",
      "Clicking mock-readiness-go-mock must navigate to mock tab"
    );

    // Restore fixture vault (which contains real red questions) before testing CheatSheetModal Q-ID jump
    await page.evaluate(() => window.__CAREER_DRILL_PREVIEW__.resetVault());
    await page.waitForTimeout(150);

    // Jump back to Studio and test CheatSheetModal red pitfall Q-ID jump button
    await page.getByRole("tab", { name: "刷题工作台" }).click();
    await page.getByTestId("studio-open-cheatsheet-btn").waitFor({ state: "visible", timeout: 3000 });
    await page.getByTestId("studio-open-cheatsheet-btn").click();
    const cheatModal = page.getByTestId("cheat-sheet-modal");
    await cheatModal.waitFor({ state: "visible", timeout: 3000 });
    const firstJumpBtn = cheatModal.locator('[data-testid^="cheat-sheet-jump-"]').first();
    const jumpCount = await cheatModal.locator('[data-testid^="cheat-sheet-jump-"]').count();
    assert.ok(jumpCount >= 1, "Expected at least 1 clickable red pitfall Q-ID button in CheatSheetModal");
    const targetQid = (await firstJumpBtn.getAttribute("data-testid")).replace("cheat-sheet-jump-", "");
    await firstJumpBtn.focus();
    await page.keyboard.press("Enter");
    await cheatModal.waitFor({ state: "hidden", timeout: 3000 });
    await page.waitForTimeout(120);
    assert.equal(
      await page.getByRole("tab", { name: "刷题工作台" }).getAttribute("aria-selected"),
      "true",
      "Jumping from CheatSheetModal must keep/switch to studio tab"
    );
    const studioText = await page.locator(".cd-main").innerText();
    assert.ok(
      studioText.includes(targetQid),
      `Expected Studio to load jumped question ${targetQid}`
    );
    console.log(`[e2e] Stage 15 (Mock Readiness empty+populated + onGoMock + CheatSheetModal jump ${targetQid} via Enter) passed.`);

    // Final global invariants
    assert.deepEqual(dialogs, [], `Unexpected native dialogs: ${JSON.stringify(dialogs)}`);
    assert.deepEqual(
      externalRequests,
      [],
      `Unexpected external requests: ${JSON.stringify(externalRequests)}`
    );
    assert.deepEqual(
      consoleErrors,
      [],
      `Unexpected console.error messages: ${JSON.stringify(consoleErrors)}`
    );
    assert.deepEqual(
      pageErrors,
      [],
      `Unexpected pageerror messages: ${JSON.stringify(pageErrors)}`
    );

    console.log("[e2e] ALL Stage 0–10 checks PASSED (0 console.error, 0 pageerror, 0 external requests).");
  } finally {
    if (browser) {
      await browser.close().catch(() => {});
    }
    if (serverProc && !serverProc.killed) {
      serverProc.kill();
    }
  }
}

main().catch((err) => {
  console.error("[e2e] FAILED:", err);
  process.exit(1);
});

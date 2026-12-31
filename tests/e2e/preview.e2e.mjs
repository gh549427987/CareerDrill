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
      { label: /题库总览/, mustContain: "TOP 20 高频题库总览" },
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

    console.log("[e2e] ALL Stage 0 checks PASSED (0 console.error, 0 pageerror, 0 external requests).");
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

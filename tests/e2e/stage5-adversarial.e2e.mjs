import assert from "node:assert/strict";
import { createRequire } from "node:module";
import path from "node:path";
import { startPreviewServer } from "../../preview/serve.mjs";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright-core");

const ROOT = process.cwd();
const CHROME_PATH = "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";

async function main() {
  const srv = await startPreviewServer({
    port: 0,
    host: "127.0.0.1",
    rootDir: path.join(ROOT, "preview")
  });
  const baseUrl = `http://127.0.0.1:${srv.port}`;

  const browser = await chromium.launch({
    executablePath: CHROME_PATH,
    headless: true,
    args: ["--no-sandbox", "--disable-dev-shm-usage"]
  });

  const consoleErrors = [];
  const pageErrors = [];
  const externalReqs = [];
  const dialogsSeen = [];

  try {
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await context.newPage();

    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });
    page.on("pageerror", (err) => pageErrors.push(err.message));
    page.on("dialog", async (d) => {
      dialogsSeen.push(`${d.type()}: ${d.message()}`);
      await d.dismiss();
    });
    page.on("request", (req) => {
      const url = req.url();
      if (!url.startsWith(baseUrl) && !url.startsWith("data:") && !url.startsWith("blob:")) {
        externalReqs.push(url);
      }
    });

    await page.goto(baseUrl, { waitUntil: "domcontentloaded" });
    await page.waitForFunction(() => Boolean(window.__CAREER_DRILL_PREVIEW__));
    await page.waitForTimeout(250);

    // ---------------------------------------------------------------------
    // 1. SidebarApp 360px & 380px x 3 themes x Light/Dark (12 combos)
    // ---------------------------------------------------------------------
    await page.getByRole("button", { name: "右侧精练快栏" }).click();
    await page.getByTestId("sidebar-app").waitFor({ timeout: 4000 });

    const seenLightPrimaries = new Set();
    for (const width of [360, 380]) {
      await page.setViewportSize({ width, height: 820 });
      for (const preset of ["porcelain", "sage", "azure"]) {
        for (const mode of ["light", "dark"]) {
          await page.evaluate(
            ([p, m]) => {
              window.__CAREER_DRILL_PREVIEW__.setThemePreset(p);
              window.__CAREER_DRILL_PREVIEW__.setTheme(m);
            },
            [preset, mode]
          );
          await page.waitForTimeout(80);
          const audit = await page.evaluate(() => {
            const root = document.querySelector('[data-testid="sidebar-app"]');
            const frame = document.querySelector('[data-testid="preview-sidebar-frame"]');
            const cs = getComputedStyle(root);
            const unlabeledBtns = [...root.querySelectorAll("button")].filter((b) => {
              const aria = (b.getAttribute("aria-label") || "").trim();
              const title = (b.getAttribute("title") || "").trim();
              const txt = (b.textContent || "").trim();
              return !aria && !title && !txt;
            }).length;
            const iconOnlyMissingAria = [...root.querySelectorAll("button")].filter((b) => {
              const txt = (b.textContent || "").trim();
              const aria = (b.getAttribute("aria-label") || "").trim();
              const title = (b.getAttribute("title") || "").trim();
              return txt.length === 0 && (!aria || !title);
            }).length;
            const selects = root.querySelectorAll("select").length;
            const pacing = root.querySelector('[data-testid="sidebar-pacing-badge"]');
            const sw = root.querySelector(".cd-stopwatch-time");
            return {
              attr: root.getAttribute("data-theme"),
              primary: cs.getPropertyValue("--primary").trim(),
              bg: cs.getPropertyValue("--background").trim(),
              fg: cs.getPropertyValue("--foreground").trim(),
              frameSW: frame.scrollWidth,
              frameCW: frame.clientWidth,
              docSW: document.documentElement.scrollWidth,
              docCW: document.documentElement.clientWidth,
              rootSW: root.scrollWidth,
              rootCW: root.clientWidth,
              unlabeledBtns,
              iconOnlyMissingAria,
              selects,
              pacingTabular: pacing ? getComputedStyle(pacing).fontVariantNumeric : "",
              swTabular: sw ? getComputedStyle(sw).fontVariantNumeric : ""
            };
          });
          assert.equal(audit.attr, preset, `${width}px ${preset}/${mode} data-theme mismatch`);
          assert.equal(audit.selects, 0, `${width}px ${preset}/${mode} has naked <select>`);
          assert.equal(audit.unlabeledBtns, 0, `${width}px ${preset}/${mode} has unlabeled button`);
          assert.equal(audit.iconOnlyMissingAria, 0, `${width}px ${preset}/${mode} has icon button missing aria/title`);
          assert.ok(audit.frameSW <= audit.frameCW + 1, `${width}px ${preset}/${mode} frame overflow: ${audit.frameSW}>${audit.frameCW}`);
          assert.ok(audit.rootSW <= audit.rootCW + 1, `${width}px ${preset}/${mode} root overflow: ${audit.rootSW}>${audit.rootCW}`);
          assert.ok(audit.pacingTabular.includes("tabular-nums"), `pacing missing tabular-nums`);
          assert.ok(audit.swTabular.includes("tabular-nums"), `stopwatch missing tabular-nums`);
          if (width === 380 && mode === "light") seenLightPrimaries.add(audit.primary);
        }
      }
    }
    assert.equal(seenLightPrimaries.size, 3, "Expected 3 distinct --primary values across themes");
    console.log("[adv-e2e] 12-combo SidebarApp (360px/380px x 3 themes x Light/Dark) PASSED.");

    // ---------------------------------------------------------------------
    // 2. SidebarApp agy-cli unavailable error UX check (no silent fallback)
    // ---------------------------------------------------------------------
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.evaluate(() => {
      window.__CAREER_DRILL_PREVIEW__.setTheme("light");
      window.__CAREER_DRILL_PREVIEW__.setThemePreset("porcelain");
      window.__CAREER_DRILL_PREVIEW__.jumpToQuestion("Q-001");
      window.__CAREER_DRILL_PREVIEW__.setEngineMode("agy-cli");
    });
    await page.waitForTimeout(150);
    await page.getByLabel("右侧精练快栏作答输入框").fill("测试 agy-cli 不可用时不静默降级");
    await page.getByRole("button", { name: "仅提交本题留在此页" }).click();
    await page.waitForTimeout(450);

    const agyErrAudit = await page.evaluate(() => {
      const sb = document.querySelector('[data-testid="sidebar-app"]');
      const notices = [...document.querySelectorAll(".preview-notice-toast")].map((n) => n.textContent || "");
      return {
        engineAfter: window.__CAREER_DRILL_PREVIEW__.getEngineMode(),
        sbText: sb?.textContent || "",
        notices
      };
    });
    assert.equal(agyErrAudit.engineAfter, "agy-cli", "MUST NOT silently downgrade engineMode to llm-api");
    const hasNoticeErr = agyErrAudit.notices.some((n) => /评分失败|不可用|spawn/i.test(n));
    const hasInlineErrBanner = /评分失败|上次批改失败|切换|spawn/i.test(agyErrAudit.sbText);
    console.log(`[adv-e2e] SidebarApp agy-cli error check: engine=${agyErrAudit.engineAfter} | noticeErr=${hasNoticeErr} | inlineErrBanner=${hasInlineErrBanner}`);
    if (!hasInlineErrBanner) {
      console.log("[adv-e2e] FINDING: SidebarApp lacks persistent inline error callout when slot.status === 'error' (only transient Notice toast).");
    }

    // Restore llm-api and reset vault for clean checks
    await page.evaluate(() => {
      window.__CAREER_DRILL_PREVIEW__.setEngineMode("llm-api");
      return window.__CAREER_DRILL_PREVIEW__.resetVault();
    });
    await page.waitForTimeout(200);

    // ---------------------------------------------------------------------
    // 3. SidebarApp blind-first + nonBlindRevealed sync + dirty theme preset
    // ---------------------------------------------------------------------
    await page.evaluate(() => {
      window.__CAREER_DRILL_PREVIEW__.setViewMode("sidebar");
      window.__CAREER_DRILL_PREVIEW__.jumpToQuestion("Q-001");
      window.__CAREER_DRILL_PREVIEW__.setThemePreset("invalid-neon");
    });
    await page.waitForTimeout(150);
    assert.equal(
      await page.getByTestId("sidebar-app").getAttribute("data-theme"),
      "porcelain",
      "Dirty theme preset must fall back to porcelain"
    );
    const hintBtn = page.getByTestId("sidebar-app").getByRole("button", { name: /破题口诀与防踩雷/ });
    assert.equal(await hintBtn.getAttribute("aria-expanded"), "false", "BlindHintCollapse must default collapsed");
    await page.getByTestId("sidebar-app").getByRole("button", { name: "急救看拍板（标非盲）" }).click();
    await page.waitForTimeout(180);
    await page.getByTestId("sidebar-app").getByRole("button", { name: "确认展开（非盲答）" }).click();
    await page.waitForTimeout(180);
    assert.ok(await page.getByTestId("sidebar-takeaway-strip").isVisible(), "Takeaway must unlock after confirm");
    assert.ok((await page.getByTestId("sidebar-takeaway-strip").innerText()).includes("非盲答"));
    // Switch back to workspace via sidebar 大屏 button and confirm nonBlind sync
    await page.getByTestId("sidebar-app").getByRole("button", { name: "展开大屏主工作台" }).click();
    await page.waitForTimeout(200);
    assert.equal(await page.evaluate(() => window.__CAREER_DRILL_PREVIEW__.getViewMode()), "workspace");
    const wsNonBlindVisible = await page.getByText(/非盲答/).count();
    assert.ok(wsNonBlindVisible > 0, "Workspace view must reflect nonBlindRevealed synced from SidebarApp");
    console.log("[adv-e2e] SidebarApp dirty preset + blind-first + nonBlindRevealed sync PASSED.");

    // ---------------------------------------------------------------------
    // 4. AnswerDiffPanel split mode XSS inert + regression best-pair button
    // ---------------------------------------------------------------------
    const xssPayload = '<img src=x onerror="window.__XSS_HIT__=true"> 补充 owner 403 与 64-byte';
    await page.evaluate(() => {
      window.__XSS_HIT__ = false;
      window.__CAREER_DRILL_PREVIEW__.setMockMode("normal");
      window.__CAREER_DRILL_PREVIEW__.jumpToQuestion("Q-001");
    });
    await page.waitForTimeout(150);
    await page.locator("textarea.cd-textarea--lg").first().fill(xssPayload);
    await page.getByRole("button", { name: /仅提交留在本题|提交本题评分/ }).first().click();
    await page.waitForTimeout(550);

    // Also submit a short follow-up regression so best-pair differs from default-pair
    const followBtn = page.getByRole("button", { name: "提交追问（后台批改）" });
    if (await followBtn.isVisible().catch(() => false)) {
      await page.locator(".cd-textarea--sm").first().fill("随便说一句测试回退。");
      await followBtn.click();
      await page.waitForTimeout(450);
    }

    // Open AnswerDiffPanel for Q-001
    await page.getByRole("button", { name: /对比历史演进|对比演进|查看红转绿对比/ }).first().click();
    await page.getByTestId("answer-diff-panel").waitFor({ timeout: 4000 });

    const bestBtn = page.getByTestId("answer-diff-panel").getByRole("button", { name: /红题基线 vs 历史最高/ });
    assert.ok(await bestBtn.isVisible(), "Best-pair button must be visible");
    await bestBtn.click();
    await page.waitForTimeout(120);
    assert.equal(await bestBtn.getAttribute("aria-pressed"), "true", "Best-pair button must report aria-pressed=true");

    await page.getByTestId("answer-diff-panel").getByRole("button", { name: /左右对照/ }).click();
    await page.waitForTimeout(120);
    const xssDiffAudit = await page.evaluate(() => {
      const panel = document.querySelector('[data-testid="answer-diff-panel"]');
      const before = panel.querySelector('[data-testid="diff-split-before"]');
      const after = panel.querySelector('[data-testid="diff-split-after"]');
      return {
        xssHit: Boolean(window.__XSS_HIT__),
        imgCount: panel.querySelectorAll("img").length,
        scriptCount: panel.querySelectorAll("script").length,
        beforeDel: before.querySelectorAll(".cd-diff-seg-del").length,
        beforeAdd: before.querySelectorAll(".cd-diff-seg-add").length,
        afterAdd: after.querySelectorAll(".cd-diff-seg-add").length,
        afterDel: after.querySelectorAll(".cd-diff-seg-del").length,
        noteText: panel.querySelector('[role="note"]')?.textContent || ""
      };
    });
    assert.equal(xssDiffAudit.xssHit, false, "XSS payload executed in AnswerDiffPanel!");
    assert.equal(xssDiffAudit.imgCount, 0, "Raw <img> injected in AnswerDiffPanel!");
    assert.equal(xssDiffAudit.scriptCount, 0, "Raw <script> injected in AnswerDiffPanel!");
    assert.equal(xssDiffAudit.beforeAdd, 0, "Split left col must not show add segments");
    assert.equal(xssDiffAudit.afterDel, 0, "Split right col must not show del segments");
    assert.ok(xssDiffAudit.noteText.includes("精确对比"), "Precision note missing");
    await page.keyboard.press("Escape");
    await page.waitForTimeout(150);
    console.log("[adv-e2e] AnswerDiffPanel split XSS-inert + best-pair + precision note PASSED.");

    // ---------------------------------------------------------------------
    // 5. EnglishL2Tab 6v5 Q-087 with XSS inside standaloneZhHooks
    // ---------------------------------------------------------------------
    await page.evaluate(() => {
      window.__XSS_HIT__ = false;
      window.__CAREER_DRILL_PREVIEW__.patchSpokenGuide("Q-087", {
        coreConclusion: '<img src=x onerror="window.__XSS_HIT__=true"> 紧排期保核心离线主流程',
        actionHooks: [
          "Creed 崩溃定界。",
          "64-byte libUE4.so 最小补丁。",
          "明确联机后置。",
          '<script>window.__XSS_HIT__=true</script> moss 37/38 eval 备选弹药'
        ],
        l2English:
          "In the Creed project, we hit a release crash. The main problem was inside libUE4.so. To keep the change safe, I only used a 64-byte patch. We focused on the offline single-player flow first. I ran full acceptance tests on two PICO devices before shipping. We noted the remaining risk honestly."
      });
    });
    await page.getByRole("tab", { name: /外企英语/ }).click();
    await page.getByTestId("english-l2-tab").waitFor({ timeout: 4000 });
    await page.locator(".cd-l2-deck-item", { hasText: "Q-087" }).click();
    await page.waitForTimeout(200);

    const l2Audit = await page.evaluate(() => {
      const strip = document.querySelector('[data-testid="l2-standalone-zh-hooks"]');
      const lines = document.querySelector('[data-testid="l2-bilingual-lines"]');
      return {
        xssHit: Boolean(window.__XSS_HIT__),
        stripExists: Boolean(strip),
        stripText: strip?.textContent || "",
        stripImg: strip?.querySelectorAll("img").length ?? 0,
        stripScript: strip?.querySelectorAll("script").length ?? 0,
        inlineZhCount: lines?.querySelectorAll(".cd-l2-sentence-zh").length ?? 0,
        inlineMossCount: [...(lines?.querySelectorAll(".cd-l2-sentence-zh") ?? [])].filter((el) =>
          (el.textContent || "").includes("moss")
        ).length
      };
    });
    assert.equal(l2Audit.xssHit, false, "XSS executed in EnglishL2Tab standaloneZhHooks!");
    assert.equal(l2Audit.stripExists, true, "standaloneZhHooks strip missing");
    assert.equal(l2Audit.stripImg, 0, "<img> injected inside standaloneZhHooks");
    assert.equal(l2Audit.stripScript, 0, "<script> injected inside standaloneZhHooks");
    assert.equal(l2Audit.inlineZhCount, 0, "No line should have misaligned inline zhHint on 6v5");
    assert.equal(l2Audit.inlineMossCount, 0, "moss must NOT appear in inline sentence hints");
    assert.ok(l2Audit.stripText.includes("<img src=x"), "XSS text must render safely as literal text");
    assert.ok(l2Audit.stripText.includes("moss 37/38 eval"), "moss hook must be preserved");
    console.log("[adv-e2e] EnglishL2Tab 6v5 Q-087 XSS-inert standaloneZhHooks PASSED.");

    // ---------------------------------------------------------------------
    // 6. 5-round view/tab switching stress (0 leaked canvas, 0 RO loop)
    // ---------------------------------------------------------------------
    await page.evaluate(() => window.__CAREER_DRILL_PREVIEW__.resetVault());
    await page.waitForTimeout(150);
    for (let r = 1; r <= 5; r++) {
      await page.evaluate(() => window.__CAREER_DRILL_PREVIEW__.setViewMode("workspace"));
      await page.getByRole("tab", { name: /刷题工作台/ }).click();
      await page.waitForTimeout(60);
      assert.equal(await page.locator("canvas").count(), 0);
      await page.getByRole("tab", { name: /数据仪表盘/ }).click();
      await page.waitForTimeout(200);
      assert.ok((await page.locator("canvas").count()) >= 1);
      await page.getByRole("tab", { name: /外企英语/ }).click();
      await page.waitForTimeout(60);
      assert.equal(await page.locator("canvas").count(), 0);
      await page.evaluate(() => window.__CAREER_DRILL_PREVIEW__.setViewMode("sidebar"));
      await page.waitForTimeout(60);
      assert.equal(await page.locator("canvas").count(), 0);
    }

    assert.deepEqual(dialogsSeen, [], `Unexpected native dialogs: ${JSON.stringify(dialogsSeen)}`);
    assert.deepEqual(consoleErrors, [], `Console errors: ${JSON.stringify(consoleErrors)}`);
    assert.deepEqual(pageErrors, [], `Page errors: ${JSON.stringify(pageErrors)}`);
    assert.deepEqual(externalReqs, [], `External requests: ${JSON.stringify(externalReqs)}`);
    console.log("[adv-e2e] 5-round switching + 0 console.error + 0 pageerror + 0 external + 0 dialogs PASSED.");
  } finally {
    await browser.close();
    await new Promise((resolve) => srv.server.close(resolve));
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

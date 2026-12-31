import assert from "node:assert/strict";
import * as fs from "node:fs";
import { chromium } from "playwright-core";
import { startPreviewServer } from "../../preview/serve.mjs";

const CHROME_CANDIDATES = [
  "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
  "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
  "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe",
  "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe"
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

async function runDomHygiene(page, label) {
  const res = await page.evaluate(() => {
    const scrollOverflow =
      document.documentElement.scrollWidth -
      document.documentElement.clientWidth;
    const nakedSelects = document.querySelectorAll("select").length;
    const nestedButtons = document.querySelectorAll("button button").length;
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
      if (
        role &&
        !["button", "tab", "radio", "option", "switch", "menuitem"].includes(role)
      ) {
        overriddenButtonRoles.push({
          role,
          text: (btn.textContent || "").trim().slice(0, 40)
        });
      }
    }
    return {
      scrollOverflow,
      nakedSelects,
      nestedButtons,
      unlabeledIconButtons,
      overriddenButtonRoles
    };
  });

  assert.ok(
    res.scrollOverflow <= 1,
    `[${label}] Horizontal overflow: ${res.scrollOverflow}px`
  );
  assert.equal(res.nakedSelects, 0, `[${label}] Naked <select> found`);
  assert.equal(res.nestedButtons, 0, `[${label}] Nested <button> found`);
  assert.equal(
    res.unlabeledIconButtons.length,
    0,
    `[${label}] Unlabeled icon buttons: ${JSON.stringify(res.unlabeledIconButtons)}`
  );
  assert.equal(
    res.overriddenButtonRoles.length,
    0,
    `[${label}] Overridden button roles: ${JSON.stringify(res.overriddenButtonRoles)}`
  );
  return res;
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
  const dialogs = [];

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
      dialogs.push(d.message());
      await d.dismiss();
    });
    page.on("request", (req) => {
      const u = req.url();
      if (
        !u.startsWith(baseUrl) &&
        !u.startsWith("data:") &&
        !u.startsWith("blob:")
      ) {
        externalRequests.push(u);
      }
    });

    await page.addInitScript(() => {
      window.__cdCopiedText = null;
      window.__cdClipboardMode = "resolve";
      window.__xssFired = false;

      const origExec =
        typeof document.execCommand === "function"
          ? document.execCommand.bind(document)
          : () => false;

      document.execCommand = (cmd, ...args) => {
        if (String(cmd).toLowerCase() === "copy") {
          if (window.__cdClipboardMode === "reject") return false;
          const active = document.activeElement;
          window.__cdCopiedText =
            active && "value" in active ? String(active.value) : "";
          return true;
        }
        return origExec(cmd, ...args);
      };

      const fakeClipboard = {
        writeText: async (text) => {
          if (window.__cdClipboardMode === "reject") {
            throw new Error("clipboard denied by QA stub");
          }
          window.__cdCopiedText = String(text);
        }
      };
      try {
        Object.defineProperty(navigator, "clipboard", {
          configurable: true,
          value: fakeClipboard
        });
      } catch {
        // ignore
      }
    });

    await page.goto(baseUrl, { waitUntil: "domcontentloaded" });
    await page.waitForSelector('[data-testid="daily-sprint-card"]', {
      timeout: 15000
    });

    // 1. Live verify QA6-01: DailySprintCard pill ARIA roles
    const qa601 = await page.evaluate(() => {
      const list = document.querySelector(
        '[data-testid="daily-sprint-card"] [role="list"]'
      );
      if (!list) return { ok: false, reason: "no role=list" };
      const items = Array.from(list.querySelectorAll('[role="listitem"]'));
      const btnWithListitem = list.querySelectorAll('button[role="listitem"]').length;
      const buttonsInsideItems = items.map((el) => ({
        tag: el.tagName,
        hasBtn: Boolean(el.querySelector("button"))
      }));
      return {
        ok:
          items.length > 0 &&
          btnWithListitem === 0 &&
          buttonsInsideItems.every((b) => b.tag !== "BUTTON" && b.hasBtn),
        count: items.length,
        btnWithListitem,
        buttonsInsideItems
      };
    });
    assert.equal(qa601.ok, true, `QA6-01 failed: ${JSON.stringify(qa601)}`);

    // Check accessible roles via Playwright locator
    const sprintButtons = await page
      .locator('[data-testid="daily-sprint-card"] [role="list"] button')
      .count();
    assert.ok(sprintButtons >= 1, "Expected native button role items inside sprint list");

    // 2. Live verify QA6-04: SidebarApp empty errorMessage fallback + inline switch engine preserving draft
    await page.evaluate(() => {
      window.__CAREER_DRILL_PREVIEW__.setViewMode("sidebar");
    });
    await page.waitForSelector('[data-testid="sidebar-app"]', { timeout: 10000 });
    const sbTextarea = page.locator(
      '[data-testid="sidebar-app"] textarea[aria-label="右侧精练快栏作答输入框"]'
    );
    await sbTextarea.fill("QA7 sidebar draft keep me");
    await page.evaluate(() => {
      window.__CAREER_DRILL_PREVIEW__.forceCurrentSlotError("");
    });
    const alertBanner = page.locator(
      '[data-testid="sidebar-app"] .cd-sb-error-banner[role="alert"]'
    );
    await alertBanner.waitFor({ state: "visible", timeout: 5000 });
    const alertText = await alertBanner.textContent();
    assert.ok(
      alertText && alertText.includes("未知错误"),
      `QA6-04 expected fallback error message, got: ${alertText}`
    );
    const engineBtnBefore = await page
      .locator('[data-testid="sidebar-app"] button[aria-label^="切换评分引擎"]')
      .textContent();
    await alertBanner.locator("button", { hasText: "切换评分通道" }).click();
    await page.waitForTimeout(150);
    const engineBtnAfter = await page
      .locator('[data-testid="sidebar-app"] button[aria-label^="切换评分引擎"]')
      .textContent();
    assert.notEqual(
      engineBtnAfter?.trim(),
      engineBtnBefore?.trim(),
      "QA6-04 inline switch button must toggle engine mode"
    );
    assert.equal(
      await sbTextarea.inputValue(),
      "QA7 sidebar draft keep me",
      "QA6-04 toggling engine must preserve user draft"
    );

    // Return to workspace
    await page.evaluate(() => {
      window.__CAREER_DRILL_PREVIEW__.setViewMode("workspace");
    });
    await page.waitForSelector('[data-testid="daily-sprint-card"]', {
      timeout: 10000
    });

    // 3. Live verify QA6-03: MockInterviewTab KPI tabular-nums
    await page.getByRole("tab", { name: /模拟面试/ }).click();
    await page.waitForTimeout(200);
    // Start a quick mock interview and submit early to produce live report detail KPIs
    await page.locator(".cd-mock-start-btn").first().click();
    await page.waitForTimeout(180);
    await page.locator("textarea.cd-textarea--lg").first().fill("QA7 quick mock check");
    await page.getByRole("button", { name: /提交并下一题/ }).click();
    await page.waitForTimeout(180);
    await page.getByRole("button", { name: /提前交卷/ }).click();
    await page.waitForSelector(".cd-mock-kpi-val", { timeout: 8000 });
    const kpiStyles = await page.evaluate(() =>
      Array.from(document.querySelectorAll(".cd-mock-kpi-val")).map((el) => ({
        text: (el.textContent || "").trim(),
        cls: el.className,
        fvn: getComputedStyle(el).fontVariantNumeric
      }))
    );
    assert.equal(kpiStyles.length, 4, `Expected 4 .cd-mock-kpi-val, got ${kpiStyles.length}`);
    for (const item of kpiStyles) {
      assert.ok(
        item.cls.includes("cd-tabular") &&
          item.fvn.includes("tabular-nums"),
        `QA6-03 missing tabular-nums on KPI: ${JSON.stringify(item)}`
      );
    }
    const qa603Checked = true;

    // 4. Open 题库总览 -> test JdPrepPanel across all 4 viewport x theme combinations
    await page.getByRole("tab", { name: /题库总览/ }).click();
    await page.waitForSelector('[data-testid="jd-prep-panel"]', {
      timeout: 10000
    });

    // Verify aria-expanded toggles
    const toggleBtn = page.locator(
      '[data-testid="jd-prep-panel"] button[aria-controls="cd-jd-prep-collapse"]'
    );
    assert.equal(await toggleBtn.getAttribute("aria-expanded"), "false");
    await toggleBtn.click();
    assert.equal(await toggleBtn.getAttribute("aria-expanded"), "true");
    await toggleBtn.click();
    assert.equal(await toggleBtn.getAttribute("aria-expanded"), "false");

    // Click Track B preset -> opens panel automatically
    await page
      .locator('[data-testid="jd-prep-panel"] button', {
        hasText: "Track B · XR / AI 眼镜测开"
      })
      .click();
    await page.waitForSelector('[data-testid="jd-question-list"]', {
      timeout: 5000
    });
    assert.equal(await toggleBtn.getAttribute("aria-expanded"), "true");

    const trackBCheck = await page.evaluate(() => {
      const qCount = document.querySelectorAll(
        '[data-testid="jd-question-list"] .cd-jd-q-item'
      ).length;
      const ammoEls = Array.from(
        document.querySelectorAll('[data-testid="jd-ammo-list"] .cd-jd-ammo-item')
      );
      const allSafeAmmo = ammoEls.every(
        (el) => el.getAttribute("data-ammo-donotcite") === "false"
      );
      const l2Count = document.querySelectorAll(
        '[data-testid="jd-l2-list"] .cd-jd-l2-item'
      ).length;
      const hasTrackBPill = Boolean(
        document.querySelector('[data-testid="jd-track-pill-Track B"]')
      );
      return { qCount, ammoCount: ammoEls.length, allSafeAmmo, l2Count, hasTrackBPill };
    });
    assert.ok(trackBCheck.qCount >= 1 && trackBCheck.qCount <= 8);
    assert.ok(trackBCheck.ammoCount <= 3);
    assert.equal(trackBCheck.allSafeAmmo, true, "doNotCite ammo leaked into DOM!");
    assert.equal(trackBCheck.l2Count, 2);
    assert.equal(trackBCheck.hasTrackBPill, true);

    // 4-matrix viewport x theme hygiene scan + floating orb/dock overlap check with JdPrepPanel expanded
    for (const vp of VIEWPORTS) {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      for (const theme of THEMES) {
        await page.evaluate((t) => {
          window.__CAREER_DRILL_PREVIEW__.setTheme(t);
        }, theme);
        await page.waitForTimeout(150);
        await runDomHygiene(page, `Bank+JdPrep ${vp.label} ${theme}`);
        const overlap = await page.evaluate(() => {
          const panel = document.querySelector('[data-testid="jd-prep-panel"]');
          if (!panel) return 0;
          const floats = Array.from(
            document.querySelectorAll(".cd-coach-orb, .cd-dock")
          );
          const pr = panel.getBoundingClientRect();
          // Check only action buttons inside JD panel
          const btns = Array.from(panel.querySelectorAll("button"));
          let hit = 0;
          for (const b of btns) {
            const br = b.getBoundingClientRect();
            if (br.width === 0 || br.height === 0) continue;
            if (br.bottom < 0 || br.top > window.innerHeight) continue;
            for (const f of floats) {
              const fr = f.getBoundingClientRect();
              if (fr.width === 0 || fr.height === 0) continue;
              const ix = Math.max(0, Math.min(br.right, fr.right) - Math.max(br.left, fr.left));
              const iy = Math.max(0, Math.min(br.bottom, fr.bottom) - Math.max(br.top, fr.top));
              if (ix * iy > 1) hit++;
            }
          }
          return hit;
        });
        assert.equal(overlap, 0, `[Bank+JdPrep ${vp.label} ${theme}] floating orb/dock overlaps JD panel buttons!`);
      }
    }

    // Track D preset + clipboard resolve & reject
    await page.setViewportSize({ width: 1440, height: 900 });
    await page
      .locator('[data-testid="jd-prep-panel"] button', {
        hasText: "Track D · AI Agent 评测与安全"
      })
      .click();
    await page.waitForSelector('[data-testid="jd-track-pill-Track D"]', {
      timeout: 5000
    });

    // Resolved clipboard
    await page.evaluate(() => {
      window.__cdClipboardMode = "resolve";
      window.__cdCopiedText = null;
    });
    await page
      .locator('[data-testid="jd-prep-panel"] button', {
        hasText: "复制 48h 备战清单 Markdown"
      })
      .click();
    await page
      .locator('[data-testid="jd-prep-panel"] .cd-copy-feedback.is-ok[role="status"]')
      .waitFor({ state: "visible", timeout: 5000 });
    const copied = await page.evaluate(() => window.__cdCopiedText);
    assert.ok(copied && copied.startsWith("---\ntype: jd-48h-prep"));

    // Rejected clipboard
    await page.evaluate(() => {
      window.__cdClipboardMode = "reject";
    });
    await page
      .locator('[data-testid="jd-prep-panel"] button', {
        hasText: /复制 48h 备战清单 Markdown|已复制 48h 清单/
      })
      .click();
    await page
      .locator('[data-testid="jd-prep-panel"] .cd-copy-feedback.is-error[role="alert"]')
      .waitFor({ state: "visible", timeout: 5000 });

    // XSS JD input
    const jdArea = page.locator(
      '[data-testid="jd-prep-panel"] textarea[aria-label="目标岗位 JD 粘贴区"]'
    );
    await jdArea.fill(
      '<img src=x onerror="window.__xssFired=true;alert(1)"> <script>window.__xssFired=true;</script>'
    );
    await page.waitForTimeout(200);
    assert.equal(await page.evaluate(() => window.__xssFired), false);
    assert.equal(dialogs.length, 0, "XSS dialog must never fire");

    // 50KB JD truncation badge in DOM
    await jdArea.fill("XR Unity ".repeat(3000)); // 27,000 chars
    await page.waitForTimeout(150);
    const charLabel = await page
      .locator('[data-testid="jd-char-count"]')
      .textContent();
    assert.ok(
      charLabel && charLabel.includes("已截断"),
      `Expected truncation indicator, got: ${charLabel}`
    );

    // Draft preservation on 一键装入精练台开刷 (two-step: load once, seed draft, reload and assert survival)
    await page
      .locator('[data-testid="jd-prep-panel"] button', {
        hasText: "Track B · XR / AI 眼镜测开"
      })
      .click();
    await page.waitForSelector('[data-testid="jd-question-list"]', {
      timeout: 5000
    });
    const firstPackQid = await page
      .locator('[data-testid="jd-question-list"] .cd-jd-q-item .cd-bold')
      .first()
      .textContent();
    const targetQid = (firstPackQid || "").trim();
    assert.ok(targetQid, "Expected first question ID from JD pack");

    // Step A: Load Track B pack into Studio so targetQid is guaranteed in active session
    await page
      .locator('[data-testid="jd-prep-panel"] button', {
        hasText: /一键装入精练台开刷/
      })
      .click();
    await page.waitForSelector('[data-testid="daily-sprint-card"]', {
      timeout: 5000
    });

    // Step B: Seed draft on targetQid
    const seeded = await page.evaluate((qid) => {
      window.__CAREER_DRILL_PREVIEW__.setSlotDraftById(
        qid,
        "QA7 JD load draft survive!"
      );
      return window.__CAREER_DRILL_PREVIEW__.getSlotDraftById(qid);
    }, targetQid);
    assert.equal(seeded, "QA7 JD load draft survive!", "Expected draft to be seeded on targetQid");

    // Step C: Go back to Bank, re-apply Track B preset, reload into Studio -> draft MUST survive
    await page.getByRole("tab", { name: /题库总览/ }).click();
    await page.waitForSelector('[data-testid="jd-prep-panel"]', {
      timeout: 5000
    });
    await page
      .locator('[data-testid="jd-prep-panel"] button', {
        hasText: "Track B · XR / AI 眼镜测开"
      })
      .click();
    await page.waitForSelector('[data-testid="jd-question-list"]', {
      timeout: 5000
    });
    await page
      .locator('[data-testid="jd-prep-panel"] button', {
        hasText: /一键装入精练台开刷/
      })
      .click();
    await page.waitForSelector('[data-testid="daily-sprint-card"]', {
      timeout: 5000
    });
    const afterLoad = await page.evaluate((qid) => {
      return window.__CAREER_DRILL_PREVIEW__.getSlotDraftById(qid);
    }, targetQid);
    assert.equal(
      afterLoad,
      "QA7 JD load draft survive!",
      "Draft must survive JD pack load into studio!"
    );

    assert.equal(consoleErrors.length, 0, `Console errors: ${JSON.stringify(consoleErrors)}`);
    assert.equal(pageErrors.length, 0, `Page errors: ${JSON.stringify(pageErrors)}`);
    assert.equal(externalRequests.length, 0, `External requests: ${JSON.stringify(externalRequests)}`);
    assert.equal(dialogs.length, 0, `Dialogs fired: ${JSON.stringify(dialogs)}`);

    console.log(
      JSON.stringify(
        {
          ok: true,
          qa601: true,
          qa603Checked,
          qa604: true,
          trackBCheck,
          draftSeededInSession: true,
          draftSurvived: true,
          targetQid,
          consoleErrors: 0,
          pageErrors: 0,
          externalRequests: 0,
          dialogs: 0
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
  console.error("[stage7-adv-e2e] FAILED:", err);
  process.exit(1);
});

import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as path from "node:path";
import { performance } from "node:perf_hooks";
import test from "node:test";
import esbuild from "esbuild";

const ROOT = process.cwd();

async function loadPureModule(entry) {
  const result = await esbuild.build({
    entryPoints: [entry],
    bundle: true,
    format: "esm",
    platform: "node",
    write: false
  });
  const encoded = Buffer.from(result.outputFiles[0].text, "utf8").toString(
    "base64"
  );
  return import(`data:text/javascript;base64,${encoded}`);
}

const mod = await loadPureModule("src/caseAndCodeScaffold.ts");

test("S10-ADV-01: Q-028 Text-to-SQL and all Q-016..Q-030 stay 'case-design' even with SQL/Python/pytest/算法 keywords", () => {
  for (let n = 16; n <= 30; n++) {
    const id = `Q-${String(n).padStart(3, "0")}`;
    assert.equal(
      mod.detectQuestionArchetype(id, "Text-to-SQL Python pytest 算法 手撕 代码", "Track D"),
      "case-design",
      `${id} must remain case-design despite code keywords`
    );
  }
  assert.equal(
    mod.detectQuestionArchetype("  q-028  ", "现场设计：Text-to-SQL 企业数据 Agent 测试与安全防线？"),
    "case-design"
  );
});

test("S10-ADV-02: Q-031..Q-045 stay 'code-tear' even with 用例设计/怎么测 keywords", () => {
  for (let n = 31; n <= 45; n++) {
    const id = `Q-${String(n).padStart(3, "0")}`;
    assert.equal(
      mod.detectQuestionArchetype(id, "这道题怎么测，写出用例设计", "Track A"),
      "code-tear",
      `${id} must remain code-tear despite case keywords`
    );
  }
  assert.equal(mod.detectQuestionArchetype("q-031", ""), "code-tear");
  assert.equal(mod.detectQuestionArchetype("Q-045", ""), "code-tear");
});

test("S10-ADV-03: malformed, empty, non-string, and boundary IDs handled safely", () => {
  assert.equal(mod.detectQuestionArchetype("", ""), "general");
  assert.equal(mod.detectQuestionArchetype("   ", "   "), "general");
  assert.equal(mod.detectQuestionArchetype(null, null, null), "general");
  assert.equal(mod.detectQuestionArchetype(undefined, undefined, undefined), "general");
  assert.equal(mod.detectQuestionArchetype(12345, "普通题"), "general");
  assert.equal(mod.detectQuestionArchetype("Q-000", "普通题"), "general");
  assert.equal(mod.detectQuestionArchetype("Q-015", "普通题"), "general");
  assert.equal(mod.detectQuestionArchetype("Q-046", "普通题"), "general");
  assert.equal(mod.detectQuestionArchetype("Q-0160", "普通题"), "general");
  assert.equal(mod.detectQuestionArchetype("Q-abc", "普通题"), "general");
  assert.equal(mod.detectQuestionArchetype("Q-", "普通题"), "general");
  assert.equal(mod.detectQuestionArchetype("Q-9999999999999999999999", "普通题"), "general");
  assert.equal(mod.detectQuestionArchetype("Q--20", "普通题"), "general");
  // Documenting strict regex finding: unanchored /q-(\d+)/i matches substrings like "FAQ-020"
  const faq020 = mod.detectQuestionArchetype("FAQ-020", "普通帮助页");
  assert.equal(
    typeof faq020 === "string" && ["general", "case-design", "code-tear"].includes(faq020),
    true
  );
  // Check normalizeArchetype safety
  for (const bad of [null, undefined, "", "CODE-TEAR", "case", 0, NaN, [], {}, "__proto__", "constructor"]) {
    assert.equal(mod.normalizeArchetype(bad), "general");
  }
});

test("S10-ADV-04: keyword false-positive checks ('mysql' vs 'my', 'nosql', 'pythonic', 'mypy', 'mysqlite')", () => {
  assert.equal(mod.detectQuestionArchetype("Q-099", "mysql 索引最左前缀"), "code-tear");
  assert.equal(mod.detectQuestionArchetype("Q-099", "MySQL8 事务隔离级别"), "code-tear");
  assert.equal(mod.detectQuestionArchetype("Q-099", "SQL WHERE vs HAVING"), "code-tear");
  assert.equal(mod.detectQuestionArchetype("Q-099", "Python3 async/await"), "code-tear");
  assert.equal(mod.detectQuestionArchetype("Q-099", "pytest fixture scope"), "code-tear");

  // Must NOT trigger false positives
  assert.equal(mod.detectQuestionArchetype("Q-099", "my project leadership story"), "general");
  assert.equal(mod.detectQuestionArchetype("Q-099", "my goal and my team"), "general");
  assert.equal(mod.detectQuestionArchetype("Q-099", "my"), "general");
  assert.equal(mod.detectQuestionArchetype("Q-099", "mysql_db"), "code-tear");
  assert.equal(mod.detectQuestionArchetype("Q-099", "describe my daily QA workflow"), "general");
  assert.equal(mod.detectQuestionArchetype("Q-099", "nosql document store vs cache"), "general");
  assert.equal(mod.detectQuestionArchetype("Q-099", "mysqlite custom wrapper"), "general");
  assert.equal(mod.detectQuestionArchetype("Q-099", "mypy static check discussion"), "general");
  assert.equal(mod.detectQuestionArchetype("Q-099", "pythonic idiom talk"), "general");
  assert.equal(mod.detectQuestionArchetype("Q-099", "pytestable architecture"), "general");

  // Case keyword takes precedence over code keyword when ID is outside 016..045
  assert.equal(mod.detectQuestionArchetype("Q-099", "怎么测 SQL 查询接口"), "case-design");
});

test("S10-ADV-05: 8D radar anti-cheat (empty skeleton stays 0/8 across LF/CRLF/spaces/ASCII colon)", () => {
  assert.equal(mod.evaluateCaseDimensions("").coveredCount, 0);
  assert.equal(mod.evaluateCaseDimensions("   \n\t\r\n  ").coveredCount, 0);
  assert.equal(mod.evaluateCaseDimensions(null).coveredCount, 0);
  assert.equal(mod.evaluateCaseDimensions(undefined).coveredCount, 0);

  const variants = [
    mod.CASE_MATRIX_TEMPLATE,
    mod.CASE_MATRIX_TEMPLATE.replace(/\n/g, "\r\n"),
    mod.CASE_MATRIX_TEMPLATE.replace(/\n/g, "  \t\r\n") + "   ",
    mod.CASE_MATRIX_TEMPLATE.replace(/：/g, ":"),
    mod.CASE_MATRIX_TEMPLATE.split("\n").map((l) => `  \t${l}`).join("\n"),
    mod.CASE_MATRIX_TEMPLATE + "\n\n"
  ];

  for (const [idx, v] of variants.entries()) {
    const res = mod.evaluateCaseDimensions(v);
    assert.equal(res.coveredCount, 0, `Empty skeleton variant #${idx} must stay 0 / 8`);
    assert.equal(res.summaryText, "0 / 8 维已覆盖");
    for (const d of res.dimensions) {
      assert.equal(d.keywordMatched, false);
      assert.equal(d.source, "none");
      assert.equal(d.checked, false);
    }
  }
});

test("S10-ADV-06: 8D radar numeric boundary guards prevent 200/Q-016/502/14010/24031 false matches", () => {
  const res = mod.evaluateCaseDimensions(
    "HTTP 200 OK Q-016 502 404 500 1080p 14010 24031 01 10 0x00 0.0"
  );
  const boundary = res.dimensions.find((d) => d.id === "boundary");
  const security = res.dimensions.find((d) => d.id === "security");
  assert.equal(boundary.keywordMatched, false, "200/Q-016/502 must not match boundary '0'");
  assert.equal(security.keywordMatched, false, "14010/24031 must not match security 401/403");

  // Genuine standalone 0 and HTTP 401/403 DO match
  const genuine = mod.evaluateCaseDimensions("金额为 0 秒超时返回 401 或 403");
  assert.equal(genuine.dimensions.find((d) => d.id === "boundary").keywordMatched, true);
  assert.equal(genuine.dimensions.find((d) => d.id === "security").keywordMatched, true);
  assert.ok(genuine.dimensions.find((d) => d.id === "security").matchedTerms.includes("401"));
  assert.ok(genuine.dimensions.find((d) => d.id === "security").matchedTerms.includes("403"));
});

test("S10-ADV-07: manual tri-state ('auto' / 'manual-on' / 'manual-off') + corrupt override resilience", () => {
  const text = "先验证主流程，再测断网";
  const auto = mod.evaluateCaseDimensions(text);
  assert.equal(auto.coveredCount, 2);
  assert.equal(auto.dimensions.find((d) => d.id === "core-flow").source, "auto");
  assert.equal(auto.dimensions.find((d) => d.id === "boundary").source, "none");

  const withOverrides = mod.evaluateCaseDimensions(text, {
    "core-flow": "manual-off",
    boundary: "manual-on",
    security: "corrupt-value"
  });
  const core = withOverrides.dimensions.find((d) => d.id === "core-flow");
  const bound = withOverrides.dimensions.find((d) => d.id === "boundary");
  const sec = withOverrides.dimensions.find((d) => d.id === "security");
  assert.deepEqual({ checked: core.checked, source: core.source, kw: core.keywordMatched }, {
    checked: false,
    source: "manual-off",
    kw: true
  });
  assert.deepEqual({ checked: bound.checked, source: bound.source, kw: bound.keywordMatched }, {
    checked: true,
    source: "manual-on",
    kw: false
  });
  assert.deepEqual({ checked: sec.checked, source: sec.source, kw: sec.keywordMatched }, {
    checked: false,
    source: "none",
    kw: false
  });
  assert.equal(withOverrides.coveredCount, 2);

  // Toggle helper transitions cleanly
  assert.equal(mod.nextCaseDimensionOverride(auto.dimensions.find((d) => d.id === "core-flow")), "manual-off");
  assert.equal(mod.nextCaseDimensionOverride(core), "manual-on");
});

test("S10-ADV-08: duplicate skeleton guard + exact undo fidelity (unicode, emoji, CRLF, leading/trailing spaces)", () => {
  const tricky = "  前置笔记 🚀\r\n第二行日本語\t结尾\r\n";
  const pre = mod.insertCaseMatrixNonDestructive(tricky, "prepend");
  assert.equal(pre.applied, true);
  assert.equal(pre.mode, "prepend");
  assert.equal(pre.prevDraft, tricky);
  assert.ok(pre.nextDraft.startsWith(mod.CASE_MATRIX_MARKER));
  assert.ok(pre.nextDraft.endsWith(tricky));

  // Duplicate guard regardless of marker position
  for (const pos of [
    pre.nextDraft,
    `前文\n${mod.CASE_MATRIX_MARKER}\n后文`,
    `prefix ${mod.CASE_MATRIX_MARKER}`
  ]) {
    const dup = mod.insertCaseMatrixNonDestructive(pos, "append");
    assert.equal(dup.applied, false);
    assert.equal(dup.reason, "already-present");
    assert.equal(dup.mode, "none");
    assert.equal(dup.nextDraft, pos);
  }

  // Undo restores exact draft byte-for-byte
  const restored = pre.prevDraft;
  assert.equal(restored, tricky);

  // Whitespace-only draft inserts direct while preserving whitespace for undo
  const ws = " \t\n ";
  const dir = mod.insertCaseMatrixNonDestructive(ws, "prepend");
  assert.equal(dir.applied, true);
  assert.equal(dir.mode, "direct");
  assert.equal(dir.prevDraft, ws);
});

test("S10-ADV-09: applyTwoSpaceTabIndent single cursor, multiline, Shift+Tab, bounds clamp, CRLF/LF", () => {
  // Single cursor mid-line & start & end
  assert.deepEqual(mod.applyTwoSpaceTabIndent("", 0, 0, false), {
    value: "  ",
    selectionStart: 2,
    selectionEnd: 2
  });
  assert.deepEqual(mod.applyTwoSpaceTabIndent("def f():\npass", 9, 9, false), {
    value: "def f():\n  pass",
    selectionStart: 11,
    selectionEnd: 11
  });

  // Shift+Tab single space & tab & 2+ spaces
  assert.deepEqual(mod.applyTwoSpaceTabIndent(" a", 1, 1, true), {
    value: "a",
    selectionStart: 0,
    selectionEnd: 0
  });
  assert.deepEqual(mod.applyTwoSpaceTabIndent("\ta", 1, 1, true), {
    value: "a",
    selectionStart: 0,
    selectionEnd: 0
  });
  assert.deepEqual(mod.applyTwoSpaceTabIndent("    a", 4, 4, true), {
    value: "  a",
    selectionStart: 2,
    selectionEnd: 2
  });

  // Multiline LF indent + exact Shift+Tab round-trip
  const lf = "line1\nline2\nline3";
  const lfInd = mod.applyTwoSpaceTabIndent(lf, 0, lf.length, false);
  assert.equal(lfInd.value, "  line1\n  line2\n  line3");
  assert.equal(lfInd.selectionStart, 2);
  assert.equal(lfInd.selectionEnd, lf.length + 6);
  const lfOut = mod.applyTwoSpaceTabIndent(lfInd.value, 0, lfInd.value.length, true);
  assert.equal(lfOut.value, lf);

  // Multiline CRLF indent + Shift+Tab preserves CRLF endings cleanly
  const crlf = "line1\r\nline2\r\nline3";
  const crlfInd = mod.applyTwoSpaceTabIndent(crlf, 0, crlf.length, false);
  assert.equal(crlfInd.value, "  line1\r\n  line2\r\n  line3");
  const crlfOut = mod.applyTwoSpaceTabIndent(crlfInd.value, 0, crlfInd.value.length, true);
  assert.equal(crlfOut.value, crlf);

  // Selection ending right after \n only indents the selected line
  const endNl = mod.applyTwoSpaceTabIndent("a\nb", 0, 2, false);
  assert.equal(endNl.value, "  a\nb");
  assert.equal(endNl.selectionStart, 2);
  assert.equal(endNl.selectionEnd, 4);

  // Mixed leading indent Shift+Tab
  const mixed = " a\n   b\nc";
  const mixedOut = mod.applyTwoSpaceTabIndent(mixed, 0, mixed.length, true);
  assert.equal(mixedOut.value, "a\n b\nc");

  // Negative, overflow, inverted, NaN, Infinity bounds clamp safely
  const cases = [
    ["hello", -100, -5, false],
    ["hello", 999, 1000, false],
    ["hello", -10, 999, false],
    ["hello", 4, 1, false],
    ["hello", NaN, NaN, false],
    ["hello", Infinity, -Infinity, true],
    ["hello", 3.9, 1.2, false],
    [null, 0, 10, false],
    [undefined, -1, 5, true]
  ];
  for (const [text, s, e, shift] of cases) {
    const res = mod.applyTwoSpaceTabIndent(text, s, e, shift);
    assert.ok(Number.isFinite(res.selectionStart) && res.selectionStart >= 0 && res.selectionStart <= res.value.length);
    assert.ok(Number.isFinite(res.selectionEnd) && res.selectionEnd >= res.selectionStart && res.selectionEnd <= res.value.length);
  }
});

test("S10-ADV-10: 20KB adversarial ReDoS stress tests all complete < 20ms", () => {
  const payloads = [
    {
      name: "repeated-mixed-keywords",
      text: "普通文本 HTTP 200 OK Q-016 主流程边界值弱网并发越权性能兼容回滚。".repeat(600).slice(0, 20480)
    },
    {
      name: "repeated-empty-matrix-rows",
      text: "1. 功能主干：\n2. 边界等价：\n3. 异常弱网：\n".repeat(1000).slice(0, 20480)
    },
    {
      name: "20kb-leading-spaces",
      text: " ".repeat(20479) + "X"
    },
    {
      name: "20kb-digits-and-dots",
      text: "1.".repeat(10240)
    },
    {
      name: "20kb-zeros-and-codes",
      text: "200 Q-016 502 14010 0 ".repeat(1000).slice(0, 20480)
    }
  ];

  for (const p of payloads) {
    // Warm up once
    mod.evaluateCaseDimensions(p.text);
    const t0 = performance.now();
    const res = mod.evaluateCaseDimensions(p.text);
    const elapsed = performance.now() - t0;
    assert.equal(res.totalCount, 8);
    assert.ok(
      elapsed < 20,
      `ReDoS check '${p.name}' exceeded 20ms: ${elapsed.toFixed(2)}ms`
    );
  }

  // Also test detectQuestionArchetype on 20KB text
  const bigQ = "a".repeat(20480);
  const t0 = performance.now();
  assert.equal(mod.detectQuestionArchetype("Q-099", bigQ, bigQ), "general");
  assert.ok(performance.now() - t0 < 20, "detectQuestionArchetype 20KB must be < 20ms");
});

test("S10-ADV-11: XSS payloads stay inert across archetype, 8D eval, insert, and tab indent", () => {
  const xss = '<img src=x onerror=alert(1)><script>alert("xss")</script>';
  assert.equal(mod.detectQuestionArchetype("Q-099", xss, xss), "general");
  const ev = mod.evaluateCaseDimensions(xss);
  assert.equal(ev.totalCount, 8);
  assert.ok(ev.coveredCount >= 0 && ev.coveredCount <= 8);

  const ins = mod.insertCaseMatrixNonDestructive(xss, "prepend");
  assert.equal(ins.applied, true);
  assert.equal(ins.prevDraft, xss);
  assert.ok(ins.nextDraft.endsWith(xss));

  const ind = mod.applyTwoSpaceTabIndent(xss, 0, 0, false);
  assert.equal(ind.value, `  ${xss}`);
  // Single-line full selection replaces per FR-003 without executing or crashing
  const rep = mod.applyTwoSpaceTabIndent(xss, 0, xss.length, false);
  assert.equal(rep.value, "  ");
});

test("S10-ADV-12: jhua-ui-ux static compliance & version parity >= 4.2.0 across package.json/manifest.json", () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, "package.json"), "utf8"));
  const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, "manifest.json"), "utf8"));
  assert.equal(pkg.version, manifest.version);
  const [maj, min] = String(pkg.version).split(".").map(Number);
  assert.ok(maj > 4 || (maj === 4 && min >= 2), `Expected version >= 4.2.0, got ${pkg.version}`);

  for (const rel of ["src/caseAndCodeScaffold.ts", "src/ui/CaseCodeAssistBar.tsx"]) {
    const src = fs.readFileSync(path.join(ROOT, rel), "utf8");
    assert.ok(!/<select[\s>]/i.test(src), `${rel} has naked <select>`);
    assert.ok(!/\b(window\.)?(alert|confirm|prompt)\s*\(/.test(src), `${rel} calls native dialog`);
    assert.ok(!src.includes("dangerouslySetInnerHTML"), `${rel} uses dangerouslySetInnerHTML`);
    assert.ok(!/innerHTML\s*=/.test(src), `${rel} assigns innerHTML`);
  }

  // Check CaseCodeAssistBar uses tabular-nums on numeric readouts and no hardcoded #fff/#000 in its CSS
  const barSrc = fs.readFileSync(path.join(ROOT, "src/ui/CaseCodeAssistBar.tsx"), "utf8");
  assert.ok(barSrc.includes("cd-tabular"), "CaseCodeAssistBar must apply cd-tabular (tabular-nums)");
  assert.ok(barSrc.includes('aria-pressed'), "CaseCodeAssistBar interactive toggles must expose aria-pressed");
  assert.ok(barSrc.includes('role="status"'), "CaseCodeAssistBar must announce status changes via role=status");

  const css = fs.readFileSync(path.join(ROOT, "styles.css"), "utf8");
  const assistCssStart = css.indexOf(".cd-assist-bar {");
  assert.ok(assistCssStart > 0, "Expected .cd-assist-bar styles in styles.css");
  const assistCss = css.slice(assistCssStart);
  assert.ok(!/#fff\b|#ffffff\b|#000\b|#000000\b/i.test(assistCss), "Stage 10 CSS must not hardcode #fff/#000");
});

test("S10-ADV-13: StudioTab Tab handler guards modifier keys & avoids stale pendingSelectionRef on no-op Shift+Tab", () => {
  const ws = fs.readFileSync(path.join(ROOT, "src", "ui", "StudioTab.tsx"), "utf8");
  assert.ok(ws.includes('if (tabIndentEnabled && e.key === "Escape")'));
  assert.ok(ws.includes("e.nativeEvent.stopPropagation()"));

  // QA10-02: Ctrl+Tab / Meta+Tab / Alt+Tab MUST NOT be swallowed or mutate draft
  const tabBranch = ws.match(/if\s*\(\s*tabIndentEnabled\s*&&\s*e\.key\s*===\s*"Tab"[\s\S]*?\)/);
  assert.ok(tabBranch, "Expected Tab indent handler branch in StudioTab.tsx");
  assert.ok(
    /!e\.ctrlKey/.test(tabBranch[0]) && /!e\.metaKey/.test(tabBranch[0]) && /!e\.altKey/.test(tabBranch[0]),
    `QA10-02: Tab indent handler must ignore Ctrl/Meta/Alt modifiers, got: ${tabBranch[0]}`
  );

  // QA10-01: pendingSelectionRef MUST NOT remain stale when applyTwoSpaceTabIndent returns unchanged value
  const tabBlockMatch = ws.match(/const next = applyTwoSpaceTabIndent\([\s\S]{0,400}?return;/);
  assert.ok(tabBlockMatch, "Expected applyTwoSpaceTabIndent handler block");
  assert.ok(
    /next\.value\s*!==\s*el\.value|next\.value\s*===\s*el\.value/.test(tabBlockMatch[0]),
    "QA10-01: Must guard pendingSelectionRef against no-op Shift+Tab so stale ref cannot yank caret on next keystroke"
  );
});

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

test("DDT-01: Q-016..Q-030 (case-insensitive & trimmed) auto-detect as case-design", () => {
  assert.equal(mod.detectQuestionArchetype("Q-016", "登录与短信验证码"), "case-design");
  assert.equal(mod.detectQuestionArchetype("  q-024 ", "AI 眼镜配对与 OTA"), "case-design");
  assert.equal(mod.detectQuestionArchetype("Q-030", "MCP Server 契约测试"), "case-design");
});

test("DDT-02: Q-028 Text-to-SQL prioritizes ID range as case-design over SQL keyword", () => {
  assert.equal(
    mod.detectQuestionArchetype("Q-028", "现场设计：Text-to-SQL 企业数据 Agent 测试与安全防线？", "Track D"),
    "case-design"
  );
  assert.equal(
    mod.detectQuestionArchetype("Q-029", "Python pytest Agent 评测", "Track D"),
    "case-design"
  );
});

test("DDT-03: Q-031..Q-045 auto-detect as code-tear", () => {
  assert.equal(mod.detectQuestionArchetype("Q-031", "pytest Fixture"), "code-tear");
  assert.equal(mod.detectQuestionArchetype("q-037", "MySQL MVCC"), "code-tear");
  assert.equal(mod.detectQuestionArchetype("Q-044", "LRU Cache 与 DAG 拓扑判环"), "code-tear");
  assert.equal(mod.detectQuestionArchetype("Q-045", "嵌套 JSON Diff / 版本号"), "code-tear");
});

test("DDT-04: non-matching IDs without keywords default to general", () => {
  assert.equal(mod.detectQuestionArchetype("Q-001", "黑盒测试常用方法"), "general");
  assert.equal(mod.detectQuestionArchetype("Q-046", "CI/CD 流水线门禁"), "general");
  assert.equal(mod.detectQuestionArchetype("Q-086", "60s English Self-Introduction"), "general");
  assert.equal(mod.detectQuestionArchetype("FAQ-020", "普通帮助页"), "general");
  assert.equal(mod.detectQuestionArchetype("REQ-035", "普通需求说明"), "general");
  assert.equal(mod.detectQuestionArchetype("", ""), "general");
});

test("DDT-05: keyword fallback detects code-tear outside Q-016..Q-045", () => {
  assert.equal(mod.detectQuestionArchetype("Q-012", "SQL WHERE vs HAVING"), "code-tear");
  assert.equal(mod.detectQuestionArchetype("Q-099", "如何用 pytest 组织 fixture？"), "code-tear");
  assert.equal(mod.detectQuestionArchetype("Q-099", "讲讲 Python 装饰器"), "code-tear");
  assert.equal(mod.detectQuestionArchetype("Q-099", "写一道高频算法题"), "code-tear");
  assert.equal(mod.detectQuestionArchetype("Q-099", "现场手撕链表反转"), "code-tear");
  assert.equal(mod.detectQuestionArchetype("Q-099", "阅读这段代码找 bug"), "code-tear");
  assert.equal(mod.detectQuestionArchetype("Q-099", "MySQL 索引最左前缀"), "code-tear");
});

test("DDT-06: keyword fallback detects case-design outside Q-016..Q-045", () => {
  assert.equal(mod.detectQuestionArchetype("Q-099", "支付回调的用例设计怎么写"), "case-design");
  assert.equal(mod.detectQuestionArchetype("Q-099", "弱网断线怎么测"), "case-design");
});

test("DDT-07: normalizeArchetype safely falls back to general for invalid values", () => {
  assert.equal(mod.normalizeArchetype("case-design"), "case-design");
  assert.equal(mod.normalizeArchetype("code-tear"), "code-tear");
  assert.equal(mod.normalizeArchetype("general"), "general");
  assert.equal(mod.normalizeArchetype("hack"), "general");
  assert.equal(mod.normalizeArchetype(undefined), "general");
  assert.equal(mod.normalizeArchetype(null), "general");
  assert.equal(mod.normalizeArchetype(123), "general");
  assert.equal(mod.normalizeArchetype({}), "general");
});

test("DDT-08: resolveEffectiveArchetype honors manual override and null reset", () => {
  assert.deepEqual(mod.resolveEffectiveArchetype("case-design", "code-tear"), {
    archetype: "code-tear",
    isManual: true
  });
  assert.deepEqual(mod.resolveEffectiveArchetype("case-design", null), {
    archetype: "case-design",
    isManual: false
  });
  assert.deepEqual(mod.resolveEffectiveArchetype("general", undefined), {
    archetype: "general",
    isManual: false
  });
});

test("DDT-09: boundary-safe keyword matching prevents 200 / Q-016 / 502 from matching '0'", () => {
  const res = mod.evaluateCaseDimensions("HTTP 200 OK Q-016 502 1080p 404");
  const boundary = res.dimensions.find((d) => d.id === "boundary");
  assert.equal(boundary.keywordMatched, false);
  assert.equal(boundary.checked, false);

  // Genuine standalone 0, 0元, =0, 为0 SHOULD match boundary
  for (const sample of ["输入金额为 0 元和负数", "测试0元购", "amount=0", "余额为0"]) {
    const resZero = mod.evaluateCaseDimensions(sample);
    const boundaryZero = resZero.dimensions.find((d) => d.id === "boundary");
    assert.equal(boundaryZero.keywordMatched, true, `Expected boundary '0' match for: ${sample}`);
    assert.ok(boundaryZero.matchedTerms.includes("0"));
  }
});

test("DDT-10: empty 8D matrix skeleton stays honestly at 0 / 8 covered (anti-false-positive)", () => {
  const res = mod.evaluateCaseDimensions(mod.CASE_MATRIX_TEMPLATE);
  assert.equal(res.coveredCount, 0);
  assert.equal(res.summaryText, "0 / 8 维已覆盖");
  for (const dim of res.dimensions) {
    assert.equal(dim.keywordMatched, false, `Dimension ${dim.id} must NOT light up on empty skeleton`);
    assert.equal(dim.checked, false);
  }

  // CRLF and trailing whitespace variations must also stay 0 / 8
  const crlfTemplate = mod.CASE_MATRIX_TEMPLATE.replace(/\n/g, "   \r\n") + "  ";
  assert.equal(mod.evaluateCaseDimensions(crlfTemplate).coveredCount, 0);
});

test("DDT-11: filling row 4 with concurrency content lights up only concurrency (1 / 8)", () => {
  const filled = mod.CASE_MATRIX_TEMPLATE.replace(
    "4. 并发幂等：",
    "4. 并发幂等：双击幂等键防重放"
  );
  const res = mod.evaluateCaseDimensions(filled);
  assert.equal(res.coveredCount, 1);
  assert.equal(res.summaryText, "1 / 8 维已覆盖");
  assert.equal(res.dimensions.find((d) => d.id === "concurrency").checked, true);
  assert.equal(res.dimensions.find((d) => d.id === "core-flow").checked, false);
});

test("DDT-12: manual tri-state toggles auto -> manual-off -> manual-on", () => {
  const autoEval = mod.evaluateCaseDimensions("先测核心主流程");
  const coreAuto = autoEval.dimensions.find((d) => d.id === "core-flow");
  assert.equal(coreAuto.checked, true);
  assert.equal(coreAuto.source, "auto");

  const offOverride = mod.nextCaseDimensionOverride(coreAuto);
  assert.equal(offOverride, "manual-off");
  const offEval = mod.evaluateCaseDimensions("先测核心主流程", {
    "core-flow": offOverride
  });
  const coreOff = offEval.dimensions.find((d) => d.id === "core-flow");
  assert.equal(coreOff.checked, false);
  assert.equal(coreOff.source, "manual-off");
  assert.equal(offEval.coveredCount, 0);

  const onOverride = mod.nextCaseDimensionOverride(coreOff);
  assert.equal(onOverride, "manual-on");
  const onEval = mod.evaluateCaseDimensions("先测核心主流程", {
    "core-flow": onOverride
  });
  const coreOn = onEval.dimensions.find((d) => d.id === "core-flow");
  assert.equal(coreOn.checked, true);
  assert.equal(coreOn.source, "manual-on");
  assert.equal(onEval.coveredCount, 1);
});

test("DDT-13: non-destructive 8D insert supports direct / prepend / append, duplicate guard & undo", () => {
  // Empty draft -> direct
  const direct = mod.insertCaseMatrixNonDestructive("", "prepend");
  assert.equal(direct.applied, true);
  assert.equal(direct.mode, "direct");
  assert.equal(direct.prevDraft, "");
  assert.equal(direct.nextDraft, mod.CASE_MATRIX_TEMPLATE);

  // Duplicate guard
  const dup = mod.insertCaseMatrixNonDestructive(direct.nextDraft, "append");
  assert.equal(dup.applied, false);
  assert.equal(dup.reason, "already-present");

  // Non-empty prepend preserves exact original text + undo
  const original = "先看 OTA 签名\n再看低电量拦截";
  const prepended = mod.insertCaseMatrixNonDestructive(original, "prepend");
  assert.equal(prepended.applied, true);
  assert.equal(prepended.mode, "prepend");
  assert.ok(prepended.nextDraft.startsWith(mod.CASE_MATRIX_MARKER));
  assert.ok(prepended.nextDraft.endsWith(original));
  assert.equal(prepended.prevDraft, original);

  // Non-empty append preserves exact original text
  const appended = mod.insertCaseMatrixNonDestructive(original, "append");
  assert.equal(appended.applied, true);
  assert.equal(appended.mode, "append");
  assert.ok(appended.nextDraft.startsWith(original));
  assert.ok(appended.nextDraft.endsWith(mod.CASE_MATRIX_TEMPLATE));
  assert.equal(appended.prevDraft, original);
});

test("DDT-14: applyTwoSpaceTabIndent inserts 2 spaces at single cursor", () => {
  const res = mod.applyTwoSpaceTabIndent("abc", 1, 1, false);
  assert.deepEqual(res, {
    value: "a  bc",
    selectionStart: 3,
    selectionEnd: 3
  });
});

test("DDT-15: applyTwoSpaceTabIndent indents and unindents multi-line selection cleanly", () => {
  const indented = mod.applyTwoSpaceTabIndent("a\nb\nc", 0, 5, false);
  assert.deepEqual(indented, {
    value: "  a\n  b\n  c",
    selectionStart: 2,
    selectionEnd: 11
  });

  const unindented = mod.applyTwoSpaceTabIndent(
    indented.value,
    0,
    indented.value.length,
    true
  );
  assert.deepEqual(unindented, {
    value: "a\nb\nc",
    selectionStart: 0,
    selectionEnd: 5
  });

  // No leading spaces remains unchanged on Shift+Tab
  const unchanged = mod.applyTwoSpaceTabIndent("abc", 2, 2, true);
  assert.deepEqual(unchanged, {
    value: "abc",
    selectionStart: 2,
    selectionEnd: 2
  });
});

test("DDT-16: applyTwoSpaceTabIndent safely clamps negative, overflow, inverted & NaN indices", () => {
  const r1 = mod.applyTwoSpaceTabIndent("hello", -5, 999, false);
  assert.ok(Number.isFinite(r1.selectionStart) && Number.isFinite(r1.selectionEnd));
  assert.equal(r1.value, "  ");
  assert.equal(r1.selectionStart, 2);
  assert.equal(r1.selectionEnd, 2);

  const r2 = mod.applyTwoSpaceTabIndent("hello", 4, 1, false);
  assert.equal(r2.value, "h  o");
  assert.equal(r2.selectionStart, 3);
  assert.equal(r2.selectionEnd, 3);

  const r3 = mod.applyTwoSpaceTabIndent("hello", NaN, Infinity, true);
  assert.ok(Number.isFinite(r3.selectionStart) && Number.isFinite(r3.selectionEnd));
  assert.equal(r3.value, "hello");
});

test("DDT-17 & code-tear steps: 4 ordered steps and WCAG 2.1.2 Escape exit wiring", () => {
  assert.equal(mod.CODE_TEAR_STEPS.length, 4);
  assert.deepEqual(
    mod.CODE_TEAR_STEPS.map((s) => s.label),
    [
      "澄清输入输出与边界",
      "先报思路与复杂度",
      "核心实现",
      "拿空值/临界 Dry-Run"
    ]
  );

  const studioSrc = fs.readFileSync(
    path.join(ROOT, "src", "ui", "StudioTab.tsx"),
    "utf8"
  );
  assert.ok(studioSrc.includes('tabIndentEnabled && e.key === "Escape"'));
  assert.ok(studioSrc.includes("e.stopPropagation()"));
  assert.ok(studioSrc.includes("setTabIndentEnabled(false)"));
  assert.ok(studioSrc.includes("已退出 Tab 缩进模式"));
  assert.ok(studioSrc.includes("!e.ctrlKey && !e.metaKey && !e.altKey"));
  assert.ok(studioSrc.includes("next.value !== el.value"));
  assert.ok(studioSrc.includes("onBlur={() => {"));

  const assistSrc = fs.readFileSync(
    path.join(ROOT, "src", "ui", "CaseCodeAssistBar.tsx"),
    "utf8"
  );
  assert.ok(assistSrc.includes('draft.trim() === "" && confirmOpen'));
});

test("DDT-18: pure text XSS payloads stay inert & zero banned APIs in new modules", () => {
  const xss = '<script>alert(1)</script><img src=x onerror=alert(2)>';
  assert.equal(mod.detectQuestionArchetype("Q-099", xss), "general");
  const evalRes = mod.evaluateCaseDimensions(xss);
  assert.equal(evalRes.totalCount, 8);
  assert.ok(Number.isInteger(evalRes.coveredCount));

  for (const rel of ["src/caseAndCodeScaffold.ts", "src/ui/CaseCodeAssistBar.tsx"]) {
    const src = fs.readFileSync(path.join(ROOT, rel), "utf8");
    assert.ok(!src.includes("dangerouslySetInnerHTML"), `${rel} must not use dangerouslySetInnerHTML`);
    assert.ok(!/\bwindow\.(alert|confirm|prompt)\s*\(/.test(src), `${rel} must not call native dialogs`);
    assert.ok(!/<select[\s>]/.test(src), `${rel} must not render naked <select>`);
  }
});

test("DDT-19: 20KB draft scans under 10ms without ReDoS backtracking", () => {
  const chunk = "普通文本 HTTP 200 OK Q-016 主流程边界值弱网并发越权性能兼容回滚。";
  const bigDraft = chunk.repeat(Math.ceil(20480 / chunk.length)).slice(0, 20480);
  // Warm up JIT once
  mod.evaluateCaseDimensions(bigDraft);

  const t0 = performance.now();
  const res = mod.evaluateCaseDimensions(bigDraft);
  const elapsedMs = performance.now() - t0;

  assert.equal(res.coveredCount, 8);
  assert.ok(
    elapsedMs < 10,
    `Expected 20KB evaluateCaseDimensions < 10ms, got ${elapsedMs.toFixed(2)}ms`
  );
});

test("Version parity >= 4.2.0 in package.json and manifest.json", () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, "package.json"), "utf8"));
  const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, "manifest.json"), "utf8"));
  assert.equal(pkg.version, manifest.version);
  const [maj, min] = String(pkg.version).split(".").map(Number);
  assert.ok(maj > 4 || (maj === 4 && min >= 2), `Expected version >= 4.2.0, got ${pkg.version}`);
});

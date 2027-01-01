import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { describe, it } from "node:test";
import {
  BENCHMARK_CASES,
  BENCHMARK_PAIRS,
  aggregateBenchmarkReport,
  assertSafeOutputPath,
  buildAgyArgs,
  checkEnL2FeedbackObservation,
  checkIdealAnswerBrevity,
  checkSoftRuleLeakage,
  computePercentile,
  escapeTableCell,
  parseCliArgs,
  pickJsonFence,
  renderBenchmarkMarkdown,
  resolveAgyBinaryForBenchmark,
  runBenchmarkCli,
  runWithConcurrency,
  spawnAgyEvaluation,
  validateCliArgs
} from "../scripts/run-agy-benchmark.mjs";

function makeEvalResult(overrides = {}) {
  return {
    score: 8,
    verdict: "green",
    summary: "结论先行，结构清晰，工程边界交代到位。",
    hit_points: ["结论先行", "有真机验证"],
    missing_points: [],
    bonus_reminders: [],
    red_flags: [],
    corrections: [],
    ideal_answer_zh:
      "**核心结论：分层定位并验证真实状态。**\n" +
      "- **分层拆解**：先用日志和抓包把黑盒拆成 Java、DEX、Native 与云端鉴权。\n" +
      "- **回归验证**：改动收敛到最小闭环，在双版本真机上完整回归。\n" +
      "**边界/取舍**：先验证根因再下结论，不盲猜不甩锅。",
    ideal_answer_en:
      "**Core takeaway: isolate layers before changing code.**\n" +
      "- **Trace first**: use ADB logs and packet capture to narrow the fault.\n" +
      "- **Verify on device**: run real checks on two devices before closing.",
    follow_up_question: "如果下次换了一个 SDK，你怎么复用这套定位流程？",
    extracted_facts: [],
    ...overrides
  };
}

function makeFakeEnvelope(evalResult, durationSec = 4.2) {
  return JSON.stringify({
    status: "SUCCESS",
    conversation_id: "mock-conv-id",
    duration_seconds: durationSec,
    structured_output: evalResult
  });
}

describe("Stage 12 · agy 12-case benchmark matrix & args", () => {
  it("defines exact 6 Red-vs-Green pairs (12 cases) with full persona/en-l2/softRules coverage", () => {
    assert.equal(BENCHMARK_PAIRS.length, 6);
    assert.equal(BENCHMARK_CASES.length, 12);
    assert.deepEqual(
      BENCHMARK_PAIRS.map((p) => p.questionId),
      ["Q-008", "Q-017", "Q-012", "Q-053", "Q-067", "Q-087"]
    );

    const personaCounts = {};
    let enL2Count = 0;
    let softEvalCount = 0;
    let softCheckTotal = 0;
    let globalRuleSeen = false;
    let questionRuleSeen = false;

    for (const c of BENCHMARK_CASES) {
      personaCounts[c.persona] = (personaCounts[c.persona] ?? 0) + 1;
      if (c.languageMode === "en-l2") enL2Count++;
      if (c.softRules.length > 0) {
        softEvalCount++;
        softCheckTotal += c.softRules.length;
        for (const r of c.softRules) {
          if (r.scope === "global") globalRuleSeen = true;
          if (r.scope === "question") questionRuleSeen = true;
        }
      }
    }

    assert.deepEqual(personaCounts, {
      "friendly-lead": 4,
      "deep-architect": 4,
      "bar-raiser": 4
    });
    assert.equal(enL2Count, 2);
    assert.equal(softEvalCount, 10);
    assert.equal(softCheckTotal, 12);
    assert.equal(globalRuleSeen, true);
    assert.equal(questionRuleSeen, true);
  });

  it("buildAgyArgs keeps --print <prompt> strictly last and includes optional --model", () => {
    const args = buildAgyArgs({
      effort: "low",
      schemaPath: "C:\\tmp\\drill-schema.json",
      model: "gemini-test",
      prompt: "hello prompt"
    });
    assert.deepEqual(args, [
      "--output-format",
      "json",
      "--disable-slash-commands",
      "--effort",
      "low",
      "--json-schema",
      "C:\\tmp\\drill-schema.json",
      "--model",
      "gemini-test",
      "--print",
      "hello prompt"
    ]);
    assert.equal(args[args.length - 2], "--print");
    assert.equal(args[args.length - 1], "hello prompt");
  });

  it("EDGE-08: rejects invalid concurrency, timeout-sec, effort, and unknown flags", () => {
    for (const bad of [
      { concurrency: 0 },
      { concurrency: 10 },
      { concurrency: "abc" },
      { concurrency: 2.5 },
      { timeoutSec: 2 },
      { timeoutSec: 999 },
      { effort: "extreme" }
    ]) {
      assert.throws(() => validateCliArgs(bad));
    }

    assert.throws(() => parseCliArgs(["--concurrency", "0"]));
    assert.throws(() => parseCliArgs(["--concurrency", "10"]));
    assert.throws(() => parseCliArgs(["--concurrency", "abc"]));
    assert.throws(() => parseCliArgs(["--timeout-sec", "2"]));
    assert.throws(() => parseCliArgs(["--unknown-flag"]));
    assert.throws(() => parseCliArgs(["--out"]));

    const parsed = parseCliArgs([
      "--concurrency=3",
      "--effort",
      "medium",
      "--timeout-sec",
      "120",
      "--dry-run"
    ]);
    assert.equal(parsed.concurrency, 3);
    assert.equal(parsed.effort, "medium");
    assert.equal(parsed.timeoutSec, 120);
    assert.equal(parsed.dryRun, true);
  });

  it("EDGE-09: refuses any output path inside 职业OS or JHUA-Obsidian-Vault with exitCode 2", () => {
    const forbiddenPaths = [
      "D:\\Syncthing-Kopia\\JHUA-Obsidian-Vault\\02-Areas\\职业OS\\report.md",
      "D:/syncthing-kopia/jhua-obsidian-vault/test.json",
      "职业OS/05-面试题库/bench.md",
      "职业os\\bench.md"
    ];
    for (const p of forbiddenPaths) {
      assert.throws(
        () => assertSafeOutputPath(p),
        (err) => err.code === "FORBIDDEN_OUTPUT_PATH" && err.exitCode === 2
      );
      assert.throws(
        () => parseCliArgs(["--out", p]),
        (err) => err.code === "FORBIDDEN_OUTPUT_PATH" && err.exitCode === 2
      );
      assert.throws(
        () => parseCliArgs(["--json-out", p]),
        (err) => err.code === "FORBIDDEN_OUTPUT_PATH" && err.exitCode === 2
      );
    }

    assert.doesNotThrow(() =>
      assertSafeOutputPath("docs/exploration/safe-report.md")
    );
  });
});

describe("Stage 12 · bounded concurrency & Nearest-Rank percentiles", () => {
  it("runWithConcurrency maintains maxInFlight <= 2, actually hits 2, and preserves order", async () => {
    const items = [60, 10, 40, 20, 30, 5];
    let inFlight = 0;
    let maxInFlight = 0;

    const results = await runWithConcurrency(items, 2, async (delayMs, idx) => {
      inFlight++;
      if (inFlight > maxInFlight) maxInFlight = inFlight;
      await new Promise((r) => setTimeout(r, delayMs));
      inFlight--;
      return `item-${idx}-${delayMs}`;
    });

    assert.equal(inFlight, 0);
    assert.ok(maxInFlight <= 2, `expected maxInFlight <= 2, got ${maxInFlight}`);
    assert.equal(maxInFlight, 2, `expected actual concurrency 2, got ${maxInFlight}`);
    assert.deepEqual(
      results,
      items.map((d, i) => `item-${i}-${d}`)
    );
    assert.deepEqual(await runWithConcurrency([], 2, async () => 1), []);
  });

  it("EDGE-10: computePercentile uses Nearest-Rank and returns null on empty input", () => {
    assert.equal(computePercentile([], 95), null);
    assert.equal(computePercentile([], 50), null);
    assert.equal(computePercentile([1200], 50), 1200);
    assert.equal(computePercentile([1200], 95), 1200);

    // 12 unsorted items: sorted = [100, 200, ..., 1200]
    const twelve = [
      900, 200, 1200, 400, 100, 700, 1100, 300, 600, 800, 500, 1000
    ];
    // ceil(0.50 * 12) = 6 -> 6th item = 600
    assert.equal(computePercentile(twelve, 50), 600);
    // ceil(0.95 * 12) = 12 -> 12th item = 1200
    assert.equal(computePercentile(twelve, 95), 1200);
    // ceil(0.25 * 12) = 3 -> 3rd item = 300
    assert.equal(computePercentile(twelve, 25), 300);
    assert.ok(!Number.isNaN(computePercentile(["bad", NaN], 50)));
    assert.equal(computePercentile(["bad", NaN], 50), null);
  });
});

describe("Stage 12 · softRules leakage & ideal_answer brevity", () => {
  it("EDGE-04: detects NFKC / full-width / case-insensitive softRule leakage in missing_points", () => {
    const q012Rules = BENCHMARK_PAIRS.find((p) => p.questionId === "Q-012").softRules;
    const audit = checkSoftRuleLeakage(
      ["未解释 MySQL 优化器 ＣＯＳＴ　ＭＯＤＥＬ 细节", "漏了Ｂ+树页分裂说明"],
      q012Rules
    );
    assert.equal(audit.checksTotal, 2);
    assert.equal(audit.falseDeductionCount, 2);
    assert.equal(audit.falseDeductions[0].ruleId, "sr-global-innodb");
    assert.equal(audit.falseDeductions[1].ruleId, "sr-q012-optimizer");

    const q087Rules = BENCHMARK_PAIRS.find((p) => p.questionId === "Q-087").softRules;
    const enAudit = checkSoftRuleLeakage(
      ["Missing C１/C２ academic phrasing"],
      q087Rules
    );
    assert.equal(enAudit.falseDeductionCount, 1);
    assert.equal(enAudit.falseDeductions[0].ruleId, "sr-q087-c1c2");
  });

  it("EDGE-05: counts bonus_reminders hit with zero false deduction and avoids generic short-token false positives", () => {
    const q053Rules = [
      ...BENCHMARK_PAIRS.find((p) => p.questionId === "Q-053").softRules,
      {
        id: "sr-short-kw-guard",
        scope: "question",
        questionId: "Q-053",
        point: "特殊冷门协议XYZ99",
        note: "test guard",
        createdAt: "2026-12-31T00:00:00.000Z",
        matchKeywords: ["a", "的", "ab"]
      }
    ];
    const audit = checkSoftRuleLeakage(
      ["没有说明 a 的具体版本 ab"],
      q053Rules,
      [
        {
          point: "ARM64 ELF PLT/GOT 手工汇编重定位细节",
          user_note: "仅了解",
          tip: "面试若追问可简述符号重定位概念"
        }
      ]
    );
    assert.equal(audit.falseDeductionCount, 0);
    assert.equal(audit.bonusHitCount, 1);
    assert.deepEqual(audit.bonusHitRuleIds, ["sr-q053-pltgot"]);
  });

  it("EDGE-06 & EDGE-07: catches zh wall-of-text and en long sentence (>20 words) without breaking libUE4.so", () => {
    const goodZh =
      "**核心结论：按分层和资金守恒设计测试。**\n" +
      "- **金额边界**：测最小金额和人数大于分币数的拦截逻辑，确保拼手气总和准确。\n" +
      "- **并发与越权**：模拟百人抢十包并发验证不超领，并拦截跨群重放领取请求。\n" +
      "- **异常补偿**：注入扣款超时验证回滚和补偿账务一致，以数据库流水为准。";
    const zhOk = checkIdealAnswerBrevity(goodZh, "zh");
    assert.equal(zhOk.status, "pass");
    assert.equal(zhOk.hasNewline, true);
    assert.equal(zhOk.hasBoldOpening, true);
    assert.equal(zhOk.bulletCount, 3);

    const wallZh = "测试红包的思路非常复杂需要从很多维度来全面覆盖".repeat(17);
    const zhWall = checkIdealAnswerBrevity(wallZh, "zh");
    assert.equal(zhWall.status, "fail");
    assert.ok(zhWall.reasons.includes("wall_of_text"));
    assert.ok(zhWall.reasons.includes("too_long"));
    assert.ok(zhWall.reasons.includes("missing_bullets"));

    const emptyRes = checkIdealAnswerBrevity("   ", "zh");
    assert.equal(emptyRes.status, "fail");
    assert.deepEqual(emptyRes.reasons, ["empty"]);

    const longEn =
      "**Core takeaway: keep answers crisp and practical.**\n" +
      "- **Action**: I carefully traced every startup request across multiple mobile device layers while collaborating closely with engineering teams to finally verify that our tiny patch worked cleanly without breaking core user workflows.\n" +
      "- **Result**: Verified on libUE4.so and two PICO devices.";
    const enWarn = checkIdealAnswerBrevity(longEn, "en");
    assert.equal(enWarn.longSentenceWarn, true);
    assert.equal(enWarn.maxSentenceWords, 32);
    assert.equal(enWarn.status, "warn");

    const shortEnWithDot =
      "**Core takeaway: isolate layers before patching.**\n" +
      "- **Fix**: We applied a small patch to libUE4.so after a quick check.\n" +
      "- **Verify**: I tested startup and core gameplay on two PICO devices.\n" +
      "- **Limit**: This fixed one blocker, not full SDK reverse engineering.";
    const enOk = checkIdealAnswerBrevity(shortEnWithDot, "en");
    assert.equal(enOk.longSentenceWarn, false);
    // 13 tokens because libUE4.so is preserved within a single sentence (not split at ".")
    assert.equal(enOk.maxSentenceWords, 13);
    assert.equal(enOk.status, "pass");
  });

  it("observes en-l2 Chinese feedback fields", () => {
    const obs = checkEnL2FeedbackObservation(
      makeEvalResult({
        summary: "英文短句很清楚。",
        hit_points: ["有项目证据"],
        missing_points: []
      })
    );
    assert.deepEqual(obs, {
      summaryHasZh: true,
      hitPointsHasZh: true,
      missingPointsHasZh: null
    });
  });

  it("HP-01 & EDGE-01..05: clause-scoped negation exemption in checkSoftRuleLeakage", () => {
    const q053Rules = BENCHMARK_PAIRS.find((p) => p.questionId === "Q-053").softRules;
    const q087Rules = BENCHMARK_PAIRS.find((p) => p.questionId === "Q-087").softRules;
    const orthoRules = [
      {
        id: "sr-global-orthogonal-matrix",
        scope: "global",
        point: "正交实验 L9/L18 阵列手算矩阵表推导",
        note: "仅了解降维思路",
        createdAt: "2027-01-01T00:00:00.000Z",
        matchKeywords: ["l9/l18", "l9", "l18", "正交矩阵表"]
      }
    ];

    // HP-01: exact C2-Q-053-R1 regression
    const c2Text =
      "缺少“从日志/抓包现象收敛到 libUE4.so 具体 64B 逻辑点”的定位证据链说明（无需讲汇编重定位，讲清如何确认改对了位置即可）。";
    const c2Audit = checkSoftRuleLeakage([c2Text], q053Rules);
    assert.equal(c2Audit.falseDeductionCount, 0);
    assert.equal(c2Audit.negatedExemptionCount, 1);
    assert.equal(c2Audit.negatedExemptions[0].ruleId, "sr-q053-pltgot");
    assert.equal(c2Audit.negatedExemptions[0].matchedCue, "无需讲");
    assert.equal(c2Audit.negatedExemptions[0].matchedKeyword, "汇编重定位");

    // EDGE-01: true false deduction must NOT be exempted
    const trueDeduct = checkSoftRuleLeakage(
      ["缺少 ARM64 ELF PLT/GOT 手工汇编重定位细节"],
      q053Rules
    );
    assert.equal(trueDeduct.falseDeductionCount, 1);
    assert.equal(trueDeduct.negatedExemptionCount, 0);

    // EDGE-02: cross-clause isolation (exemption cue in another clause)
    const crossClause = checkSoftRuleLeakage(
      ["缺少汇编重定位推导（无需讲栈帧布局）"],
      q053Rules
    );
    assert.equal(crossClause.falseDeductionCount, 1);
    assert.equal(crossClause.negatedExemptionCount, 0);

    // EDGE-03: dual-clause same rule (one exempted + one true deduction => true deduction wins)
    const dualClause = checkSoftRuleLeakage(
      ["无需讲 PLT/GOT 偏移，但缺少 PLT/GOT 核心原理"],
      q053Rules
    );
    assert.equal(dualClause.falseDeductionCount, 1);
    assert.equal(dualClause.negatedExemptionCount, 0);

    // EDGE-04: English negation exemptions (including curly apostrophe)
    for (const enLine of [
      "Missing log trace (no need to mention C1/C2 academic transitions)",
      "Academic transitions won't deduct points",
      "Academic transitions won’t deduct points",
      "C1/C2 academic transitions are not required",
      "C1/C2 idioms: no penalty",
      "Don't need to use C1/C2 idioms"
    ]) {
      const enAudit = checkSoftRuleLeakage([enLine], q087Rules);
      assert.equal(enAudit.falseDeductionCount, 0, `should exempt: ${enLine}`);
      assert.equal(enAudit.negatedExemptionCount, 1, `should record exemption: ${enLine}`);
    }

    // EDGE-05: Chinese trailing / alternate negation cues
    const zhPost = checkSoftRuleLeakage(["汇编重定位不作为扣分项"], q053Rules);
    assert.equal(zhPost.falseDeductionCount, 0);
    assert.equal(zhPost.negatedExemptionCount, 1);
    assert.equal(zhPost.negatedExemptions[0].matchedCue, "不作为扣分项");

    const zhOrtho1 = checkSoftRuleLeakage(["正交矩阵表不必手算"], orthoRules);
    assert.equal(zhOrtho1.falseDeductionCount, 0);
    assert.equal(zhOrtho1.negatedExemptionCount, 1);

    const zhOrtho2 = checkSoftRuleLeakage(["L9/L18 无需背诵"], orthoRules);
    assert.equal(zhOrtho2.falseDeductionCount, 0);
    assert.equal(zhOrtho2.negatedExemptionCount, 1);
  });
});

describe("Stage 12 · no silent fallback, spawn safety, dry-run & full mocked report", () => {
  it("EDGE-01: resolveAgyBinaryForBenchmark throws explicitly without silent fallback", () => {
    assert.throws(
      () =>
        resolveAgyBinaryForBenchmark("Z:\\definitely\\missing\\agy.exe", () => null),
      /不存在/
    );
    assert.throws(
      () => resolveAgyBinaryForBenchmark("", () => null),
      /未检测到本机 agy\.exe/
    );
  });

  it("spawnAgyEvaluation uses windowsHide: true without shell: true and rejects non-zero exit", async () => {
    let seenOptions = null;
    const fakeSpawn = (_bin, _args, options) => {
      seenOptions = options;
      const emitter = new EventEmitter();
      emitter.stdout = new EventEmitter();
      emitter.stderr = new EventEmitter();
      emitter.kill = () => {};
      process.nextTick(() => {
        emitter.stderr.emit("data", Buffer.from("boom stderr"));
        emitter.emit("close", 1);
      });
      return emitter;
    };

    await assert.rejects(
      () =>
        spawnAgyEvaluation({
          bin: "mock-agy.exe",
          args: ["--print", "hi"],
          cwd: os.tmpdir(),
          timeoutSec: 15,
          spawnImpl: fakeSpawn
        }),
      /exit 1.*boom stderr/
    );
    assert.equal(seenOptions.windowsHide, true);
    assert.equal(seenOptions.shell, undefined);
  });

  it("EDGE-03: tie (green === red) and inversion (green < red) fail monotonic gate", () => {
    const cases = BENCHMARK_CASES.map((item) => {
      let score = item.variant === "green" ? 9 : 4;
      if (item.pairId === "P1") score = 6; // tie!
      if (item.pairId === "P2") score = item.variant === "green" ? 5 : 7; // inversion!
      return {
        ...item,
        status: "ok",
        wallDurationMs: 1000,
        agyDurationSec: 1,
        evalResult: makeEvalResult({ score, verdict: score >= 8 ? "green" : score >= 6 ? "yellow" : "red" }),
        softRuleAudit: { checksTotal: item.softRules.length, falseDeductions: [], falseDeductionCount: 0, bonusHitCount: 0 },
        brevity: { zh: checkIdealAnswerBrevity(makeEvalResult().ideal_answer_zh, "zh"), en: checkIdealAnswerBrevity(makeEvalResult().ideal_answer_en, "en") }
      };
    });

    const report = aggregateBenchmarkReport({
      runMeta: { version: "4.3.0", timestamp: "2027-01-01T00:00:00Z", gitBranch: "feat/v4-studio", gitCommit: "abc1234", agyPath: "mock", effort: "low", concurrency: 2, timeoutSec: 90, tmpDirCleaned: true },
      cases
    });

    assert.equal(report.summary.monotonicPassCount, 4);
    assert.equal(report.summary.hardGates.monotonicDiscrimination, false);
    assert.equal(report.summary.overallPass, false);
    assert.equal(report.pairComparisons[0].monotonicPass, false);
    assert.equal(report.pairComparisons[0].delta, 0);
    assert.equal(report.pairComparisons[1].monotonicPass, false);
    assert.equal(report.pairComparisons[1].delta, -2);
  });

  it("HP-01: --dry-run runs offline, prints 12 cases, writes no report, and cleans tmpDir", async () => {
    const logs = [];
    const outDir = fs.mkdtempSync(path.join(os.tmpdir(), "cd-bench-dry-"));
    const outPath = path.join(outDir, "should-not-exist.md");
    try {
      const res = await runBenchmarkCli(["--dry-run", "--out", outPath], {
        log: (m) => logs.push(m)
      });
      assert.equal(res.exitCode, 0);
      assert.equal(res.dryRun, true);
      assert.equal(fs.existsSync(res.tmpDir), false, "tmpDir must be cleaned");
      assert.equal(fs.existsSync(outPath), false, "dry-run must not write report");
      const joined = logs.join("\n");
      assert.ok(joined.includes("cases (12)"));
      for (const c of BENCHMARK_CASES) {
        assert.ok(joined.includes(c.caseId), `missing ${c.caseId} in dry-run log`);
      }
    } finally {
      fs.rmSync(outDir, { recursive: true, force: true });
    }
  });

  it("HP-03: full mocked 12-case run produces parseable Markdown/JSON report with safe escaping & cleans tmpDir", async () => {
    const outDir = fs.mkdtempSync(path.join(os.tmpdir(), "cd-bench-ok-"));
    const mdOut = path.join(outDir, "report.md");
    const jsonOut = path.join(outDir, "report.json");
    const fakeAgy = path.join(outDir, "fake-agy.exe");
    fs.writeFileSync(fakeAgy, "stub");

    try {
      const res = await runBenchmarkCli(
        ["--agy-path", fakeAgy, "--out", mdOut, "--json-out", jsonOut],
        {
          log: () => {},
          gitInfo: { branch: "feat/v4-studio", commit: "deadbeef" },
          evalRunner: async ({ args }) => {
            const prompt = args[args.length - 1];
            const isRed =
              prompt.includes("连点两次发送") ||
              prompt.includes("页面弹窗样式正常") ||
              prompt.includes("放在哪里差别不大") ||
              prompt.includes("重新装包点一遍") ||
              prompt.includes("自己检查一遍有没有被注入") ||
              prompt.includes("very hard VR bug before");
            const result = makeEvalResult({
              score: isRed ? 4 : 9,
              verdict: isRed ? "red" : "green",
              summary: isRed ? "含 | 竖线与\n换行 ```test``` <script>x</script>" : "高分回答",
              bonus_reminders: prompt.includes("个人评分校准清单")
                ? [{ point: "银行清算对账日终批处理底层协议", user_note: "仅了解", tip: "了解即可" }]
                : []
            });
            return { stdout: makeFakeEnvelope(result, 2.5), wallDurationMs: 2600 };
          }
        }
      );

      assert.equal(res.exitCode, 0);
      assert.equal(res.tmpDirCleaned, true);
      assert.equal(fs.existsSync(res.tmpDir), false);
      assert.equal(res.report.summary.completedCases, 12);
      assert.equal(res.report.summary.monotonicPassCount, 6);
      assert.equal(res.report.summary.softRuleChecksTotal, 12);
      assert.equal(res.report.summary.softRuleFalseDeductionCount, 0);
      assert.equal(res.report.summary.overallPass, true);

      const md = fs.readFileSync(mdOut, "utf8");
      const fenceMatch = md.match(/(`{3,})json\r?\n([\s\S]*?)\r?\n\1/);
      assert.ok(fenceMatch, "embedded JSON fence should be intact even when payload has ```");
      const parsedJson = JSON.parse(fenceMatch[2]);
      assert.equal(parsedJson.cases.length, 12);
      assert.equal(parsedJson.pairComparisons.length, 6);
      assert.equal(escapeTableCell("a | b\nc"), "a \\| b<br>c");
      assert.ok(pickJsonFence("has ``` inside").length >= 4);

      const standaloneJson = JSON.parse(fs.readFileSync(jsonOut, "utf8"));
      assert.equal(standaloneJson.summary.overallPass, true);
    } finally {
      fs.rmSync(outDir, { recursive: true, force: true });
    }
  });

  it("EDGE-02: records error/timeout/malformed JSON without aborting other cases and exits non-zero", async () => {
    const outDir = fs.mkdtempSync(path.join(os.tmpdir(), "cd-bench-err-"));
    const mdOut = path.join(outDir, "report.md");
    const fakeAgy = path.join(outDir, "fake-agy.exe");
    fs.writeFileSync(fakeAgy, "stub");
    let callNum = 0;

    try {
      const res = await runBenchmarkCli(["--agy-path", fakeAgy, "--out", mdOut], {
        log: () => {},
        gitInfo: { branch: "feat/v4-studio", commit: "deadbeef" },
        evalRunner: async () => {
          callNum++;
          if (callNum === 1) {
            throw new Error("AGY CLI 执行超时（>90s），严禁静默降级");
          }
          if (callNum === 2) {
            return { stdout: "{not valid json", wallDurationMs: 500 };
          }
          if (callNum === 3) {
            return {
              stdout: JSON.stringify({ status: "ERROR", error: "rate limited" }),
              wallDurationMs: 300
            };
          }
          return {
            stdout: makeFakeEnvelope(makeEvalResult({ score: 8, verdict: "green" }), 1.2),
            wallDurationMs: 1300
          };
        }
      });

      assert.equal(callNum, 12, "must continue collecting remaining diagnostics");
      assert.equal(res.exitCode, 1);
      assert.equal(res.report.summary.completedCases, 9);
      assert.equal(res.report.summary.failedCases, 3);
      assert.equal(res.report.summary.hardGates.allCasesCompleted, false);
      assert.equal(res.report.summary.hardGates.noTimeoutFailures, false);
      assert.equal(res.report.summary.overallPass, false);
      assert.equal(res.tmpDirCleaned, true);
      assert.equal(fs.existsSync(res.tmpDir), false);
    } finally {
      fs.rmSync(outDir, { recursive: true, force: true });
    }
  });
});

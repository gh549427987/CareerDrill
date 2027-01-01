import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { describe, it } from "node:test";
import {
  FOLLOWUP_BENCHMARK_VERSION,
  FOLLOWUP_CHAINS,
  SIMILARITY_DUPLICATE_THRESHOLD,
  aggregateFollowUpReport,
  buildFollowUpAgyArgs,
  buildFollowUpHistoryDigest,
  classifyFollowUpDepth,
  computeFollowUpSimilarity,
  evaluateFollowUpDistinctness,
  normalizeFollowUpText,
  parseCliArgs,
  renderFollowUpMarkdown,
  runFollowUpBenchmarkCli,
  runSingleFollowUpChain,
  validateCliArgs
} from "../scripts/run-followup-chain-benchmark.mjs";

function makeFakeBridge() {
  return {
    detectAgyCliPath: () => null,
    buildDrillPrompt: (q, userAnswer, followUpContext, softRules, persona, lang) => {
      const digestCount = followUpContext?.historyDigest?.length ?? 0;
      const ruleText = (softRules ?? []).map((r) => r.point).join("|");
      return `Q:${q.id}|P:${persona}|L:${lang}|D:${digestCount}|R:${ruleText}|A:${userAnswer.slice(0, 60)}`;
    },
    parseAgyEnvelope: (stdout) => {
      const parsed = JSON.parse(stdout);
      if (parsed.status !== "SUCCESS") {
        throw new Error(`Envelope failed: ${parsed.status}`);
      }
      return {
        evalResult: parsed.structured_output,
        conversationId: parsed.conversation_id,
        durationSec: parsed.duration_seconds
      };
    }
  };
}

function makeEvalResult(overrides = {}) {
  return {
    score: 8,
    verdict: "green",
    summary: "结论先行，分层清晰，边界诚实。",
    hit_points: ["分层排查", "真机验证"],
    missing_points: [],
    bonus_reminders: [],
    red_flags: [],
    corrections: [],
    ideal_answer_zh:
      "**核心结论：先分层隔离再定向修复。**\n" +
      "- **抓包与日志**：区分网络、Java/DEX 与 Native。\n" +
      "- **最小闭环**：双版本真机回归验证。",
    ideal_answer_en:
      "**Core takeaway: isolate layers first.**\n" +
      "- **Trace**: check network and ADB logs.\n" +
      "- **Verify**: test on 2 PICO devices.",
    follow_up_question: "如果下次换了一个带强签名校验的 SDK，你怎么调整排查顺序？",
    extracted_facts: [],
    ...overrides
  };
}

function makeEnvelope(evalResult, conversationId = "cid-1", durationSec = 2.5) {
  return JSON.stringify({
    status: "SUCCESS",
    conversation_id: conversationId,
    duration_seconds: durationSec,
    structured_output: evalResult
  });
}

describe("Stage 14 · follow-up chain matrix & historyDigest contract", () => {
  it("defines 4 core archetypes x 3 rounds (12 steps) with R3 bar-raiser and locked softRules", () => {
    assert.equal(FOLLOWUP_CHAINS.length, 4);
    assert.deepEqual(
      FOLLOWUP_CHAINS.map((c) => c.questionId),
      ["Q-001", "Q-053", "Q-067", "Q-087"]
    );
    let totalRounds = 0;
    for (const chain of FOLLOWUP_CHAINS) {
      assert.equal(chain.rounds.length, 3);
      assert.equal(chain.rounds[2].persona, "bar-raiser");
      assert.ok(chain.softRules.length >= 1);
      totalRounds += chain.rounds.length;
    }
    assert.equal(totalRounds, 12);
    assert.equal(
      FOLLOWUP_CHAINS.find((c) => c.questionId === "Q-087").languageMode,
      "en-l2"
    );
  });

  it("buildFollowUpHistoryDigest matches src/state.ts exact truncation rules (EDGE-06)", () => {
    const digest = buildFollowUpHistoryDigest([
      {
        round: 1,
        promptQuestion: "  第一行\n\t第二行  " + "Q".repeat(150),
        evalResult: {
          score: 6,
          summary: "  总结\n  换行 " + "S".repeat(200),
          missing_points: [
            "  缺口一\n换行 " + "G".repeat(120),
            "   ",
            "缺口二  详情",
            "缺口三",
            "缺口四（应被裁掉）",
            "缺口五（应被裁掉）"
          ]
        }
      }
    ]);

    assert.equal(digest.length, 1);
    assert.equal(digest[0].round, 1);
    assert.equal(digest[0].score, 6);
    assert.equal(digest[0].question.length, 100);
    assert.ok(!digest[0].question.includes("\n"));
    assert.equal(digest[0].summary.length, 120);
    assert.ok(!digest[0].summary.includes("\n"));
    // slice(0, 3) first, then map/trim/filter(Boolean) — exact match with src/state.ts
    assert.equal(digest[0].remainingGaps.length, 2);
    assert.equal(digest[0].remainingGaps[0].length, 80);
    assert.ok(!digest[0].remainingGaps[0].includes("\n"));
    assert.equal(digest[0].remainingGaps[1], "缺口二 详情");
  });

  it("buildFollowUpAgyArgs places optional -r <conversationId> strictly before --print <prompt>", () => {
    const stateful = buildFollowUpAgyArgs({
      effort: "low",
      schemaPath: "C:\\tmp\\drill-schema.json",
      model: "gemini-test",
      conversationId: "conv-abc-123",
      prompt: "follow-up prompt"
    });
    assert.deepEqual(stateful, [
      "--output-format",
      "json",
      "--disable-slash-commands",
      "--effort",
      "low",
      "--json-schema",
      "C:\\tmp\\drill-schema.json",
      "--model",
      "gemini-test",
      "-r",
      "conv-abc-123",
      "--print",
      "follow-up prompt"
    ]);
    assert.ok(stateful.indexOf("-r") < stateful.indexOf("--print"));

    const stateless = buildFollowUpAgyArgs({
      effort: "medium",
      schemaPath: "C:\\tmp\\drill-schema.json",
      prompt: "stateless prompt"
    });
    assert.ok(!stateless.includes("-r"));
    assert.equal(stateless[stateless.length - 2], "--print");
  });
});

describe("Stage 14 · similarity, non-repetition & depth classification", () => {
  it("flags exact duplicates and near-duplicates >= 0.72, while passing distinct questions (EDGE-03)", () => {
    const exact = computeFollowUpSimilarity(
      "你怎么保证并发下不超卖？",
      "你怎么保证并发下不超卖。"
    );
    assert.equal(exact.exactMatch, true);
    assert.equal(exact.similarity, 1);

    const near = computeFollowUpSimilarity(
      "如果闭源 SDK 有强签名校验并且运行时防篡改，你的补丁方案怎么处理失败场景？",
      "如果闭源 SDK 有强签名校验并且运行时防篡改，你的补丁方案怎么处理异常场景？"
    );
    assert.ok(near.similarity >= SIMILARITY_DUPLICATE_THRESHOLD);

    const distinct = computeFollowUpSimilarity(
      "黑盒测试里判定表和正交实验怎么选型？",
      "如果需求变更导致前端校验和后端状态机不一致，你怎么证明高危跳变没漏？"
    );
    assert.ok(distinct.similarity < SIMILARITY_DUPLICATE_THRESHOLD);
  });

  it("strips Chinese parenthetical hints for en-l2 comparisons", () => {
    const norm = normalizeFollowUpText(
      "How did you isolate the native crash?（你是如何隔离 Native 崩溃的？）",
      { languageMode: "en-l2" }
    );
    assert.equal(norm, "how did you isolate the native crash");

    const sim = computeFollowUpSimilarity(
      "How did you isolate the native crash?（中文提示 A）",
      "How did you isolate the native crash?（完全不同的中文提示 B）",
      { languageMode: "en-l2" }
    );
    assert.equal(sim.exactMatch, true);
    assert.equal(sim.similarity, 1);
  });

  it("allows empty R3 closing question, rejects empty R1/R2 and repeated R2/R3 (EDGE-04)", () => {
    const okClosing = evaluateFollowUpDistinctness([
      {
        round: 1,
        evalResult: {
          follow_up_question: "判定表和正交实验在你的项目里怎么选型？"
        }
      },
      {
        round: 2,
        evalResult: {
          follow_up_question: "如果需求突然变更导致失败回滚，你怎么证明没有漏掉状态跳变？"
        }
      },
      { round: 3, evalResult: { follow_up_question: "" } }
    ]);
    assert.equal(okClosing.r3ClosingEmpty, true);
    assert.equal(okClosing.distinctnessPass, true);
    assert.equal(okClosing.depthProgressed, true);

    const badR2Repeat = evaluateFollowUpDistinctness([
      {
        round: 1,
        evalResult: { follow_up_question: "你怎么证明没有漏测并发边界？" }
      },
      {
        round: 2,
        evalResult: { follow_up_question: "你怎么证明没有漏测并发边界?" }
      },
      { round: 3, evalResult: { follow_up_question: "" } }
    ]);
    assert.equal(badR2Repeat.r2DistinctFromR1, false);
    assert.equal(badR2Repeat.distinctnessPass, false);
    assert.ok(badR2Repeat.reasons.includes("r2_duplicate_of_r1"));

    const badR2Empty = evaluateFollowUpDistinctness([
      { round: 1, evalResult: { follow_up_question: "先讲讲分层排查顺序？" } },
      { round: 2, evalResult: { follow_up_question: "" } },
      { round: 3, evalResult: { follow_up_question: "" } }
    ]);
    assert.equal(badR2Empty.r2NonEmpty, false);
    assert.equal(badR2Empty.distinctnessPass, false);
    assert.ok(badR2Empty.reasons.includes("r2_empty"));
  });

  it("classifies L1 / L2 / L3 depth heuristically", () => {
    assert.equal(classifyFollowUpDepth("还有哪些常见方法？").level, 1);
    assert.equal(
      classifyFollowUpDepth("为什么先排查抓包和分层隔离？").level,
      2
    );
    assert.equal(
      classifyFollowUpDepth("如果发生超时失败或者被绕过，你怎么证明个人贡献边界？")
        .level,
      3
    );
  });
});

describe("Stage 14 · serial execution, stateless mode, failure cascade & concurrency", () => {
  it("executes R1 -> R2 -> R3 strictly serially and chains -r conversationId", async () => {
    const events = [];
    let roundCounter = 0;
    const chain = FOLLOWUP_CHAINS[1]; // Q-053
    const bridge = makeFakeBridge();

    const evalRunner = async ({ args }) => {
      const rIdx = args.indexOf("-r");
      const resumedCid = rIdx !== -1 ? args[rIdx + 1] : null;
      const prompt = args[args.length - 1];
      const roundNum = ++roundCounter;
      const start = Date.now();
      events.push({ roundNum, phase: "start", t: start, resumedCid, prompt });
      await new Promise((r) => setTimeout(r, 10));
      const end = Date.now();
      events.push({ roundNum, phase: "end", t: end });

      const questions = [
        "分层隔离里为什么先排除云端鉴权？",
        "如果强签名校验导致补丁失败或回滚，你怎么证明证据链可靠？",
        ""
      ];
      return {
        stdout: makeEnvelope(
          makeEvalResult({
            score: 6 + roundNum,
            follow_up_question: questions[roundNum - 1]
          }),
          `cid-r${roundNum}`,
          1.2
        ),
        wallDurationMs: 10
      };
    };

    const result = await runSingleFollowUpChain(chain, {
      bridge,
      agyBin: "mock-agy",
      schemaPath: "mock-schema.json",
      cwd: os.tmpdir(),
      effort: "low",
      timeoutSec: 30,
      statelessRounds: false,
      evalRunner
    });

    assert.equal(result.allCompleted, true);
    assert.equal(result.distinctness.distinctnessPass, true);
    assert.deepEqual(result.conversationIdChain, ["cid-r1", "cid-r2", "cid-r3"]);

    // Verify strict serial timing
    const starts = events.filter((e) => e.phase === "start");
    const ends = events.filter((e) => e.phase === "end");
    assert.ok(ends[0].t <= starts[1].t);
    assert.ok(ends[1].t <= starts[2].t);

    // Verify -r chaining and historyDigest counts
    assert.equal(starts[0].resumedCid, null);
    assert.equal(starts[1].resumedCid, "cid-r1");
    assert.equal(starts[2].resumedCid, "cid-r2");
    assert.ok(starts[0].prompt.includes("D:0"));
    assert.ok(starts[1].prompt.includes("D:1"));
    assert.ok(starts[2].prompt.includes("D:2"));
  });

  it("omits -r when --stateless-rounds is enabled while keeping historyDigest (EDGE-07)", async () => {
    const seenArgs = [];
    const bridge = makeFakeBridge();
    const evalRunner = async ({ args }) => {
      seenArgs.push(args);
      const idx = seenArgs.length;
      return {
        stdout: makeEnvelope(
          makeEvalResult({
            follow_up_question:
              idx === 1
                ? "判定表和正交实验怎么选型？"
                : idx === 2
                ? "如果状态机发生非法跳变或失败回滚怎么验证？"
                : ""
          }),
          `cid-${idx}`,
          1
        ),
        wallDurationMs: 5
      };
    };

    const result = await runSingleFollowUpChain(FOLLOWUP_CHAINS[0], {
      bridge,
      agyBin: "mock-agy",
      schemaPath: "mock-schema.json",
      cwd: os.tmpdir(),
      effort: "low",
      timeoutSec: 30,
      statelessRounds: true,
      evalRunner
    });

    assert.equal(result.resumedMode, "stateless-digest");
    for (const args of seenArgs) {
      assert.ok(!args.includes("-r"));
    }
    assert.deepEqual(
      result.rounds.map((r) => r.historyDigestCount),
      [0, 1, 2]
    );
  });

  it("cascades R1 failure into skipped_due_to_prev_failure for R2 and R3 (EDGE-02)", async () => {
    let calls = 0;
    const result = await runSingleFollowUpChain(FOLLOWUP_CHAINS[2], {
      bridge: makeFakeBridge(),
      agyBin: "mock-agy",
      schemaPath: "mock-schema.json",
      cwd: os.tmpdir(),
      effort: "low",
      timeoutSec: 30,
      evalRunner: async () => {
        calls++;
        throw new Error("AGY CLI 执行超时（>30s）");
      }
    });

    assert.equal(calls, 1);
    assert.equal(result.allCompleted, false);
    assert.equal(result.rounds[0].status, "error");
    assert.equal(result.rounds[1].status, "skipped_due_to_prev_failure");
    assert.equal(result.rounds[2].status, "skipped_due_to_prev_failure");

    const report = aggregateFollowUpReport({
      runMeta: {
        version: "4.5.0",
        timestamp: "2027-01-01T00:00:00.000Z",
        gitBranch: "feat/v4-studio",
        gitCommit: "abc1234",
        agyPath: "mock",
        effort: "low",
        model: "",
        concurrency: 2,
        timeoutSec: 30,
        statelessRounds: false,
        tmpDirCleaned: true
      },
      chains: [result]
    });
    assert.equal(report.summary.overallPass, false);
    assert.equal(report.summary.skippedRounds, 2);
    assert.equal(report.summary.hardGates.noTimeoutFailures, false);
  });

  it("bounds cross-chain concurrency to 2 and catches R3 bar-raiser softRule false deductions (EDGE-05)", async () => {
    const tempOut = path.join(
      os.tmpdir(),
      `careerdrill-stage14-report-${Date.now()}.md`
    );
    let inFlight = 0;
    let maxInFlight = 0;
    const activeChains = new Set();

    const evalRunner = async ({ args }) => {
      const prompt = args[args.length - 1];
      const match = prompt.match(/Q:(Q-\d+)/);
      const qid = match ? match[1] : "Q-000";
      const isR3 = prompt.includes("D:2");
      const isR2 = prompt.includes("D:1");

      if (!activeChains.has(qid)) {
        activeChains.add(qid);
        inFlight++;
        if (inFlight > maxInFlight) maxInFlight = inFlight;
      }

      await new Promise((r) => setTimeout(r, 15));

      if (isR3) {
        activeChains.delete(qid);
        inFlight--;
      }

      const missingPoints =
        qid === "Q-067" && isR3
          ? ["缺少 Transformer 注意力层数学权重隔离证明"]
          : [];
      const followUp = isR3
        ? ""
        : isR2
        ? qid === "Q-087"
          ? "If the SDK fails anti-tamper checks, what is the honest limit?"
          : "如果遭遇失败回滚或被绕过，你怎么证明个人贡献边界？"
        : qid === "Q-087"
        ? "Why did you pick packet trace and 2 PICO devices first?"
        : "为什么先从这一层做分层隔离和回归验证？";

      return {
        stdout: makeEnvelope(
          makeEvalResult({
            missing_points: missingPoints,
            follow_up_question: followUp
          }),
          `cid-${qid}-${isR3 ? 3 : isR2 ? 2 : 1}`,
          1.5
        ),
        wallDurationMs: 15
      };
    };

    try {
      const res = await runFollowUpBenchmarkCli(
        ["--concurrency", "2", "--agy-path", process.execPath, "--out", tempOut],
        {
          bridge: makeFakeBridge(),
          evalRunner,
          gitInfo: { branch: "feat/v4-studio", commit: "deadbee" },
          log: () => {}
        }
      );

      assert.equal(maxInFlight, 2);
      assert.equal(res.tmpDirCleaned, true);
      assert.equal(fs.existsSync(res.tmpDir), false);
      assert.equal(res.exitCode, 1);
      assert.equal(res.report.summary.completedRounds, 12);
      assert.equal(res.report.summary.distinctnessPassCount, 4);
      assert.equal(res.report.summary.r3BarRaiserFalseDeductionCount, 1);
      assert.equal(res.report.summary.hardGates.r3BarRaiserZeroFalseDeduction, false);
      assert.equal(res.report.summary.overallPass, false);

      const md = fs.readFileSync(tempOut, "utf8");
      const jsonMatch = md.match(/```json\n([\s\S]+?)\n```/);
      assert.ok(jsonMatch);
      const parsed = JSON.parse(jsonMatch[1]);
      assert.equal(parsed.summary.completedRounds, 12);
    } finally {
      fs.rmSync(tempOut, { force: true });
    }
  });
});

describe("Stage 14 · CLI safety guards, dry-run & markdown escaping", () => {
  it("rejects forbidden 职业OS and JHUA-Obsidian-Vault output paths with exit code 2 (EDGE-09)", () => {
    assert.throws(
      () =>
        validateCliArgs({
          out: "D:\\Syncthing-Kopia\\JHUA-Obsidian-Vault\\职业OS\\report.md"
        }),
      (err) => err.code === "FORBIDDEN_OUTPUT_PATH" && err.exitCode === 2
    );
    assert.throws(
      () =>
        validateCliArgs({
          jsonOut: "D:\\Syncthing-Kopia\\JHUA-Obsidian-Vault\\out.json"
        }),
      (err) => err.code === "FORBIDDEN_OUTPUT_PATH" && err.exitCode === 2
    );
  });

  it("rejects invalid CLI parameters (EDGE-08)", () => {
    assert.throws(() => parseCliArgs(["--concurrency", "0"]));
    assert.throws(() => parseCliArgs(["--concurrency", "5"]));
    assert.throws(() => parseCliArgs(["--timeout-sec", "5"]));
    assert.throws(() => parseCliArgs(["--effort", "ultra"]));
    assert.throws(() => parseCliArgs(["--unknown-flag"]));
  });

  it("fails explicitly when agy.exe is missing without silent fallback (EDGE-01)", async () => {
    await assert.rejects(
      () =>
        runFollowUpBenchmarkCli(
          ["--agy-path", path.join(os.tmpdir(), "non-existent-agy-xyz.exe")],
          {
            bridge: makeFakeBridge(),
            log: () => {}
          }
        ),
      /不存在|严禁静默降级/
    );
  });

  it("supports --dry-run without invoking agy.exe or writing reports and cleans tmpDir", async () => {
    const logs = [];
    const fakeOut = path.join(
      os.tmpdir(),
      `careerdrill-dryrun-never-written-${Date.now()}.md`
    );
    const res = await runFollowUpBenchmarkCli(
      ["--dry-run", "--out", fakeOut],
      {
        bridge: makeFakeBridge(),
        log: (m) => logs.push(m)
      }
    );

    assert.equal(res.exitCode, 0);
    assert.equal(res.dryRun, true);
    assert.equal(fs.existsSync(fakeOut), false);
    assert.equal(fs.existsSync(res.tmpDir), false);
    const joined = logs.join("\n");
    assert.ok(joined.includes("4 chains, 12 chained steps"));
    assert.ok(joined.includes('"-r","<conversationId>","--print"'));
    assert.ok(joined.includes("sample historyDigest"));
  });

  it("escapes pipes and newlines in Markdown table cells and picks dynamic JSON fence", () => {
    const md = renderFollowUpMarkdown({
      schemaVersion: "1.0",
      runMeta: {
        version: "4.5.0",
        timestamp: "2027-01-01T00:00:00.000Z",
        gitBranch: "feat/v4-studio",
        gitCommit: "1234567",
        agyPath: "mock",
        effort: "low",
        model: "",
        concurrency: 2,
        timeoutSec: 120,
        statelessRounds: false,
        tmpDirCleaned: true
      },
      summary: {
        totalChains: 1,
        totalRounds: 1,
        completedRounds: 1,
        failedRounds: 0,
        skippedRounds: 0,
        distinctnessPassCount: 1,
        distinctnessPassRate: 1,
        depthProgressedCount: 1,
        softRuleChecksTotal: 1,
        softRuleFalseDeductionCount: 0,
        softRuleFalseDeductionRate: 0,
        r3BarRaiserRoundsChecked: 0,
        r3BarRaiserChecksTotal: 0,
        r3BarRaiserFalseDeductionCount: 0,
        bonusReminderHitCount: 0,
        bonusReminderHitRate: 0,
        latency: {
          wallDurationMs: { count: 1, min: 10, max: 10, mean: 10, p50: 10, p95: 10 },
          agyDurationSec: { count: 1, min: 1, max: 1, mean: 1, p50: 1, p95: 1 },
          byRound: {
            R1: { wallDurationMs: { p50: 10 }, avgPromptChars: 100 },
            R2: { wallDurationMs: { p50: null }, avgPromptChars: null },
            R3: { wallDurationMs: { p50: null }, avgPromptChars: null }
          }
        },
        hardGates: {
          allRoundsCompleted: true,
          allChainsDistinct: true,
          softRuleZeroFalseDeduction: true,
          r3BarRaiserZeroFalseDeduction: true,
          noTimeoutFailures: true
        },
        overallPass: true
      },
      falseDeductions: [],
      chains: [
        {
          chainId: "C1",
          questionId: "Q-001",
          archetype: "通用基础",
          languageMode: "zh",
          question: "测试题",
          personas: ["friendly-lead"],
          softRules: [],
          resumedMode: "stateful-r",
          conversationIdChain: ["cid-1"],
          allCompleted: true,
          distinctness: {
            sim12: null,
            sim23: null,
            r3ClosingEmpty: true,
            distinctnessPass: true,
            reasons: [],
            depths: { r1: { level: 2 }, r2: { level: 0 }, r3: { level: 0 } },
            depthStatus: "progressed"
          },
          rounds: [
            {
              round: 1,
              status: "ok",
              persona: "friendly-lead",
              wallDurationMs: 10,
              historyDigestCount: 0,
              promptChars: 100,
              evalResult: {
                score: 8,
                follow_up_question: "含 | 竖线\n与 ``` 代码块"
              },
              softRuleAudit: { falseDeductionCount: 0 }
            }
          ]
        }
      ],
      errors: []
    });

    assert.ok(md.includes("含 \\| 竖线<br>与 ``` 代码块"));
    assert.ok(md.includes("````json"));
    assert.ok(md.includes("softRules 否定豁免 (Advisory)"));
    assert.ok(md.includes("softRules 否定豁免提醒（不计误扣）"));
  });

  it("tracks FOLLOWUP_BENCHMARK_VERSION 4.6.0 and aggregates negatedExemptions separately from falseDeductions", () => {
    assert.equal(FOLLOWUP_BENCHMARK_VERSION, "4.6.0");

    const report = aggregateFollowUpReport({
      runMeta: {
        version: FOLLOWUP_BENCHMARK_VERSION,
        timestamp: "2027-01-01T00:00:00.000Z",
        gitBranch: "feat/v4-studio",
        gitCommit: "1234567",
        agyPath: "mock",
        effort: "low",
        model: "",
        concurrency: 2,
        timeoutSec: 120,
        statelessRounds: false,
        tmpDirCleaned: true
      },
      chains: [
        {
          chainId: "C2",
          questionId: "Q-053",
          archetype: "Track B 王牌",
          languageMode: "zh",
          question: "无源码怎么定位闭源三方 SDK 故障？",
          personas: ["deep-architect"],
          softRules: [{ id: "sr-q053-pltgot", scope: "question", point: "ARM64 ELF PLT/GOT 手工汇编重定位细节" }],
          resumedMode: "stateful-r",
          conversationIdChain: ["cid-1"],
          allCompleted: true,
          distinctness: {
            sim12: null,
            sim23: null,
            r3ClosingEmpty: true,
            distinctnessPass: true,
            reasons: [],
            depths: { r1: { level: 2 }, r2: { level: 0 }, r3: { level: 0 } },
            depthStatus: "progressed"
          },
          rounds: [
            {
              stepId: "C2-Q-053-R1",
              chainId: "C2",
              questionId: "Q-053",
              round: 1,
              status: "ok",
              persona: "deep-architect",
              languageMode: "zh",
              wallDurationMs: 1200,
              agyDurationSec: 1.1,
              historyDigestCount: 0,
              promptChars: 500,
              evalResult: { score: 8, follow_up_question: "怎么确认改对了？" },
              softRuleAudit: {
                checksTotal: 1,
                falseDeductions: [],
                falseDeductionCount: 0,
                negatedExemptions: [
                  {
                    ruleId: "sr-q053-pltgot",
                    scope: "question",
                    rulePoint: "ARM64 ELF PLT/GOT 手工汇编重定位细节",
                    matchedMissingPoint: "定位说明（无需讲汇编重定位）",
                    matchedKeyword: "汇编重定位",
                    matchedClause: "无需讲汇编重定位",
                    matchedCue: "无需讲"
                  }
                ],
                negatedExemptionCount: 1,
                bonusHitCount: 0
              }
            }
          ]
        }
      ]
    });

    assert.equal(report.summary.softRuleFalseDeductionCount, 0);
    assert.equal(report.summary.softRuleNegatedExemptionCount, 1);
    assert.equal(report.summary.hardGates.softRuleZeroFalseDeduction, true);
    assert.equal(report.negatedExemptions.length, 1);
    assert.equal(report.negatedExemptions[0].matchedCue, "无需讲");

    const md = renderFollowUpMarkdown(report);
    assert.ok(md.includes("| softRules 否定豁免 (Advisory) | Advisory | 1 / 1 |"));
    assert.ok(md.includes("无需讲汇编重定位"));
  });
});

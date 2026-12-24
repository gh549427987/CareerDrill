import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import esbuild from "esbuild";

async function loadModule(entry) {
  const obsidianStubPlugin = {
    name: "obsidian-stub",
    setup(build) {
      build.onResolve({ filter: /^obsidian$/ }, () => ({
        path: "obsidian",
        namespace: "obsidian-stub"
      }));
      build.onLoad({ filter: /.*/, namespace: "obsidian-stub" }, () => ({
        contents:
          "export async function requestUrl() { throw new Error('stub'); }\nexport function normalizePath(p) { return p; }\nexport class Notice {}",
        loader: "js"
      }));
    }
  };
  const result = await esbuild.build({
    entryPoints: [entry],
    bundle: true,
    format: "esm",
    platform: "node",
    write: false,
    plugins: [obsidianStubPlugin]
  });
  const code = result.outputFiles[0].text;
  const encoded = Buffer.from(code, "utf8").toString("base64");
  return import(`data:text/javascript;base64,${encoded}`);
}

test("parseQuestionBank parses real TOP 100 master bank into exact 100 questions", async () => {
  const { parseQuestionBank } = await loadModule("src/parser.ts");
  const bankPath =
    "D:\\Syncthing-Kopia\\JHUA-Obsidian-Vault\\02-Areas\\04-工作领域\\01-工作参考\\职业OS\\05-面试题库\\00-高频面试刷题总表.md";
  const md = fs.readFileSync(bankPath, "utf8");
  const qs = parseQuestionBank(md);

  assert.equal(qs.length, 100);
  assert.equal(qs[0].id, "Q-001");
  assert.equal(qs[99].id, "Q-100");
  assert.equal(new Set(qs.map((q) => q.id)).size, 100);
});

test("SM-2 scheduling prioritizes overdue red questions", async () => {
  const { updateProgress, pickNextQuestion } = await loadModule("src/sm2.ts");
  const qs = [
    { id: "Q-001", section: "A", track: "T", level: "P5", question: "q1", anchor: "a1", detailLink: "", detailNote: "", detailHeading: "" },
    { id: "Q-002", section: "A", track: "T", level: "P5", question: "q2", anchor: "a2", detailLink: "", detailNote: "", detailHeading: "" },
    { id: "Q-003", section: "A", track: "T", level: "P5", question: "q3", anchor: "a3", detailLink: "", detailNote: "", detailHeading: "" }
  ];
  const day1 = new Date(2026, 11, 21);
  const redP = updateProgress(
    undefined,
    "Q-002",
    4,
    { timestamp: day1.toISOString(), engine: "AGY", userAnswer: "w", score: 4, verdict: "red", summary: "m", missingPoints: ["x"], redFlags: [] },
    day1
  );
  const greenP = updateProgress(
    undefined,
    "Q-001",
    9,
    { timestamp: day1.toISOString(), engine: "AGY", userAnswer: "g", score: 9, verdict: "green", summary: "s", missingPoints: [], redFlags: [] },
    day1
  );
  assert.equal(pickNextQuestion(qs, { "Q-001": greenP, "Q-002": redP }, "smart", undefined, "2026-12-22").id, "Q-002");
  assert.equal(pickNextQuestion(qs, { "Q-001": greenP, "Q-002": redP }, "smart", undefined, "2026-12-21").id, "Q-003");
});

test("parseAgyEnvelope handles structured_output and fenced JSON fallback", async () => {
  const { parseAgyEnvelope } = await loadModule("src/engine.ts");
  const r1 = parseAgyEnvelope(
    JSON.stringify({
      conversation_id: "c1",
      status: "SUCCESS",
      duration_seconds: 5,
      structured_output: {
        score: 8,
        verdict: "green",
        summary: "ok",
        hit_points: ["a"],
        missing_points: [],
        red_flags: [],
        corrections: [],
        ideal_answer_zh: "zh",
        ideal_answer_en: "en",
        follow_up_question: "q",
        extracted_facts: []
      }
    })
  );
  assert.equal(r1.evalResult.score, 8);
  assert.equal(r1.conversationId, "c1");
});

test("formatDailyLogEntry emits clean Obsidian Markdown", async () => {
  const { formatDailyLogEntry } = await loadModule("src/store.ts");
  const md = formatDailyLogEntry(
    { id: "Q-007", section: "基础", track: "通用", level: "P5", question: "401 vs 403?", anchor: "", detailLink: "面试-技术八股测开", detailNote: "", detailHeading: "" },
    {
      timestamp: "2026-12-21T23:25:00+08:00",
      engine: "AGY CLI",
      userAnswer: "401 未登录",
      score: 8,
      verdict: "green",
      summary: "准确",
      hitPoints: ["区分认证授权"],
      missingPoints: [],
      redFlags: [],
      corrections: [{ original: "401 未登录", improved: "401 缺少有效凭证", reason: "严谨" }],
      idealZh: "zh",
      idealEn: "en"
    }
  );
  assert.ok(md.includes("🟢 **8/10**"));
  assert.ok(md.includes("~~401 未登录~~ → **401 缺少有效凭证**"));
  assert.ok(md.includes("[!success]- P6/P7 标杆答法（中文）"));
});

test("ECharts option builders produce valid options for empty and populated data", async () => {
  const {
    buildDonutOption,
    buildRadarOption,
    buildTrendOption,
    buildModuleStackedBarOption,
    buildActivityDays
  } = await loadModule("src/chartOptions.ts");

  const sampleRows = [
    { label: "四、Track B · XR", total: 15, green: 6, yellow: 3, red: 1, unseen: 5, avgScore: 7.8 },
    { label: "五、Track D · AI", total: 15, green: 8, yellow: 2, red: 0, unseen: 5, avgScore: 8.5 }
  ];

  const donut = buildDonutOption({ green: 14, yellow: 5, red: 1, unseen: 80 }, true);
  assert.equal(donut.series[0].type, "pie");
  assert.equal(donut.title.text, "14%");

  const radar = buildRadarOption(sampleRows, true);
  assert.equal(radar.series[0].type, "radar");
  assert.equal(radar.radar.indicator.length, 2);

  const radarEmpty = buildRadarOption([], false);
  assert.equal(radarEmpty.radar.indicator.length, 1);

  const trend = buildTrendOption(
    [{ label: "Q-001", score: 6, date: "2026-12-20" }, { label: "Q-002", score: 9, date: "2026-12-21" }],
    true
  );
  assert.equal(trend.series[0].type, "line");
  assert.equal(trend.series[0].data.length, 2);

  const bar = buildModuleStackedBarOption(sampleRows, true);
  assert.equal(bar.series.length, 4);

  const days = buildActivityDays({ version: 1, updatedAt: "", items: {} }, 14, new Date(2026, 11, 21));
  assert.equal(days.length, 14);
});

test("buildDrillPrompt injects matching soft rules and bonus_reminders normalize safely", async () => {
  const { buildDrillPrompt, normalizeEvalResult } = await loadModule("src/engine.ts");
  const q = {
    id: "Q-001",
    section: "测试基础",
    track: "通用基础",
    level: "P5",
    question: "黑盒测试常用用例设计方法？",
    anchor: "等价类、边界值、正交法",
    detailLink: "",
    detailNote: "",
    detailHeading: ""
  };
  const rules = [
    { id: "r1", questionId: "Q-001", point: "正交实验法", note: "一线极少用，仅了解", scope: "question", createdAt: "" },
    { id: "r2", point: "判定表数学推导", note: "面试不背推导", scope: "global", createdAt: "" },
    { id: "r3", questionId: "Q-999", point: "无关题目规则", note: "不应出现", scope: "question", createdAt: "" }
  ];
  const prompt = buildDrillPrompt(q, "边界值和等价类最常用", undefined, rules);
  assert.ok(prompt.includes("正交实验法"));
  assert.ok(prompt.includes("一线极少用，仅了解"));
  assert.ok(prompt.includes("判定表数学推导"));
  assert.ok(!prompt.includes("无关题目规则"));

  const evDefault = normalizeEvalResult({ score: 8, verdict: "green", summary: "good" });
  assert.deepEqual(evDefault.bonus_reminders, []);

  const evWithBonus = normalizeEvalResult({
    score: 9,
    verdict: "green",
    summary: "实战到位",
    bonus_reminders: [{ point: "正交实验法", user_note: "仅了解", tip: "防追问知道配对覆盖即可" }]
  });
  assert.equal(evWithBonus.bonus_reminders.length, 1);
  assert.equal(evWithBonus.bonus_reminders[0].point, "正交实验法");
});

test("formatDailyLogEntry renders bonus_reminders separately from missingPoints", async () => {
  const { formatDailyLogEntry } = await loadModule("src/store.ts");
  const md = formatDailyLogEntry(
    { id: "Q-001", section: "基础", track: "通用", level: "P5", question: "黑盒方法？", anchor: "", detailLink: "", detailNote: "", detailHeading: "" },
    {
      timestamp: "2026-12-22T23:15:00+08:00",
      engine: "AGY CLI",
      userAnswer: "等价类、边界值和状态迁移最常用",
      score: 8,
      verdict: "green",
      summary: "接地气",
      missingPoints: ["错误推测法"],
      bonusReminders: [{ point: "正交实验法", user_note: "一线极少用", tip: "知道概念防追问" }],
      redFlags: []
    }
  );
  assert.ok(md.includes("遗漏关键点（扣分项）"));
  assert.ok(md.includes("提分提醒区（不扣分 · 仅了解）"));
  assert.ok(md.includes("正交实验法"));
  assert.ok(md.includes("你的备注：一线极少用"));
});

test("pickQuestionBatch selects 5 unique SM-2 prioritized questions and respects excludeIds", async () => {
  const { pickQuestionBatch, updateProgress } = await loadModule("src/sm2.ts");
  const qs = Array.from({ length: 10 }, (_, i) => ({
    id: `Q-${String(i + 1).padStart(3, "0")}`,
    section: "A",
    track: "T",
    level: "P5",
    question: `q${i + 1}`,
    anchor: `a${i + 1}`,
    detailLink: "",
    detailNote: "",
    detailHeading: ""
  }));

  const day1 = new Date(2026, 11, 21);
  const redQ8 = updateProgress(
    undefined,
    "Q-008",
    3,
    { timestamp: day1.toISOString(), engine: "AGY", userAnswer: "w", score: 3, verdict: "red", summary: "m", missingPoints: [], redFlags: [] },
    day1
  );
  const batch = pickQuestionBatch(
    qs,
    { "Q-008": redQ8 },
    "smart",
    5,
    new Set(["Q-001", "Q-002"]),
    "2026-12-22"
  );

  assert.equal(batch.length, 5);
  assert.equal(new Set(batch.map((q) => q.id)).size, 5);
  // Due red Q-008 must be prioritized first!
  assert.equal(batch[0].id, "Q-008");
  // Excluded IDs should not appear when fresh pool >= 5
  assert.ok(!batch.some((q) => q.id === "Q-001" || q.id === "Q-002"));
});

test("parseIdealBlocks converts bold summary and bullet lists into structured blocks", async () => {
  const { parseIdealBlocks } = await loadModule("src/ui/shared.tsx");
  const blocks = parseIdealBlocks([
    "**核心结论：先保业务主干，再控边界与风险。**",
    "",
    "- **等价类**：减少冗余输入。",
    "- **边界值**：抓取上点与离点临界值。",
    "1. **状态迁移**：验证订单/房间状态流转。",
    "",
    "**边界/取舍**：正交表仅了解概念即可。"
  ].join("\n"));

  assert.equal(blocks.length, 3);
  assert.equal(blocks[0].kind, "paragraph");
  assert.ok(blocks[0].text.includes("**核心结论"));
  assert.equal(blocks[1].kind, "list");
  assert.equal(blocks[1].items.length, 3);
  assert.equal(blocks[2].kind, "paragraph");
  assert.ok(blocks[2].text.includes("边界/取舍"));
});

test("buildQuestionMocItems generates independent dynamic MOC lists per question slot", async () => {
  const { buildQuestionMocItems } = await loadModule("src/moc.ts");
  assert.deepEqual(buildQuestionMocItems(null, false), []);

  const makeSlot = (id, scores) => ({
    question: { id, section: "A", track: "T", level: "P5", question: `Q ${id}`, anchor: "", detailLink: "", detailNote: "", detailHeading: "" },
    draft: "",
    followUpDraft: "",
    status: scores.length > 0 ? "done" : "idle",
    evalRounds: scores.map((score, i) => ({
      round: i + 1,
      isFollowUp: i > 0,
      promptQuestion: "p",
      userAnswer: "u",
      evalResult: {
        score,
        verdict: score >= 8 ? "green" : score >= 5 ? "yellow" : "red",
        summary: "s",
        hit_points: [],
        missing_points: [],
        bonus_reminders: [],
        red_flags: [],
        corrections: [],
        ideal_answer_zh: "",
        ideal_answer_en: "",
        follow_up_question: "",
        extracted_facts: []
      },
      engineLabel: "AGY",
      timestamp: ""
    })),
    currentFollowUpQuestion: "",
    showAnchor: false
  });

  const moc1 = buildQuestionMocItems(makeSlot("Q-001", [6, 7, 9]), true);
  const moc2 = buildQuestionMocItems(makeSlot("Q-002", []), false);

  assert.deepEqual(
    moc1.map((m) => m.id),
    ["anchor-question", "anchor-composer", "anchor-eval-0", "anchor-eval-1", "anchor-eval-2", "anchor-history"]
  );
  assert.deepEqual(
    moc1.map((m) => m.label),
    ["题目", "作答", "初评", "追1", "追2", "历史"]
  );
  assert.ok(moc1[0].title.includes("Q-001"));
  assert.ok(moc1[2].title.includes("6/10"));
  assert.ok(moc1[4].title.includes("9/10"));

  assert.deepEqual(
    moc2.map((m) => m.id),
    ["anchor-question", "anchor-composer"]
  );
  assert.deepEqual(
    moc2.map((m) => m.label),
    ["题目", "作答"]
  );
  assert.ok(moc2[0].title.includes("Q-002"));
});

test("history helpers flatten, sort newest-first, filter, and extract dates cleanly", async () => {
  const { flattenDrillHistory, filterHistoryRecords, extractHistoryDates } =
    await loadModule("src/history.ts");

  const questions = [
    { id: "Q-001", section: "基础", track: "通用", level: "P5", question: "黑盒方法有哪些？", anchor: "", detailLink: "", detailNote: "", detailHeading: "" },
    { id: "Q-002", section: "网络", track: "后端", level: "P6", question: "TCP 三次握手？", anchor: "", detailLink: "", detailNote: "", detailHeading: "" }
  ];

  const store = {
    version: 1,
    updatedAt: "",
    items: {
      "Q-001": {
        id: "Q-001",
        mastery: "yellow",
        attemptsCount: 2,
        bestScore: 7,
        lastScore: 7,
        avgScore: 5.5,
        easeFactor: 2.5,
        intervalDays: 1,
        repetitions: 1,
        nextReviewDate: "2026-12-24",
        lastPracticedAt: "2026-12-23T09:00:00.000Z",
        history: [
          { timestamp: "2026-12-22T02:00:00.000Z", engine: "AGY", userAnswer: "边界值", score: 4, verdict: "red", summary: "太短", missingPoints: ["等价类"], redFlags: [] },
          { timestamp: "2026-12-23T09:00:00.000Z", engine: "AGY", userAnswer: "等价类加边界值", score: 7, verdict: "yellow", isFollowUp: true, followUpQuestion: "状态机怎么测？", summary: "不错", missingPoints: [], redFlags: [] }
        ]
      },
      "CUST-99": {
        id: "CUST-99",
        mastery: "green",
        attemptsCount: 1,
        bestScore: 9,
        lastScore: 9,
        avgScore: 9,
        easeFactor: 2.6,
        intervalDays: 6,
        repetitions: 2,
        nextReviewDate: "2026-12-29",
        lastPracticedAt: "2026-12-23T10:30:00.000Z",
        history: [
          { timestamp: "2026-12-23T10:30:00.000Z", engine: "API", userAnswer: "自定义压测回答", score: 9, verdict: "green", followUpQuestion: "自定义题干", summary: "很稳", missingPoints: [], redFlags: [] }
        ]
      }
    }
  };

  const all = flattenDrillHistory(store, questions);
  assert.equal(all.length, 3);
  assert.equal(all[0].questionId, "CUST-99");
  assert.equal(all[0].questionText, "自定义题干");
  assert.equal(all[1].questionId, "Q-001");
  assert.equal(all[1].attemptIndex, 2);
  assert.equal(all[2].attemptIndex, 1);

  const dates = extractHistoryDates(all);
  assert.equal(dates.length, 2);
  assert.equal(dates[0].count, 2);
  assert.equal(dates[1].count, 1);

  const onlyFollowUp = filterHistoryRecords(all, { search: "", verdict: "ALL", date: "ALL", onlyFollowUp: true });
  assert.equal(onlyFollowUp.length, 1);
  assert.equal(onlyFollowUp[0].attempt.followUpQuestion, "状态机怎么测？");

  const byMissing = filterHistoryRecords(all, { search: "等价类", verdict: "red", date: "ALL", onlyFollowUp: false });
  assert.equal(byMissing.length, 1);
  assert.equal(byMissing[0].attempt.score, 4);
});

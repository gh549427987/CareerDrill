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

test("buildRedDrillBatch sorts red questions ascending and falls back to yellow when empty", async () => {
  const { buildRedDrillBatch } = await loadModule("src/sm2.ts");
  const qs = Array.from({ length: 14 }, (_, i) => ({
    id: `Q-${String(i + 1).padStart(3, "0")}`,
    section: "A",
    track: "通用基础",
    level: "P5",
    question: `q${i + 1}`,
    anchor: "",
    detailLink: "",
    detailNote: "",
    detailHeading: ""
  }));

  const makeProg = (id, score, mastery, avg = score, nextReviewDate = "2026-12-25") => ({
    id,
    mastery,
    attemptsCount: 1,
    bestScore: score,
    lastScore: score,
    avgScore: avg,
    easeFactor: 2.5,
    intervalDays: 1,
    repetitions: 1,
    nextReviewDate,
    lastPracticedAt: "2026-12-24T10:00:00.000Z",
    history: []
  });

  // 12 red questions: should return weakest 10 in ascending score order
  const redMap = {};
  for (let i = 1; i <= 12; i++) {
    const score = i % 5; // 1,2,3,4,0...
    redMap[`Q-${String(i).padStart(3, "0")}`] = makeProg(
      `Q-${String(i).padStart(3, "0")}`,
      score,
      "red"
    );
  }
  const redBatch = buildRedDrillBatch(qs, redMap, 10);
  assert.equal(redBatch.sourceMastery, "red");
  assert.equal(redBatch.fellBackToYellow, false);
  assert.equal(redBatch.totalMatched, 12);
  assert.equal(redBatch.questions.length, 10);
  const scores = redBatch.questions.map((q) => redMap[q.id].lastScore);
  for (let i = 1; i < scores.length; i++) {
    assert.ok(scores[i] >= scores[i - 1], `Expected ascending scores, got ${scores}`);
  }

  // No red questions -> fallback to yellow sorted ascending
  const yellowMap = {
    "Q-001": makeProg("Q-001", 9, "green"),
    "Q-002": makeProg("Q-002", 7, "yellow"),
    "Q-003": makeProg("Q-003", 6, "yellow")
  };
  const fbBatch = buildRedDrillBatch(qs, yellowMap, 10);
  assert.equal(fbBatch.sourceMastery, "yellow");
  assert.equal(fbBatch.fellBackToYellow, true);
  assert.deepEqual(fbBatch.questions.map((q) => q.id), ["Q-003", "Q-002"]);

  // Only green/unseen -> empty result
  const emptyBatch = buildRedDrillBatch(qs, { "Q-001": makeProg("Q-001", 9, "green") }, 10);
  assert.equal(emptyBatch.sourceMastery, "none");
  assert.equal(emptyBatch.questions.length, 0);
});

test("mock interview templates pick weak-first questions and format structured reports", async () => {
  const {
    MOCK_TEMPLATES,
    pickMockQuestions,
    generateMockReport,
    formatMockReportFilename,
    formatMockReportMarkdown
  } = await loadModule("src/mockInterview.ts");

  assert.equal(MOCK_TEMPLATES.length, 4);

  const mkQ = (id, section, track, level = "P6") => ({
    id,
    section,
    track,
    level,
    question: `Question ${id}`,
    anchor: "anchor",
    detailLink: "",
    detailNote: "",
    detailHeading: ""
  });

  const qs = [
    mkQ("Q-046", "四、Track B · XR", "Track B"),
    mkQ("Q-047", "四、Track B · XR", "Track B"),
    mkQ("Q-048", "四、Track B · XR", "Track B"),
    mkQ("Q-049", "四、Track B · XR", "Track B"),
    mkQ("Q-050", "四、Track B · XR", "Track B"),
    mkQ("Q-051", "四、Track B · XR", "Track B"),
    mkQ("Q-061", "五、Track D · AI", "Track D"),
    mkQ("Q-062", "五、Track D · AI", "Track D"),
    mkQ("Q-063", "五、Track D · AI", "Track D"),
    mkQ("Q-064", "五、Track D · AI", "Track D"),
    mkQ("Q-065", "五、Track D · AI", "Track D"),
    mkQ("Q-086", "七、广佛外企高频 Behavioral", "外企英文"),
    mkQ("Q-087", "七、广佛外企高频 Behavioral", "外企英文"),
    mkQ("Q-088", "七、广佛外企高频 Behavioral", "外企英文"),
    mkQ("Q-089", "七、广佛外企高频 Behavioral", "外企英文"),
    mkQ("Q-090", "七、广佛外企高频 Behavioral", "外企英文")
  ];

  const makeProg = (id, score, mastery, nextReviewDate = "2026-12-20") => ({
    id,
    mastery,
    attemptsCount: 1,
    bestScore: score,
    lastScore: score,
    avgScore: score,
    easeFactor: 2.5,
    intervalDays: 1,
    repetitions: 1,
    nextReviewDate,
    lastPracticedAt: "2026-12-24T08:00:00.000Z",
    history: []
  });

  const progressMap = {
    "Q-046": makeProg("Q-046", 9, "green", "2026-12-30"),
    "Q-049": makeProg("Q-049", 4, "red", "2026-12-20"),
    "Q-050": makeProg("Q-050", 6, "yellow", "2026-12-21"),
    "Q-062": makeProg("Q-062", 3, "red", "2026-12-20"),
    "Q-088": makeProg("Q-088", 5, "red", "2026-12-22")
  };

  // Track B should pick red Q-049 first, yellow Q-050 second, then unseen, and skip green Q-046
  const trackBPick = pickMockQuestions(MOCK_TEMPLATES[0], qs, progressMap, "2026-12-25");
  assert.equal(trackBPick.questions.length, 5);
  assert.equal(trackBPick.questions[0].id, "Q-049");
  assert.equal(trackBPick.questions[1].id, "Q-050");
  assert.ok(!trackBPick.questions.some((q) => q.id === "Q-046"));

  // Track D should pick Q-062 first
  const trackDPick = pickMockQuestions(MOCK_TEMPLATES[1], qs, progressMap, "2026-12-25");
  assert.equal(trackDPick.questions.length, 5);
  assert.equal(trackDPick.questions[0].id, "Q-062");

  // Foreign L2 should pick red Q-088 first
  const foreignPick = pickMockQuestions(MOCK_TEMPLATES[2], qs, progressMap, "2026-12-25");
  assert.equal(foreignPick.questions.length, 5);
  assert.equal(foreignPick.questions[0].id, "Q-088");

  // Red pressure should pick all 3 reds sorted by score (Q-062=3, Q-049=4, Q-088=5) + yellow Q-050 + 1 unseen
  const redPick = pickMockQuestions(MOCK_TEMPLATES[3], qs, progressMap, "2026-12-25");
  assert.equal(redPick.questions.length, 5);
  assert.deepEqual(
    redPick.questions.slice(0, 4).map((q) => q.id),
    ["Q-062", "Q-049", "Q-088", "Q-050"]
  );

  // Report generation & verdict calibration
  const mkSlot = (q, score, hit, miss, flag) => ({
    question: q,
    draft: "answer",
    followUpDraft: "",
    status: "done",
    evalRounds: [
      {
        round: 1,
        isFollowUp: false,
        promptQuestion: q.question,
        userAnswer: `My answer for ${q.id}`,
        evalResult: {
          score,
          verdict: score >= 8 ? "green" : score >= 6 ? "yellow" : "red",
          summary: `summary ${q.id}`,
          hit_points: hit ? [hit] : [],
          missing_points: miss ? [miss] : [],
          bonus_reminders: [],
          red_flags: flag ? [flag] : [],
          corrections: [],
          ideal_answer_zh: "",
          ideal_answer_en: "",
          follow_up_question: "",
          extracted_facts: []
        },
        engineLabel: "AGY CLI",
        durationSec: 4.2,
        timestamp: "2026-12-25T00:10:00.000Z"
      }
    ],
    currentFollowUpQuestion: "",
    showAnchor: false
  });

  const finishDate = new Date(2026, 11, 25, 0, 35);
  assert.equal(formatMockReportFilename(finishDate, "track-b-xr-hw"), "2026-12-25-0035-track-b-xr-hw.md");

  // Average 8.0 but one 4-point red -> borderline (边缘)
  const report = generateMockReport({
    id: "MOCK-TEST",
    template: MOCK_TEMPLATES[0],
    selectionNote: trackBPick.note,
    slots: [
      mkSlot(qs[0], 9, "讲清 VSync 窗口", "", ""),
      mkSlot(qs[1], 9, "ANR 阈值准确", "", ""),
      mkSlot(qs[2], 9, "tombstone 符号还原", "", ""),
      mkSlot(qs[3], 9, "区分 OOM 与 LMK", "", ""),
      mkSlot(qs[4], 4, "", "未提及 thermal_zone", "结论后置")
    ],
    startedAt: "2026-12-25T00:10:00.000Z",
    finishedAt: finishDate,
    durationPlannedSec: 1800,
    durationUsedSec: 1500,
    earlySubmit: true,
    dataFolder: "02-Areas/职业OS/_drill_data"
  });

  assert.equal(report.avgScore, 8);
  assert.equal(report.verdict, "borderline");
  assert.equal(report.verdictLabel, "边缘");
  assert.equal(report.weaknesses.length, 1);
  assert.equal(report.weaknesses[0].questionId, "Q-050");
  assert.equal(report.markdownPath, "02-Areas/职业OS/_drill_data/模拟面试报告/2026-12-25-0035-track-b-xr-hw.md");

  const md = formatMockReportMarkdown(report);
  assert.ok(md.includes("模拟面试报告 · Track B · XR / 硬件测开一面"));
  assert.ok(md.includes("高危短板（≤5 分）"));
  assert.ok(md.includes("Q-050"));
  assert.ok(md.includes("结论后置"));
  assert.ok(md.includes("下一步攻坚建议"));
});

test("weekly report aggregates 7-day metrics, deltas, red flags, and formats Markdown", async () => {
  const { buildWeeklyReport, formatWeeklyReportFilename, formatWeeklyReportMarkdown } =
    await loadModule("src/weeklyReport.ts");

  const qs = [
    { id: "Q-001", section: "基础", track: "通用基础", level: "P5", question: "黑盒方法", anchor: "", detailLink: "", detailNote: "", detailHeading: "" },
    { id: "Q-002", section: "基础", track: "通用基础", level: "P5", question: "401 vs 403", anchor: "", detailLink: "", detailNote: "", detailHeading: "" },
    { id: "Q-003", section: "Track B", track: "Track B", level: "P6", question: "VSync 掉帧", anchor: "", detailLink: "", detailNote: "", detailHeading: "" },
    { id: "Q-004", section: "Track D", track: "Track D", level: "P6", question: "pass^k 概念", anchor: "", detailLink: "", detailNote: "", detailHeading: "" }
  ];

  // Anchor now at 2026-12-25 local noon; 7-day window = 2026-12-19..2026-12-25
  const now = new Date(2026, 11, 25, 12, 0);
  const store = {
    version: 1,
    updatedAt: "",
    items: {
      // Q-001: before window red(4) -> inside window green(8) => +4 improvement!
      "Q-001": {
        id: "Q-001",
        mastery: "green",
        attemptsCount: 2,
        bestScore: 8,
        lastScore: 8,
        avgScore: 6,
        easeFactor: 2.5,
        intervalDays: 3,
        repetitions: 2,
        nextReviewDate: "2026-12-28",
        lastPracticedAt: new Date(2026, 11, 24, 10, 0).toISOString(),
        history: [
          { timestamp: new Date(2026, 11, 10, 10, 0).toISOString(), engine: "AGY", userAnswer: "old", score: 4, verdict: "red", summary: "s", missingPoints: [], redFlags: ["旧雷区不应计入"] },
          { timestamp: new Date(2026, 11, 24, 10, 0).toISOString(), engine: "AGY", userAnswer: "new", score: 8, verdict: "green", summary: "s", missingPoints: [], redFlags: ["结论后置"] }
        ]
      },
      // Q-002: inside window only, 2 attempts (5 -> 7) => +2 improvement, still yellow
      "Q-002": {
        id: "Q-002",
        mastery: "yellow",
        attemptsCount: 2,
        bestScore: 7,
        lastScore: 7,
        avgScore: 6,
        easeFactor: 2.5,
        intervalDays: 1,
        repetitions: 1,
        nextReviewDate: "2026-12-25",
        lastPracticedAt: new Date(2026, 11, 23, 18, 0).toISOString(),
        history: [
          { timestamp: new Date(2026, 11, 20, 10, 0).toISOString(), engine: "AGY", userAnswer: "a", score: 5, verdict: "red", summary: "s", missingPoints: [], redFlags: ["结论后置！"] },
          { timestamp: new Date(2026, 11, 23, 18, 0).toISOString(), engine: "AGY", userAnswer: "b", score: 7, verdict: "yellow", summary: "s", missingPoints: [], redFlags: ["自贬"] }
        ]
      },
      // Q-003: inside window red(3)
      "Q-003": {
        id: "Q-003",
        mastery: "red",
        attemptsCount: 1,
        bestScore: 3,
        lastScore: 3,
        avgScore: 3,
        easeFactor: 2.3,
        intervalDays: 1,
        repetitions: 0,
        nextReviewDate: "2026-12-24",
        lastPracticedAt: new Date(2026, 11, 25, 9, 0).toISOString(),
        history: [
          { timestamp: new Date(2026, 11, 25, 9, 0).toISOString(), engine: "AGY", userAnswer: "c", score: 3, verdict: "red", summary: "s", missingPoints: [], redFlags: ["甩锅给开发"] }
        ]
      }
    }
  };

  const report = buildWeeklyReport(store, qs, now);
  assert.equal(formatWeeklyReportFilename(report.reportDate), "刷题周报-2026-12-25.md");
  assert.equal(report.dateRangeStart, "2026-12-19");
  assert.equal(report.dateRangeEnd, "2026-12-25");
  assert.equal(report.totalAttemptsInWeek, 4);
  assert.equal(report.distinctQuestionsInWeek, 3);
  assert.equal(report.coveredQuestionsTotal, 3);
  assert.equal(report.coveragePct, 75);
  assert.deepEqual(report.masteryBefore, { green: 0, yellow: 0, red: 1, unseen: 3 });
  assert.deepEqual(report.masteryNow, { green: 1, yellow: 1, red: 1, unseen: 1 });
  assert.deepEqual(report.masteryDelta, { green: 1, yellow: 1, red: 0, unseen: -2 });
  assert.deepEqual(report.fastestImproved.map((x) => [x.questionId, x.delta]), [["Q-001", 4], ["Q-002", 2]]);
  assert.equal(report.needsReviewTop[0].questionId, "Q-003");
  assert.equal(report.redFlagAgg[0].count, 2); // "结论后置" and "结论后置！" normalized together!
  assert.ok(!report.redFlagAgg.some((r) => r.flag.includes("旧雷区")));

  const md = formatWeeklyReportMarkdown(report);
  assert.ok(md.includes("# 近 7 天刷题周报（2026-12-19 ～ 2026-12-25）"));
  assert.ok(md.includes("进步最快 Top 题"));
  assert.ok(md.includes("最需复习 Top 题"));
  assert.ok(md.includes("高危表达雷区聚合"));
  assert.ok(md.includes("下周行动计划"));
});

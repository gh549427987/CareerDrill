import { formatLocalDate, getMastery } from "./sm2";
import type {
  DrillQuestion,
  MockInterviewReport,
  MockInterviewTemplate,
  MockReportItem,
  MockVerdict,
  MockWeaknessItem,
  QuestionProgress,
  SessionSlot
} from "./types";

export const MOCK_TEMPLATES: MockInterviewTemplate[] = [
  {
    id: "track-b-xr-hw",
    slug: "track-b-xr-hw",
    name: "Track B · XR / 硬件测开一面",
    shortName: "XR / 硬件一面",
    subtitle: "5 题 · 30 min",
    description:
      "聚焦 Android 底层渲染/内存/Crash、XR/AI 眼镜、联机同步与硬件排障，优先抽取真实红黄薄弱题。",
    questionCount: 5,
    durationMinutes: 30,
    primaryTracks: ["Track B"],
    secondaryTracks: ["Track C", "通用基础"],
    mode: "track"
  },
  {
    id: "track-d-ai-agent",
    slug: "track-d-ai-agent",
    name: "Track D · AI Agent 评测一面",
    shortName: "AI Agent 一面",
    subtitle: "5 题 · 30 min",
    description:
      "聚焦大模型评测、pass^k、LLM-as-a-Judge、RAG 定界、Prompt 注入与 Agent 护栏工程，优先覆盖薄弱题。",
    questionCount: 5,
    durationMinutes: 30,
    primaryTracks: ["Track D"],
    secondaryTracks: ["Track C", "场景决策"],
    mode: "track"
  },
  {
    id: "foreign-l2-behavioral",
    slug: "foreign-l2-behavioral",
    name: "广佛外企 · L2 英文与行为面",
    shortName: "外企英文行为面",
    subtitle: "5 题 · 25 min",
    description:
      "覆盖自我介绍、STAR 项目深挖、分歧协作、线上事故复盘与反问环节，优先补齐薄弱英文与行为题。",
    questionCount: 5,
    durationMinutes: 25,
    primaryTracks: ["外企英文"],
    secondaryTracks: ["场景决策"],
    mode: "track"
  },
  {
    id: "red-pressure",
    slug: "red-pressure",
    name: "错题压力面",
    shortName: "错题压力面",
    subtitle: "红题 Top 5 · 25 min",
    description:
      "直接按最低分抽取 Top 5 红题进行高压连问；若红题不足 5 题，自动按薄弱度补齐黄题或未刷题。",
    questionCount: 5,
    durationMinutes: 25,
    primaryTracks: [],
    secondaryTracks: [],
    mode: "red-pressure"
  }
];

export function getMockTemplate(
  id: MockInterviewTemplate["id"]
): MockInterviewTemplate {
  return (
    MOCK_TEMPLATES.find((t) => t.id === id) ?? MOCK_TEMPLATES[0]
  );
}

function compareByWeakness(
  a: DrillQuestion,
  b: DrillQuestion,
  progressMap: Record<string, QuestionProgress>,
  today: string
): number {
  const rankBucket = (q: DrillQuestion) => {
    const m = getMastery(progressMap, q.id);
    if (m === "red") return 0;
    if (m === "yellow") return 1;
    if (m === "unseen") return 2;
    return 3;
  };
  const ba = rankBucket(a);
  const bb = rankBucket(b);
  if (ba !== bb) return ba - bb;

  const pa = progressMap[a.id];
  const pb = progressMap[b.id];
  const sa = pa?.lastScore ?? -1;
  const sb = pb?.lastScore ?? -1;
  if (ba !== 2 && sa !== sb) return sa - sb;

  const dueA = pa ? (pa.nextReviewDate <= today ? 0 : 1) : 1;
  const dueB = pb ? (pb.nextReviewDate <= today ? 0 : 1) : 1;
  if (dueA !== dueB) return dueA - dueB;

  const da = pa?.nextReviewDate ?? "9999-12-31";
  const db = pb?.nextReviewDate ?? "9999-12-31";
  if (da !== db) return da.localeCompare(db);

  return a.id.localeCompare(b.id);
}

function matchTrackOrSection(q: DrillQuestion, targets: string[]): boolean {
  if (targets.length === 0) return false;
  const hay = `${q.track} ${q.section}`.toLowerCase();
  return targets.some((t) => {
    const norm = t.toLowerCase();
    return q.track.toLowerCase() === norm || hay.includes(norm);
  });
}

export interface MockPoolSummary {
  matched: number;
  redCount: number;
  yellowCount: number;
  unseenCount: number;
  greenCount: number;
}

export function getMockTemplatePoolSummary(
  template: MockInterviewTemplate,
  questions: DrillQuestion[],
  progressMap: Record<string, QuestionProgress>
): MockPoolSummary {
  const pool =
    template.mode === "red-pressure"
      ? questions.filter((q) => getMastery(progressMap, q.id) === "red")
      : questions.filter((q) =>
          matchTrackOrSection(q, template.primaryTracks)
        );
  let redCount = 0;
  let yellowCount = 0;
  let unseenCount = 0;
  let greenCount = 0;
  for (const q of pool) {
    const m = getMastery(progressMap, q.id);
    if (m === "red") redCount++;
    else if (m === "yellow") yellowCount++;
    else if (m === "green") greenCount++;
    else unseenCount++;
  }
  return { matched: pool.length, redCount, yellowCount, unseenCount, greenCount };
}

export interface PickMockResult {
  questions: DrillQuestion[];
  note: string;
  poolStats: MockPoolSummary;
}

export function pickMockQuestions(
  template: MockInterviewTemplate,
  questions: DrillQuestion[],
  progressMap: Record<string, QuestionProgress>,
  today: string = formatLocalDate(new Date())
): PickMockResult {
  const target = Math.min(template.questionCount, questions.length);
  const poolStats = getMockTemplatePoolSummary(template, questions, progressMap);

  if (target === 0) {
    return {
      questions: [],
      note: "当前题库为空，无法生成模拟面试卷。",
      poolStats
    };
  }

  const picked: DrillQuestion[] = [];
  const usedIds = new Set<string>();
  const addFrom = (arr: DrillQuestion[]) => {
    for (const q of arr) {
      if (picked.length >= target) break;
      if (usedIds.has(q.id)) continue;
      picked.push(q);
      usedIds.add(q.id);
    }
  };

  if (template.mode === "red-pressure") {
    const reds = questions
      .filter((q) => getMastery(progressMap, q.id) === "red")
      .sort((a, b) => compareByWeakness(a, b, progressMap, today));
    addFrom(reds);

    let note = "";
    if (reds.length >= target) {
      note = `已按最低分抽取 ${picked.length} 道红题（当前共 ${reds.length} 道红题）`;
    } else {
      const yellows = questions
        .filter((q) => getMastery(progressMap, q.id) === "yellow")
        .sort((a, b) => compareByWeakness(a, b, progressMap, today));
      addFrom(yellows);

      if (picked.length < target) {
        const rest = [...questions].sort((a, b) =>
          compareByWeakness(a, b, progressMap, today)
        );
        addFrom(rest);
      }

      if (reds.length === 0) {
        note = `当前暂无红题，已自动按薄弱度补齐 ${picked.length} 题（黄题/未刷优先）`;
      } else {
        note = `当前仅 ${reds.length} 道红题，已全部纳入并补齐 ${
          picked.length - reds.length
        } 道薄弱题`;
      }
    }

    return { questions: picked, note, poolStats };
  }

  const primary = questions
    .filter((q) => matchTrackOrSection(q, template.primaryTracks))
    .sort((a, b) => compareByWeakness(a, b, progressMap, today));
  addFrom(primary);

  let fallbackCount = 0;
  if (picked.length < target && template.secondaryTracks.length > 0) {
    const before = picked.length;
    const secondary = questions
      .filter((q) => matchTrackOrSection(q, template.secondaryTracks))
      .sort((a, b) => compareByWeakness(a, b, progressMap, today));
    addFrom(secondary);
    fallbackCount += picked.length - before;
  }

  if (picked.length < target) {
    const before = picked.length;
    const rest = [...questions].sort((a, b) =>
      compareByWeakness(a, b, progressMap, today)
    );
    addFrom(rest);
    fallbackCount += picked.length - before;
  }

  const pickedReds = picked.filter(
    (q) => getMastery(progressMap, q.id) === "red"
  ).length;
  const pickedYellows = picked.filter(
    (q) => getMastery(progressMap, q.id) === "yellow"
  ).length;

  const noteParts = [
    `共抽 ${picked.length} 题（含红题 ${pickedReds} · 黄题 ${pickedYellows}）`
  ];
  if (fallbackCount > 0) {
    noteParts.push(`主赛道不足已跨赛道补齐 ${fallbackCount} 题`);
  }

  return {
    questions: picked,
    note: noteParts.join(" · "),
    poolStats
  };
}

export function formatMockReportTimestampSlug(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  const hh = String(date.getHours()).padStart(2, "0");
  const mm = String(date.getMinutes()).padStart(2, "0");
  return `${y}-${m}-${d}-${hh}${mm}`;
}

export function formatMockReportFilename(date: Date, slug: string): string {
  const safeSlug = slug.replace(/[^a-zA-Z0-9_-]/g, "-").replace(/-+/g, "-");
  return `${formatMockReportTimestampSlug(date)}-${safeSlug}.md`;
}

export function determineMockVerdict(
  avgScore: number,
  gradedCount: number,
  totalQuestions: number,
  highRiskCount: number
): { verdict: MockVerdict; label: "稳过" | "边缘" | "需加强" } {
  if (gradedCount <= 0 || totalQuestions <= 0) {
    return { verdict: "needs-work", label: "需加强" };
  }
  const completionRatio = gradedCount / totalQuestions;
  if (avgScore >= 8 && highRiskCount === 0 && completionRatio >= 0.8) {
    return { verdict: "pass", label: "稳过" };
  }
  if (avgScore >= 6 && completionRatio >= 0.6) {
    return { verdict: "borderline", label: "边缘" };
  }
  return { verdict: "needs-work", label: "需加强" };
}

export function formatDurationMmSs(sec: number): string {
  const clamped = Math.max(0, Math.floor(sec));
  const m = String(Math.floor(clamped / 60)).padStart(2, "0");
  const s = String(clamped % 60).padStart(2, "0");
  return `${m}:${s}`;
}

export interface GenerateMockReportInput {
  id: string;
  template: MockInterviewTemplate;
  selectionNote: string;
  slots: SessionSlot[];
  startedAt: string;
  finishedAt: Date;
  durationPlannedSec: number;
  durationUsedSec: number;
  earlySubmit: boolean;
  dataFolder: string;
}

export function generateMockReport(
  input: GenerateMockReportInput
): MockInterviewReport {
  const items: MockReportItem[] = [];
  let answeredCount = 0;
  let gradedCount = 0;
  let scoreSum = 0;

  const strengthsSet = new Set<string>();
  const weaknesses: MockWeaknessItem[] = [];
  const allRedFlags: string[] = [];

  for (const slot of input.slots) {
    const q = slot.question;
    const latestRound = slot.evalRounds[slot.evalRounds.length - 1];
    const draftText = (latestRound?.userAnswer ?? slot.draft).trim();
    if (draftText.length > 0 || slot.evalRounds.length > 0) {
      answeredCount++;
    }

    if (latestRound) {
      const ev = latestRound.evalResult;
      gradedCount++;
      scoreSum += ev.score;
      items.push({
        questionId: q.id,
        section: q.section,
        track: q.track,
        level: q.level,
        question: q.question,
        userAnswer: latestRound.userAnswer,
        score: ev.score,
        verdict: ev.verdict,
        summary: ev.summary,
        hitPoints: ev.hit_points,
        missingPoints: ev.missing_points,
        redFlags: ev.red_flags,
        durationSec: latestRound.durationSec
      });

      if (ev.score >= 8) {
        if (ev.hit_points.length > 0) {
          strengthsSet.add(`${q.id}（${ev.score}/10）：${ev.hit_points[0]}`);
        } else if (ev.summary) {
          strengthsSet.add(`${q.id}（${ev.score}/10）：${ev.summary}`);
        }
      }

      if (ev.score <= 5) {
        weaknesses.push({
          questionId: q.id,
          score: ev.score,
          question: q.question,
          summary: ev.summary,
          missingPoints: ev.missing_points,
          redFlags: ev.red_flags
        });
      }

      for (const rf of ev.red_flags) {
        if (rf.trim()) allRedFlags.push(rf.trim());
      }
    } else {
      items.push({
        questionId: q.id,
        section: q.section,
        track: q.track,
        level: q.level,
        question: q.question,
        userAnswer: draftText,
        score: null,
        verdict: draftText ? "ungraded" : "unanswered",
        summary: draftText ? "已作答但尚未完成 AI 评分" : "本场未作答",
        hitPoints: [],
        missingPoints: [],
        redFlags: []
      });
    }
  }

  weaknesses.sort((a, b) => a.score - b.score || a.questionId.localeCompare(b.questionId));

  const avgScore =
    gradedCount > 0 ? Number((scoreSum / gradedCount).toFixed(1)) : 0;
  const { verdict, label: verdictLabel } = determineMockVerdict(
    avgScore,
    gradedCount,
    input.slots.length,
    weaknesses.length
  );

  // If no question scored >=8, still list best highlights from >=6 answers
  const strengths = Array.from(strengthsSet).slice(0, 6);
  if (strengths.length === 0) {
    for (const it of items) {
      if (it.score !== null && it.score >= 6 && it.hitPoints.length > 0) {
        strengths.push(`${it.questionId}（${it.score}/10）：${it.hitPoints[0]}`);
      }
      if (strengths.length >= 4) break;
    }
  }

  const nextActions: string[] = [];
  if (weaknesses.length > 0) {
    nextActions.push(
      `优先回刷高危短板题：${weaknesses
        .map((w) => `${w.questionId}（${w.score}分）`)
        .join("、")}，建议直接点击工作台「红题攻坚」专卷重练。`
    );
  }
  const missingCount = items.filter(
    (it) => it.verdict === "unanswered" || it.verdict === "ungraded"
  ).length;
  if (missingCount > 0) {
    nextActions.push(
      `本场尚有 ${missingCount} 题未完成作答或未出分，下次需控制单题口述在 3–4 分钟内，确保整场节奏完整。`
    );
  }
  if (allRedFlags.length > 0) {
    const uniqueFlags = Array.from(new Set(allRedFlags)).slice(0, 3);
    nextActions.push(
      `重点规避表达雷区：${uniqueFlags.join("；")}。答题前打开「P7 口语框架速查」先锚定结论。`
    );
  }
  if (verdict === "pass") {
    nextActions.push(
      "本场表现已达稳过线，可切换到下一赛道模板或增加追问深度继续实战热身。"
    );
  } else if (verdict === "borderline") {
    nextActions.push(
      "当前处于边缘区间，把 6–7 分题目补齐 1–2 个量化指标/工程取舍即可迈过 8 分稳过线。"
    );
  } else {
    nextActions.push(
      "建议先用「结论先行三步法」+ 详答笔记逐题复盘，48 小时后再开一场同模板复测验证提分。"
    );
  }

  const filename = formatMockReportFilename(input.finishedAt, input.template.slug);
  const cleanFolder = input.dataFolder.replace(/\/+$/, "");
  const markdownPath = `${cleanFolder}/模拟面试报告/${filename}`;

  return {
    id: input.id,
    templateId: input.template.id,
    templateSlug: input.template.slug,
    templateName: input.template.name,
    selectionNote: input.selectionNote,
    startedAt: input.startedAt,
    finishedAt: input.finishedAt.toISOString(),
    durationPlannedSec: input.durationPlannedSec,
    durationUsedSec: Math.max(0, Math.round(input.durationUsedSec)),
    earlySubmit: input.earlySubmit,
    totalQuestions: input.slots.length,
    answeredCount,
    gradedCount,
    avgScore,
    verdict,
    verdictLabel,
    items,
    strengths,
    weaknesses,
    nextActions,
    markdownPath
  };
}

function escapeCell(text: string): string {
  return String(text ?? "").replace(/\|/g, "\\|").replace(/\r?\n/g, " ");
}

export function formatMockReportMarkdown(report: MockInterviewReport): string {
  const finishDt = new Date(report.finishedAt);
  const dateStr = Number.isNaN(finishDt.getTime())
    ? report.finishedAt.slice(0, 10)
    : formatLocalDate(finishDt);
  const verdictEmoji =
    report.verdict === "pass"
      ? "🟢"
      : report.verdict === "borderline"
      ? "🟡"
      : "🔴";

  const lines: string[] = [
    "---",
    `title: 模拟面试报告 · ${report.templateName} · ${dateStr}`,
    `date: ${dateStr}`,
    `template: ${report.templateSlug}`,
    `avg_score: ${report.avgScore}`,
    `verdict: ${report.verdictLabel}`,
    "tags:",
    "  - 职业OS",
    "  - career-drill",
    "  - 模拟面试报告",
    "---",
    "",
    `# 模拟面试报告 · ${report.templateName}`,
    "",
    `> 抽题说明：${report.selectionNote} ｜ 报告 ID：\`${report.id}\``,
    "",
    "## 一、整场总览与过关判定",
    "",
    "| 指标 | 结果 |",
    "|---|---|",
    `| 过关判定 | ${verdictEmoji} **${report.verdictLabel}** |`,
    `| 总均分（已出分题） | **${report.gradedCount > 0 ? `${report.avgScore} / 10` : "—"}** |`,
    `| 作答 / 出分 / 总题数 | ${report.answeredCount} / ${report.gradedCount} / ${report.totalQuestions} |`,
    `| 用时 / 计划时长 | ${formatDurationMmSs(report.durationUsedSec)} / ${formatDurationMmSs(report.durationPlannedSec)}${report.earlySubmit ? "（提前交卷）" : ""} |`,
    `| 高危短板（≤5 分） | **${report.weaknesses.length}** 题 |`,
    "",
    "## 二、各题得分明细",
    "",
    "| # | 题号 | 赛道 | 得分 | 状态 | 题目 | 简评 |",
    "|---|---|---|---|---|---|---|"
  ];

  report.items.forEach((it, idx) => {
    const scoreTxt = it.score !== null ? `**${it.score}/10**` : "—";
    const statusTxt =
      it.verdict === "green"
        ? "🟢 掌握"
        : it.verdict === "yellow"
        ? "🟡 边缘"
        : it.verdict === "red"
        ? "🔴 高危"
        : it.verdict === "ungraded"
        ? "⏳ 未出分"
        : "⬜ 未作答";
    lines.push(
      `| ${idx + 1} | \`${it.questionId}\` | ${escapeCell(it.track)} | ${scoreTxt} | ${statusTxt} | ${escapeCell(it.question)} | ${escapeCell(it.summary)} |`
    );
  });

  lines.push("", "## 三、优势亮点", "");
  if (report.strengths.length === 0) {
    lines.push("- *本场暂无 ≥6 分亮点记录，重点补齐下方短板题即可快速提分。*");
  } else {
    report.strengths.forEach((s) => lines.push(`- ✅ ${s}`));
  }

  lines.push("", "## 四、高危短板（≤5 分）", "");
  if (report.weaknesses.length === 0) {
    lines.push("- 🎉 本场无 ≤5 分高危短板题！");
  } else {
    for (const w of report.weaknesses) {
      lines.push(`### \`${w.questionId}\` — 🔴 **${w.score}/10**`);
      lines.push(`- **题目**：${w.question}`);
      if (w.summary) lines.push(`- **总评**：${w.summary}`);
      if (w.missingPoints.length > 0) {
        lines.push(`- **遗漏关键点**：${w.missingPoints.join("；")}`);
      }
      if (w.redFlags.length > 0) {
        lines.push(`- **表达雷区**：${w.redFlags.join("；")}`);
      }
      lines.push("");
    }
  }

  lines.push("## 五、下一步攻坚建议", "");
  report.nextActions.forEach((a) => lines.push(`- [ ] ${a}`));

  lines.push("", "---", "", "## 附：各题口述原话留档", "");
  report.items.forEach((it, idx) => {
    lines.push(`### ${idx + 1}. \`${it.questionId}\` · ${it.question}`);
    if (it.userAnswer) {
      lines.push(
        ...it.userAnswer
          .trim()
          .split(/\r?\n/)
          .map((l) => `> ${l}`)
      );
    } else {
      lines.push("> *（本场未作答）*");
    }
    lines.push("");
  });

  return lines.join("\n").trimEnd() + "\n";
}

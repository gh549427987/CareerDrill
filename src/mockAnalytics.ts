import type { MockInterviewReport } from "./types";

export interface MockVerdictCounts {
  pass: number;
  borderline: number;
  needsWork: number;
}

export interface MockTemplateReadiness {
  templateId: string;
  templateName: string;
  sessionsCount: number;
  avgScore: number | null;
  bestScore: number | null;
  passCount: number;
}

export interface MockRedFlagStat {
  label: string;
  normalizedKey: string;
  count: number;
  questionIds: string[];
}

export interface MockReadinessStats {
  totalSessions: number;
  verdictCounts: MockVerdictCounts;
  overallAvgScore: number | null;
  bestScore: number | null;
  latestScore: number | null;
  recentTrendDelta: number | null;
  avgSecPerQuestion: number | null;
  byTemplate: MockTemplateReadiness[];
  topRedFlags: MockRedFlagStat[];
}

export interface MockReadinessOptions {
  topRedFlags?: number;
  recentWindow?: number;
}

const TRAILING_PUNCT_RE = /[。！!.,，;；:：]+$/u;

function round1(value: number): number {
  return Number(value.toFixed(1));
}

function clampTopN(raw: unknown): number {
  if (typeof raw !== "number" || !Number.isFinite(raw)) return 5;
  return Math.min(20, Math.max(1, Math.floor(raw)));
}

function cleanDisplayText(raw: unknown): string {
  return String(raw ?? "")
    .normalize("NFKC")
    .replace(/\s+/g, " ")
    .trim()
    .replace(TRAILING_PUNCT_RE, "")
    .trim();
}

export function normalizeRedFlagKey(raw: string): string {
  return cleanDisplayText(raw).toLowerCase();
}

export function formatDurationPerQuestion(sec: number | null): string {
  if (sec === null || !Number.isFinite(sec) || sec <= 0) return "—";
  const total = Math.round(sec);
  if (total < 60) return `${total}s`;
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}m ${s}s`;
}

function parseTimestamp(raw: unknown): number {
  if (typeof raw !== "string" || !raw.trim()) return Number.NEGATIVE_INFINITY;
  const ms = Date.parse(raw);
  return Number.isFinite(ms) ? ms : Number.NEGATIVE_INFINITY;
}

function extractValidScore(report: MockInterviewReport): number | null {
  if (typeof report.avgScore !== "number" || !Number.isFinite(report.avgScore)) {
    return null;
  }
  if (report.avgScore < 0 || report.avgScore > 10) return null;
  if (
    typeof report.gradedCount === "number" &&
    Number.isFinite(report.gradedCount) &&
    report.gradedCount <= 0
  ) {
    return null;
  }
  return report.avgScore;
}

function getPositiveFinite(raw: unknown): number | null {
  if (typeof raw !== "number" || !Number.isFinite(raw) || raw <= 0) return null;
  return raw;
}

function getQuestionDenominator(report: MockInterviewReport): number {
  const graded = getPositiveFinite(report.gradedCount);
  if (graded !== null) return Math.floor(graded);
  const answered = getPositiveFinite(report.answeredCount);
  if (answered !== null) return Math.floor(answered);
  return 0;
}

/**
 * Pure aggregator for Mock Interview Readiness displayed inside AnalyticsTab.
 * Zero IO / zero DOM / zero React dependencies.
 */
export function computeMockReadiness(
  reports: readonly MockInterviewReport[] | null | undefined,
  options?: MockReadinessOptions
): MockReadinessStats {
  const topN = clampTopN(options?.topRedFlags);

  if (!Array.isArray(reports) || reports.length === 0) {
    return {
      totalSessions: 0,
      verdictCounts: { pass: 0, borderline: 0, needsWork: 0 },
      overallAvgScore: null,
      bestScore: null,
      latestScore: null,
      recentTrendDelta: null,
      avgSecPerQuestion: null,
      byTemplate: [],
      topRedFlags: []
    };
  }

  const validIndexed: Array<{
    report: MockInterviewReport;
    ts: number;
    idx: number;
  }> = [];

  for (let i = 0; i < reports.length; i++) {
    const entry = reports[i];
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) continue;
    validIndexed.push({
      report: entry,
      ts: parseTimestamp(entry.finishedAt),
      idx: i
    });
  }

  if (validIndexed.length === 0) {
    return {
      totalSessions: 0,
      verdictCounts: { pass: 0, borderline: 0, needsWork: 0 },
      overallAvgScore: null,
      bestScore: null,
      latestScore: null,
      recentTrendDelta: null,
      avgSecPerQuestion: null,
      byTemplate: [],
      topRedFlags: []
    };
  }

  // Sort descending by finishedAt; unparseable timestamps fall to the end
  validIndexed.sort((a, b) => {
    if (a.ts !== b.ts) return b.ts - a.ts;
    return a.idx - b.idx;
  });

  const verdictCounts: MockVerdictCounts = {
    pass: 0,
    borderline: 0,
    needsWork: 0
  };

  let overallScoreSum = 0;
  let overallScoreCount = 0;
  let bestScoreRaw: number | null = null;
  const recentValidScores: number[] = [];

  // Duration primary (durationUsedSec / gradedCount||answeredCount) & fallback (items[].durationSec)
  let totalSessionDurationSec = 0;
  let totalSessionQuestionCount = 0;
  let itemDurationSumSec = 0;
  let itemDurationCount = 0;

  const templateMap = new Map<
    string,
    {
      templateId: string;
      templateName: string;
      sessionsCount: number;
      scoreSum: number;
      scoreCount: number;
      bestScoreRaw: number | null;
      passCount: number;
    }
  >();

  const redFlagMap = new Map<
    string,
    {
      label: string;
      normalizedKey: string;
      count: number;
      questionIds: Set<string>;
    }
  >();

  for (const { report } of validIndexed) {
    if (report.verdict === "pass") verdictCounts.pass++;
    else if (report.verdict === "borderline") verdictCounts.borderline++;
    else if (report.verdict === "needs-work") verdictCounts.needsWork++;

    const score = extractValidScore(report);
    if (score !== null) {
      overallScoreSum += score;
      overallScoreCount++;
      if (bestScoreRaw === null || score > bestScoreRaw) bestScoreRaw = score;
      recentValidScores.push(score);
    }

    const usedSec = getPositiveFinite(report.durationUsedSec);
    const denom = getQuestionDenominator(report);
    if (usedSec !== null && denom > 0) {
      totalSessionDurationSec += usedSec;
      totalSessionQuestionCount += denom;
    }

    const tplIdRaw =
      typeof report.templateId === "string" && report.templateId.trim()
        ? report.templateId.trim()
        : "unknown";
    const tplNameRaw =
      typeof report.templateName === "string" && report.templateName.trim()
        ? report.templateName.trim()
        : tplIdRaw;

    let tplAgg = templateMap.get(tplIdRaw);
    if (!tplAgg) {
      tplAgg = {
        templateId: tplIdRaw,
        templateName: tplNameRaw,
        sessionsCount: 0,
        scoreSum: 0,
        scoreCount: 0,
        bestScoreRaw: null,
        passCount: 0
      };
      templateMap.set(tplIdRaw, tplAgg);
    }
    tplAgg.sessionsCount++;
    if (report.verdict === "pass") tplAgg.passCount++;
    if (score !== null) {
      tplAgg.scoreSum += score;
      tplAgg.scoreCount++;
      if (tplAgg.bestScoreRaw === null || score > tplAgg.bestScoreRaw) {
        tplAgg.bestScoreRaw = score;
      }
    }

    const items = Array.isArray(report.items) ? report.items : [];
    for (const item of items) {
      if (!item || typeof item !== "object") continue;

      const itemDur = getPositiveFinite(item.durationSec);
      if (itemDur !== null) {
        itemDurationSumSec += itemDur;
        itemDurationCount++;
      }

      const flags = Array.isArray(item.redFlags) ? item.redFlags : [];
      const qid =
        typeof item.questionId === "string" ? item.questionId.trim() : "";
      const seenKeysInItem = new Set<string>();

      for (const rawFlag of flags) {
        if (typeof rawFlag !== "string") continue;
        const display = cleanDisplayText(rawFlag);
        const key = display.toLowerCase();
        if (!key || seenKeysInItem.has(key)) continue;
        seenKeysInItem.add(key);

        let flagAgg = redFlagMap.get(key);
        if (!flagAgg) {
          flagAgg = {
            label: display,
            normalizedKey: key,
            count: 0,
            questionIds: new Set<string>()
          };
          redFlagMap.set(key, flagAgg);
        }
        flagAgg.count++;
        if (qid) flagAgg.questionIds.add(qid);
      }
    }
  }

  const latestScore =
    recentValidScores.length > 0 ? round1(recentValidScores[0]) : null;
  const previousScore =
    recentValidScores.length > 1 ? round1(recentValidScores[1]) : null;
  const recentTrendDelta =
    latestScore !== null && previousScore !== null
      ? round1(latestScore - previousScore)
      : null;

  let avgSecPerQuestion: number | null = null;
  if (totalSessionDurationSec > 0 && totalSessionQuestionCount > 0) {
    avgSecPerQuestion = round1(
      totalSessionDurationSec / totalSessionQuestionCount
    );
  } else if (itemDurationSumSec > 0 && itemDurationCount > 0) {
    avgSecPerQuestion = round1(itemDurationSumSec / itemDurationCount);
  }

  const byTemplate: MockTemplateReadiness[] = Array.from(templateMap.values())
    .map((agg) => ({
      templateId: agg.templateId,
      templateName: agg.templateName,
      sessionsCount: agg.sessionsCount,
      avgScore:
        agg.scoreCount > 0 ? round1(agg.scoreSum / agg.scoreCount) : null,
      bestScore: agg.bestScoreRaw !== null ? round1(agg.bestScoreRaw) : null,
      passCount: agg.passCount
    }))
    .sort((a, b) => {
      if (b.sessionsCount !== a.sessionsCount) {
        return b.sessionsCount - a.sessionsCount;
      }
      return a.templateId.localeCompare(b.templateId);
    });

  const topRedFlags: MockRedFlagStat[] = Array.from(redFlagMap.values())
    .map((agg) => ({
      label: agg.label,
      normalizedKey: agg.normalizedKey,
      count: agg.count,
      questionIds: Array.from(agg.questionIds).sort((a, b) =>
        a.localeCompare(b)
      )
    }))
    .sort((a, b) => {
      if (b.count !== a.count) return b.count - a.count;
      return a.label.localeCompare(b.label);
    })
    .slice(0, topN);

  return {
    totalSessions: validIndexed.length,
    verdictCounts,
    overallAvgScore:
      overallScoreCount > 0 ? round1(overallScoreSum / overallScoreCount) : null,
    bestScore: bestScoreRaw !== null ? round1(bestScoreRaw) : null,
    latestScore,
    recentTrendDelta,
    avgSecPerQuestion,
    byTemplate,
    topRedFlags
  };
}

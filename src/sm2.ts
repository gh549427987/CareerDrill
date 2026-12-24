import type {
  DrillAttempt,
  DrillQuestion,
  Mastery,
  PickMode,
  QuestionProgress
} from "./types";

export function formatLocalDate(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function addDays(dateStr: string, days: number): string {
  const [y, m, d] = dateStr.split("-").map(Number);
  const dt = new Date(y, (m || 1) - 1, d || 1);
  dt.setDate(dt.getDate() + days);
  return formatLocalDate(dt);
}

export function scoreToMastery(score: number): Mastery {
  if (score >= 8) return "green";
  if (score >= 6) return "yellow";
  return "red";
}

export function updateProgress(
  prev: QuestionProgress | undefined,
  questionId: string,
  score: number,
  attempt: DrillAttempt,
  now: Date = new Date()
): QuestionProgress {
  const clamped = Math.max(0, Math.min(10, Math.round(score)));
  const quality = Math.round((clamped / 10) * 5); // 0..5
  const today = formatLocalDate(now);

  let easeFactor = prev?.easeFactor ?? 2.5;
  let intervalDays = prev?.intervalDays ?? 0;
  let repetitions = prev?.repetitions ?? 0;

  if (quality < 3) {
    repetitions = 0;
    intervalDays = 1;
  } else {
    if (repetitions === 0) {
      intervalDays = 1;
    } else if (repetitions === 1) {
      intervalDays = 3;
    } else {
      intervalDays = Math.max(1, Math.round(intervalDays * easeFactor));
    }
    repetitions += 1;
  }

  easeFactor =
    easeFactor + (0.1 - (5 - quality) * (0.08 + (5 - quality) * 0.02));
  easeFactor = Math.max(1.3, Number(easeFactor.toFixed(2)));

  // Extra safety: red items always come back tomorrow
  if (clamped <= 5) {
    intervalDays = 1;
  } else if (clamped === 6 || clamped === 7) {
    intervalDays = Math.min(intervalDays, 3);
  }

  const history = [...(prev?.history ?? []), attempt].slice(-30);
  const attemptsCount = (prev?.attemptsCount ?? 0) + 1;
  const bestScore = Math.max(prev?.bestScore ?? 0, clamped);
  const prevTotal = (prev?.avgScore ?? 0) * (prev?.attemptsCount ?? 0);
  const avgScore = Number(((prevTotal + clamped) / attemptsCount).toFixed(2));

  return {
    id: questionId,
    mastery: scoreToMastery(clamped),
    attemptsCount,
    bestScore,
    lastScore: clamped,
    avgScore,
    easeFactor,
    intervalDays,
    repetitions,
    nextReviewDate: addDays(today, intervalDays),
    lastPracticedAt: attempt.timestamp,
    history
  };
}

export function getMastery(
  progressMap: Record<string, QuestionProgress>,
  id: string
): Mastery {
  return progressMap[id]?.mastery ?? "unseen";
}

export function pickNextQuestion(
  questions: DrillQuestion[],
  progressMap: Record<string, QuestionProgress>,
  mode: PickMode,
  currentId?: string,
  today: string = formatLocalDate(new Date())
): DrillQuestion | undefined {
  if (questions.length === 0) return undefined;
  if (questions.length === 1) return questions[0];

  const candidates =
    currentId && questions.length > 1
      ? questions.filter((q) => q.id !== currentId)
      : questions;

  if (mode === "sequential") {
    if (!currentId) return questions[0];
    const idx = questions.findIndex((q) => q.id === currentId);
    return questions[(idx + 1) % questions.length];
  }

  if (mode === "random") {
    return candidates[Math.floor(Math.random() * candidates.length)];
  }

  // Smart SM-2 scheduling:
  // 0: due/overdue red
  // 1: due/overdue yellow
  // 2: unseen
  // 3: due/overdue green
  // 4: not-yet-due red
  // 5: not-yet-due yellow
  // 6: not-yet-due green
  const scored = candidates.map((q) => {
    const p = progressMap[q.id];
    const mastery: Mastery = p?.mastery ?? "unseen";
    const isDue = p ? p.nextReviewDate <= today : false;
    let bucket = 2;
    if (mastery === "unseen") {
      bucket = 2;
    } else if (isDue && mastery === "red") {
      bucket = 0;
    } else if (isDue && mastery === "yellow") {
      bucket = 1;
    } else if (isDue && mastery === "green") {
      bucket = 3;
    } else if (mastery === "red") {
      bucket = 4;
    } else if (mastery === "yellow") {
      bucket = 5;
    } else {
      bucket = 6;
    }
    return {
      q,
      bucket,
      lastScore: p?.lastScore ?? -1,
      nextDate: p?.nextReviewDate ?? "9999-12-31",
      tie: q.id
    };
  });

  scored.sort((a, b) => {
    if (a.bucket !== b.bucket) return a.bucket - b.bucket;
    if (a.lastScore !== b.lastScore) return a.lastScore - b.lastScore;
    if (a.nextDate !== b.nextDate) return a.nextDate.localeCompare(b.nextDate);
    return a.tie.localeCompare(b.tie);
  });

  return scored[0].q;
}

export function pickQuestionBatch(
  questions: DrillQuestion[],
  progressMap: Record<string, QuestionProgress>,
  mode: PickMode,
  count = 5,
  excludeIds: Set<string> = new Set(),
  today: string = formatLocalDate(new Date())
): DrillQuestion[] {
  if (questions.length === 0 || count <= 0) return [];
  const targetCount = Math.min(count, questions.length);

  // Prefer questions not in excludeIds first; fall back to full pool if pool is smaller.
  const freshPool = questions.filter((q) => !excludeIds.has(q.id));
  const primaryPool =
    freshPool.length >= targetCount ? freshPool : [...freshPool, ...questions.filter((q) => excludeIds.has(q.id))];

  if (mode === "sequential") {
    return primaryPool.slice(0, targetCount);
  }

  if (mode === "random") {
    const arr = [...primaryPool];
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr.slice(0, targetCount);
  }

  // Smart SM-2 ordering across the whole batch
  const rank = (q: DrillQuestion) => {
    const p = progressMap[q.id];
    const mastery: Mastery = p?.mastery ?? "unseen";
    const isDue = p ? p.nextReviewDate <= today : false;
    let bucket = 2;
    if (mastery === "unseen") bucket = 2;
    else if (isDue && mastery === "red") bucket = 0;
    else if (isDue && mastery === "yellow") bucket = 1;
    else if (isDue && mastery === "green") bucket = 3;
    else if (mastery === "red") bucket = 4;
    else if (mastery === "yellow") bucket = 5;
    else bucket = 6;
    return {
      q,
      excluded: excludeIds.has(q.id) ? 1 : 0,
      bucket,
      lastScore: p?.lastScore ?? -1,
      nextDate: p?.nextReviewDate ?? "9999-12-31",
      tie: q.id
    };
  };

  const ranked = questions.map(rank);
  ranked.sort((a, b) => {
    if (a.excluded !== b.excluded) return a.excluded - b.excluded;
    if (a.bucket !== b.bucket) return a.bucket - b.bucket;
    if (a.lastScore !== b.lastScore) return a.lastScore - b.lastScore;
    if (a.nextDate !== b.nextDate) return a.nextDate.localeCompare(b.nextDate);
    return a.tie.localeCompare(b.tie);
  });

  return ranked.slice(0, targetCount).map((r) => r.q);
}

export interface RedDrillBatchResult {
  questions: DrillQuestion[];
  sourceMastery: "red" | "yellow" | "none";
  totalMatched: number;
  fellBackToYellow: boolean;
}

/**
 * Pack mastery === "red" questions sorted by score ascending (weakest first).
 * Falls back to mastery === "yellow" when no red questions exist.
 */
export function buildRedDrillBatch(
  questions: DrillQuestion[],
  progressMap: Record<string, QuestionProgress>,
  maxCount = 10
): RedDrillBatchResult {
  const limit = Math.max(1, maxCount);
  const sortWeakest = (a: DrillQuestion, b: DrillQuestion) => {
    const pa = progressMap[a.id];
    const pb = progressMap[b.id];
    const sa = pa?.lastScore ?? 999;
    const sb = pb?.lastScore ?? 999;
    if (sa !== sb) return sa - sb;
    const aa = pa?.avgScore ?? 999;
    const ab = pb?.avgScore ?? 999;
    if (aa !== ab) return aa - ab;
    const da = pa?.nextReviewDate ?? "9999-12-31";
    const db = pb?.nextReviewDate ?? "9999-12-31";
    if (da !== db) return da.localeCompare(db);
    return a.id.localeCompare(b.id);
  };

  const reds = questions
    .filter((q) => getMastery(progressMap, q.id) === "red")
    .sort(sortWeakest);

  if (reds.length > 0) {
    return {
      questions: reds.slice(0, limit),
      sourceMastery: "red",
      totalMatched: reds.length,
      fellBackToYellow: false
    };
  }

  const yellows = questions
    .filter((q) => getMastery(progressMap, q.id) === "yellow")
    .sort(sortWeakest);

  if (yellows.length > 0) {
    return {
      questions: yellows.slice(0, limit),
      sourceMastery: "yellow",
      totalMatched: yellows.length,
      fellBackToYellow: true
    };
  }

  return {
    questions: [],
    sourceMastery: "none",
    totalMatched: 0,
    fellBackToYellow: false
  };
}

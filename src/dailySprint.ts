import { rankProjectAmmoForQuestion } from "./projectAmmoParser";
import { formatLocalDate, getMastery } from "./sm2";
import type {
  DrillQuestion,
  Mastery,
  ProjectAmmoCard,
  QuestionProgress,
  RankedProjectAmmo,
  SpokenGuideEntry
} from "./types";

export { formatLocalDate };

export type DailySprintSlotKind =
  | "red-overdue"
  | "track-bd-ammo"
  | "foreign-l2"
  | "backfill";

export interface DailySprintLinkedAmmo {
  id: string;
  title: string;
  tier: "S" | "A" | "B";
}

export interface DailySprintItem {
  question: DrillQuestion;
  slotKind: DailySprintSlotKind;
  slotLabel: string;
  mastery: Mastery;
  isFallback: boolean;
  fallbackReason?: string;
  linkedAmmo?: DailySprintLinkedAmmo;
}

export interface DailySprintPack {
  date: string;
  targetCount: number;
  items: DailySprintItem[];
  fallbackNotes: string[];
}

export interface DailySprintProgress {
  date: string;
  doneCount: number;
  totalCount: number;
  completedIds: string[];
  percent: number;
  isAllDone: boolean;
}

export type CopyTextMethod = "clipboard" | "execCommand" | "none";

export interface CopyTextResult {
  ok: boolean;
  method: CopyTextMethod;
  error?: string;
}

export type RankAmmoFn = (
  question: DrillQuestion,
  guide: SpokenGuideEntry | null,
  cards: ProjectAmmoCard[],
  limit?: number
) => RankedProjectAmmo[];

export interface BuildDailySprintInput {
  questions: DrillQuestion[];
  progressMap: Record<string, QuestionProgress>;
  ammoCards: ProjectAmmoCard[];
  guidesById?: Record<string, SpokenGuideEntry>;
  today?: string;
  rankAmmoFn?: RankAmmoFn;
}

/**
 * Deterministic 32-bit FNV-1a hash helper.
 * Strictly zero Math.random() / millisecond timestamp dependency.
 */
export function fnv1aHash(input: string): number {
  const str = String(input ?? "");
  let hash = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    hash ^= str.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

/**
 * Deterministic 32-bit FNV-1a hash seeded by local date string and question id.
 * Strictly zero Math.random() / millisecond timestamp dependency.
 */
export function hashDateSeed(dateStr: string, id: string): number {
  return fnv1aHash(`${String(dateStr ?? "")}:${String(id ?? "")}`);
}

function getWeaknessBucket(
  q: DrillQuestion,
  progressMap: Record<string, QuestionProgress>,
  today: string
): number {
  const p = progressMap?.[q.id];
  const mastery: Mastery = p?.mastery ?? "unseen";
  const isDue = Boolean(p?.nextReviewDate && p.nextReviewDate <= today);
  if (mastery === "red" && isDue) return 0;
  if (mastery === "red") return 1;
  if (mastery === "yellow" && isDue) return 2;
  if (mastery === "yellow") return 3;
  if (mastery === "unseen") return 4;
  if (mastery === "green" && isDue) return 5;
  return 6;
}

function compareByWeaknessSeeded(
  a: DrillQuestion,
  b: DrillQuestion,
  progressMap: Record<string, QuestionProgress>,
  today: string
): number {
  const ba = getWeaknessBucket(a, progressMap, today);
  const bb = getWeaknessBucket(b, progressMap, today);
  if (ba !== bb) return ba - bb;

  const pa = progressMap?.[a.id];
  const pb = progressMap?.[b.id];
  const sa =
    typeof pa?.lastScore === "number" && Number.isFinite(pa.lastScore)
      ? pa.lastScore
      : -1;
  const sb =
    typeof pb?.lastScore === "number" && Number.isFinite(pb.lastScore)
      ? pb.lastScore
      : -1;
  if (ba !== 4 && sa !== sb) return sa - sb;

  const da = pa?.nextReviewDate || "9999-12-31";
  const db = pb?.nextReviewDate || "9999-12-31";
  if (da !== db) return da.localeCompare(db);

  const ha = hashDateSeed(today, a.id);
  const hb = hashDateSeed(today, b.id);
  if (ha !== hb) return ha - hb;

  return a.id.localeCompare(b.id);
}

function isTrackBDQuestion(q: DrillQuestion): boolean {
  const hay = `${q.track ?? ""} ${q.section ?? ""}`.toLowerCase();
  return hay.includes("track b") || hay.includes("track d");
}

function isForeignL2RangeQuestion(q: DrillQuestion): boolean {
  const m = String(q.id ?? "").trim().match(/^Q-(\d+)$/i);
  if (!m) return false;
  const num = Number(m[1]);
  return Number.isInteger(num) && num >= 86 && num <= 100;
}

function isForeignL2TrackQuestion(q: DrillQuestion): boolean {
  const track = String(q.track ?? "").trim();
  const section = String(q.section ?? "").trim();
  return track === "外企英文" || section.includes("外企英文");
}

function getMasteryRhythmOrder(mastery: Mastery): number {
  if (mastery === "red") return 0;
  if (mastery === "yellow") return 1;
  if (mastery === "unseen") return 2;
  return 3;
}

function getSlotBaseOrder(kind: DailySprintSlotKind): number {
  if (kind === "red-overdue") return 0;
  if (kind === "track-bd-ammo") return 1;
  if (kind === "foreign-l2") return 2;
  return 3;
}

function fallbackReasonForMastery(mastery: Mastery): string {
  if (mastery === "yellow") return "红题不足，已按薄弱度回退黄题";
  if (mastery === "unseen") return "红/黄题不足，已回退未刷题";
  return "红/黄/未刷题不足，已回退绿题";
}

function resolveEligibleSAmmo(
  q: DrillQuestion,
  guide: SpokenGuideEntry | null,
  eligibleSCards: ProjectAmmoCard[],
  rankFn: RankAmmoFn
): DailySprintLinkedAmmo | undefined {
  if (eligibleSCards.length === 0) return undefined;
  const ranked = rankFn(q, guide, eligibleSCards, 1);
  if (!Array.isArray(ranked) || ranked.length === 0) return undefined;
  const top = ranked[0];
  if (!top || top.score <= 0 || !top.card) return undefined;
  if (top.card.tier !== "S" || top.card.doNotCite === true) return undefined;
  return {
    id: top.card.id,
    title: top.card.title,
    tier: top.card.tier
  };
}

/**
 * Pure deterministic composer for the Daily 15-Minute Sprint Pack (max 4 unique questions):
 * - 2 overdue/lowest Red (fallback yellow -> unseen -> green)
 * - 1 Track B/D core question with non-doNotCite S-tier project ammo
 * - 1 Foreign L2 English question (Q-086..Q-100)
 * Gracefully shrinks when bank has < 4 questions, sorted in red -> green rhythm.
 */
export function buildDailySprintPack(
  input: BuildDailySprintInput
): DailySprintPack {
  const today =
    typeof input.today === "string" && /^\d{4}-\d{2}-\d{2}$/.test(input.today)
      ? input.today
      : formatLocalDate(new Date());
  const progressMap = input.progressMap ?? {};
  const guidesById = input.guidesById ?? {};
  const rankFn = input.rankAmmoFn ?? rankProjectAmmoForQuestion;

  // Deduplicate questions by id preserving first occurrence
  const uniqueQuestions: DrillQuestion[] = [];
  const seenIds = new Set<string>();
  for (const q of input.questions ?? []) {
    if (!q || !q.id) continue;
    if (seenIds.has(q.id)) continue;
    seenIds.add(q.id);
    uniqueQuestions.push(q);
  }

  if (uniqueQuestions.length === 0) {
    return {
      date: today,
      targetCount: 0,
      items: [],
      fallbackNotes: ["当前题库为空，无法生成今日冲刺包。"]
    };
  }

  const targetCount = Math.min(4, uniqueQuestions.length);

  // Strict allowlist BEFORE ranking: NEVER let doNotCite S-tier cards influence selection
  const eligibleSCards = (input.ammoCards ?? []).filter(
    (card) => card && card.tier === "S" && card.doNotCite !== true
  );

  const items: DailySprintItem[] = [];
  const usedIds = new Set<string>();
  const fallbackNotes: string[] = [];

  const pushFallbackNote = (note: string) => {
    if (note && !fallbackNotes.includes(note)) {
      fallbackNotes.push(note);
    }
  };

  const byWeakness = (pool: DrillQuestion[]) =>
    [...pool].sort((a, b) => compareByWeaknessSeeded(a, b, progressMap, today));

  // Slot A (up to 2): overdue/lowest Red, fallback yellow -> unseen -> green
  const redTarget = Math.min(2, targetCount);
  const sortedForRed = byWeakness(uniqueQuestions);
  for (const q of sortedForRed) {
    if (items.length >= redTarget) break;
    if (usedIds.has(q.id)) continue;
    const mastery = getMastery(progressMap, q.id);
    const isFallback = mastery !== "red";
    const fallbackReason = isFallback
      ? fallbackReasonForMastery(mastery)
      : undefined;
    if (fallbackReason) pushFallbackNote(fallbackReason);
    items.push({
      question: q,
      slotKind: "red-overdue",
      slotLabel: isFallback ? "薄弱回退" : "红题攻坚",
      mastery,
      isFallback,
      fallbackReason
    });
    usedIds.add(q.id);
  }

  // Slot B (up to 1): Track B/D core question with non-doNotCite S-tier ammo
  if (items.length < targetCount) {
    const unusedTrackBD = uniqueQuestions.filter(
      (q) => !usedIds.has(q.id) && isTrackBDQuestion(q)
    );
    const withEligibleAmmo: Array<{
      question: DrillQuestion;
      linkedAmmo: DailySprintLinkedAmmo;
    }> = [];
    for (const q of byWeakness(unusedTrackBD)) {
      const linkedAmmo = resolveEligibleSAmmo(
        q,
        guidesById[q.id] ?? null,
        eligibleSCards,
        rankFn
      );
      if (linkedAmmo) {
        withEligibleAmmo.push({ question: q, linkedAmmo });
      }
    }

    if (withEligibleAmmo.length > 0) {
      const chosen = withEligibleAmmo[0];
      items.push({
        question: chosen.question,
        slotKind: "track-bd-ammo",
        slotLabel: "Track B/D 弹药",
        mastery: getMastery(progressMap, chosen.question.id),
        isFallback: false,
        linkedAmmo: chosen.linkedAmmo
      });
      usedIds.add(chosen.question.id);
    } else if (unusedTrackBD.length > 0) {
      const chosen = byWeakness(unusedTrackBD)[0];
      const reason =
        "暂无匹配的非 doNotCite S 级弹药，已回退为 Track B/D 核心题";
      pushFallbackNote(reason);
      items.push({
        question: chosen,
        slotKind: "track-bd-ammo",
        slotLabel: "Track B/D 核心",
        mastery: getMastery(progressMap, chosen.id),
        isFallback: true,
        fallbackReason: reason
      });
      usedIds.add(chosen.id);
    } else {
      const fallbackPool = byWeakness(
        uniqueQuestions.filter((q) => !usedIds.has(q.id))
      );
      if (fallbackPool.length > 0) {
        const chosen = fallbackPool[0];
        const reason = "Track B/D 题目不足，已从其余薄弱题补位";
        pushFallbackNote(reason);
        items.push({
          question: chosen,
          slotKind: "backfill",
          slotLabel: "补位复刷",
          mastery: getMastery(progressMap, chosen.id),
          isFallback: true,
          fallbackReason: reason
        });
        usedIds.add(chosen.id);
      }
    }
  }

  // Slot C (up to 1): Foreign L2 English question (Q-086..Q-100)
  if (items.length < targetCount) {
    const unusedL2Range = byWeakness(
      uniqueQuestions.filter(
        (q) => !usedIds.has(q.id) && isForeignL2RangeQuestion(q)
      )
    );
    const unusedL2Track = byWeakness(
      uniqueQuestions.filter(
        (q) => !usedIds.has(q.id) && isForeignL2TrackQuestion(q)
      )
    );

    if (unusedL2Range.length > 0) {
      const chosen = unusedL2Range[0];
      items.push({
        question: chosen,
        slotKind: "foreign-l2",
        slotLabel: "外企 L2 英语",
        mastery: getMastery(progressMap, chosen.id),
        isFallback: false
      });
      usedIds.add(chosen.id);
    } else if (unusedL2Track.length > 0) {
      const chosen = unusedL2Track[0];
      const reason = "Q-086–Q-100 已被占用或缺失，已回退其他外企英文题";
      pushFallbackNote(reason);
      items.push({
        question: chosen,
        slotKind: "foreign-l2",
        slotLabel: "外企 L2 英语",
        mastery: getMastery(progressMap, chosen.id),
        isFallback: true,
        fallbackReason: reason
      });
      usedIds.add(chosen.id);
    } else {
      const fallbackPool = byWeakness(
        uniqueQuestions.filter((q) => !usedIds.has(q.id))
      );
      if (fallbackPool.length > 0) {
        const chosen = fallbackPool[0];
        const reason = "外企 L2 英文题不足，已从其余题目补位";
        pushFallbackNote(reason);
        items.push({
          question: chosen,
          slotKind: "backfill",
          slotLabel: "补位复刷",
          mastery: getMastery(progressMap, chosen.id),
          isFallback: true,
          fallbackReason: reason
        });
        usedIds.add(chosen.id);
      }
    }
  }

  // Final backfill guard when uniqueQuestions < targetCount isn't met
  if (items.length < targetCount) {
    const rest = byWeakness(uniqueQuestions.filter((q) => !usedIds.has(q.id)));
    for (const q of rest) {
      if (items.length >= targetCount) break;
      const reason = "可用专属配额题不足，已按薄弱度补齐";
      pushFallbackNote(reason);
      items.push({
        question: q,
        slotKind: "backfill",
        slotLabel: "补位复刷",
        mastery: getMastery(progressMap, q.id),
        isFallback: true,
        fallbackReason: reason
      });
      usedIds.add(q.id);
    }
  }

  if (uniqueQuestions.length < 4) {
    pushFallbackNote(
      `当前题库仅 ${uniqueQuestions.length} 题，冲刺包已自动收缩为 ${targetCount} 题`
    );
  }

  // Rhythm sort: red -> yellow -> unseen -> green (green fallback always last)
  items.sort((a, b) => {
    const aGreenFallback = a.mastery === "green" && a.isFallback ? 1 : 0;
    const bGreenFallback = b.mastery === "green" && b.isFallback ? 1 : 0;
    if (aGreenFallback !== bGreenFallback) {
      return aGreenFallback - bGreenFallback;
    }

    const ma = getMasteryRhythmOrder(a.mastery);
    const mb = getMasteryRhythmOrder(b.mastery);
    if (ma !== mb) return ma - mb;

    const sa = getSlotBaseOrder(a.slotKind);
    const sb = getSlotBaseOrder(b.slotKind);
    if (sa !== sb) return sa - sb;

    return compareByWeaknessSeeded(a.question, b.question, progressMap, today);
  });

  return {
    date: today,
    targetCount,
    items,
    fallbackNotes
  };
}

/**
 * Alias matching Spec 007 naming.
 */
export const composeDailySprintPack = buildDailySprintPack;

/**
 * Safe local-date timestamp checker. NEVER slices UTC ISO strings (prevents
 * midnight cross-day misclassification in UTC+8).
 */
export function isTimestampOnLocalDate(
  raw: string | undefined | null,
  targetDate: string
): boolean {
  if (!raw || typeof raw !== "string") return false;
  const trimmed = raw.trim();
  if (!trimmed) return false;
  const dt = new Date(trimmed);
  if (Number.isNaN(dt.getTime())) return false;
  return formatLocalDate(dt) === targetDate;
}

export function computeDailySprintProgress(
  pack: DailySprintPack | null | undefined,
  progressMap: Record<string, QuestionProgress> | null | undefined,
  sessionCompletedIds?: ReadonlySet<string>,
  today?: string
): DailySprintProgress {
  const targetDate =
    typeof today === "string" && /^\d{4}-\d{2}-\d{2}$/.test(today)
      ? today
      : pack?.date || formatLocalDate(new Date());

  const items = Array.isArray(pack?.items) ? pack.items : [];
  const totalCount = items.length;
  const safeMap = progressMap ?? {};
  const completedIds: string[] = [];

  for (const item of items) {
    const qid = item?.question?.id;
    if (!qid) continue;
    const prog = safeMap[qid];
    const doneInSession = Boolean(sessionCompletedIds?.has(qid));
    const doneByLast = isTimestampOnLocalDate(prog?.lastPracticedAt, targetDate);
    const doneByHistory =
      Array.isArray(prog?.history) &&
      prog.history.some((h) => isTimestampOnLocalDate(h?.timestamp, targetDate));

    if (doneInSession || doneByLast || doneByHistory) {
      completedIds.push(qid);
    }
  }

  const doneCount = completedIds.length;
  const percent =
    totalCount > 0 ? Math.round((doneCount / totalCount) * 100) : 0;

  return {
    date: targetDate,
    doneCount,
    totalCount,
    completedIds,
    percent,
    isAllDone: totalCount > 0 && doneCount === totalCount
  };
}

/**
 * Safe clipboard helper with execCommand fallback.
 * Wrapped in try/catch everywhere; never throws unhandled rejection.
 * Zero alert/confirm/prompt.
 */
export async function copyTextSafely(text: string): Promise<CopyTextResult> {
  const payload = String(text ?? "");
  let lastError: string | undefined;

  if (
    typeof navigator !== "undefined" &&
    navigator.clipboard &&
    typeof navigator.clipboard.writeText === "function"
  ) {
    try {
      await navigator.clipboard.writeText(payload);
      return { ok: true, method: "clipboard" };
    } catch (err) {
      lastError = err instanceof Error ? err.message : String(err);
    }
  }

  if (typeof document !== "undefined" && document.body) {
    let textarea: HTMLTextAreaElement | null = null;
    try {
      textarea = document.createElement("textarea");
      textarea.value = payload;
      textarea.setAttribute("readonly", "true");
      textarea.setAttribute("aria-hidden", "true");
      textarea.style.position = "fixed";
      textarea.style.top = "-9999px";
      textarea.style.left = "-9999px";
      textarea.style.opacity = "0";
      document.body.appendChild(textarea);
      textarea.focus();
      textarea.select();
      const execFn = (document as Document & {
        execCommand?: (cmd: string) => boolean;
      }).execCommand;
      if (typeof execFn === "function" && execFn.call(document, "copy")) {
        return { ok: true, method: "execCommand" };
      }
      if (!lastError) {
        lastError = "当前环境不支持剪贴板写入";
      }
    } catch (err) {
      lastError = err instanceof Error ? err.message : String(err);
    } finally {
      if (textarea && textarea.parentNode) {
        textarea.parentNode.removeChild(textarea);
      }
    }
  } else if (!lastError) {
    lastError = "当前环境不可访问剪贴板";
  }

  return {
    ok: false,
    method: "none",
    error: lastError ?? "剪贴板写入失败"
  };
}

import { addDays, formatLocalDate } from "./sm2";
import type { ProgressStore, QuestionProgress } from "./types";

export interface ActiveDayEntry {
  date: string;
  count: number;
  active: boolean;
  isToday: boolean;
}

export interface StreakStats {
  currentStreakDays: number;
  bestStreakDays: number;
  activeDaysLast14: ActiveDayEntry[];
  activeDaysCountLast14: number;
  redToGreenCount: number;
  redToGreenIds: string[];
}

const ISO_DATE_ONLY_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

function resolveTodayStr(today?: string | Date): string {
  if (typeof today === "string") {
    const m = today.trim().match(ISO_DATE_ONLY_RE);
    if (m) {
      const y = Number(m[1]);
      const mo = Number(m[2]);
      const d = Number(m[3]);
      const dt = new Date(y, mo - 1, d);
      if (!Number.isNaN(dt.getTime()) && formatLocalDate(dt) === today.trim()) {
        return today.trim();
      }
    }
  }
  if (today instanceof Date && !Number.isNaN(today.getTime())) {
    return formatLocalDate(today);
  }
  return formatLocalDate(new Date());
}

/**
 * Safely parses an arbitrary timestamp into a local YYYY-MM-DD date string.
 * Ignores empty strings, malformed values, invalid dates, and future dates.
 */
export function parseLocalDateSafe(
  raw: unknown,
  todayStr: string
): string | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;

  let localDate: string;
  const dateOnly = trimmed.match(ISO_DATE_ONLY_RE);
  if (dateOnly) {
    const y = Number(dateOnly[1]);
    const mo = Number(dateOnly[2]);
    const d = Number(dateOnly[3]);
    const dt = new Date(y, mo - 1, d);
    if (Number.isNaN(dt.getTime())) return null;
    localDate = formatLocalDate(dt);
    if (localDate !== trimmed) return null;
  } else {
    const dt = new Date(trimmed);
    if (Number.isNaN(dt.getTime())) return null;
    localDate = formatLocalDate(dt);
  }

  // Discard future timestamps to prevent clock skew or corrupt data from faking streaks
  if (localDate > todayStr) return null;
  return localDate;
}

function extractItemsMap(
  store:
    | Pick<ProgressStore, "items">
    | Record<string, QuestionProgress>
    | null
    | undefined
): Record<string, QuestionProgress> {
  if (!store || typeof store !== "object") return {};
  if (
    "items" in store &&
    store.items &&
    typeof store.items === "object" &&
    !Array.isArray(store.items)
  ) {
    return store.items as Record<string, QuestionProgress>;
  }
  return store as Record<string, QuestionProgress>;
}

/**
 * Pure read-only streak and red-to-green breakthrough aggregator over ProgressStore.
 * Never mutates input stores, item objects, or history arrays.
 */
export function computeStreakStats(
  store:
    | Pick<ProgressStore, "items">
    | Record<string, QuestionProgress>
    | null
    | undefined,
  today?: string | Date
): StreakStats {
  const todayStr = resolveTodayStr(today);
  const itemsMap = extractItemsMap(store);
  const dayCounts = new Map<string, number>();
  const redToGreenIds: string[] = [];

  for (const [questionId, item] of Object.entries(itemsMap)) {
    if (!item || typeof item !== "object") continue;

    const history = Array.isArray(item.history) ? item.history : [];
    const datedScores: Array<{ tsMs: number; index: number; score: number }> = [];

    if (history.length > 0) {
      for (let i = 0; i < history.length; i++) {
        const attempt = history[i];
        if (!attempt || typeof attempt !== "object") continue;
        const d = parseLocalDateSafe(attempt.timestamp, todayStr);
        if (!d) continue;
        dayCounts.set(d, (dayCounts.get(d) ?? 0) + 1);
        if (
          typeof attempt.score === "number" &&
          Number.isFinite(attempt.score)
        ) {
          const parsed = new Date(String(attempt.timestamp).trim()).getTime();
          const fallbackMs = (() => {
            const [y, mo, da] = d.split("-").map(Number);
            return new Date(y, mo - 1, da, 0, 0, 0).getTime();
          })();
          datedScores.push({
            tsMs: Number.isFinite(parsed) ? parsed : fallbackMs,
            index: i,
            score: attempt.score
          });
        }
      }
    } else {
      const fallbackDate = parseLocalDateSafe(item.lastPracticedAt, todayStr);
      if (fallbackDate) {
        dayCounts.set(fallbackDate, (dayCounts.get(fallbackDate) ?? 0) + 1);
      }
    }

    // Chronological red-to-green: a valid score <= 5 must occur BEFORE a valid score >= 8
    if (datedScores.length >= 2) {
      datedScores.sort((a, b) => a.tsMs - b.tsMs || a.index - b.index);
      let sawRed = false;
      let turnedGreen = false;
      for (const entry of datedScores) {
        if (entry.score <= 5) {
          sawRed = true;
        } else if (sawRed && entry.score >= 8) {
          turnedGreen = true;
          break;
        }
      }
      if (turnedGreen) {
        redToGreenIds.push(questionId);
      }
    }
  }

  redToGreenIds.sort();

  // Current streak: does NOT reset if yesterday was practiced and today is still pending
  let currentStreakDays = 0;
  const yesterdayStr = addDays(todayStr, -1);
  let cursor: string | null =
    (dayCounts.get(todayStr) ?? 0) > 0
      ? todayStr
      : (dayCounts.get(yesterdayStr) ?? 0) > 0
      ? yesterdayStr
      : null;

  while (cursor && (dayCounts.get(cursor) ?? 0) > 0) {
    currentStreakDays++;
    cursor = addDays(cursor, -1);
  }

  // Best streak across all valid historical active days (<= todayStr)
  const sortedDates = Array.from(dayCounts.keys()).sort();
  let bestStreakDays = 0;
  let running = 0;
  for (let i = 0; i < sortedDates.length; i++) {
    if (i > 0 && addDays(sortedDates[i - 1], 1) === sortedDates[i]) {
      running++;
    } else {
      running = 1;
    }
    if (running > bestStreakDays) bestStreakDays = running;
  }

  // Fixed 14-day ascending window ending at todayStr (index 13 is today)
  const activeDaysLast14: ActiveDayEntry[] = [];
  for (let offset = 13; offset >= 0; offset--) {
    const date = addDays(todayStr, -offset);
    const count = dayCounts.get(date) ?? 0;
    activeDaysLast14.push({
      date,
      count,
      active: count > 0,
      isToday: offset === 0
    });
  }

  const activeDaysCountLast14 = activeDaysLast14.reduce(
    (acc, entry) => acc + (entry.active ? 1 : 0),
    0
  );

  return {
    currentStreakDays,
    bestStreakDays,
    activeDaysLast14,
    activeDaysCountLast14,
    redToGreenCount: redToGreenIds.length,
    redToGreenIds
  };
}

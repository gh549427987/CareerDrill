import { formatLocalDate } from "./sm2";
import type { DrillAttempt, DrillQuestion, ProgressStore } from "./types";

export interface HistoryRecord {
  uid: string;
  questionId: string;
  attemptIndex: number; // 1-based index within that question's history
  date: string; // YYYY-MM-DD (local date)
  timeLabel: string; // HH:mm
  questionText: string;
  section: string;
  track: string;
  level: string;
  detailLink: string;
  attempt: DrillAttempt;
}

export interface HistoryFilter {
  search: string;
  verdict: "ALL" | "green" | "yellow" | "red";
  date: "ALL" | string;
  onlyFollowUp: boolean;
}

export function flattenDrillHistory(
  store: ProgressStore,
  questions: DrillQuestion[]
): HistoryRecord[] {
  const qMap = new Map<string, DrillQuestion>();
  for (const q of questions) {
    qMap.set(q.id, q);
  }

  const records: HistoryRecord[] = [];
  for (const [questionId, prog] of Object.entries(store.items ?? {})) {
    if (!prog || !Array.isArray(prog.history)) continue;
    const q = qMap.get(questionId);

    prog.history.forEach((attempt, idx) => {
      if (!attempt) return;
      const attemptIndex = idx + 1;
      const rawTs = String(attempt.timestamp ?? "");
      const dt = new Date(rawTs);
      const validDate = !Number.isNaN(dt.getTime());
      const date = validDate
        ? formatLocalDate(dt)
        : rawTs.slice(0, 10) || "unknown";
      const timeLabel = validDate
        ? `${String(dt.getHours()).padStart(2, "0")}:${String(
            dt.getMinutes()
          ).padStart(2, "0")}`
        : "--:--";

      records.push({
        uid: `${questionId}::${attemptIndex}::${rawTs}`,
        questionId,
        attemptIndex,
        date,
        timeLabel,
        questionText: q?.question ?? attempt.followUpQuestion ?? questionId,
        section: q?.section ?? "划词/历史题",
        track: q?.track ?? "自定义",
        level: q?.level ?? "",
        detailLink: q?.detailLink ?? "",
        attempt
      });
    });
  }

  records.sort((a, b) => {
    const ta = new Date(a.attempt.timestamp).getTime();
    const tb = new Date(b.attempt.timestamp).getTime();
    const validA = !Number.isNaN(ta);
    const validB = !Number.isNaN(tb);
    if (validA && validB && ta !== tb) return tb - ta;
    if (a.attempt.timestamp !== b.attempt.timestamp) {
      return b.attempt.timestamp.localeCompare(a.attempt.timestamp);
    }
    return b.attemptIndex - a.attemptIndex;
  });

  return records;
}

export function filterHistoryRecords(
  records: HistoryRecord[],
  filter: HistoryFilter
): HistoryRecord[] {
  const kw = filter.search.trim().toLowerCase();
  return records.filter((r) => {
    if (filter.verdict !== "ALL" && r.attempt.verdict !== filter.verdict) {
      return false;
    }
    if (filter.date !== "ALL" && r.date !== filter.date) {
      return false;
    }
    if (filter.onlyFollowUp && !r.attempt.isFollowUp) {
      return false;
    }
    if (!kw) return true;
    const missingText = Array.isArray(r.attempt.missingPoints)
      ? r.attempt.missingPoints.join(" ")
      : "";
    const haystack = [
      r.questionId,
      r.questionText,
      r.section,
      r.track,
      r.attempt.userAnswer ?? "",
      r.attempt.summary ?? "",
      missingText,
      r.attempt.followUpQuestion ?? ""
    ]
      .join(" ")
      .toLowerCase();
    return haystack.includes(kw);
  });
}

export function extractHistoryDates(
  records: HistoryRecord[]
): Array<{ date: string; count: number }> {
  const map = new Map<string, number>();
  for (const r of records) {
    map.set(r.date, (map.get(r.date) ?? 0) + 1);
  }
  return Array.from(map.entries())
    .map(([date, count]) => ({ date, count }))
    .sort((a, b) => b.date.localeCompare(a.date));
}

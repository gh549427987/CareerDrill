import type { DrillAttempt } from "./types";

export interface DiffSegment {
  type: "equal" | "add" | "del";
  text: string;
}

export interface TextDiffResult {
  segments: DiffSegment[];
  identical: boolean;
  truncated: boolean;
  mode: "sentence" | "line" | "fallback";
}

export interface DefaultDiffPair {
  beforeIndex: number;
  afterIndex: number;
  before: DrillAttempt;
  after: DrillAttempt;
}

export interface RemainingPointItem {
  text: string;
  isNew: boolean;
}

export interface AttemptDiffSummary {
  before: DrillAttempt;
  after: DrillAttempt;
  beforeIndex: number;
  afterIndex: number;
  scoreDelta: number;
  verdictTransition: {
    from: DrillAttempt["verdict"];
    to: DrillAttempt["verdict"];
    label: string;
  };
  durationDeltaSec: number | null;
  newlyHitPoints: string[];
  resolvedMissingPoints: string[];
  remainingMissingPoints: RemainingPointItem[];
  clearedRedFlags: string[];
  remainingRedFlags: RemainingPointItem[];
  textDiff: TextDiffResult;
}

export const MAX_DIFF_CHARS = 20000;
export const MAX_LCS_TOKENS = 250;
export const MAX_LCS_CELLS = 62500;

function verdictShortLabel(verdict: DrillAttempt["verdict"]): string {
  if (verdict === "green") return "绿";
  if (verdict === "yellow") return "黄";
  return "红";
}

export function formatScoreDelta(delta: number): string {
  if (!Number.isFinite(delta) || delta === 0) return "0";
  return delta > 0 ? `+${delta}` : `${delta}`;
}

export function normalizePointList(points?: string[]): string[] {
  if (!Array.isArray(points)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of points) {
    const clean = String(raw ?? "").replace(/\s+/g, " ").trim();
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(clean);
  }
  return out;
}

function parseTimestampSafe(ts?: string): number {
  const n = Date.parse(String(ts ?? ""));
  return Number.isFinite(n) ? n : Number.NaN;
}

interface IndexedAttempt {
  attempt: DrillAttempt;
  originalIndex: number;
  score: number;
  timeMs: number;
}

function indexAttemptsByTime(attempts: DrillAttempt[]): IndexedAttempt[] {
  return attempts
    .map((attempt, originalIndex) => ({
      attempt,
      originalIndex,
      score: Number.isFinite(Number(attempt?.score)) ? Number(attempt.score) : 0,
      timeMs: parseTimestampSafe(attempt?.timestamp)
    }))
    .filter((item) => item.attempt && typeof item.attempt === "object")
    .sort((a, b) => {
      const va = Number.isFinite(a.timeMs);
      const vb = Number.isFinite(b.timeMs);
      if (va && vb && a.timeMs !== b.timeMs) return a.timeMs - b.timeMs;
      return a.originalIndex - b.originalIndex;
    });
}

function pickBaselineAttempt(byTimeAsc: IndexedAttempt[]): IndexedAttempt {
  const redPool = byTimeAsc.filter(
    (item) => item.attempt.verdict === "red" || item.score <= 5
  );
  const candidatePool = redPool.length > 0 ? redPool : byTimeAsc;

  return [...candidatePool].sort((a, b) => {
    if (a.score !== b.score) return a.score - b.score;
    const va = Number.isFinite(a.timeMs);
    const vb = Number.isFinite(b.timeMs);
    if (va && vb && a.timeMs !== b.timeMs) return a.timeMs - b.timeMs;
    return a.originalIndex - b.originalIndex;
  })[0];
}

/**
 * Picks default Red-to-Green comparison pair from arbitrary-order attempts[].
 * Baseline: lowest-scoring Red (or score <= 5), earliest on ties; if no Red, lowest overall.
 * Target: latest attempt distinct from baseline.
 */
export function selectDefaultDiffPair(
  attempts: DrillAttempt[]
): DefaultDiffPair | null {
  if (!Array.isArray(attempts) || attempts.length < 2) return null;

  const byTimeAsc = indexAttemptsByTime(attempts);
  if (byTimeAsc.length < 2) return null;

  const before = pickBaselineAttempt(byTimeAsc);
  const after = [...byTimeAsc]
    .reverse()
    .find((item) => item.originalIndex !== before.originalIndex);

  if (!after) return null;

  return {
    beforeIndex: before.originalIndex,
    afterIndex: after.originalIndex,
    before: before.attempt,
    after: after.attempt
  };
}

/**
 * Picks "Red Baseline vs Historical Best" comparison pair from arbitrary-order attempts[].
 * Baseline: shares pickBaselineAttempt rule with selectDefaultDiffPair.
 * Target: highest-scoring attempt distinct from baseline (latest timestamp / larger index on ties).
 */
export function selectBestDiffPair(
  attempts: DrillAttempt[]
): DefaultDiffPair | null {
  if (!Array.isArray(attempts) || attempts.length < 2) return null;

  const byTimeAsc = indexAttemptsByTime(attempts);
  if (byTimeAsc.length < 2) return null;

  const before = pickBaselineAttempt(byTimeAsc);
  const candidates = byTimeAsc.filter(
    (item) => item.originalIndex !== before.originalIndex
  );
  if (candidates.length === 0) return null;

  let after = candidates[0];
  for (let i = 1; i < candidates.length; i++) {
    const cur = candidates[i];
    if (cur.score > after.score || cur.score === after.score) {
      // Because candidates is already sorted earliest -> latest, >= prefers latest on ties.
      after = cur;
    }
  }

  return {
    beforeIndex: before.originalIndex,
    afterIndex: after.originalIndex,
    before: before.attempt,
    after: after.attempt
  };
}

function mergeSegments(segments: DiffSegment[]): DiffSegment[] {
  const merged: DiffSegment[] = [];
  for (const seg of segments) {
    if (!seg.text) continue;
    const last = merged[merged.length - 1];
    if (last && last.type === seg.type) {
      last.text += seg.text;
    } else {
      merged.push({ type: seg.type, text: seg.text });
    }
  }
  return merged;
}

function tokenizeForDiff(text: string): {
  tokens: string[];
  mode: "sentence" | "line";
} {
  // Split while retaining delimiters so joined output reconstructs original text exactly
  const sentenceParts = text
    .split(/(?<=[。！？；;!?\n])|(?=(?:【[^】]{1,12}】|\[[^\]]{1,16}\]))/)
    .filter((t) => t.length > 0);

  if (sentenceParts.length > 1) {
    return { tokens: sentenceParts, mode: "sentence" };
  }

  const lineParts = text.split(/(\n)/).filter((t) => t.length > 0);
  if (lineParts.length > 1) {
    return { tokens: lineParts, mode: "line" };
  }

  // Short single sentence: split by comma/whitespace/short clause for readable inline diff
  const clauseParts = text
    .split(/(?<=[，,、：\s])/)
    .filter((t) => t.length > 0);
  if (clauseParts.length > 1) {
    return { tokens: clauseParts, mode: "sentence" };
  }

  // Ultra-short single token text: char-level diff within safe bound
  if (text.length <= MAX_LCS_TOKENS) {
    return { tokens: Array.from(text), mode: "sentence" };
  }

  return { tokens: [text], mode: "line" };
}

function computePrefixSuffixFallback(
  beforeText: string,
  afterText: string,
  alreadyTruncated: boolean
): TextDiffResult {
  const minLen = Math.min(beforeText.length, afterText.length);
  let prefixLen = 0;
  while (
    prefixLen < minLen &&
    beforeText.charCodeAt(prefixLen) === afterText.charCodeAt(prefixLen)
  ) {
    prefixLen++;
  }

  let suffixLen = 0;
  const maxSuffix = minLen - prefixLen;
  while (
    suffixLen < maxSuffix &&
    beforeText.charCodeAt(beforeText.length - 1 - suffixLen) ===
      afterText.charCodeAt(afterText.length - 1 - suffixLen)
  ) {
    suffixLen++;
  }

  const segments: DiffSegment[] = [];
  if (prefixLen > 0) {
    segments.push({ type: "equal", text: beforeText.slice(0, prefixLen) });
  }
  const delMid = beforeText.slice(prefixLen, beforeText.length - suffixLen);
  const addMid = afterText.slice(prefixLen, afterText.length - suffixLen);
  if (delMid) segments.push({ type: "del", text: delMid });
  if (addMid) segments.push({ type: "add", text: addMid });
  if (suffixLen > 0) {
    segments.push({
      type: "equal",
      text: beforeText.slice(beforeText.length - suffixLen)
    });
  }

  return {
    segments: mergeSegments(segments),
    identical: false,
    truncated: true || alreadyTruncated,
    mode: "fallback"
  };
}

/**
 * Pure, XSS-safe text diff returning plain string segments.
 * O(N) fallback when text exceeds 20KB or LCS matrix exceeds 62,500 cells.
 */
export function computeTextDiff(
  beforeRaw: string,
  afterRaw: string
): TextDiffResult {
  const origBefore = String(beforeRaw ?? "");
  const origAfter = String(afterRaw ?? "");

  if (origBefore === origAfter) {
    return {
      segments: origBefore ? [{ type: "equal", text: origBefore }] : [],
      identical: true,
      truncated: false,
      mode: "sentence"
    };
  }

  const truncatedChars =
    origBefore.length > MAX_DIFF_CHARS || origAfter.length > MAX_DIFF_CHARS;
  const beforeText =
    origBefore.length > MAX_DIFF_CHARS
      ? origBefore.slice(0, MAX_DIFF_CHARS)
      : origBefore;
  const afterText =
    origAfter.length > MAX_DIFF_CHARS
      ? origAfter.slice(0, MAX_DIFF_CHARS)
      : origAfter;

  if (!beforeText) {
    return {
      segments: [{ type: "add", text: afterText }],
      identical: false,
      truncated: truncatedChars,
      mode: "sentence"
    };
  }
  if (!afterText) {
    return {
      segments: [{ type: "del", text: beforeText }],
      identical: false,
      truncated: truncatedChars,
      mode: "sentence"
    };
  }

  if (truncatedChars) {
    return computePrefixSuffixFallback(beforeText, afterText, true);
  }

  const tokA = tokenizeForDiff(beforeText);
  const tokB = tokenizeForDiff(afterText);
  const a = tokA.tokens;
  const b = tokB.tokens;
  const n = a.length;
  const m = b.length;

  if (n > MAX_LCS_TOKENS || m > MAX_LCS_TOKENS || n * m > MAX_LCS_CELLS) {
    return computePrefixSuffixFallback(beforeText, afterText, false);
  }

  // Build compact Int32Array DP table for LCS
  const width = m + 1;
  const dp = new Int32Array((n + 1) * width);
  for (let i = n - 1; i >= 0; i--) {
    const row = i * width;
    const nextRow = (i + 1) * width;
    const ai = a[i];
    for (let j = m - 1; j >= 0; j--) {
      if (ai === b[j]) {
        dp[row + j] = dp[nextRow + j + 1] + 1;
      } else {
        const down = dp[nextRow + j];
        const right = dp[row + j + 1];
        dp[row + j] = down >= right ? down : right;
      }
    }
  }

  const rawSegments: DiffSegment[] = [];
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (a[i] === b[j]) {
      rawSegments.push({ type: "equal", text: a[i] });
      i++;
      j++;
    } else if (dp[(i + 1) * width + j] >= dp[i * width + (j + 1)]) {
      rawSegments.push({ type: "del", text: a[i] });
      i++;
    } else {
      rawSegments.push({ type: "add", text: b[j] });
      j++;
    }
  }
  while (i < n) {
    rawSegments.push({ type: "del", text: a[i++] });
  }
  while (j < m) {
    rawSegments.push({ type: "add", text: b[j++] });
  }

  return {
    segments: mergeSegments(rawSegments),
    identical: false,
    truncated: false,
    mode: tokA.mode === "line" || tokB.mode === "line" ? "line" : "sentence"
  };
}

/**
 * Pure semantic + text comparison between two DrillAttempts.
 * Gracefully tolerates legacy attempts missing hitPoints / durationSec / redFlags.
 */
export function compareAttempts(
  before: DrillAttempt,
  after: DrillAttempt,
  beforeIndex = 0,
  afterIndex = 1
): AttemptDiffSummary {
  const beforeScore = Number.isFinite(Number(before?.score))
    ? Number(before.score)
    : 0;
  const afterScore = Number.isFinite(Number(after?.score))
    ? Number(after.score)
    : 0;
  const scoreDelta = afterScore - beforeScore;

  const bVerdict: DrillAttempt["verdict"] =
    before?.verdict === "green" ||
    before?.verdict === "yellow" ||
    before?.verdict === "red"
      ? before.verdict
      : beforeScore >= 8
      ? "green"
      : beforeScore >= 6
      ? "yellow"
      : "red";
  const aVerdict: DrillAttempt["verdict"] =
    after?.verdict === "green" ||
    after?.verdict === "yellow" ||
    after?.verdict === "red"
      ? after.verdict
      : afterScore >= 8
      ? "green"
      : afterScore >= 6
      ? "yellow"
      : "red";

  const bDur = Number(before?.durationSec);
  const aDur = Number(after?.durationSec);
  const durationDeltaSec =
    Number.isFinite(bDur) && bDur > 0 && Number.isFinite(aDur) && aDur > 0
      ? Number((aDur - bDur).toFixed(1))
      : null;

  const bHits = normalizePointList(before?.hitPoints);
  const aHits = normalizePointList(after?.hitPoints);
  const bHitSet = new Set(bHits.map((s) => s.toLowerCase()));

  const bMiss = normalizePointList(before?.missingPoints);
  const aMiss = normalizePointList(after?.missingPoints);
  const bMissSet = new Set(bMiss.map((s) => s.toLowerCase()));
  const aMissSet = new Set(aMiss.map((s) => s.toLowerCase()));

  const bFlags = normalizePointList(before?.redFlags);
  const aFlags = normalizePointList(after?.redFlags);
  const bFlagSet = new Set(bFlags.map((s) => s.toLowerCase()));
  const aFlagSet = new Set(aFlags.map((s) => s.toLowerCase()));

  const newlyHitPoints = aHits.filter((p) => !bHitSet.has(p.toLowerCase()));
  const resolvedMissingPoints = bMiss.filter(
    (p) => !aMissSet.has(p.toLowerCase())
  );
  const remainingMissingPoints: RemainingPointItem[] = aMiss.map((p) => ({
    text: p,
    isNew: !bMissSet.has(p.toLowerCase())
  }));

  const clearedRedFlags = bFlags.filter((p) => !aFlagSet.has(p.toLowerCase()));
  const remainingRedFlags: RemainingPointItem[] = aFlags.map((p) => ({
    text: p,
    isNew: !bFlagSet.has(p.toLowerCase())
  }));

  return {
    before,
    after,
    beforeIndex,
    afterIndex,
    scoreDelta,
    verdictTransition: {
      from: bVerdict,
      to: aVerdict,
      label: `${verdictShortLabel(bVerdict)} → ${verdictShortLabel(aVerdict)}`
    },
    durationDeltaSec,
    newlyHitPoints,
    resolvedMissingPoints,
    remainingMissingPoints,
    clearedRedFlags,
    remainingRedFlags,
    textDiff: computeTextDiff(before?.userAnswer ?? "", after?.userAnswer ?? "")
  };
}

import type { PacingTargetSec } from "./types";

export type { PacingTargetSec };

export type PacingBand = "empty" | "short" | "sweet" | "long" | "over";
export type ScaffoldLang = "zh" | "en";
export type ScaffoldInsertAction = "prepend" | "append";
export type SelfCheckId = "conclusion" | "example" | "bounded" | "noBlame";
export type SelfCheckStatus = "pass" | "pending" | "warn";

export interface PacingEstimate {
  zhChars: number;
  enWords: number;
  estimatedSec: number;
  minSec: number;
  maxSec: number;
  targetSec: PacingTargetSec;
  ratio: number;
  barPercent: number;
  band: PacingBand;
  label: string;
}

export interface ScaffoldInsertResult {
  nextDraft: string;
  prevDraft: string;
  applied: boolean;
  mode: "direct" | "prepend" | "append" | "noop";
  alreadyHasScaffold: boolean;
}

export interface SelfCheckItem {
  id: SelfCheckId;
  label: string;
  status: SelfCheckStatus;
  autoDetected: boolean;
  matchedTokens: string[];
  hint: string;
}

export const PACING_TARGETS: readonly PacingTargetSec[] = [60, 90, 120];

// Speaking speed assumptions from Spec 003 FR-001:
// CN: 200-240 chars/min (default midpoint 220)
// EN L2: 110-130 wpm (default midpoint 120)
const ZH_CHARS_PER_MIN_MID = 220;
const ZH_CHARS_PER_MIN_FAST = 240;
const ZH_CHARS_PER_MIN_SLOW = 200;

const EN_WORDS_PER_MIN_MID = 120;
const EN_WORDS_PER_MIN_FAST = 130;
const EN_WORDS_PER_MIN_SLOW = 110;

export const SCAFFOLD_TEMPLATES: Record<ScaffoldLang, string> = {
  zh: "【核心结论】\n\n【实战抓手】\n\n【边界/取舍】\n",
  en: "[Takeaway] \n\n[Real Example] \n\n[Trade-off] \n"
};

export const SCAFFOLD_MARKERS: Record<ScaffoldLang, string> = {
  zh: "【核心结论】",
  en: "[Takeaway]"
};

export function normalizeTargetDuration(value: unknown): PacingTargetSec {
  const num = Number(value);
  if (num === 60 || num === 90 || num === 120) return num;
  return 60;
}

export function getSuggestedTargetDuration(
  questionText: string,
  questionId: string,
  round = 1,
  userDefault?: PacingTargetSec
): PacingTargetSec {
  if (round >= 2) return 90;
  const text = String(questionText ?? "");
  if (
    /项目|walk me through|复盘|架构|闭源|proudest|design/i.test(text) ||
    /^Q-(?:05[3-9]|06\d|07[0-9]|087)$/.test(String(questionId ?? ""))
  ) {
    return 90;
  }
  return normalizeTargetDuration(userDefault ?? 60);
}

/**
 * Pure CN/EN mixed speaking duration estimator.
 * Never returns NaN or negative numbers; caps CSS barPercent to 0..100.
 */
export function estimateSpeakingDuration(
  text: string,
  targetSec: PacingTargetSec = 60
): PacingEstimate {
  const safeTarget = normalizeTargetDuration(targetSec);
  const raw = String(text ?? "");
  const zhMatches = raw.match(/[\u4e00-\u9fff]/g);
  // Match Latin words / identifiers / contractions (avoid double-counting pure digits)
  const enMatches = raw.match(/[A-Za-z][A-Za-z0-9]*(?:['’-][A-Za-z0-9]+)*/g);

  const zhChars = zhMatches ? zhMatches.length : 0;
  const enWords = enMatches ? enMatches.length : 0;

  if (zhChars === 0 && enWords === 0) {
    return {
      zhChars: 0,
      enWords: 0,
      estimatedSec: 0,
      minSec: 0,
      maxSec: 0,
      targetSec: safeTarget,
      ratio: 0,
      barPercent: 0,
      band: "empty",
      label: "等待开口"
    };
  }

  const rawMid =
    zhChars / (ZH_CHARS_PER_MIN_MID / 60) +
    enWords / (EN_WORDS_PER_MIN_MID / 60);
  const rawMin =
    zhChars / (ZH_CHARS_PER_MIN_FAST / 60) +
    enWords / (EN_WORDS_PER_MIN_FAST / 60);
  const rawMax =
    zhChars / (ZH_CHARS_PER_MIN_SLOW / 60) +
    enWords / (EN_WORDS_PER_MIN_SLOW / 60);

  const estimatedSec = Math.max(1, Math.round(rawMid));
  const minSec = Math.max(1, Math.round(rawMin));
  const maxSec = Math.max(minSec, Math.round(rawMax));
  const ratio = rawMid / safeTarget;
  const barPercent = Math.max(0, Math.min(100, Math.round(ratio * 100)));

  let band: PacingBand;
  let label: string;
  if (ratio < 0.4) {
    band = "short";
    label = "偏短 · 易像抢答";
  } else if (ratio <= 1.1) {
    band = "sweet";
    label = "黄金节奏 · 结构刚好";
  } else if (ratio <= 1.4) {
    band = "long";
    label = "略长 · 建议删减修饰词";
  } else {
    band = "over";
    label = "超长 · 易被面试官打断";
  }

  return {
    zhChars,
    enWords,
    estimatedSec,
    minSec,
    maxSec,
    targetSec: safeTarget,
    ratio: Number(ratio.toFixed(3)),
    barPercent,
    band,
    label
  };
}

export function hasScaffoldMarker(draft: string, lang: ScaffoldLang): boolean {
  const text = String(draft ?? "");
  return text.includes(SCAFFOLD_MARKERS[lang]);
}

/**
 * Pure non-destructive structural scaffold insertion helper.
 * Preserves existing draft verbatim on prepend/append and returns prevDraft for 1-step undo.
 */
export function insertScaffoldNonDestructive(
  draft: string,
  lang: ScaffoldLang = "zh",
  action: ScaffoldInsertAction = "prepend"
): ScaffoldInsertResult {
  const prevDraft = String(draft ?? "");
  const template = SCAFFOLD_TEMPLATES[lang];

  if (hasScaffoldMarker(prevDraft, lang)) {
    return {
      nextDraft: prevDraft,
      prevDraft,
      applied: false,
      mode: "noop",
      alreadyHasScaffold: true
    };
  }

  if (prevDraft.trim() === "") {
    return {
      nextDraft: template,
      prevDraft,
      applied: true,
      mode: "direct",
      alreadyHasScaffold: false
    };
  }

  if (action === "append") {
    return {
      nextDraft: `${prevDraft.trimEnd()}\n\n${template}`,
      prevDraft,
      applied: true,
      mode: "append",
      alreadyHasScaffold: false
    };
  }

  return {
    nextDraft: `${template.trimEnd()}\n\n${prevDraft}`,
    prevDraft,
    applied: true,
    mode: "prepend",
    alreadyHasScaffold: false
  };
}

const CONCLUSION_MARKERS = [
  "【核心结论】",
  "[Takeaway]",
  "核心是",
  "本质",
  "先说结论",
  "直接说",
  "总结就是",
  "我的判断是",
  "in short",
  "first,",
  "bottom line",
  "takeaway"
];

const EXAMPLE_MARKERS = [
  "Creed",
  "moss",
  "KrabAgent",
  "勇拳",
  "驼崽",
  "RayNeo",
  "智能体平台",
  "Jenkins",
  "A9210",
  "A8110",
  "logcat",
  "Eval",
  "MCP",
  "PICO",
  "libUE4",
  "比如",
  "我在",
  "项目中",
  "当时",
  "for example",
  "in my project"
];

const BOUNDED_MARKERS = [
  "%",
  "ms",
  "秒",
  "字节",
  "37/38",
  "64B",
  "待核实",
  "边界",
  "取舍",
  "trade-off",
  "tradeoff",
  "局限",
  "不吹",
  "没测过",
  "优先",
  "limit",
  "not verified"
];

const BLAME_RISK_MARKERS = [
  "甩给开发",
  "甩给产品",
  "甩给",
  "开发的问题",
  "开发那边",
  "产品没说清",
  "不是我的锅",
  "我太菜",
  "我记不清瞎猜",
  "瞎猜",
  "跟网关没关系",
  "前公司太差",
  "都怪"
];

const BLAME_NEGATION_RE =
  /(?:绝不|不会|不能|不要|严禁|避免|也不|没有|并没|不)(?:把|将|再|去|会)?[\u4e00-\u9fff]{0,4}$/;

function isAsciiWordToken(token: string): boolean {
  return /^[A-Za-z0-9-]+$/.test(token);
}

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function tokenMatchesText(text: string, token: string): boolean {
  const lowerText = text.toLowerCase();
  const lowerToken = token.toLowerCase();
  if (isAsciiWordToken(token)) {
    const re = new RegExp(`(?<![A-Za-z])${escapeRegExp(lowerToken)}(?![A-Za-z])`, "i");
    return re.test(lowerText);
  }
  return lowerText.includes(lowerToken);
}

function findMatchedTokens(text: string, tokens: readonly string[]): string[] {
  const hits: string[] = [];
  for (const token of tokens) {
    if (tokenMatchesText(text, token)) {
      hits.push(token);
    }
  }
  return hits;
}

function findActiveBlameTokens(
  text: string,
  tokens: readonly string[]
): string[] {
  const lower = text.toLowerCase();
  const rawHits: string[] = [];
  for (const token of tokens) {
    const lowerToken = token.toLowerCase();
    let idx = lower.indexOf(lowerToken);
    let foundUnnegated = false;
    while (idx !== -1) {
      const before = text.slice(Math.max(0, idx - 10), idx);
      if (!BLAME_NEGATION_RE.test(before)) {
        foundUnnegated = true;
        break;
      }
      idx = lower.indexOf(lowerToken, idx + lowerToken.length);
    }
    if (foundUnnegated) {
      rawHits.push(token);
    }
  }
  // Deduplicate overlapping blame tokens: longer matched phrase supersedes shorter substring
  return rawHits.filter(
    (tok) => !rawHits.some((other) => other !== tok && other.includes(tok))
  );
}

/**
 * Pure non-blocking pre-submit self-check evaluator.
 * Risk-word detection on `noBlame` always surfaces `warn` regardless of manual override.
 */
export function evaluateSelfChecks(
  draft: string,
  manualOverrides?: Partial<Record<SelfCheckId, boolean>>
): SelfCheckItem[] {
  const text = String(draft ?? "");
  const trimmed = text.trim();
  const head = trimmed.slice(0, 60);

  const conclusionHits = findMatchedTokens(head, CONCLUSION_MARKERS);
  const exampleHits = findMatchedTokens(trimmed, EXAMPLE_MARKERS);

  const numericHit = /\b\d+(?:\.\d+)?\s*(?:%|ms|s|MB|GB|B|倍|次|轮|天|条|题)\b|\b\d+\/\d+\b/i.test(
    trimmed
  );
  const boundedHits = findMatchedTokens(trimmed, BOUNDED_MARKERS);
  if (numericHit && boundedHits.length === 0) {
    boundedHits.push("量化数字");
  }

  const blameHits = findActiveBlameTokens(trimmed, BLAME_RISK_MARKERS);

  const resolveToggleStatus = (
    id: Exclude<SelfCheckId, "noBlame">,
    autoOk: boolean
  ): SelfCheckStatus => {
    const manual = manualOverrides?.[id];
    if (manual === true) return "pass";
    if (manual === false) return "pending";
    return autoOk ? "pass" : "pending";
  };

  return [
    {
      id: "conclusion",
      label: "结论先行",
      status: resolveToggleStatus("conclusion", conclusionHits.length > 0),
      autoDetected: conclusionHits.length > 0,
      matchedTokens: conclusionHits,
      hint: "前 1 句直接亮明分层判断或【核心结论】，避免铺垫过长。"
    },
    {
      id: "example",
      label: "真实项目抓手",
      status: resolveToggleStatus("example", exampleHits.length > 0),
      autoDetected: exampleHits.length > 0,
      matchedTokens: exampleHits,
      hint: "带上真实项目名或动作（如 Creed / moss / KrabAgent / logcat / MCP）。"
    },
    {
      id: "bounded",
      label: "量化或诚实边界",
      status: resolveToggleStatus(
        "bounded",
        boundedHits.length > 0 || numericHit
      ),
      autoDetected: boundedHits.length > 0 || numericHit,
      matchedTokens: boundedHits,
      hint: "补 1 个已核实数字（如 ms / % / 37/38）或 1 句诚实边界/取舍。"
    },
    {
      id: "noBlame",
      label: blameHits.length > 0 ? "检测到风险词" : "无甩锅/无自贬",
      status:
        blameHits.length > 0
          ? "warn"
          : manualOverrides?.noBlame === false
          ? "pending"
          : trimmed.length > 0 || manualOverrides?.noBlame === true
          ? "pass"
          : "pending",
      autoDetected: blameHits.length > 0,
      matchedTokens: blameHits,
      hint:
        blameHits.length > 0
          ? `命中「${blameHits.join("、")}」：建议改用「我与研发/产品共同核对证据并明确阻塞风险，未核实处标待核实」。`
          : "避免把发版判断甩给研发/产品，也避免过度自贬或编造猜测。"
    }
  ];
}

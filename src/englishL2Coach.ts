import type {
  DrillLanguageMode,
  DrillQuestion,
  L2BufferLine,
  Mastery,
  ProjectAmmoCard,
  QuestionProgress,
  SpokenGuideEntry
} from "./types";

export type { DrillLanguageMode };
export type L2PracticeStep = "bilingual" | "cue-cards" | "blind";
export type L2DeckFilter = "all" | "q086-q100" | "track-b" | "track-d";
export type L2MasteryFilter = "all" | "red" | "yellow" | "unseen" | "green";
export type L2DurationTargetSec = 45 | 60 | 90;
export type L2FrameCategory =
  | "star-open"
  | "tech-action"
  | "metrics-impact"
  | "honest-tradeoff"
  | "clarify"
  | "survival-buffer";

export interface L2SentenceFrame {
  id: string;
  category: L2FrameCategory;
  categoryLabel: string;
  labelZh: string;
  en: string;
  zh: string;
  source: "vault" | "builtin";
}

export interface L2SentencePair {
  index: number;
  en: string;
  zhHint?: string;
  wordCount: number;
  minSec: number; // at 130 wpm
  maxSec: number; // at 110 wpm
}

export interface L2StandaloneZhHooks {
  coreConclusion?: string;
  actionHooks: string[];
}

export interface L2CueCardData {
  questionId: string;
  hasDedicatedL2: boolean;
  sourceLabel: "spoken-guide" | "project-ammo" | "fallback";
  keyVerbs: string[];
  keyMetrics: string[];
  keyPhrases: string[];
  bilingualLines: L2SentencePair[];
  zhHintsAligned: boolean;
  standaloneZhHooks?: L2StandaloneZhHooks;
  fallbackNotice?: string;
}

export interface L2DurationEstimate {
  enWords: number;
  zhChars: number;
  hasMixedLanguage: boolean;
  minSec: number; // 130 wpm (+ 240 zh cpm)
  maxSec: number; // 110 wpm (+ 200 zh cpm)
  estimatedSec: number; // 120 wpm (+ 220 zh cpm)
  targetSec: L2DurationTargetSec;
  ratio: number;
  barPercent: number; // clamped 0..100
  band: "empty" | "short" | "sweet" | "long" | "over";
  label: string;
}

export interface L2PhraseInsertResult {
  nextDraft: string;
  prevDraft: string;
  applied: boolean;
  reason: "appended" | "duplicate" | "empty-phrase";
}

export const L2_DURATION_TARGETS: readonly L2DurationTargetSec[] = [45, 60, 90];

// Speaking pace aligned with Stage 2 oralScaffold.ts:
// EN L2: 110-130 wpm (midpoint 120); CN: 200-240 chars/min (midpoint 220).
const EN_WPM_SLOW = 110;
const EN_WPM_MID = 120;
const EN_WPM_FAST = 130;
const ZH_CPM_SLOW = 200;
const ZH_CPM_MID = 220;
const ZH_CPM_FAST = 240;

export const L2_FRAME_CATEGORIES: ReadonlyArray<{
  id: L2FrameCategory;
  labelZh: string;
}> = [
  { id: "survival-buffer", labelZh: "救命缓冲句" },
  { id: "star-open", labelZh: "STAR 开场" },
  { id: "tech-action", labelZh: "技术行动" },
  { id: "metrics-impact", labelZh: "指标/结果" },
  { id: "honest-tradeoff", labelZh: "诚实边界/取舍" },
  { id: "clarify", labelZh: "澄清追问" }
];

// Verbatim fallback aligned with read-only 07-详解-广佛外企Behavioral与L2英文快答(Q086-Q100).md
export const BUILTIN_L2_BUFFER_LINES: readonly L2BufferLine[] = [
  {
    index: 1,
    en: "My spoken English is still improving, so I will speak slowly and clearly.",
    zh: "我口语还在提升，所以我会说慢一点、说清楚。"
  },
  {
    index: 2,
    en: "Sorry, could you say that again a bit more slowly?",
    zh: "不好意思，能稍微慢一点再说一遍吗？"
  },
  {
    index: 3,
    en: "Let me think for a few seconds to give a clear example.",
    zh: "让我想几秒，给你一个清楚的例子。"
  },
  {
    index: 4,
    en: "Do you mean how I test it, or how I work with the team?",
    zh: "您是指测试方法，还是团队协作方式？"
  },
  {
    index: 5,
    en: "I do not know the exact word right now, so I will say it in a simple way.",
    zh: "我一时想不起那个词，我用简单的话说。"
  }
];

const BUFFER_LABELS_ZH = [
  "降速开场",
  "没听清请复述",
  "争取 3 秒思考",
  "确认问题焦点",
  "卡壳换简单词"
];

const BUILTIN_NON_BUFFER_FRAMES: readonly L2SentenceFrame[] = [
  // STAR 开场
  {
    id: "star-1",
    category: "star-open",
    categoryLabel: "STAR 开场",
    labelZh: "角色与目标",
    en: "In this project, my role was to [own test quality].",
    zh: "在这个项目中，我的职责是[负责测试质量]。",
    source: "builtin"
  },
  {
    id: "star-2",
    category: "star-open",
    categoryLabel: "STAR 开场",
    labelZh: "核心痛点",
    en: "The main problem was [what failed on real devices].",
    zh: "当时最主要的问题是[在真机上发生了什么故障]。",
    source: "builtin"
  },
  {
    id: "star-3",
    category: "star-open",
    categoryLabel: "STAR 开场",
    labelZh: "一句话结论",
    en: "First, the short answer is [your main takeaway].",
    zh: "先说结论，核心是[你的关键判断]。",
    source: "builtin"
  },
  // 技术行动
  {
    id: "action-1",
    category: "tech-action",
    categoryLabel: "技术行动",
    labelZh: "日志与真机定界",
    en: "First, I checked [the issue] with logs and real devices.",
    zh: "我先用日志和真机排查了[这个问题]。",
    source: "builtin"
  },
  {
    id: "action-2",
    category: "tech-action",
    categoryLabel: "技术行动",
    labelZh: "最小改动原则",
    en: "To keep it safe, I only changed [the key layer].",
    zh: "为了控制风险，我只改了[最关键的那一层]。",
    source: "builtin"
  },
  {
    id: "action-3",
    category: "tech-action",
    categoryLabel: "技术行动",
    labelZh: "控制变量验证",
    en: "I split the test into small steps and checked each one.",
    zh: "我把验证拆成小步骤，逐层对照确认。",
    source: "builtin"
  },
  {
    id: "action-4",
    category: "tech-action",
    categoryLabel: "技术行动",
    labelZh: "自动门禁落地",
    en: "Then I added a simple check to catch this bug early.",
    zh: "之后我加了一道简单门禁，提前拦住这类问题。",
    source: "builtin"
  },
  // 指标/结果
  {
    id: "impact-1",
    category: "metrics-impact",
    categoryLabel: "指标/结果",
    labelZh: "结果直给",
    en: "After that, the result was [verified result].",
    zh: "改完之后，结果是[已核实的验证结果]。",
    source: "builtin"
  },
  {
    id: "impact-2",
    category: "metrics-impact",
    categoryLabel: "指标/结果",
    labelZh: "真机覆盖",
    en: "We tested this on [count] real devices before release.",
    zh: "发版前，我们在[数量]台真机上完成了验证。",
    source: "builtin"
  },
  {
    id: "impact-3",
    category: "metrics-impact",
    categoryLabel: "指标/结果",
    labelZh: "可复现证据",
    en: "I shared clear logs and steps so the team fixed it fast.",
    zh: "我附上了清楚的日志和复现步骤，团队很快定位修复。",
    source: "builtin"
  },
  // 诚实边界/取舍
  {
    id: "trade-1",
    category: "honest-tradeoff",
    categoryLabel: "诚实边界/取舍",
    labelZh: "不知道不瞎猜",
    en: "I do not know the exact number right now.",
    zh: "这个精确数字我现在记不清了，不瞎猜。",
    source: "builtin"
  },
  {
    id: "trade-2",
    category: "honest-tradeoff",
    categoryLabel: "诚实边界/取舍",
    labelZh: "紧排期保核心",
    en: "Because time was tight, we tested the core flow first.",
    zh: "时间紧张时，我们先保住了核心主流程。",
    source: "builtin"
  },
  {
    id: "trade-3",
    category: "honest-tradeoff",
    categoryLabel: "诚实边界/取舍",
    labelZh: "声明未测范围",
    en: "We did not test [edge case] yet, so I noted the risk.",
    zh: "我们还没测到[边界场景]，所以我明确记下了这个风险。",
    source: "builtin"
  },
  // 澄清追问
  {
    id: "clarify-1",
    category: "clarify",
    categoryLabel: "澄清追问",
    labelZh: "确认深浅层级",
    en: "Should I share the high-level flow or the debug steps?",
    zh: "您想先听整体流程，还是具体的排障步骤？",
    source: "builtin"
  },
  {
    id: "clarify-2",
    category: "clarify",
    categoryLabel: "澄清追问",
    labelZh: "确认问题范围",
    en: "Do you want an example from XR devices or AI agents?",
    zh: "您想听 XR 硬件方面的例子，还是 AI Agent 的例子？",
    source: "builtin"
  },
  {
    id: "clarify-3",
    category: "clarify",
    categoryLabel: "澄清追问",
    labelZh: "确认理解准确",
    en: "So your question is about how I rank risks, right?",
    zh: "所以您想问的是我怎么排风险优先级，对吗？",
    source: "builtin"
  }
];

export const L2_GENERIC_STARTER_FRAMES: readonly L2SentencePair[] = [
  {
    index: 1,
    en: "My short takeaway is [state your main point clearly].",
    zhHint: "【Takeaway】一句话先说核心判断",
    wordCount: 9,
    minSec: 4,
    maxSec: 5
  },
  {
    index: 2,
    en: "In my real project [project name], I checked this with logs and tests.",
    zhHint: "【Real Example】带出真实项目与排查动作（未核实数字不编造）",
    wordCount: 13,
    minSec: 6,
    maxSec: 7
  },
  {
    index: 3,
    en: "The trade-off is [state the limit or risk honestly].",
    zhHint: "【Trade-off】补充诚实边界、局限或排期取舍",
    wordCount: 9,
    minSec: 4,
    maxSec: 5
  }
];

const ENGINEERING_VERB_WHITELIST: readonly string[] = [
  "led",
  "built",
  "tested",
  "checked",
  "changed",
  "fixed",
  "ran",
  "focused",
  "moved",
  "split",
  "isolated",
  "tracked",
  "wrote",
  "delivered",
  "verified",
  "measured",
  "compared",
  "blocked",
  "reviewed",
  "designed",
  "added",
  "removed",
  "used",
  "worked on",
  "keep safe"
];

const TECH_ENTITY_REGEX =
  /\b(?:libUE4\.so|KrabAgent|Creed|moss|RayNeo|PICO|Meta|Android|DEX|UMG|UE4|ARM64|Eval|logcat|MetricTool|MCP|RAG|SQL|HTTP|API|BLE|OTA|AB|CI|CD|UI|E2E|ADB|ICMP|RTT|TTL|JSON|TLS|DNS|TCP|JWT|OAuth2|GIL|pass\^k|confirm_id|owner)\b|\b(?:401|403|409|429|502|504|64B|64-byte|600s|v\d+)\b|\b\d+\/\d+\b/gi;

// Composite branches MUST precede bare numbers so tokens like "37/38", "100%",
// "99.9%", "200 ms", "10 MB", and "64-byte" are never truncated.
const METRIC_TOKEN_REGEX =
  /\b\d+\/\d+\b|\b\d+(?:\.\d+)?-(?:byte|second|minute|hour|day|step|round|level)\b|\b\d+(?:\.\d+)?\s*(?:%|ms|MB|GB\+|GB|KB|B|s|p|x)(?![A-Za-z])|\bv\d+(?:\.\d+)?\b|\b(?:two|three|four|five|six|seven|ten|twelve|thirty)\s+(?:PICO|Android|years?|devices?|layers?|steps?|games?|weeks?|rounds?|headsets?|versions?)\b|\b\d+(?:\.\d+)?\b/gi;

export function normalizeLanguageMode(raw: unknown): DrillLanguageMode {
  return raw === "en-l2" ? "en-l2" : "zh";
}

export function normalizeL2TargetDuration(raw: unknown): L2DurationTargetSec {
  const num = Number(raw);
  if (num === 45 || num === 60 || num === 90) return num;
  return 60;
}

export function getL2SentenceFrames(
  bundleBufferLines?: readonly L2BufferLine[]
): L2SentenceFrame[] {
  const validVaultBuffers = Array.isArray(bundleBufferLines)
    ? bundleBufferLines.filter(
        (b) => b && typeof b.en === "string" && b.en.trim().length > 0
      )
    : [];

  const usingVault = validVaultBuffers.length > 0;
  const sourceBuffers = usingVault ? validVaultBuffers : BUILTIN_L2_BUFFER_LINES;

  const bufferFrames: L2SentenceFrame[] = sourceBuffers.map((line, idx) => ({
    id: `buffer-${line.index ?? idx + 1}`,
    category: "survival-buffer",
    categoryLabel: "救命缓冲句",
    labelZh: BUFFER_LABELS_ZH[idx] ?? `救命缓冲句 ${idx + 1}`,
    en: line.en.trim(),
    zh: String(line.zh ?? "").trim(),
    source: usingVault ? "vault" : "builtin"
  }));

  return [...bufferFrames, ...BUILTIN_NON_BUFFER_FRAMES];
}

function countEnglishTokens(text: string): string[] {
  const matches = String(text ?? "").match(
    /[A-Za-z0-9]+(?:['’.-][A-Za-z0-9]+)*/g
  );
  return matches ?? [];
}

function countChineseChars(text: string): number {
  const matches = String(text ?? "").match(/[\u4e00-\u9fff]/g);
  return matches ? matches.length : 0;
}

/**
 * Splits English L2 text into clean spoken sentences while protecting filenames
 * (libUE4.so), versions (v1.0 / 97.37%), and common abbreviations (e.g., i.e., vs.).
 */
export function splitL2Sentences(text: string): string[] {
  const raw = String(text ?? "")
    .replace(/\r\n/g, "\n")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{2,}/g, "\n")
    .trim();

  if (!raw) return [];

  // Guard dots inside abbreviations, decimals, versions, and filenames
  const DOT_TOKEN = "\uE000";
  let guarded = raw
    .replace(/\b(e\.g|i\.e|vs|etc|Mr|Ms|Dr|No)\./gi, (m) =>
      m.replace(/\./g, DOT_TOKEN)
    )
    .replace(/([A-Za-z0-9])\.(?=[A-Za-z0-9])/g, `$1${DOT_TOKEN}`)
    .replace(/\.{2,}/g, (m) => m.replace(/\./g, DOT_TOKEN));

  // Split by sentence terminators or explicit newlines
  const parts = guarded
    .split(/(?<=[.?!])\s+|\n+/)
    .map((s) => s.replace(new RegExp(DOT_TOKEN, "g"), ".").trim())
    .map((s) => s.replace(/^[-*•>\s]+/, "").trim())
    .filter((s) => /[A-Za-z0-9\u4e00-\u9fff]/.test(s));

  return parts;
}

function buildSentencePairs(
  enText: string,
  zhHints: string[]
): L2SentencePair[] {
  const sentences = splitL2Sentences(enText);
  return sentences.map((en, idx) => {
    const wordCount = countEnglishTokens(en).length;
    const minSec =
      wordCount > 0 ? Math.max(1, Math.round(wordCount / (EN_WPM_FAST / 60))) : 0;
    const maxSec =
      wordCount > 0 ? Math.max(minSec, Math.round(wordCount / (EN_WPM_SLOW / 60))) : 0;
    const hint = zhHints[idx] ? zhHints[idx].trim() : undefined;
    return {
      index: idx + 1,
      en,
      zhHint: hint,
      wordCount,
      minSec,
      maxSec
    };
  });
}

function dedupeStringsCI(items: readonly string[], limit?: number): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of items) {
    const cleaned = String(raw ?? "")
      .trim()
      .replace(/^[`"'“”‘’]+|[`"'“”‘’]+$/g, "")
      .trim();
    if (!cleaned) continue;
    const key = cleaned.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(cleaned);
    if (limit && out.length >= limit) break;
  }
  return out;
}

function extractMetricsFromText(text: string): string[] {
  const raw = String(text ?? "");
  const matches = raw.match(METRIC_TOKEN_REGEX) ?? [];
  // Also preserve explicit "64-byte patch" style units cleanly; filter bare single-digit articles if any
  const filtered = matches.filter((m) => {
    const t = m.trim();
    if (!t) return false;
    return !/^(?:0|1|2)$/.test(t);
  });
  return dedupeStringsCI(filtered, 10);
}

function extractVerbsFromText(text: string): string[] {
  const lower = String(text ?? "").toLowerCase();
  const hits: string[] = [];
  for (const verb of ENGINEERING_VERB_WHITELIST) {
    const escaped = verb.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const re = new RegExp(`\\b${escaped}\\b`, "i");
    if (re.test(lower)) {
      hits.push(verb);
    }
  }
  return dedupeStringsCI(hits, 8);
}

function extractTechEntities(text: string): string[] {
  const raw = String(text ?? "");
  const matches = raw.match(TECH_ENTITY_REGEX) ?? [];
  return dedupeStringsCI(matches, 10);
}

function stripMarkdownLite(text: string): string {
  return String(text ?? "")
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/\s+/g, " ")
    .trim();
}

export function extractL2CueCards(
  question: DrillQuestion,
  guide?: SpokenGuideEntry | null,
  linkedAmmo?: ProjectAmmoCard | null
): L2CueCardData {
  const qId = question?.id ?? "";
  const dedicatedEn = String(guide?.l2English ?? "").trim();
  const cleanCore = guide?.coreConclusion
    ? stripMarkdownLite(guide.coreConclusion)
    : "";
  const cleanActionHooks = Array.isArray(guide?.actionHooks)
    ? guide.actionHooks.map(stripMarkdownLite).filter(Boolean)
    : [];
  const zhHints: string[] = [];
  if (cleanCore) {
    zhHints.push(`核心思路：${cleanCore}`);
  }
  for (const clean of cleanActionHooks) {
    zhHints.push(`抓手对应：${clean}`);
  }

  // Case 1: Dedicated SpokenGuideEntry.l2English exists (e.g. Q-086~Q-100)
  if (dedicatedEn) {
    const sentences = splitL2Sentences(dedicatedEn);
    const zhHintsAligned =
      sentences.length > 0 && zhHints.length === sentences.length;
    const bilingualLines = buildSentencePairs(
      dedicatedEn,
      zhHintsAligned ? zhHints : []
    );
    if (bilingualLines.length > 0) {
      const rawKeywords = Array.isArray(guide?.l2Keywords)
        ? guide.l2Keywords
        : [];
      const keyPhrases = dedupeStringsCI(rawKeywords, 10);
      const keyMetrics = extractMetricsFromText(dedicatedEn);
      const keyVerbs = extractVerbsFromText(dedicatedEn);
      const hasStandaloneHooks =
        !zhHintsAligned && (cleanCore.length > 0 || cleanActionHooks.length > 0);
      return {
        questionId: qId,
        hasDedicatedL2: true,
        sourceLabel: "spoken-guide",
        keyVerbs,
        keyMetrics,
        keyPhrases,
        bilingualLines,
        zhHintsAligned,
        standaloneZhHooks: hasStandaloneHooks
          ? {
              coreConclusion: cleanCore || undefined,
              actionHooks: cleanActionHooks
            }
          : undefined
      };
    }
  }

  const fallbackNotice =
    "本题暂无专属 L2 英文范文，已自动提取关键词与参考句式兜底";

  // Case 2: Linked ProjectAmmoCard has a verified englishHook
  const ammoHook = String(linkedAmmo?.englishHook ?? "").trim();
  if (ammoHook) {
    const bilingualLines = buildSentencePairs(
      ammoHook,
      linkedAmmo?.oneLinePitch
        ? [`关联弹药 ${linkedAmmo.title}：${stripMarkdownLite(linkedAmmo.oneLinePitch)}`]
        : zhHints
    );
    const entities = extractTechEntities(
      [question?.question, question?.anchor, ammoHook].filter(Boolean).join(" ")
    );
    const extraPhrases = dedupeStringsCI(
      [
        ...(Array.isArray(guide?.l2Keywords) ? guide.l2Keywords : []),
        ...entities
      ],
      10
    );
    return {
      questionId: qId,
      hasDedicatedL2: false,
      sourceLabel: "project-ammo",
      keyVerbs: extractVerbsFromText(ammoHook),
      keyMetrics: extractMetricsFromText(ammoHook),
      keyPhrases: extraPhrases,
      bilingualLines:
        bilingualLines.length > 0
          ? bilingualLines
          : L2_GENERIC_STARTER_FRAMES.map((f) => ({ ...f })),
      zhHintsAligned: false,
      fallbackNotice
    };
  }

  // Case 3: Safe generic fallback from factual tokens in question/anchor/guide (ZERO fabricated metrics!)
  const factPoolText = [
    question?.question,
    question?.anchor,
    guide?.oneLiner
  ]
    .filter(Boolean)
    .join(" ");
  const keyPhrases = dedupeStringsCI(
    [
      ...(Array.isArray(guide?.l2Keywords) ? guide.l2Keywords : []),
      ...extractTechEntities(factPoolText)
    ],
    10
  );
  const keyMetrics = extractMetricsFromText(factPoolText);
  const keyVerbs = extractVerbsFromText(factPoolText);

  return {
    questionId: qId,
    hasDedicatedL2: false,
    sourceLabel: "fallback",
    keyVerbs: keyVerbs.length > 0 ? keyVerbs : ["checked", "tested", "fixed"],
    keyMetrics,
    keyPhrases,
    bilingualLines: L2_GENERIC_STARTER_FRAMES.map((f) => ({ ...f })),
    zhHintsAligned: false,
    fallbackNotice
  };
}

/**
 * Pure L2 English speaking duration estimator (110-130 wpm, midpoint 120 wpm).
 * Mixed CN/EN text is safely counted without returning NaN.
 */
export function estimateL2SpeakingDuration(
  text: string,
  targetSec: L2DurationTargetSec = 60
): L2DurationEstimate {
  const safeTarget = normalizeL2TargetDuration(targetSec);
  const raw = String(text ?? "");
  const enWords = countEnglishTokens(raw).length;
  const zhChars = countChineseChars(raw);
  const hasMixedLanguage = enWords > 0 && zhChars > 0;

  if (enWords === 0 && zhChars === 0) {
    return {
      enWords: 0,
      zhChars: 0,
      hasMixedLanguage: false,
      minSec: 0,
      maxSec: 0,
      estimatedSec: 0,
      targetSec: safeTarget,
      ratio: 0,
      barPercent: 0,
      band: "empty",
      label: "等待开口"
    };
  }

  const rawMin = enWords / (EN_WPM_FAST / 60) + zhChars / (ZH_CPM_FAST / 60);
  const rawMid = enWords / (EN_WPM_MID / 60) + zhChars / (ZH_CPM_MID / 60);
  const rawMax = enWords / (EN_WPM_SLOW / 60) + zhChars / (ZH_CPM_SLOW / 60);

  const estimatedSec = Math.max(1, Math.round(rawMid));
  const minSec = Math.max(1, Math.round(rawMin));
  const maxSec = Math.max(minSec, Math.round(rawMax));
  const ratio = rawMid / safeTarget;
  const barPercent = Math.max(0, Math.min(100, Math.round(ratio * 100)));

  let band: L2DurationEstimate["band"];
  let label: string;
  if (ratio < 0.4) {
    band = "short";
    label = "偏短 · 易像抢答";
  } else if (ratio <= 1.1) {
    band = "sweet";
    label = "黄金节奏 · L2 刚好";
  } else if (ratio <= 1.4) {
    band = "long";
    label = "略长 · 建议拆短句";
  } else {
    band = "over";
    label = "超长 · 易被打断";
  }

  return {
    enWords,
    zhChars,
    hasMixedLanguage,
    minSec,
    maxSec,
    estimatedSec,
    targetSec: safeTarget,
    ratio: Number(ratio.toFixed(3)),
    barPercent,
    band,
    label
  };
}

/**
 * Non-destructively appends a short L2 phrase to the draft textarea.
 * Deduplicates exact matches (case-insensitive) and returns prevDraft for 1-step undo.
 */
export function insertL2PhraseNonDestructive(
  draft: string,
  phrase: string
): L2PhraseInsertResult {
  const prevDraft = String(draft ?? "");
  const cleanPhrase = String(phrase ?? "").trim();

  if (!cleanPhrase) {
    return {
      nextDraft: prevDraft,
      prevDraft,
      applied: false,
      reason: "empty-phrase"
    };
  }

  if (prevDraft.toLowerCase().includes(cleanPhrase.toLowerCase())) {
    return {
      nextDraft: prevDraft,
      prevDraft,
      applied: false,
      reason: "duplicate"
    };
  }

  if (prevDraft.trim() === "") {
    return {
      nextDraft: cleanPhrase,
      prevDraft,
      applied: true,
      reason: "appended"
    };
  }

  const trimmedEnd = prevDraft.replace(/[ \t]+$/, "");
  const separator = /[\n]$/.test(trimmedEnd) ? "" : " ";
  return {
    nextDraft: `${trimmedEnd}${separator}${cleanPhrase}`,
    prevDraft,
    applied: true,
    reason: "appended"
  };
}

export function isQ086ToQ100Question(q: DrillQuestion): boolean {
  const m = String(q?.id ?? "").match(/^Q-(\d{3})$/);
  if (m) {
    const n = Number(m[1]);
    if (n >= 86 && n <= 100) return true;
  }
  return String(q?.track ?? "").includes("外企英文");
}

export function isTrackBQuestion(q: DrillQuestion): boolean {
  return String(q?.track ?? "").toLowerCase().includes("track b");
}

export function isTrackDQuestion(q: DrillQuestion): boolean {
  return String(q?.track ?? "").toLowerCase().includes("track d");
}

export function isEnglishDeckQuestion(q: DrillQuestion): boolean {
  return isQ086ToQ100Question(q) || isTrackBQuestion(q) || isTrackDQuestion(q);
}

export function filterL2Deck(
  questions: readonly DrillQuestion[],
  progressItems: Record<string, QuestionProgress>,
  deckFilter: L2DeckFilter,
  masteryFilter: L2MasteryFilter,
  search = ""
): DrillQuestion[] {
  const kw = String(search ?? "").trim().toLowerCase();
  return questions.filter((q) => {
    if (deckFilter === "all" && !isEnglishDeckQuestion(q)) return false;
    if (deckFilter === "q086-q100" && !isQ086ToQ100Question(q)) return false;
    if (deckFilter === "track-b" && !isTrackBQuestion(q)) return false;
    if (deckFilter === "track-d" && !isTrackDQuestion(q)) return false;

    const prog = progressItems[q.id];
    const mastery: Mastery = prog?.mastery ?? "unseen";
    if (masteryFilter !== "all" && mastery !== masteryFilter) return false;

    if (!kw) return true;
    return (
      q.id.toLowerCase().includes(kw) ||
      q.question.toLowerCase().includes(kw) ||
      q.track.toLowerCase().includes(kw) ||
      q.anchor.toLowerCase().includes(kw)
    );
  });
}

import { formatLocalDate } from "./dailySprint";
import { BUILTIN_L2_BUFFER_LINES } from "./englishL2Coach";
import {
  extractCardMatchTokens,
  normalizeTrackCode,
  tokenMatchesText
} from "./projectAmmoParser";
import { getMastery } from "./sm2";
import type {
  DrillQuestion,
  L2BufferLine,
  Mastery,
  ProjectAmmoCard,
  QuestionProgress,
  SpokenGuideEntry
} from "./types";

export const JD_MAX_LENGTH = 20000;
export const JD_TARGET_QUESTIONS = 8;
export const JD_TARGET_AMMO = 3;
export const JD_TARGET_L2_LINES = 2;

export type JdTrackKey =
  | "Track B"
  | "Track D"
  | "Track C"
  | "Foreign English"
  | "Engineering";

export interface JdPreset {
  id: "track-b-xr" | "track-d-agent";
  label: string;
  shortLabel: string;
  description: string;
  jdText: string;
}

export interface JdTrackWeight {
  key: JdTrackKey;
  label: string;
  score: number;
  matchedKeywords: string[];
}

export interface JdPrepQuestionItem {
  question: DrillQuestion;
  mastery: Mastery;
  matchScore: number;
  matchedTerms: string[];
  isFallback: boolean;
  fallbackReason?: string;
}

export interface JdPrepAmmoItem {
  card: ProjectAmmoCard;
  score: number;
  matchReasons: string[];
}

export interface JdPrepL2Line {
  en: string;
  zh: string;
  usageLabel: string;
}

export interface JdPrepPack {
  date: string;
  jdLength: number;
  wasTruncated: boolean;
  isEmptyInput: boolean;
  hasDirectMatch: boolean;
  trackWeights: JdTrackWeight[];
  matchedKeywords: string[];
  questions: JdPrepQuestionItem[];
  ammoCards: JdPrepAmmoItem[];
  l2Lines: JdPrepL2Line[];
  fallbackNotes: string[];
}

export interface BuildJdPrepInput {
  jdText: string;
  questions: DrillQuestion[];
  progressMap: Record<string, QuestionProgress>;
  ammoCards: ProjectAmmoCard[];
  guidesById?: Record<string, SpokenGuideEntry>;
  l2BufferLines?: readonly L2BufferLine[];
  today?: string;
}

/**
 * Pure generic role requirement presets — zero fabricated company metrics or personal experience.
 */
export const JD_PRESETS: readonly JdPreset[] = [
  {
    id: "track-b-xr",
    label: "Track B · XR / AI 眼镜测开",
    shortLabel: "Track B 预设",
    description: "XR/VR/AR/OpenXR、Unity/FPS 掉帧、BLE/Wi-Fi、固件 OTA 与端侧真机自动化",
    jdText: [
      "Senior SDET / QA Engineer - XR & AI Smart Glasses",
      "Responsibilities:",
      "- Own end-to-end quality for XR / VR / AR / MR smart glasses and OpenXR / Unity apps.",
      "- Design real-device automation (Android / ADB / Python / pytest) covering BLE, Wi-Fi, OTA firmware upgrades, latency, FPS drop (掉帧), power (功耗) and thermal (发热) checks.",
      "- Build CI/CD regression gates in Jenkins / GitHub Actions and triage crash logs across hardware and software teams.",
      "- Clear English communication for cross-team collaboration with global stakeholders."
    ].join("\n")
  },
  {
    id: "track-d-agent",
    label: "Track D · AI Agent 评测与安全",
    shortLabel: "Track D 预设",
    description: "AI Agent、LLM Eval、RAG、Prompt Injection/幻觉/护栏与 Tool Calling 回归门禁",
    jdText: [
      "AI Agent Evaluation & Safety QA Engineer (SDET)",
      "Responsibilities:",
      "- Build automated LLM Eval & benchmark regression suites for AI Agent workflows, RAG pipelines, and Tool Calling / Function Calling (MCP).",
      "- Design red team (红队) tests for prompt injection (提示注入), hallucination (幻觉), safety guardrails (护栏) and permission boundaries.",
      "- Automate API & CI/CD quality gates using Python, pytest, and Docker.",
      "- Collaborate in English with global product and research teams to report risks honestly."
    ].join("\n")
  }
];

const TRACK_LABELS: Record<JdTrackKey, string> = {
  "Track B": "Track B · XR/硬件",
  "Track D": "Track D · AI Agent",
  "Track C": "Track C · 自动化/后端",
  "Foreign English": "外企英语协作",
  Engineering: "工程与 CI/CD"
};

const TRACK_ORDER: readonly JdTrackKey[] = [
  "Track B",
  "Track D",
  "Track C",
  "Foreign English",
  "Engineering"
];

const TRACK_KEYWORDS: Record<JdTrackKey, readonly string[]> = {
  "Track B": [
    "xr",
    "vr",
    "ar",
    "mr",
    "openxr",
    "unity",
    "unreal",
    "rayneo",
    "fps",
    "掉帧",
    "ble",
    "bluetooth",
    "wi-fi",
    "wifi",
    "ota",
    "固件",
    "功耗",
    "发热",
    "延迟",
    "latency",
    "android",
    "adb",
    "真机",
    "眼镜",
    "硬件",
    "穿戴",
    "头显"
  ],
  "Track D": [
    "agent",
    "ai",
    "llm",
    "rag",
    "eval",
    "evaluation",
    "benchmark",
    "hallucination",
    "幻觉",
    "prompt",
    "injection",
    "注入",
    "guardrail",
    "护栏",
    "safety",
    "安全",
    "red team",
    "红队",
    "tool calling",
    "function calling",
    "mcp",
    "评测",
    "智能体",
    "大模型"
  ],
  "Track C": [
    "pytest",
    "playwright",
    "selenium",
    "appium",
    "python",
    "go",
    "golang",
    "typescript",
    "java",
    "sql",
    "redis",
    "api",
    "压测",
    "性能",
    "locust",
    "jmeter",
    "自动化"
  ],
  "Foreign English": [
    "english",
    "spoken",
    "bilingual",
    "global",
    "international",
    "cross-team",
    "stakeholder",
    "multinational",
    "英语",
    "英文",
    "外企",
    "跨国",
    "跨团队"
  ],
  Engineering: [
    "ci",
    "cd",
    "jenkins",
    "github actions",
    "docker",
    "kubernetes",
    "k8s",
    "git",
    "quality gate",
    "质量门禁",
    "回归",
    "regression",
    "sdet",
    "qa"
  ]
};

const FOREIGN_FOCUS_TRIGGERS = [
  "english",
  "cross-team",
  "global",
  "stakeholder",
  "clarify",
  "international",
  "multinational",
  "英语",
  "英文",
  "跨团队"
];

const L2_BUFFER_USAGE_LABELS = [
  "降速开场",
  "请对方复述",
  "争取 3 秒思考",
  "确认问题焦点",
  "换简单表达"
];

function masteryWeaknessRank(mastery: Mastery): number {
  if (mastery === "red") return 0;
  if (mastery === "yellow") return 1;
  if (mastery === "unseen") return 2;
  return 3;
}

function getSafeLastScore(
  progressMap: Record<string, QuestionProgress>,
  qid: string
): number {
  const s = progressMap?.[qid]?.lastScore;
  return typeof s === "number" && Number.isFinite(s) ? s : 99;
}

function isForeignL2Question(q: DrillQuestion): boolean {
  const track = String(q.track ?? "");
  const section = String(q.section ?? "");
  if (track.includes("外企英文") || section.includes("外企英文")) return true;
  const m = String(q.id ?? "").trim().match(/^Q-(\d+)$/i);
  if (!m) return false;
  const n = Number(m[1]);
  return Number.isInteger(n) && n >= 86 && n <= 100;
}

function sanitizePlainTextLine(raw: string): string {
  return String(raw ?? "")
    .replace(/[\r\n]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function pickL2Lines(
  jdLower: string,
  dominantTrack: JdTrackKey | undefined,
  foreignScore: number,
  totalTrackScore: number,
  vaultLines?: readonly L2BufferLine[]
): JdPrepL2Line[] {
  const validVault = Array.isArray(vaultLines)
    ? vaultLines.filter((l) => l && typeof l.en === "string" && l.en.trim())
    : [];
  const source = validVault.length > 0 ? validVault : BUILTIN_L2_BUFFER_LINES;
  if (source.length === 0) return [];

  const foreignShare = totalTrackScore > 0 ? foreignScore / totalTrackScore : 0;
  const preferClarify =
    dominantTrack === "Foreign English" ||
    foreignShare >= 0.25 ||
    FOREIGN_FOCUS_TRIGGERS.some((tok) => tokenMatchesText(jdLower, tok)) &&
      dominantTrack !== "Track B" &&
      dominantTrack !== "Track D";

  // Differentiate L2 survival lines by dominant interview track:
  // - Foreign English: slow opener (1) + confirm question focus (4)
  // - Track D (AI Agent Eval/Safety): slow opener (1) + simplify technical jargon (5)
  // - Track B / default (XR/hardware/debug): slow opener (1) + buy 3s thinking time (3)
  const targetIndices = preferClarify
    ? [1, 4]
    : dominantTrack === "Track D"
    ? [1, 5]
    : [1, 3];
  const picked: JdPrepL2Line[] = [];
  const seenEn = new Set<string>();

  for (const idx of targetIndices) {
    const found =
      source.find((l) => l.index === idx) ?? source[Math.min(idx - 1, source.length - 1)];
    if (!found) continue;
    const key = found.en.trim().toLowerCase();
    if (seenEn.has(key)) continue;
    seenEn.add(key);
    const labelIdx =
      typeof found.index === "number" && found.index >= 1 && found.index <= 5
        ? found.index - 1
        : picked.length;
    picked.push({
      en: found.en.trim(),
      zh: String(found.zh ?? "").trim(),
      usageLabel: L2_BUFFER_USAGE_LABELS[labelIdx] ?? "开口缓冲"
    });
    if (picked.length >= JD_TARGET_L2_LINES) break;
  }

  for (const line of source) {
    if (picked.length >= JD_TARGET_L2_LINES) break;
    const key = line.en.trim().toLowerCase();
    if (seenEn.has(key)) continue;
    seenEn.add(key);
    picked.push({
      en: line.en.trim(),
      zh: String(line.zh ?? "").trim(),
      usageLabel: "开口缓冲"
    });
  }

  return picked;
}

/**
 * Pure deterministic local JD matcher (ZERO LLM calls, ZERO fetch, ZERO spawn, ZERO Math.random).
 * Strictly excludes tier: B and doNotCite project ammo cards before scoring.
 */
export function buildJdPrepPack(input: BuildJdPrepInput): JdPrepPack {
  const date =
    typeof input.today === "string" && /^\d{4}-\d{2}-\d{2}$/.test(input.today)
      ? input.today
      : formatLocalDate(new Date());

  const rawText = typeof input.jdText === "string" ? input.jdText : "";
  const rawLength = rawText.length;
  const trimmed = rawText.trim();

  if (!trimmed) {
    return {
      date,
      jdLength: 0,
      wasTruncated: false,
      isEmptyInput: true,
      hasDirectMatch: false,
      trackWeights: [],
      matchedKeywords: [],
      questions: [],
      ammoCards: [],
      l2Lines: [],
      fallbackNotes: [
        "请先粘贴目标岗位 JD，或点击上方 Track B / Track D 示例预设生成突击包。"
      ]
    };
  }

  const wasTruncated = rawLength > JD_MAX_LENGTH;
  const safeJd = wasTruncated ? rawText.slice(0, JD_MAX_LENGTH) : rawText;
  const jdLower = safeJd.toLowerCase();

  const fallbackNotes: string[] = [];
  if (wasTruncated) {
    fallbackNotes.push(
      `输入 JD 共 ${rawLength} 字符，已安全截断至前 ${JD_MAX_LENGTH} 字符参与本地匹配。`
    );
  }

  // 1. Track weights & deduplicated word-boundary-safe keywords
  const trackWeights: JdTrackWeight[] = [];
  const activeTrackScores = new Map<JdTrackKey, number>();
  const matchedKeywords: string[] = [];
  const seenKw = new Set<string>();

  for (const key of TRACK_ORDER) {
    const bucketMatched: string[] = [];
    for (const kw of TRACK_KEYWORDS[key]) {
      if (tokenMatchesText(jdLower, kw)) {
        bucketMatched.push(kw);
        const low = kw.toLowerCase();
        if (!seenKw.has(low)) {
          seenKw.add(low);
          matchedKeywords.push(kw);
        }
      }
    }
    if (bucketMatched.length > 0) {
      const score = bucketMatched.length * 2;
      activeTrackScores.set(key, score);
      trackWeights.push({
        key,
        label: TRACK_LABELS[key],
        score,
        matchedKeywords: bucketMatched
      });
    }
  }

  trackWeights.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return TRACK_ORDER.indexOf(a.key) - TRACK_ORDER.indexOf(b.key);
  });

  // 2. Deduplicate questions by id
  const uniqueQuestions: DrillQuestion[] = [];
  const seenQids = new Set<string>();
  for (const q of input.questions ?? []) {
    if (!q || !q.id) continue;
    if (seenQids.has(q.id)) continue;
    seenQids.add(q.id);
    uniqueQuestions.push(q);
  }

  const progressMap = input.progressMap ?? {};
  const guidesById = input.guidesById ?? {};

  // 3. Score questions deterministically with relevance tiers (FIX-2)
  const totalTrackScore = Array.from(activeTrackScores.values()).reduce(
    (sum, s) => sum + s,
    0
  );
  const topTrackKey = trackWeights[0]?.key;
  const kwPrimaryTrack = new Map<string, JdTrackKey>();
  for (const key of TRACK_ORDER) {
    for (const kw of TRACK_KEYWORDS[key]) {
      const low = kw.toLowerCase();
      if (!kwPrimaryTrack.has(low)) kwPrimaryTrack.set(low, key);
    }
  }

  const getKwWeight = (kw: string): number => {
    const owner = kwPrimaryTrack.get(kw.toLowerCase());
    if (!owner || totalTrackScore <= 0) return 1;
    const ownerScore = activeTrackScores.get(owner) ?? 0;
    const share = ownerScore / totalTrackScore;
    if (owner === topTrackKey || share >= 0.25) return 1;
    if (share >= 0.12) return 0.7;
    return 0.4;
  };

  const directMatches: Array<JdPrepQuestionItem & { relevanceTier: number }> = [];
  const unmatched: JdPrepQuestionItem[] = [];

  for (const q of uniqueQuestions) {
    const mastery = getMastery(progressMap, q.id);
    const guide = guidesById[q.id];
    const qTrack =
      normalizeTrackCode(q.track) ?? normalizeTrackCode(q.section);
    const qTitleLower = String(q.question ?? "").toLowerCase();
    const qExtraLower = [
      q.anchor ?? "",
      q.track ?? "",
      q.section ?? "",
      guide?.oneLiner ?? "",
      guide?.coreConclusion ?? "",
      ...(guide?.actionHooks ?? [])
    ]
      .join(" ")
      .toLowerCase();

    let matchScore = 0;
    let matchedTopTrack = false;
    let matchedStrongTrack = false;
    const matchedTerms: string[] = [];
    const seenTerms = new Set<string>();
    const pushTerm = (term: string) => {
      const low = term.toLowerCase();
      if (seenTerms.has(low)) return;
      seenTerms.add(low);
      matchedTerms.push(term);
    };

    if (
      qTrack &&
      (qTrack === "Track B" || qTrack === "Track D" || qTrack === "Track C")
    ) {
      const ts = activeTrackScores.get(qTrack) ?? 0;
      if (ts > 0) {
        const share = totalTrackScore > 0 ? ts / totalTrackScore : 1;
        if (qTrack === topTrackKey) matchedTopTrack = true;
        if (share >= 0.12) matchedStrongTrack = true;
        matchScore += Math.max(2, Math.round(share * 14 * 10) / 10);
        pushTerm(qTrack);
      }
    }

    if (isForeignL2Question(q)) {
      const fsScore = activeTrackScores.get("Foreign English") ?? 0;
      if (fsScore > 0) {
        const share = totalTrackScore > 0 ? fsScore / totalTrackScore : 1;
        if (topTrackKey === "Foreign English") matchedTopTrack = true;
        if (share >= 0.1) matchedStrongTrack = true;
        matchScore += Math.max(2, Math.round(share * 14 * 10) / 10);
        pushTerm("外企英文");
      }
    }

    let kwHitCount = 0;
    for (const kw of matchedKeywords) {
      const w = getKwWeight(kw);
      if (tokenMatchesText(qTitleLower, kw)) {
        matchScore += Math.round(5 * w * 10) / 10;
        kwHitCount++;
        pushTerm(kw);
      } else if (tokenMatchesText(qExtraLower, kw)) {
        matchScore += Math.round(3 * w * 10) / 10;
        kwHitCount++;
        pushTerm(kw);
      }
    }

    matchScore = Math.round(matchScore * 10) / 10;

    // Relevance tiering so core Track B/D questions always lead over incidental red carryovers:
    // Tier 0: primary-track match (or strong track + multi-keyword)
    // Tier 1: multi-keyword or non-incidental track match
    // Tier 2: incidental single generic token match (e.g. lone "python" or "api")
    const relevanceTier =
      matchedTopTrack || (matchedStrongTrack && kwHitCount >= 2) || matchScore >= 14
        ? 0
        : matchedStrongTrack || kwHitCount >= 2 || matchScore >= 8
        ? 1
        : 2;

    const item: JdPrepQuestionItem = {
      question: q,
      mastery,
      matchScore,
      matchedTerms: matchedTerms.slice(0, 5),
      isFallback: false
    };

    if (matchScore > 0) {
      directMatches.push({ ...item, relevanceTier });
    } else {
      unmatched.push(item);
    }
  }

  directMatches.sort((a, b) => {
    if (a.relevanceTier !== b.relevanceTier) {
      return a.relevanceTier - b.relevanceTier;
    }
    const wa = masteryWeaknessRank(a.mastery);
    const wb = masteryWeaknessRank(b.mastery);
    if (wa !== wb) return wa - wb;
    if (b.matchScore !== a.matchScore) return b.matchScore - a.matchScore;
    if (wa !== 2) {
      const sa = getSafeLastScore(progressMap, a.question.id);
      const sb = getSafeLastScore(progressMap, b.question.id);
      if (sa !== sb) return sa - sb;
    }
    return a.question.id.localeCompare(b.question.id);
  });

  unmatched.sort((a, b) => {
    const wa = masteryWeaknessRank(a.mastery);
    const wb = masteryWeaknessRank(b.mastery);
    if (wa !== wb) return wa - wb;
    if (wa !== 2) {
      const sa = getSafeLastScore(progressMap, a.question.id);
      const sb = getSafeLastScore(progressMap, b.question.id);
      if (sa !== sb) return sa - sb;
    }
    return a.question.id.localeCompare(b.question.id);
  });

  const targetCount = Math.min(JD_TARGET_QUESTIONS, uniqueQuestions.length);
  const hasDirectMatch = directMatches.length > 0;
  const selectedQuestions: JdPrepQuestionItem[] = directMatches
    .slice(0, targetCount)
    .map(({ relevanceTier: _tier, ...rest }) => rest);

  if (uniqueQuestions.length === 0) {
    fallbackNotes.push("当前题库为空，无法生成定向突击题目。");
  } else if (selectedQuestions.length < targetCount) {
    const need = targetCount - selectedQuestions.length;
    const reason = hasDirectMatch
      ? "匹配题不足，已按当前薄弱度补位"
      : "JD 未直接命中题库关键词，已按当前薄弱度回退";
    for (const u of unmatched.slice(0, need)) {
      selectedQuestions.push({
        ...u,
        isFallback: true,
        fallbackReason: reason
      });
    }
    if (!hasDirectMatch) {
      fallbackNotes.push(
        `JD 未直接命中题库关键词，已按当前薄弱题生成通用 ${selectedQuestions.length} 题突击包。`
      );
    } else {
      fallbackNotes.push(
        `JD 直接命中 ${directMatches.length} 题，其余 ${need} 题已按当前薄弱度补齐。`
      );
    }
  }

  if (uniqueQuestions.length > 0 && uniqueQuestions.length < JD_TARGET_QUESTIONS) {
    fallbackNotes.push(
      `当前题库共 ${uniqueQuestions.length} 题，突击包已收缩为 ${uniqueQuestions.length} 题。`
    );
  }

  // 4. Top 3 non-doNotCite, non-B project ammo cards (strict allowlist BEFORE scoring)
  const eligibleCards = (input.ammoCards ?? []).filter(
    (card) => card && card.tier !== "B" && card.doNotCite !== true
  );
  const scoredAmmo: JdPrepAmmoItem[] = [];

  for (const card of eligibleCards) {
    let baseScore = 0;
    const matchReasons: string[] = [];
    const seenReasons = new Set<string>();
    const addReason = (reason: string) => {
      const low = reason.toLowerCase();
      if (seenReasons.has(low)) return;
      seenReasons.add(low);
      matchReasons.push(reason);
    };

    for (const t of card.tracks ?? []) {
      const norm = normalizeTrackCode(t);
      if (
        norm &&
        (norm === "Track B" || norm === "Track D" || norm === "Track C")
      ) {
        const ts = activeTrackScores.get(norm) ?? 0;
        if (ts > 0) {
          // Scale track bonus by share of total JD track weight (FIX-1) so a lone
          // incidental "ai" token cannot let Track D cards crowd out Track B mainstays.
          const share = totalTrackScore > 0 ? ts / totalTrackScore : 1;
          const trackBonus = Math.round(share * 18 * 100) / 100;
          baseScore += trackBonus;
          addReason(`命中赛道 ${norm}`);
        }
      }
    }

    const cardHayLower = [
      card.title,
      ...(card.tags ?? []),
      card.oneLinePitch,
      ...(card.highlights ?? [])
    ]
      .join(" ")
      .toLowerCase();

    const matchedCardKw = new Set<string>();
    for (const kw of matchedKeywords) {
      if (tokenMatchesText(cardHayLower, kw) && !matchedCardKw.has(kw.toLowerCase())) {
        matchedCardKw.add(kw.toLowerCase());
        baseScore += Math.round(4 * getKwWeight(kw) * 100) / 100;
        addReason(`关键词命中 ${kw}`);
      }
    }

    const cardTokens = extractCardMatchTokens(card);
    for (const tok of cardTokens) {
      if (tokenMatchesText(jdLower, tok) && !matchedCardKw.has(tok.toLowerCase())) {
        matchedCardKw.add(tok.toLowerCase());
        baseScore += Math.round(4 * getKwWeight(tok) * 100) / 100;
        addReason(`JD 提及 ${tok}`);
      }
    }

    if (baseScore <= 0) continue;

    // Wider commercial-verified tie-break over personal-experiment when relevance is comparable
    const originTie = card.originKind === "commercial" ? 1.5 : 0;
    const finalScore =
      Math.round((baseScore + (card.tier === "S" ? 2.5 : 0) + originTie) * 100) /
      100;

    scoredAmmo.push({
      card,
      score: finalScore,
      matchReasons: matchReasons.slice(0, 3)
    });
  }

  scoredAmmo.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    if (a.card.tier !== b.card.tier) return a.card.tier === "S" ? -1 : 1;
    if (a.card.originKind !== b.card.originKind) {
      return a.card.originKind === "commercial" ? -1 : 1;
    }
    return a.card.title.localeCompare(b.card.title, "zh-CN");
  });

  const ammoCards = scoredAmmo.slice(0, JD_TARGET_AMMO);
  if (ammoCards.length === 0) {
    fallbackNotes.push(
      "暂无匹配的非 doNotCite 项目弹药卡，请勿在面试中引用待确认卡片。"
    );
  }

  // 5. Pick 2 L2 English opener/buffer lines differentiated by dominant track
  const l2Lines = pickL2Lines(
    jdLower,
    topTrackKey,
    activeTrackScores.get("Foreign English") ?? 0,
    totalTrackScore,
    input.l2BufferLines
  );

  return {
    date,
    jdLength: rawLength,
    wasTruncated,
    isEmptyInput: false,
    hasDirectMatch,
    trackWeights,
    matchedKeywords,
    questions: selectedQuestions,
    ammoCards,
    l2Lines,
    fallbackNotes
  };
}

function masteryLabelZh(mastery: Mastery): string {
  if (mastery === "red") return "红题(薄弱)";
  if (mastery === "yellow") return "黄题(边缘)";
  if (mastery === "green") return "绿题(稳)";
  return "未刷";
}

/**
 * Pure plain-text Markdown exporter for 48h JD Prep Pack.
 * Explicitly flags unverified ammo items and fallback reasons.
 */
export function formatJdPrepMarkdown(pack: JdPrepPack): string {
  const safeTracks =
    pack.trackWeights.length > 0
      ? pack.trackWeights.map((t) => `${t.label}(${t.score})`).join("、")
      : "无直接赛道命中";
  const safeKeywords =
    pack.matchedKeywords.length > 0
      ? pack.matchedKeywords.map(sanitizePlainTextLine).join(", ")
      : "无";

  const lines: string[] = [
    "---",
    `type: jd-48h-prep`,
    `date: "${sanitizePlainTextLine(pack.date)}"`,
    `jd_length: ${pack.jdLength}`,
    `truncated: ${pack.wasTruncated ? "true" : "false"}`,
    `direct_match: ${pack.hasDirectMatch ? "true" : "false"}`,
    `question_count: ${pack.questions.length}`,
    `ammo_count: ${pack.ammoCards.length}`,
    "---",
    "",
    `# 投前 48h · 目标 JD 定向突击包（${sanitizePlainTextLine(pack.date)}）`,
    "",
    `- **命中赛道权重**：${safeTracks}`,
    `- **去重关键词（${pack.matchedKeywords.length}）**：${safeKeywords}`
  ];

  if (pack.fallbackNotes.length > 0) {
    lines.push(
      `- **诚实回退说明**：${pack.fallbackNotes.map(sanitizePlainTextLine).join("；")}`
    );
  }

  lines.push("", `## 一、定向真题清单（${pack.questions.length} 题）`, "");
  if (pack.questions.length === 0) {
    lines.push("暂无推荐题目。");
  } else {
    pack.questions.forEach((item, idx) => {
      const reason = item.isFallback
        ? `回退补位：${sanitizePlainTextLine(item.fallbackReason ?? "薄弱题补齐")}`
        : `命中：${item.matchedTerms.map(sanitizePlainTextLine).join(" / ") || "赛道匹配"}`;
      lines.push(
        `${idx + 1}. **${sanitizePlainTextLine(item.question.id)}** [${masteryLabelZh(item.mastery)}] ${sanitizePlainTextLine(item.question.question)}（${reason}）`
      );
    });
  }

  lines.push("", `## 二、主推项目弹药（Top ${pack.ammoCards.length} · 已硬过滤 doNotCite）`, "");
  if (pack.ammoCards.length === 0) {
    lines.push("暂无匹配的非 doNotCite 项目弹药卡。");
  } else {
    pack.ammoCards.forEach((item, idx) => {
      const c = item.card;
      const unverifiedTag = c.hasUnverified ? " · ⚠️ 待核实（口述勿夸大未核实项）" : "";
      const reasons = item.matchReasons.map(sanitizePlainTextLine).join(" / ");
      const rawNote = String(c.fileName || c.sourceFile.split(/[/\\]/).pop() || "")
        .replace(/\.md$/i, "")
        .trim();
      const wikiNote = sanitizePlainTextLine(rawNote);
      lines.push(
        `${idx + 1}. **${sanitizePlainTextLine(c.title)}**（${sanitizePlainTextLine(c.tierBadgeLabel)}${unverifiedTag}）`
      );
      if (reasons) lines.push(`   - 匹配原因：${reasons}`);
      if (c.oneLinePitch) lines.push(`   - 一句话：${sanitizePlainTextLine(c.oneLinePitch)}`);
      if (wikiNote) lines.push(`   - 来源笔记：[[${wikiNote}]]`);
    });
  }

  lines.push("", `## 三、外企 L2 英语开场 / 缓冲句（${pack.l2Lines.length} 句）`, "");
  if (pack.l2Lines.length === 0) {
    lines.push("暂无 L2 缓冲句。");
  } else {
    pack.l2Lines.forEach((line, idx) => {
      lines.push(
        `${idx + 1}. [${sanitizePlainTextLine(line.usageLabel)}] "${sanitizePlainTextLine(line.en)}" — ${sanitizePlainTextLine(line.zh)}`
      );
    });
  }

  return lines.join("\n");
}

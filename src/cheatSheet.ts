import { BUILTIN_L2_BUFFER_LINES } from "./englishL2Coach";
import { getMastery } from "./sm2";
import type {
  DiagnosticRescueEntry,
  DrillQuestion,
  L2BufferLine,
  ProjectAmmoCard,
  QuestionProgress,
  SoftPointRule,
  SoftPointScope,
  SpokenGuideEntry
} from "./types";

export interface OralFrameworkCard {
  id: string;
  badge: string;
  title: string;
  summary: string;
  steps: Array<{ key: string; text: string }>;
  pitfall: string;
}

export const ORAL_FRAMEWORK_CARDS: OralFrameworkCard[] = [
  {
    id: "conclusion-first",
    badge: "结构骨架",
    title: "结论先行三步法",
    summary: "前 10 秒先抛明确判断，避免绕弯子被面试官打断。",
    steps: [
      { key: "1. 结论", text: "直接给答案 / Go 或 No-Go / 核心方案选型。" },
      { key: "2. 依据", text: "用 2–3 条最硬的证据支撑（日志、边界、风险面）。" },
      { key: "3. 兜底", text: "补一句取舍、回滚预案或落地门禁闭环。" }
    ],
    pitfall: "忌：铺垫 1 分钟背景还没说出判断。"
  },
  {
    id: "star-metrics",
    badge: "项目深挖",
    title: "STAR 量化框架",
    summary: "把经历讲成“我做了什么工程动作 + 可核验结果”。",
    steps: [
      { key: "S/T", text: "1 句话交代约束与硬目标（设备/排期/风险）。" },
      { key: "A", text: "突出「我」的排查链路、工具与控制变量对比。" },
      { key: "R", text: "只报真实口径数据，区分墙钟耗时与累加耗时。" }
    ],
    pitfall: "忌：编造提效百分比或把“我们”当个人功劳。"
  },
  {
    id: "dev-disagreement",
    badge: "职场协作",
    title: "开发分歧分层定界",
    summary: "不情绪化争对错，把分歧转成“证据 + 风险优先级”。",
    steps: [
      { key: "排己方", text: "先自检四件套：环境 / 数据 / 安装包 / 需求原文。" },
      { key: "定性质", text: "固定复现与日志证据，分层定性（阻塞 / 体验 / 偶现）。" },
      { key: "交拍板", text: "不甩发版判断权；列选项与代价由决策人书面确认。" }
    ],
    pitfall: "忌：只说“开发觉得没事，那我也没法卡”。"
  },
  {
    id: "honest-l2",
    badge: "诚实边界 + L2",
    title: "诚实边界与英文过渡句",
    summary: "没做过直接坦诚并切到相关实践；英文优先短句。",
    steps: [
      { key: "接题缓冲", text: "“Good question — let me start with the short answer.”" },
      { key: "讲取舍", text: "“The trade-off here is speed versus irreversible risk.”" },
      { key: "划边界", text: "“To be honest, I haven't trained SFT, but I built deterministic eval gates.”" },
      { key: "收尾", text: "“I documented the skipped risks and shared them in writing.”" }
    ],
    pitfall: "忌：硬吹微调/生产压测，一追问就露馅。"
  }
];

export interface CheatSheetRedPitfall {
  questionId: string;
  title: string;
  section: string;
  score: number;
  attemptsCount: number;
  pitfallText: string;
  fixOneLiner: string;
}

export interface CheatSheetAmmoMetric {
  id: string;
  title: string;
  tierBadgeLabel: string;
  oneLinePitch: string;
  topMetricOrHighlight: string;
  honestBoundary: string;
  englishHook: string;
  hasUnverified: boolean;
  unverifiedFlags: string[];
}

export interface CheatSheetBufferLine {
  index: number;
  labelZh: string;
  en: string;
  zh: string;
  source: "vault" | "builtin";
}

export interface CheatSheetSoftRule {
  id: string;
  point: string;
  scope: SoftPointScope;
  questionId?: string;
  note: string;
}

export interface PreInterviewCheatSheet {
  generatedAt: string;
  snapshotCounts: {
    totalQuestions: number;
    redCount: number;
    yellowCount: number;
    greenCount: number;
    activeSoftRules: number;
    excludedDoNotCiteCount: number;
  };
  redPitfalls: CheatSheetRedPitfall[];
  topAmmo: CheatSheetAmmoMetric[];
  l2Buffers: CheatSheetBufferLine[];
  softRules: CheatSheetSoftRule[];
  isFallbackEmptyState: {
    redPitfalls: boolean;
    topAmmo: boolean;
    softRules: boolean;
  };
}

export interface BuildCheatSheetInput {
  questions: readonly DrillQuestion[];
  progressMap: Record<string, QuestionProgress>;
  ammoCards: readonly ProjectAmmoCard[];
  guidesById?: Record<string, SpokenGuideEntry>;
  diagnosticsById?: Record<string, DiagnosticRescueEntry>;
  vaultBufferLines?: readonly L2BufferLine[];
  softRules?: readonly SoftPointRule[];
  generatedAt?: string;
  maxPitfalls?: number;
  maxAmmo?: number;
}

const DEFAULT_BUFFER_LABELS = [
  "先说慢一点",
  "请对方放慢重复",
  "争取思考缓冲",
  "澄清提问维度",
  "绕开生词直说"
] as const;

function clampText(raw: unknown, maxLen: number): string {
  const normalized = String(raw ?? "")
    .replace(/\s+/g, " ")
    .trim();
  if (!normalized) return "";
  if (normalized.length <= maxLen) return normalized;
  let end = Math.max(1, maxLen - 1);
  // Avoid leaving a dangling UTF-16 high surrogate when slicing emoji/supplementary chars
  const lastCode = normalized.charCodeAt(end - 1);
  if (lastCode >= 0xd800 && lastCode <= 0xdbff) {
    end = Math.max(0, end - 1);
  }
  return `${normalized.slice(0, end).trimEnd()}…`;
}

function sanitizeMarkdownText(raw: unknown): string {
  return String(raw ?? "")
    .replace(/\r?\n/g, " ")
    // Strip control characters except tab/space
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "")
    // Neutralize any raw HTML/script angle brackets defensively
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .trim();
}

function inferBufferLabelZh(en: string, fallbackIdx: number): string {
  const low = en.toLowerCase();
  if (low.includes("still improving") || low.includes("speak slowly")) {
    return "先说慢一点";
  }
  if (low.includes("say that again") || low.includes("repeat")) {
    return "请对方放慢重复";
  }
  if (low.includes("think for a few") || low.includes("few seconds")) {
    return "争取思考缓冲";
  }
  if (low.includes("do you mean")) {
    return "澄清提问维度";
  }
  if (low.includes("exact word") || low.includes("simple way")) {
    return "绕开生词直说";
  }
  return DEFAULT_BUFFER_LABELS[fallbackIdx] ?? `缓冲句 ${fallbackIdx + 1}`;
}

function pickFirstNonEmpty(values: readonly unknown[]): string {
  for (const val of values) {
    const s = String(val ?? "").replace(/\s+/g, " ").trim();
    if (s.length > 0) return s;
  }
  return "";
}

/**
 * Pure synthesizer for the Pre-Interview 10-Minute One-Pager Cheat Sheet.
 * Zero IO / zero DOM / zero React dependencies.
 */
export function buildPreInterviewCheatSheet(
  input: BuildCheatSheetInput
): PreInterviewCheatSheet {
  const questions = Array.isArray(input.questions) ? input.questions : [];
  const progressMap = input.progressMap ?? {};
  const ammoCards = Array.isArray(input.ammoCards) ? input.ammoCards : [];
  const guidesById = input.guidesById ?? {};
  const diagnosticsById = input.diagnosticsById ?? {};
  const vaultBufferLines = Array.isArray(input.vaultBufferLines)
    ? input.vaultBufferLines
    : [];
  const rawSoftRules = Array.isArray(input.softRules) ? input.softRules : [];

  const rawPitfallCap = input.maxPitfalls;
  const pitfallCap =
    typeof rawPitfallCap === "number" && Number.isFinite(rawPitfallCap)
      ? Math.min(5, Math.max(0, Math.floor(rawPitfallCap)))
      : 5;
  const rawAmmoCap = input.maxAmmo;
  const ammoCap =
    typeof rawAmmoCap === "number" && Number.isFinite(rawAmmoCap)
      ? Math.min(5, Math.max(0, Math.floor(rawAmmoCap)))
      : 5;

  // 1. Snapshot mastery counts across valid questions only (orphan progress ignored)
  let validQuestionCount = 0;
  let redCount = 0;
  let yellowCount = 0;
  let greenCount = 0;
  const redCandidates: Array<{ q: DrillQuestion; prog: QuestionProgress | undefined }> = [];

  for (const q of questions) {
    if (!q || typeof q.id !== "string" || !q.id.trim()) continue;
    validQuestionCount++;
    const mastery = getMastery(progressMap, q.id);
    if (mastery === "red") {
      redCount++;
      redCandidates.push({ q, prog: progressMap[q.id] });
    } else if (mastery === "yellow") {
      yellowCount++;
    } else if (mastery === "green") {
      greenCount++;
    }
  }

  // 2. Red pitfalls (<= 5): score asc -> attemptsCount desc -> questionId asc
  redCandidates.sort((a, b) => {
    const scoreA =
      typeof a.prog?.lastScore === "number" && Number.isFinite(a.prog.lastScore)
        ? a.prog.lastScore
        : typeof a.prog?.bestScore === "number" && Number.isFinite(a.prog.bestScore)
        ? a.prog.bestScore
        : 0;
    const scoreB =
      typeof b.prog?.lastScore === "number" && Number.isFinite(b.prog.lastScore)
        ? b.prog.lastScore
        : typeof b.prog?.bestScore === "number" && Number.isFinite(b.prog.bestScore)
        ? b.prog.bestScore
        : 0;
    if (scoreA !== scoreB) return scoreA - scoreB;

    const attA = Number.isFinite(a.prog?.attemptsCount) ? a.prog!.attemptsCount : 0;
    const attB = Number.isFinite(b.prog?.attemptsCount) ? b.prog!.attemptsCount : 0;
    if (attA !== attB) return attB - attA;

    return a.q.id.localeCompare(b.q.id);
  });

  const redPitfalls: CheatSheetRedPitfall[] = redCandidates
    .slice(0, pitfallCap)
    .map(({ q, prog }) => {
      const diag = diagnosticsById[q.id];
      const guide = guidesById[q.id];
      const history = Array.isArray(prog?.history) ? prog!.history : [];
      const latest = history.length > 0 ? history[history.length - 1] : undefined;
      const latestRedFlag =
        Array.isArray(latest?.redFlags) && latest.redFlags.length > 0
          ? latest.redFlags[0]
          : "";
      const latestMissing =
        Array.isArray(latest?.missingPoints) && latest.missingPoints.length > 0
          ? latest.missingPoints[0]
          : "";

      const score =
        typeof prog?.lastScore === "number" && Number.isFinite(prog.lastScore)
          ? prog.lastScore
          : typeof prog?.bestScore === "number" && Number.isFinite(prog.bestScore)
          ? prog.bestScore
          : 0;
      const attemptsCount =
        typeof prog?.attemptsCount === "number" && Number.isFinite(prog.attemptsCount)
          ? prog.attemptsCount
          : 0;

      const rawPitfall = pickFirstNonEmpty([
        diag?.lossReason,
        guide?.pitfallGuard,
        latestRedFlag,
        latestMissing
      ]);
      const pitfallText = rawPitfall
        ? clampText(rawPitfall, 120)
        : clampText(q.question, 48);

      const rawFix = pickFirstNonEmpty([guide?.oneLiner, diag?.p7Rewrite]);
      const fixOneLiner = clampText(rawFix, 100);

      return {
        questionId: q.id,
        title: clampText(q.question, 80),
        section: clampText(q.section, 40),
        score,
        attemptsCount,
        pitfallText,
        fixOneLiner
      };
    });

  // 3. Top S-tier non-doNotCite project ammo (strict whitelist pre-filter)
  let excludedDoNotCiteCount = 0;
  const eligibleAmmo: ProjectAmmoCard[] = [];

  for (const card of ammoCards) {
    if (!card || typeof card !== "object") continue;
    if (card.tier !== "S" || card.doNotCite === true) {
      excludedDoNotCiteCount++;
      continue;
    }
    eligibleAmmo.push(card);
  }

  eligibleAmmo.sort((a, b) => {
    const unverA = a.hasUnverified ? 1 : 0;
    const unverB = b.hasUnverified ? 1 : 0;
    if (unverA !== unverB) return unverA - unverB;

    const commA = a.originKind === "commercial" ? 0 : 1;
    const commB = b.originKind === "commercial" ? 0 : 1;
    if (commA !== commB) return commA - commB;

    const hlA = Array.isArray(a.highlights) ? a.highlights.length : 0;
    const hlB = Array.isArray(b.highlights) ? b.highlights.length : 0;
    if (hlA !== hlB) return hlB - hlA;

    return String(a.id ?? "").localeCompare(String(b.id ?? ""));
  });

  const topAmmo: CheatSheetAmmoMetric[] = eligibleAmmo
    .slice(0, ammoCap)
    .map((card) => {
      const highlights = Array.isArray(card.highlights) ? card.highlights : [];
      const boundaries = Array.isArray(card.honestBoundaries)
        ? card.honestBoundaries
        : [];
      const unverifiedFlags = Array.isArray(card.unverifiedFlags)
        ? card.unverifiedFlags
            .map((f) => String(f ?? "").trim())
            .filter(Boolean)
        : [];

      const topMetricOrHighlight = clampText(
        pickFirstNonEmpty([highlights[0], card.statusStatement]),
        140
      );
      const honestBoundary = clampText(pickFirstNonEmpty([boundaries[0]]), 120);

      return {
        id: String(card.id ?? ""),
        title: clampText(card.title, 60),
        tierBadgeLabel: clampText(card.tierBadgeLabel || "S 级", 28),
        oneLinePitch: clampText(card.oneLinePitch, 110),
        topMetricOrHighlight,
        honestBoundary,
        englishHook: clampText(card.englishHook, 140),
        hasUnverified: Boolean(card.hasUnverified),
        unverifiedFlags
      };
    });

  // 4. 5 L2 survival buffer lines (vault-first, deduplicated, builtin fallback/backfill)
  const l2Buffers: CheatSheetBufferLine[] = [];
  const seenEn = new Set<string>();

  const pushBuffer = (
    enRaw: unknown,
    zhRaw: unknown,
    source: "vault" | "builtin"
  ) => {
    if (l2Buffers.length >= 5) return;
    const en = String(enRaw ?? "").replace(/\s+/g, " ").trim();
    if (!en) return;
    const key = en.toLowerCase();
    if (seenEn.has(key)) return;
    seenEn.add(key);
    const idx = l2Buffers.length;
    l2Buffers.push({
      index: idx + 1,
      labelZh: inferBufferLabelZh(en, idx),
      en,
      zh: clampText(zhRaw, 80),
      source
    });
  };

  for (const line of vaultBufferLines) {
    if (!line || typeof line !== "object") continue;
    pushBuffer(line.en, line.zh, "vault");
  }
  for (const line of BUILTIN_L2_BUFFER_LINES) {
    pushBuffer(line.en, line.zh, "builtin");
  }

  // 5. Active softRules (global before question, filter blank point)
  const softRules: CheatSheetSoftRule[] = [];
  for (const rule of rawSoftRules) {
    if (!rule || typeof rule !== "object") continue;
    const point = String(rule.point ?? "").replace(/\s+/g, " ").trim();
    if (!point) continue;
    const scope: SoftPointScope =
      rule.scope === "global" ? "global" : "question";
    const questionId =
      scope === "question" && typeof rule.questionId === "string"
        ? rule.questionId.trim() || undefined
        : undefined;
    softRules.push({
      id: String(rule.id ?? ""),
      point: clampText(point, 100),
      scope,
      questionId,
      note: clampText(rule.note, 120)
    });
  }

  softRules.sort((a, b) => {
    const sa = a.scope === "global" ? 0 : 1;
    const sb = b.scope === "global" ? 0 : 1;
    if (sa !== sb) return sa - sb;
    const qa = a.questionId ?? "";
    const qb = b.questionId ?? "";
    if (qa !== qb) return qa.localeCompare(qb);
    return a.point.localeCompare(b.point);
  });

  const generatedAt =
    typeof input.generatedAt === "string" && input.generatedAt.trim()
      ? input.generatedAt.trim()
      : new Date().toISOString();

  return {
    generatedAt,
    snapshotCounts: {
      totalQuestions: validQuestionCount,
      redCount,
      yellowCount,
      greenCount,
      activeSoftRules: softRules.length,
      excludedDoNotCiteCount
    },
    redPitfalls,
    topAmmo,
    l2Buffers,
    softRules,
    isFallbackEmptyState: {
      redPitfalls: redPitfalls.length === 0,
      topAmmo: topAmmo.length === 0,
      softRules: softRules.length === 0
    }
  };
}

/**
 * Pure Markdown formatter for the Pre-Interview One-Pager.
 * Emits plain Markdown only (zero raw HTML / script tags).
 */
export function formatCheatSheetMarkdown(
  sheet: PreInterviewCheatSheet
): string {
  const c = sheet.snapshotCounts;
  const lines: string[] = [
    "# 考前 10 分钟 · 黄金一页纸速览卡",
    "",
    `> 生成时间：${sanitizeMarkdownText(sheet.generatedAt)} · 题库 ${c.totalQuestions} 题（红 ${c.redCount} / 黄 ${c.yellowCount} / 绿 ${c.greenCount}）· 已拦截 doNotCite / 非 S 级 ${c.excludedDoNotCiteCount} 张 · 生效 softRules ${c.activeSoftRules} 条`,
    "",
    "## 1. 高危红题避坑（Top ≤5）"
  ];

  if (sheet.redPitfalls.length === 0) {
    lines.push("- 当前暂无红题，稳住先说结论的节奏！");
  } else {
    for (const item of sheet.redPitfalls) {
      const fixSuffix = item.fixOneLiner
        ? ` | 破题：${sanitizeMarkdownText(item.fixOneLiner)}`
        : "";
      lines.push(
        `- **${sanitizeMarkdownText(item.questionId)}**（${item.score}/10 · 已刷 ${item.attemptsCount} 次）｜失分坑：${sanitizeMarkdownText(item.pitfallText)}${fixSuffix}`
      );
    }
  }

  lines.push("", "## 2. S 级可引用项目弹药（已排除 doNotCite）");
  if (sheet.topAmmo.length === 0) {
    lines.push("- 暂无已核实的 S 级可引用项目卡片，请仅围绕真实做过的经历作答。");
  } else {
    for (const card of sheet.topAmmo) {
      const unverifiedTag = card.hasUnverified
        ? `（含待核实项${card.unverifiedFlags.length > 0 ? `：${sanitizeMarkdownText(card.unverifiedFlags.join(" / "))}` : ""}）`
        : "";
      lines.push(
        `- **${sanitizeMarkdownText(card.title)}** [${sanitizeMarkdownText(card.tierBadgeLabel)}]${unverifiedTag}`
      );
      if (card.oneLinePitch) {
        lines.push(`  - 一句话口径：${sanitizeMarkdownText(card.oneLinePitch)}`);
      }
      if (card.topMetricOrHighlight) {
        lines.push(
          `  - 核心实证：${sanitizeMarkdownText(card.topMetricOrHighlight)}`
        );
      }
      if (card.honestBoundary) {
        lines.push(`  - 诚实边界：${sanitizeMarkdownText(card.honestBoundary)}`);
      }
      if (card.englishHook && card.englishHook.trim()) {
        lines.push(`  - 英文开场：${sanitizeMarkdownText(card.englishHook)}`);
      }
    }
  }

  lines.push("", "## 3. 5 句 L2 救命缓冲句");
  for (const buf of sheet.l2Buffers) {
    lines.push(
      `${buf.index}. **${sanitizeMarkdownText(buf.labelZh)}**："${sanitizeMarkdownText(buf.en)}" — ${sanitizeMarkdownText(buf.zh)}`
    );
  }

  lines.push("", "## 4. 仅了解·不扣分（active softRules）");
  if (sheet.softRules.length === 0) {
    lines.push("- 暂无忽略规则，按默认标准自检。");
  } else {
    for (const rule of sheet.softRules) {
      const scopeLabel =
        rule.scope === "global"
          ? "全局"
          : sanitizeMarkdownText(rule.questionId || "单题");
      const noteSuffix = rule.note ? `（${sanitizeMarkdownText(rule.note)}）` : "";
      lines.push(`- [${scopeLabel}] ${sanitizeMarkdownText(rule.point)}${noteSuffix}`);
    }
  }

  return lines.join("\n");
}

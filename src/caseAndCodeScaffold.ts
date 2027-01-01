/**
 * Pure domain logic for Stage 10 (Wave 2):
 * Case Design 8-Dimension Radar & Code-Tear Think-Aloud Mode.
 * Zero IO, zero DOM, zero React, zero Obsidian dependencies.
 */

export type QuestionArchetype = "general" | "case-design" | "code-tear";

export const ARCHETYPE_LABELS: Readonly<Record<QuestionArchetype, string>> = {
  general: "通用",
  "case-design": "用例 8 维",
  "code-tear": "手撕代码"
};

export const ARCHETYPE_OPTIONS: ReadonlyArray<{
  id: QuestionArchetype;
  label: string;
}> = [
  { id: "general", label: ARCHETYPE_LABELS.general },
  { id: "case-design", label: ARCHETYPE_LABELS["case-design"] },
  { id: "code-tear", label: ARCHETYPE_LABELS["code-tear"] }
];

export type CaseDimensionId =
  | "core-flow"
  | "boundary"
  | "exception-net"
  | "concurrency"
  | "security"
  | "perf-capacity"
  | "compat-obs"
  | "release-stop";

export type CaseDimensionOverride = "manual-on" | "manual-off";
export type CaseDimensionSource = "auto" | "manual-on" | "manual-off" | "none";

interface KeywordRule {
  term: string;
  regex: RegExp;
}

export interface CaseDimensionDef {
  id: CaseDimensionId;
  label: string;
  hint: string;
  keywords: readonly string[];
}

export interface EvaluatedCaseDimension {
  id: CaseDimensionId;
  label: string;
  hint: string;
  keywordMatched: boolean;
  matchedTerms: string[];
  checked: boolean;
  source: CaseDimensionSource;
}

export interface CaseDimensionEvaluation {
  dimensions: EvaluatedCaseDimension[];
  coveredCount: number;
  totalCount: number;
  summaryText: string;
}

export type CaseMatrixInsertAction = "prepend" | "append";

export interface CaseMatrixInsertResult {
  applied: boolean;
  reason?: "already-present";
  mode: "none" | "direct" | "prepend" | "append";
  prevDraft: string;
  nextDraft: string;
}

export type CodeTearStepId = "clarify" | "approach" | "implement" | "dry-run";

export interface CodeTearStepDef {
  id: CodeTearStepId;
  order: number;
  label: string;
  zhHint: string;
  enHint: string;
}

export interface TabIndentResult {
  value: string;
  selectionStart: number;
  selectionEnd: number;
}

const QUESTION_ID_REGEX = /(?:^|[^A-Za-z0-9])q-(\d+)(?![A-Za-z0-9])/i;
const CASE_KEYWORD_REGEX = /(用例设计|怎么测)/;
const CODE_KEYWORD_REGEX =
  /(?:^|[^a-z])(?:my)?sql(?:$|[^a-z])|(?:^|[^a-z])python(?:$|[^a-z])|(?:^|[^a-z])pytest(?:$|[^a-z])|算法|手撕|代码/i;

export function normalizeArchetype(raw: unknown): QuestionArchetype {
  if (raw === "general" || raw === "case-design" || raw === "code-tear") {
    return raw;
  }
  return "general";
}

/**
 * Auto-detect question archetype.
 * Question ID ranges ALWAYS take precedence over keywords so Q-028 (Text-to-SQL)
 * stays "case-design" instead of being stolen by the "SQL" keyword.
 */
export function detectQuestionArchetype(
  questionId: string,
  questionText = "",
  track = ""
): QuestionArchetype {
  const idMatch = String(questionId ?? "").trim().match(QUESTION_ID_REGEX);
  if (idMatch) {
    const num = Number(idMatch[1]);
    if (Number.isInteger(num) && num >= 16 && num <= 30) {
      return "case-design";
    }
    if (Number.isInteger(num) && num >= 31 && num <= 45) {
      return "code-tear";
    }
  }

  const combined = `${String(questionText ?? "")} ${String(track ?? "")}`;
  if (!combined.trim()) return "general";
  if (CASE_KEYWORD_REGEX.test(combined)) return "case-design";
  if (CODE_KEYWORD_REGEX.test(combined)) return "code-tear";
  return "general";
}

export function resolveEffectiveArchetype(
  autoArchetype: QuestionArchetype,
  manualOverride?: QuestionArchetype | null
): { archetype: QuestionArchetype; isManual: boolean } {
  if (
    manualOverride === "general" ||
    manualOverride === "case-design" ||
    manualOverride === "code-tear"
  ) {
    return { archetype: manualOverride, isManual: true };
  }
  return { archetype: normalizeArchetype(autoArchetype), isManual: false };
}

export const CASE_DIMENSIONS: readonly CaseDimensionDef[] = [
  {
    id: "core-flow",
    label: "功能主干",
    hint: "先覆盖主流程、状态机合法流转与核心端到端断言。",
    keywords: [
      "主干",
      "主流程",
      "正常流",
      "核心流程",
      "端到端",
      "状态机",
      "happy path",
      "e2e"
    ]
  },
  {
    id: "boundary",
    label: "边界等价",
    hint: "等价类切分 + min-1/min/max/max+1、空值、0、负数、超长、浮点/Decimal。",
    keywords: [
      "边界",
      "等价类",
      "临界",
      "空值",
      "null",
      "0",
      "负数",
      "超长",
      "最大",
      "最小",
      "溢出",
      "浮点",
      "decimal"
    ]
  },
  {
    id: "exception-net",
    label: "异常弱网",
    hint: "断网、丢包、超时重试、重连、降级熔断、杀进程与断点续传。",
    keywords: [
      "异常",
      "弱网",
      "断网",
      "丢包",
      "超时",
      "重试",
      "重连",
      "降级",
      "熔断",
      "崩溃",
      "杀进程",
      "断点续传",
      "timeout"
    ]
  },
  {
    id: "concurrency",
    label: "并发幂等",
    hint: "双击/重放防重、并发 Barrier、分布式锁/唯一索引、超卖与事务一致性。",
    keywords: [
      "并发",
      "幂等",
      "重放",
      "双击",
      "连点",
      "超卖",
      "抢购",
      "barrier",
      "锁",
      "死锁",
      "事务",
      "唯一索引",
      "idempotency"
    ]
  },
  {
    id: "security",
    label: "安全越权",
    hint: "401/403、越权 IDOR、注入/XSS/Prompt 注入、频控轰炸、加密签名与脱敏。",
    keywords: [
      "安全",
      "越权",
      "idor",
      "注入",
      "sql注入",
      "xss",
      "prompt注入",
      "鉴权",
      "权限",
      "401",
      "403",
      "频控",
      "轰炸",
      "加密",
      "签名",
      "脱敏",
      "只读"
    ]
  },
  {
    id: "perf-capacity",
    label: "性能容量",
    hint: "压测 QPS/TPS、P95/P99 延迟、吞吐、内存/OOM、CPU/耗电/温控与容量扩容。",
    keywords: [
      "性能",
      "压测",
      "qps",
      "tps",
      "p95",
      "p99",
      "延迟",
      "耗时",
      "吞吐",
      "内存",
      "oom",
      "cpu",
      "耗电",
      "续航",
      "温控",
      "容量",
      "扩容"
    ]
  },
  {
    id: "compat-obs",
    label: "兼容可观测",
    hint: "机型/OS 版本/分辨率/弱光兼容，以及日志、logcat、埋点、告警、Trace。",
    keywords: [
      "兼容",
      "机型",
      "版本",
      "android",
      "ios",
      "分辨率",
      "弱光",
      "多音区",
      "日志",
      "logcat",
      "监控",
      "告警",
      "埋点",
      "链路追踪",
      "trace",
      "可观测",
      "perfetto"
    ]
  },
  {
    id: "release-stop",
    label: "发版止损",
    hint: "灰度开关、回滚预案、AB 分区防变砖、对账补偿与 No-Go 止损门禁。",
    keywords: [
      "发版",
      "止损",
      "回滚",
      "灰度",
      "开关",
      "feature flag",
      "应急",
      "预案",
      "对账",
      "补偿",
      "门禁",
      "no-go",
      "ab分区",
      "rollback"
    ]
  }
];

function escapeRegExp(literal: string): string {
  return literal.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function buildKeywordRule(term: string): KeywordRule {
  // Single-digit "0" must NOT match inside "200", "Q-016", "502", etc.
  if (term === "0") {
    return {
      term,
      regex: /(?:^|[\s,，;；:：(\[（=为是到])0(?=$|[\s,，;；:：)\]）bBkKmM元秒分次个件%])|(?:^|[^0-9a-zA-Z.\-])0元/
    };
  }
  // Numeric HTTP status codes must NOT match inside longer digit runs (e.g., 14010)
  if (/^\d+$/.test(term)) {
    return {
      term,
      regex: new RegExp(`(?:^|[^\\d])${escapeRegExp(term)}(?=$|[^\\d])`)
    };
  }
  // Pure ASCII / hyphen / space tokens get non-alphanumeric boundaries
  if (/^[a-z0-9\s-]+$/i.test(term)) {
    return {
      term,
      regex: new RegExp(
        `(?:^|[^a-z0-9])${escapeRegExp(term)}(?=$|[^a-z0-9])`,
        "i"
      )
    };
  }
  // Mixed ASCII-prefix + CJK terms (e.g., sql注入, prompt注入, ab分区)
  if (/^[a-z]/i.test(term)) {
    return {
      term,
      regex: new RegExp(`(?:^|[^a-z0-9])${escapeRegExp(term)}`, "i")
    };
  }
  // Pure CJK keyword: literal substring regex (flat, zero backtracking risk)
  return {
    term,
    regex: new RegExp(escapeRegExp(term), "i")
  };
}

const COMPILED_DIMENSION_RULES: Readonly<
  Record<CaseDimensionId, readonly KeywordRule[]>
> = {
  "core-flow": CASE_DIMENSIONS[0].keywords.map(buildKeywordRule),
  boundary: CASE_DIMENSIONS[1].keywords.map(buildKeywordRule),
  "exception-net": CASE_DIMENSIONS[2].keywords.map(buildKeywordRule),
  concurrency: CASE_DIMENSIONS[3].keywords.map(buildKeywordRule),
  security: CASE_DIMENSIONS[4].keywords.map(buildKeywordRule),
  "perf-capacity": CASE_DIMENSIONS[5].keywords.map(buildKeywordRule),
  "compat-obs": CASE_DIMENSIONS[6].keywords.map(buildKeywordRule),
  "release-stop": CASE_DIMENSIONS[7].keywords.map(buildKeywordRule)
};

export const CASE_MATRIX_MARKER = "【8维用例矩阵】";

export const CASE_MATRIX_TEMPLATE = [
  CASE_MATRIX_MARKER,
  "1. 功能主干：",
  "2. 边界等价：",
  "3. 异常弱网：",
  "4. 并发幂等：",
  "5. 安全越权：",
  "6. 性能容量：",
  "7. 兼容可观测：",
  "8. 发版止损："
].join("\n");

const EMPTY_MARKER_LINE_REGEX = /^[ \t]*【8维用例矩阵】[ \t]*$/gm;
const EMPTY_MATRIX_ROW_REGEX =
  /^[ \t]*\d+\.[ \t]*(功能主干|边界等价|异常弱网|并发幂等|安全越权|性能容量|兼容可观测|发版止损)[：:][ \t]*$/gm;

/**
 * Anti-cheat guard: strip empty skeleton marker and blank numbered rows so
 * inserting an unfilled 8D template honestly stays at 0 / 8 covered.
 */
export function stripEmptyCaseMatrixLines(draft: string): string {
  const normalized = String(draft ?? "").replace(/\r\n?/g, "\n");
  if (!normalized) return "";
  return normalized
    .replace(EMPTY_MARKER_LINE_REGEX, "")
    .replace(EMPTY_MATRIX_ROW_REGEX, "");
}

export function evaluateCaseDimensions(
  draft: string,
  manualOverrides?: Partial<Record<CaseDimensionId, CaseDimensionOverride>>
): CaseDimensionEvaluation {
  const cleaned = stripEmptyCaseMatrixLines(draft);
  let coveredCount = 0;

  const dimensions: EvaluatedCaseDimension[] = CASE_DIMENSIONS.map((def) => {
    const rules = COMPILED_DIMENSION_RULES[def.id];
    const matchedTerms: string[] = [];
    if (cleaned) {
      for (const rule of rules) {
        if (rule.regex.test(cleaned)) {
          matchedTerms.push(rule.term);
        }
      }
    }
    const keywordMatched = matchedTerms.length > 0;
    const override = manualOverrides?.[def.id];

    let checked: boolean;
    let source: CaseDimensionSource;
    if (override === "manual-on") {
      checked = true;
      source = "manual-on";
    } else if (override === "manual-off") {
      checked = false;
      source = "manual-off";
    } else if (keywordMatched) {
      checked = true;
      source = "auto";
    } else {
      checked = false;
      source = "none";
    }

    if (checked) coveredCount++;
    return {
      id: def.id,
      label: def.label,
      hint: def.hint,
      keywordMatched,
      matchedTerms,
      checked,
      source
    };
  });

  const totalCount = CASE_DIMENSIONS.length;
  return {
    dimensions,
    coveredCount,
    totalCount,
    summaryText: `${coveredCount} / ${totalCount} 维已覆盖`
  };
}

export function nextCaseDimensionOverride(
  item: Pick<EvaluatedCaseDimension, "checked">
): CaseDimensionOverride {
  return item.checked ? "manual-off" : "manual-on";
}

export function hasCaseMatrixMarker(draft: string): boolean {
  return String(draft ?? "").includes(CASE_MATRIX_MARKER);
}

export function insertCaseMatrixNonDestructive(
  draft: string,
  action: CaseMatrixInsertAction = "prepend"
): CaseMatrixInsertResult {
  const prevDraft = String(draft ?? "");
  if (hasCaseMatrixMarker(prevDraft)) {
    return {
      applied: false,
      reason: "already-present",
      mode: "none",
      prevDraft,
      nextDraft: prevDraft
    };
  }
  if (prevDraft.trim() === "") {
    return {
      applied: true,
      mode: "direct",
      prevDraft,
      nextDraft: CASE_MATRIX_TEMPLATE
    };
  }
  if (action === "append") {
    return {
      applied: true,
      mode: "append",
      prevDraft,
      nextDraft: `${prevDraft}\n\n${CASE_MATRIX_TEMPLATE}`
    };
  }
  return {
    applied: true,
    mode: "prepend",
    prevDraft,
    nextDraft: `${CASE_MATRIX_TEMPLATE}\n\n${prevDraft}`
  };
}

export const CODE_TEAR_STEPS: readonly CodeTearStepDef[] = [
  {
    id: "clarify",
    order: 1,
    label: "澄清输入输出与边界",
    zhHint: "先问空值/规模/异常契约",
    enHint: "Let me clarify the input constraints and edge cases first."
  },
  {
    id: "approach",
    order: 2,
    label: "先报思路与复杂度",
    zhHint: "先讲数据结构+时空复杂度再动笔",
    enHint: "I will use a hash map plus doubly linked list for O(1) time."
  },
  {
    id: "implement",
    order: 3,
    label: "核心实现",
    zhHint: "关键分支清晰命名，禁魔法数",
    enHint: "Let me write the core loop and handle boundary checks."
  },
  {
    id: "dry-run",
    order: 4,
    label: "拿空值/临界 Dry-Run",
    zhHint: "主动带入空输入/单元素/上限走一遍",
    enHint: "Now let me dry-run this with an empty input and max limit."
  }
];

function clampIndex(idx: number, length: number): number {
  if (!Number.isFinite(idx)) return 0;
  return Math.max(0, Math.min(length, Math.trunc(idx)));
}

/**
 * Pure 2-space Tab / Shift+Tab indentation helper.
 * Clamps all out-of-range / inverted / NaN indices safely.
 */
export function applyTwoSpaceTabIndent(
  text: string,
  selectionStart: number,
  selectionEnd: number,
  shiftKey = false
): TabIndentResult {
  const safeText = String(text ?? "");
  const len = safeText.length;
  const rawStart = clampIndex(selectionStart, len);
  const rawEnd = clampIndex(selectionEnd, len);
  const start = Math.min(rawStart, rawEnd);
  const end = Math.max(rawStart, rawEnd);

  const selected = safeText.slice(start, end);

  if (!shiftKey && !selected.includes("\n")) {
    const nextValue = `${safeText.slice(0, start)}  ${safeText.slice(end)}`;
    const nextPos = start + 2;
    return {
      value: nextValue,
      selectionStart: nextPos,
      selectionEnd: nextPos
    };
  }

  const lineStart = start === 0 ? 0 : safeText.lastIndexOf("\n", start - 1) + 1;
  const effectiveEnd =
    end > start && safeText[end - 1] === "\n" ? end - 1 : end;
  const nextNewline = safeText.indexOf("\n", effectiveEnd);
  const blockEnd = nextNewline === -1 ? len : nextNewline;

  const block = safeText.slice(lineStart, blockEnd);
  const lines = block.split("\n");

  if (!shiftKey) {
    const indented = lines.map((line) => `  ${line}`).join("\n");
    const added = lines.length * 2;
    return {
      value: `${safeText.slice(0, lineStart)}${indented}${safeText.slice(blockEnd)}`,
      selectionStart: start + 2,
      selectionEnd: end + added
    };
  }

  let firstRemoved = 0;
  let totalRemoved = 0;
  const unindentedLines = lines.map((line, idx) => {
    let removeCount = 0;
    if (line.startsWith("  ")) {
      removeCount = 2;
    } else if (line.startsWith(" ") || line.startsWith("\t")) {
      removeCount = 1;
    }
    if (idx === 0) firstRemoved = removeCount;
    totalRemoved += removeCount;
    return removeCount > 0 ? line.slice(removeCount) : line;
  });

  if (totalRemoved === 0) {
    return {
      value: safeText,
      selectionStart: start,
      selectionEnd: end
    };
  }

  const newStart = Math.max(lineStart, start - firstRemoved);
  const newEnd = Math.max(newStart, end - totalRemoved);
  return {
    value: `${safeText.slice(0, lineStart)}${unindentedLines.join("\n")}${safeText.slice(blockEnd)}`,
    selectionStart: newStart,
    selectionEnd: newEnd
  };
}

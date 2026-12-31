import type { App } from "obsidian";
import { listMarkdownFilesReadOnly } from "./spokenGuideParser";
import type {
  DrillQuestion,
  ProjectAmmoBundle,
  ProjectAmmoCard,
  ProjectOriginKind,
  ProjectTier,
  ProjectTierCategory,
  RankedProjectAmmo,
  SpokenGuideEntry
} from "./types";

export function createEmptyProjectAmmoBundle(): ProjectAmmoBundle {
  return {
    cards: [],
    ignoredFiles: [],
    warnings: []
  };
}

function stripInlineYamlComment(raw: string): string {
  const s = String(raw ?? "");
  let inSingle = false;
  let inDouble = false;
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (ch === "'" && !inDouble) {
      inSingle = !inSingle;
    } else if (ch === '"' && !inSingle && s[i - 1] !== "\\") {
      inDouble = !inDouble;
    } else if (ch === "#" && !inSingle && !inDouble) {
      if (i === 0 || /\s/.test(s[i - 1])) {
        return s.slice(0, i).trim();
      }
    }
  }
  return s.trim();
}

function unquoteYaml(raw: string): string {
  const t = raw.trim();
  if (
    (t.startsWith('"') && t.endsWith('"') && t.length >= 2) ||
    (t.startsWith("'") && t.endsWith("'") && t.length >= 2)
  ) {
    return t.slice(1, -1).trim();
  }
  return t;
}

/**
 * Quote-aware YAML inline array parser: keeps commas inside "..." or '...' intact.
 */
function parseInlineYamlArray(rawVal: string): string[] {
  const inner = rawVal.slice(1, -1);
  const items: string[] = [];
  let buf = "";
  let inSingle = false;
  let inDouble = false;

  for (let i = 0; i < inner.length; i++) {
    const ch = inner[i];
    if (ch === "'" && !inDouble) {
      inSingle = !inSingle;
      buf += ch;
    } else if (ch === '"' && !inSingle && inner[i - 1] !== "\\") {
      inDouble = !inDouble;
      buf += ch;
    } else if (ch === "," && !inSingle && !inDouble) {
      const cleaned = unquoteYaml(buf);
      if (cleaned) items.push(cleaned);
      buf = "";
    } else {
      buf += ch;
    }
  }
  const last = unquoteYaml(buf);
  if (last) items.push(last);
  return items;
}

interface ParsedFrontmatter {
  data: Record<string, string | string[]>;
  body: string;
  hasMalformedYaml: boolean;
}

function parseFrontmatter(markdown: string): ParsedFrontmatter {
  const clean = String(markdown ?? "").replace(/^\uFEFF/, "");
  if (!clean.startsWith("---")) {
    return { data: {}, body: clean, hasMalformedYaml: false };
  }
  const lines = clean.split(/\r?\n/);
  if (lines[0].trim() !== "---") {
    return { data: {}, body: clean, hasMalformedYaml: false };
  }

  let endIdx = -1;
  for (let i = 1; i < lines.length; i++) {
    if (lines[i].trim() === "---") {
      endIdx = i;
      break;
    }
  }

  if (endIdx === -1) {
    return { data: {}, body: clean, hasMalformedYaml: true };
  }

  const data: Record<string, string | string[]> = {};
  let currentListKey: string | null = null;
  let hasMalformedYaml = false;

  for (let i = 1; i < endIdx; i++) {
    const line = lines[i];
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;

    const listMatch = line.match(/^\s+-\s+(.*)$/);
    if (listMatch && currentListKey) {
      const val = unquoteYaml(stripInlineYamlComment(listMatch[1]));
      if (val) {
        const arr = Array.isArray(data[currentListKey])
          ? (data[currentListKey] as string[])
          : [];
        arr.push(val);
        data[currentListKey] = arr;
      }
      continue;
    }

    const kvMatch = line.match(/^([A-Za-z0-9_-]+)\s*:\s*(.*)$/);
    if (kvMatch) {
      const key = kvMatch[1].trim();
      const rawVal = stripInlineYamlComment(kvMatch[2]);
      if (!rawVal) {
        data[key] = [];
        currentListKey = key;
      } else if (rawVal.startsWith("[") && rawVal.endsWith("]")) {
        data[key] = parseInlineYamlArray(rawVal);
        currentListKey = null;
      } else {
        data[key] = unquoteYaml(rawVal);
        currentListKey = null;
      }
    } else if (/^\s+/.test(line) && currentListKey) {
      // ignore safe continuation
    } else {
      hasMalformedYaml = true;
    }
  }

  return {
    data,
    body: lines.slice(endIdx + 1).join("\n"),
    hasMalformedYaml
  };
}

function splitMarkdownRow(line: string): string[] {
  const trimmed = line.trim();
  if (!trimmed.startsWith("|")) return [];
  const inner = trimmed.endsWith("|")
    ? trimmed.slice(1, -1)
    : trimmed.slice(1);
  const cells: string[] = [];
  let current = "";
  for (let i = 0; i < inner.length; i++) {
    const ch = inner[i];
    if (ch === "\\" && i + 1 < inner.length && inner[i + 1] === "|") {
      current += "|";
      i++;
    } else if (ch === "|") {
      cells.push(current.trim());
      current = "";
    } else {
      current += ch;
    }
  }
  cells.push(current.trim());
  return cells;
}

function extractCanonicalTracks(rawTracks: string[]): string[] {
  const out = new Set<string>();
  for (const t of rawTracks) {
    const matches = t.match(/Track\s*[A-D]/gi);
    if (matches) {
      for (const m of matches) {
        const letter = m.slice(-1).toUpperCase();
        out.add(`Track ${letter}`);
      }
    }
  }
  return Array.from(out);
}

export interface LedgerEntryMeta {
  tier: ProjectTier;
  tracks: string[];
}

/**
 * Parses 00-项目沉淀总账.md as a fallback tier/track lookup table for legacy cards
 * that omit YAML frontmatter `tier:` or `tracks:`.
 */
export function parseProjectLedger(
  markdown: string
): Record<string, LedgerEntryMeta> {
  const map: Record<string, LedgerEntryMeta> = {};
  const lines = String(markdown ?? "").split(/\r?\n/);
  let currentTier: ProjectTier | null = null;

  for (const line of lines) {
    if (/^##\s+/.test(line)) {
      if (/S\s*级/.test(line)) currentTier = "S";
      else if (/A\s*级/.test(line)) currentTier = "A";
      else if (/B\s*级/.test(line)) currentTier = "B";
      else currentTier = null;
      continue;
    }

    if (!currentTier || !line.trim().startsWith("|")) continue;
    const cells = splitMarkdownRow(line);
    if (cells.length < 2) continue;

    // Extract [[项目复盘-...]] links across row cells
    const linkMatches = Array.from(line.matchAll(/\[\[([^\]|]+)(?:\|[^\]]+)?\]\]/g));
    const rowTracks = extractCanonicalTracks(cells);

    for (const m of linkMatches) {
      const target = m[1].trim().replace(/\.md$/i, "");
      if (!target.startsWith("项目复盘-")) continue;
      if (!map[target]) {
        map[target] = { tier: currentTier, tracks: rowTracks };
      } else if (map[target].tracks.length === 0 && rowTracks.length > 0) {
        map[target].tracks = rowTracks;
      }
    }
  }

  return map;
}

function extractSectionLines(body: string, headingPattern: RegExp): string[] {
  const lines = body.split(/\r?\n/);
  let inSection = false;
  const collected: string[] = [];

  for (const line of lines) {
    if (/^##\s+/.test(line)) {
      if (inSection) break;
      if (headingPattern.test(line)) {
        inSection = true;
      }
      continue;
    }
    if (inSection) collected.push(line);
  }
  return collected;
}

function extractHighlights(body: string): string[] {
  const secLines = extractSectionLines(
    body,
    /已实现基线|实证口径表|核心指标/
  );
  if (secLines.length === 0) return [];

  const highlights: string[] = [];
  let inTable = false;
  let passedSep = false;

  for (const line of secLines) {
    const trimmed = line.trim();
    if (!trimmed.startsWith("|")) {
      if (inTable && highlights.length > 0) break;
      continue;
    }
    const cells = splitMarkdownRow(trimmed);
    if (cells.length < 2) continue;

    if (!inTable) {
      inTable = true;
      continue;
    }
    if (!passedSep) {
      if (cells.every((c) => /^:?-{2,}:?$/.test(c.trim()))) {
        passedSep = true;
        continue;
      }
    }

    const dim = cells[0].replace(/\*\*/g, "").trim();
    const metric = cells[1].trim();
    if (dim && metric && !dim.includes("个人贡献") && !dim.includes("个人核心贡献")) {
      const compactMetric =
        metric.length > 140 ? `${metric.slice(0, 140).trim()}…` : metric;
      highlights.push(`**${dim}**：${compactMetric}`);
      if (highlights.length >= 4) break;
    }
  }

  return highlights;
}

function extractHonestBoundaries(body: string): string[] {
  const secLines = extractSectionLines(body, /诚实边界|边界声明|残余未测风险/);
  const items: string[] = [];

  for (const line of secLines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("###")) continue;
    if (/^[-*•]\s+/.test(trimmed)) {
      const text = trimmed.replace(/^[-*•]\s+/, "").trim();
      if (
        text &&
        !text.startsWith("[ ]") &&
        !text.startsWith("[x]") &&
        text.length >= 6
      ) {
        const clipped = text.length > 140 ? `${text.slice(0, 140).trim()}…` : text;
        items.push(clipped);
        if (items.length >= 3) break;
      }
    }
  }

  return items;
}

function extractEnglishHook(body: string): string {
  const lines = body.split(/\r?\n/);
  let foundMarker = false;
  const quoteBuf: string[] = [];

  for (const line of lines) {
    const trimmed = line.trim();
    if (!foundMarker) {
      if (trimmed.includes("英文口述钩子") || /English\s*Hook/i.test(trimmed)) {
        foundMarker = true;
        const inlineQuote = trimmed.match(/["“]([^"”]{20,})["”]/);
        if (inlineQuote) return inlineQuote[1].trim();
      }
      continue;
    }
    if (trimmed.startsWith(">")) {
      quoteBuf.push(trimmed.replace(/^>\s?/, "").trim());
    } else if (quoteBuf.length > 0) {
      break;
    } else if (/^#{2,3}\s+/.test(trimmed)) {
      break;
    }
  }

  return quoteBuf.join(" ").trim();
}

const UNVERIFIED_MARKERS = [
  "待核实",
  "待补-事实缺数",
  "含待落地设计方案",
  "待落地",
  "待验收",
  "待确认",
  "📌"
];

function extractUnverifiedFlags(
  frontmatter: Record<string, string | string[]>,
  body: string
): string[] {
  const flags: string[] = [];
  const seen = new Set<string>();

  const pushFlag = (raw: string) => {
    const cleaned = raw
      .replace(/^[>\-*•\s]+/, "")
      .replace(/\|/g, " ")
      .replace(/\s+/g, " ")
      .trim();
    if (!cleaned) return;
    const clipped = cleaned.length > 110 ? `${cleaned.slice(0, 110).trim()}…` : cleaned;
    const key = clipped.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    flags.push(clipped);
  };

  const statusVal = String(frontmatter.status ?? "");
  if (UNVERIFIED_MARKERS.some((m) => statusVal.includes(m))) {
    pushFlag(`状态：${statusVal}`);
  }

  const lines = body.split(/\r?\n/);
  for (const line of lines) {
    if (flags.length >= 5) break;
    const trimmed = line.trim();
    if (!trimmed) continue;
    if (UNVERIFIED_MARKERS.some((m) => trimmed.includes(m))) {
      if (/^#{1,3}\s+/.test(trimmed) && trimmed.length < 18) continue;
      if (trimmed.startsWith("|")) {
        const cells = splitMarkdownRow(trimmed);
        const hitCell = cells.find((c) =>
          UNVERIFIED_MARKERS.some((m) => c.includes(m))
        );
        if (hitCell) {
          const label = cells[0]?.replace(/\*\*/g, "").trim();
          pushFlag(label && label !== hitCell ? `${label}：${hitCell}` : hitCell);
        }
      } else {
        pushFlag(trimmed);
      }
    }
  }

  return flags.slice(0, 5);
}

function shouldIgnoreByFileName(fileName: string): boolean {
  const base = fileName.trim();
  if (base === "00-项目沉淀总账.md") return true;
  if (base.includes("合入建议")) return true;
  if (/^0-验收/.test(base) || base.includes("验收索引")) return true;
  return false;
}

function extractQuoteField(body: string, labelPattern: RegExp): string {
  const lines = body.split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const trimmed = lines[i].trim();
    if (!trimmed.startsWith(">")) continue;
    if (labelPattern.test(trimmed)) {
      const stripped = trimmed
        .replace(/^>\s*/, "")
        .replace(labelPattern, "")
        .trim();
      if (stripped) return stripped;
      const nextLines: string[] = [];
      for (let j = i + 1; j < lines.length && lines[j].trim().startsWith(">"); j++) {
        const t = lines[j].trim().replace(/^>\s*/, "").trim();
        if (t) nextLines.push(t);
        if (nextLines.length >= 2) break;
      }
      return nextLines.join(" ").trim();
    }
  }
  return "";
}

/**
 * Fallback pitch extractor for legacy 03-项目复盘 cards using
 * `| 简历一句话 | ... |` table rows or `## 一句话` summary sections.
 */
function extractFallbackPitch(body: string): string {
  const lines = body.split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed.startsWith("|")) continue;
    const cells = splitMarkdownRow(trimmed);
    if (cells.length >= 2) {
      const key = cells[0].replace(/[`*]/g, "").trim();
      if (key.includes("简历一句话") || key === "一句话" || key === "一句话定位") {
        return cells[1].trim();
      }
    }
  }

  const oneLineSec = extractSectionLines(body, /一句话/);
  for (const line of oneLineSec) {
    const t = line.trim();
    if (t && !t.startsWith("|") && !t.startsWith("#")) {
      return t.replace(/^[-*•>\s]+/, "").trim();
    }
  }
  return "";
}

const PERSONAL_ORIGIN_KEYWORDS = [
  "个人预研",
  "个人项目",
  "个人自用",
  "个人开源调研",
  "实验项目",
  "实验台",
  "非商业"
];

function detectOriginKind(
  sourceFile: string,
  frontmatter: Record<string, string | string[]>,
  body: string
): ProjectOriginKind {
  if (sourceFile.includes("B-项目沉淀")) {
    return "personal-experiment";
  }
  const fmStatus = String(frontmatter.status ?? "");
  const fmTags = Array.isArray(frontmatter.tags)
    ? frontmatter.tags.join(" ")
    : String(frontmatter.tags ?? "");
  const fmHeaderText = `${fmStatus} ${fmTags} ${String(frontmatter.title ?? "")}`;
  if (PERSONAL_ORIGIN_KEYWORDS.some((kw) => fmHeaderText.includes(kw))) {
    return "personal-experiment";
  }
  // Check top callout / first 20 non-empty lines for explicit personal/non-commercial statements
  const headText = body
    .split(/\r?\n/)
    .slice(0, 28)
    .join("\n");
  if (PERSONAL_ORIGIN_KEYWORDS.some((kw) => headText.includes(kw))) {
    return "personal-experiment";
  }
  return "commercial";
}

function detectDoNotCite(
  frontmatter: Record<string, string | string[]>,
  body: string
): { doNotCite: boolean; reason: string } {
  const statusVal = String(frontmatter.status ?? "").trim();
  if (statusVal.includes("待确认")) {
    return {
      doNotCite: true,
      reason: statusVal
    };
  }
  const lines = body.split(/\r?\n/);
  for (const line of lines) {
    const t = line.trim();
    if (t.includes("不引用本卡") || t.includes("未澄清前")) {
      return {
        doNotCite: true,
        reason: t.replace(/^[>\-*•\s⚠️]+/, "").replace(/\*\*/g, "").trim()
      };
    }
  }
  return { doNotCite: false, reason: "" };
}

export interface ParsedProjectAmmoResult {
  card: ProjectAmmoCard | null;
  ignoredReason?: string;
  warnings: string[];
}

export function parseProjectAmmoFile(
  markdown: string,
  sourceFile = "unknown.md",
  ledgerFallback?: Record<string, LedgerEntryMeta>
): ParsedProjectAmmoResult {
  const warnings: string[] = [];
  const fileName = sourceFile.split(/[/\\]/).pop() ?? sourceFile;
  const fileBase = fileName.replace(/\.md$/i, "");

  if (shouldIgnoreByFileName(fileName)) {
    return {
      card: null,
      ignoredReason: "索引/建议/验收文档，已自动排除",
      warnings
    };
  }

  if (typeof markdown !== "string" || !markdown.trim()) {
    warnings.push(`[${fileName}] 项目复盘文件为空，已跳过。`);
    return { card: null, warnings };
  }

  const { data: fm, body, hasMalformedYaml } = parseFrontmatter(markdown);
  if (hasMalformedYaml) {
    warnings.push(`[${fileName}] YAML Frontmatter 存在格式异常，已容错解析。`);
  }

  const rawTier = String(fm.tier ?? "").trim().toUpperCase();
  const isValidFmTier = rawTier === "S" || rawTier === "A" || rawTier === "B";
  const isProjectFile = fileName.startsWith("项目复盘-");
  const ledgerMeta = ledgerFallback?.[fileBase];

  if (!isProjectFile && !isValidFmTier) {
    return {
      card: null,
      ignoredReason: "非项目复盘卡（无有效 tier 且非 项目复盘-* 命名）",
      warnings
    };
  }

  if (!isProjectFile && !fm.title && !body.trim()) {
    return {
      card: null,
      ignoredReason: "缺少标题与正文内容，已忽略",
      warnings
    };
  }

  const resolvedTier: ProjectTier = isValidFmTier
    ? (rawTier as ProjectTier)
    : ledgerMeta?.tier ?? "A";

  if (resolvedTier === "B") {
    return {
      card: null,
      ignoredReason: "tier: B（非求职核心弹药），已过滤",
      warnings
    };
  }

  const originKind = detectOriginKind(sourceFile, fm, body);
  let tierCategory: ProjectTierCategory;
  let tierBadgeLabel: string;
  let subCategory: string;

  if (originKind === "personal-experiment") {
    tierCategory = "personal-experiment";
    tierBadgeLabel =
      resolvedTier === "S" ? "S 级 · 个人预研/实验" : "A 级 · 个人预研/实验";
    subCategory = body.includes("实验台") || fileBase.includes("智能体平台")
      ? "实验平台（非商业交付）"
      : "个人预研（非商业交付）";
  } else if (resolvedTier === "S") {
    tierCategory = "commercial-verified";
    tierBadgeLabel = "S 级 · 商业主力/王牌";
    subCategory = "商业主力/王牌交付";
  } else {
    tierCategory = "commercial-support";
    tierBadgeLabel = "A 级 · 商业实战/支撑";
    subCategory = "商业实战/支撑项目";
  }

  const rawTitle = String(fm.title ?? fileBase);
  const title = rawTitle.replace(/^项目复盘[-·\s]*/, "").trim() || rawTitle;

  const rawTracks = Array.isArray(fm.tracks)
    ? fm.tracks
    : fm.tracks
    ? [String(fm.tracks)]
    : [];
  let tracks = extractCanonicalTracks(rawTracks);

  // Fallback 1: body `> **适配赛道**：...`
  if (tracks.length === 0) {
    const bodyTrackLine = extractQuoteField(
      body,
      /^(?:>\s*)?\*\*适配赛道\*\*\s*[：:]\s*/
    );
    if (bodyTrackLine) {
      tracks = extractCanonicalTracks([bodyTrackLine]);
    }
  }
  // Fallback 2: ledger track metadata
  if (tracks.length === 0 && ledgerMeta?.tracks?.length) {
    tracks = [...ledgerMeta.tracks];
  }

  const tags = Array.isArray(fm.tags)
    ? fm.tags
    : fm.tags
    ? String(fm.tags)
        .split(/[,，]/)
        .map((s) => s.trim())
        .filter(Boolean)
    : [];

  const oneLinePitch =
    extractQuoteField(body, /^(?:>\s*)?\*\*一句话定位\*\*\s*[：:]\s*/) ||
    extractFallbackPitch(body);
  const statusStatement = extractQuoteField(
    body,
    /^(?:>\s*)?\*\*(?:状态声明|状态与归属铁律声明|状态与项目性质铁律声明[^*]*)\*\*\s*[：:]\s*/
  );
  const highlights = extractHighlights(body);
  const honestBoundaries = extractHonestBoundaries(body);
  const englishHook = extractEnglishHook(body);
  const unverifiedFlags = extractUnverifiedFlags(fm, body);
  const { doNotCite, reason: doNotCiteReason } = detectDoNotCite(fm, body);

  const id =
    fileBase
      .replace(/^项目复盘-/, "")
      .toLowerCase()
      .replace(/[^\p{L}\p{N}_-]+/gu, "-")
      .replace(/^-+|-+$/g, "") || fileName;

  return {
    card: {
      id,
      title,
      fileName,
      sourceFile,
      tier: resolvedTier,
      originKind,
      tierCategory,
      tierBadgeLabel,
      subCategory,
      status:
        String(fm.status ?? "").trim() ||
        (originKind === "personal-experiment"
          ? "预研/实验"
          : resolvedTier === "S"
          ? "已实证基线"
          : "商业实战基线"),
      tracks,
      rawTracks,
      tags,
      oneLinePitch,
      statusStatement,
      highlights,
      honestBoundaries,
      englishHook,
      hasUnverified: unverifiedFlags.length > 0,
      unverifiedFlags,
      doNotCite,
      doNotCiteReason
    },
    warnings
  };
}

const GENERIC_STOP_TOKENS = new Set([
  "track",
  "track-a",
  "track-b",
  "track-c",
  "track-d",
  "qa",
  "sdet",
  "ai",
  "vr",
  "xr",
  "ui",
  "api",
  "bug",
  "p0",
  "p1",
  "p2",
  "p5",
  "p6",
  "p7",
  "简历",
  "项目复盘",
  "项目",
  "复盘",
  "测试",
  "平台",
  "系统",
  "设计",
  "架构",
  "控制",
  "演进",
  "全流程",
  "个人",
  "工程",
  "方案",
  "安全",
  "基础",
  "高频",
  "面试"
]);

export function extractCardMatchTokens(card: ProjectAmmoCard): string[] {
  const raw = [card.title, ...card.tags].join(" ");
  const tokens = raw
    .split(/[\s()（）\-_·/.,，、:：+→|]+/)
    .map((t) => t.trim())
    .filter((t) => t.length >= 2);

  const unique: string[] = [];
  const seen = new Set<string>();
  for (const tok of tokens) {
    const low = tok.toLowerCase();
    if (GENERIC_STOP_TOKENS.has(low)) continue;
    if (/^track[a-d]$/i.test(low)) continue;
    if (low === "single" || low === "player") continue;
    if (seen.has(low)) continue;
    seen.add(low);
    unique.push(tok);
  }
  return unique;
}

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Matches token against lowercase text. Uses strict ASCII word boundaries for
 * short Latin tokens (length <= 4, e.g. "go", "ci", "sql", "eval") to prevent
 * false positives like "go" matching "good"/"going" or "eval" matching "retrieval".
 */
export function tokenMatchesText(textLower: string, token: string): boolean {
  if (!textLower || !token) return false;
  const low = token.toLowerCase();
  if (/^[a-z0-9]+$/i.test(low) && low.length <= 4) {
    const re = new RegExp(`(?<![a-z0-9_])${escapeRegExp(low)}(?![a-z0-9_])`, "i");
    return re.test(textLower);
  }
  return textLower.includes(low);
}

export function normalizeTrackCode(raw: string): string | null {
  const m = String(raw ?? "").match(/Track\s*([A-D])/i);
  return m ? `Track ${m[1].toUpperCase()}` : null;
}

/**
 * Deterministic, zero-hardcode project ammo ranker.
 * Excludes tier: B and doNotCite cards; returns [] on zero relevance.
 */
export function rankProjectAmmoForQuestion(
  question: DrillQuestion,
  guide: SpokenGuideEntry | null,
  cards: ProjectAmmoCard[],
  limit = 3
): RankedProjectAmmo[] {
  if (!question || !Array.isArray(cards) || cards.length === 0) return [];

  const qTrack =
    normalizeTrackCode(question.track) ?? normalizeTrackCode(question.section);
  const qText = `${question.question}`.toLowerCase();
  const qAnchorAndHooks = [
    question.anchor ?? "",
    guide?.coreConclusion ?? "",
    ...(guide?.actionHooks ?? [])
  ]
    .join(" ")
    .toLowerCase();
  const ammoHintText = (guide?.ammoHint ?? "").toLowerCase();

  const ranked: RankedProjectAmmo[] = [];

  for (const card of cards) {
    if (card.tier === "B" || card.doNotCite) continue;

    let baseScore = 0;
    const matchReasons: string[] = [];

    // 1. Track match
    if (qTrack && card.tracks.includes(qTrack)) {
      baseScore += 6;
      matchReasons.push(`命中赛道 ${qTrack}`);
    }

    // 2. Entity / keyword match (word-boundary safe for short Latin tokens)
    const cardTokens = extractCardMatchTokens(card);
    const matchedHints = new Set<string>();
    const matchedTitle = new Set<string>();
    const matchedHooks = new Set<string>();

    for (const tok of cardTokens) {
      const low = tok.toLowerCase();
      if (
        ammoHintText &&
        tokenMatchesText(ammoHintText, tok) &&
        !matchedHints.has(low)
      ) {
        matchedHints.add(low);
        baseScore += 6;
        matchReasons.push(`详答弹药提及 ${tok}`);
      } else if (tokenMatchesText(qText, tok) && !matchedTitle.has(low)) {
        matchedTitle.add(low);
        baseScore += 5;
        matchReasons.push(`题干命中 ${tok}`);
      } else if (
        tokenMatchesText(qAnchorAndHooks, tok) &&
        !matchedHooks.has(low)
      ) {
        matchedHooks.add(low);
        baseScore += 3;
        matchReasons.push(`实战抓手命中 ${tok}`);
      }
    }

    if (baseScore <= 0) continue;

    // 3. S-tier priority tie-breaker (only when baseScore > 0)
    // Small commercial-over-personal edge on exact tie at same tier
    const originTie = card.originKind === "commercial" ? 0.25 : 0;
    const finalScore = baseScore + (card.tier === "S" ? 1.5 : 0) + originTie;

    ranked.push({
      card,
      score: finalScore,
      matchReasons: matchReasons.slice(0, 3)
    });
  }

  ranked.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    if (a.card.tier !== b.card.tier) return a.card.tier === "S" ? -1 : 1;
    if (a.card.originKind !== b.card.originKind) {
      return a.card.originKind === "commercial" ? -1 : 1;
    }
    return a.card.title.localeCompare(b.card.title, "zh-CN");
  });

  return ranked.slice(0, Math.max(1, limit));
}

export async function loadProjectAmmoBundle(
  app: App,
  folders: string[]
): Promise<ProjectAmmoBundle> {
  const bundle = createEmptyProjectAmmoBundle();
  const seenFiles = new Set<string>();
  const seenIds = new Set<string>();
  const rawEntries: Array<{ filePath: string; fileName: string; md: string }> = [];
  let ledgerFallback: Record<string, LedgerEntryMeta> = {};

  for (const folder of folders ?? []) {
    const trimmedFolder = String(folder ?? "").trim();
    if (!trimmedFolder) continue;

    const { files, warning } = await listMarkdownFilesReadOnly(app, trimmedFolder);
    if (warning) bundle.warnings.push(warning);

    for (const filePath of files) {
      if (seenFiles.has(filePath)) continue;
      seenFiles.add(filePath);
      const fileName = filePath.split(/[/\\]/).pop() ?? filePath;

      try {
        const md = await app.vault.adapter.read(filePath);
        if (fileName === "00-项目沉淀总账.md") {
          ledgerFallback = {
            ...ledgerFallback,
            ...parseProjectLedger(md)
          };
          bundle.ignoredFiles.push(fileName);
          continue;
        }
        rawEntries.push({ filePath, fileName, md });
      } catch (err) {
        bundle.warnings.push(
          `读取项目复盘失败（${fileName}）：${(err as Error)?.message ?? String(err)}`
        );
      }
    }
  }

  for (const entry of rawEntries) {
    const res = parseProjectAmmoFile(entry.md, entry.filePath, ledgerFallback);
    bundle.warnings.push(...res.warnings);
    if (res.ignoredReason) {
      bundle.ignoredFiles.push(entry.fileName);
      continue;
    }
    if (res.card) {
      if (seenIds.has(res.card.id)) {
        res.card.id = `${res.card.id}-${bundle.cards.length}`;
      }
      seenIds.add(res.card.id);
      bundle.cards.push(res.card);
    }
  }

  // Default order: S-tier first, then commercial before personal-experiment, then title
  bundle.cards.sort((a, b) => {
    if (a.tier !== b.tier) return a.tier === "S" ? -1 : 1;
    if (a.originKind !== b.originKind) {
      return a.originKind === "commercial" ? -1 : 1;
    }
    return a.title.localeCompare(b.title, "zh-CN");
  });

  return bundle;
}

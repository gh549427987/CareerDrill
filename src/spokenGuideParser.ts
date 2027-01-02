import { type App, normalizePath } from "obsidian";
import type {
  DiagnosticRescueEntry,
  FollowUpDefenseItem,
  L2BufferLine,
  SpokenGuideBundle,
  SpokenGuideEntry,
  SpokenGuideSummaryRow
} from "./types";

export function createEmptySpokenGuideBundle(): SpokenGuideBundle {
  return {
    guidesById: {},
    diagnosticsById: {},
    l2BufferLines: [],
    snapshotSummary: {
      distribution: "",
      avgScore: "",
      medianDuration: ""
    },
    warnings: [],
    loadedFiles: []
  };
}

function normalizeFolder(raw: string): string {
  const unified = String(raw ?? "").replace(/\\/g, "/").trim();
  const collapsed = unified
    .replace(/\/+/g, "/")
    .replace(/^\/+/, "")
    .replace(/\/+$/, "");
  return normalizePath(collapsed);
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

function isSeparatorRow(cells: string[]): boolean {
  if (cells.length === 0) return false;
  return cells.every((c) => /^:?-{2,}:?$/.test(c.trim()));
}

function brToNewline(raw: string): string {
  return String(raw ?? "")
    .replace(/<br\s*\/?>/gi, "\n")
    .trim();
}

function stripOuterQuotes(raw: string): string {
  let text = raw.trim();
  if (text.startsWith("**") && text.endsWith("**") && text.length > 4) {
    text = text.slice(2, -2).trim();
  }
  text = text
    .replace(/^[“"「『]+/, "")
    .replace(/[”"」』]+$/, "")
    .trim();
  return text;
}

function extractQuestionId(raw: string): string | null {
  const m = String(raw ?? "").match(/Q-(\d{3})/);
  return m ? `Q-${m[1]}` : null;
}

function stripFrontmatterWithOffset(markdown: string): {
  body: string;
  lineOffset: number;
} {
  const text = String(markdown ?? "").replace(/^\uFEFF/, "");
  if (!text.startsWith("---")) return { body: text, lineOffset: 0 };
  const lines = text.split(/\r?\n/);
  if (lines[0].trim() !== "---") return { body: text, lineOffset: 0 };
  for (let i = 1; i < lines.length; i++) {
    if (lines[i].trim() === "---") {
      return { body: lines.slice(i + 1).join("\n"), lineOffset: i + 1 };
    }
  }
  return { body: text, lineOffset: 0 };
}

function stripFrontmatter(markdown: string): string {
  return stripFrontmatterWithOffset(markdown).body;
}

interface ParsedMarkdownTable {
  heading: string;
  headers: string[];
  rows: string[][];
}

function updateFenceState(
  line: string,
  activeFence: string | null
): string | null {
  const m = line.match(/^\s*(?:[-*+•]\s+)?(`{3,}|~{3,})/);
  if (!m) return activeFence;
  const marker = m[1];
  const ch = marker[0];
  if (!activeFence) return ch.repeat(marker.length);
  if (activeFence[0] === ch && marker.length >= activeFence.length) {
    return null;
  }
  return activeFence;
}

function extractMarkdownTables(
  body: string,
  warnings: string[],
  sourceFile: string
): ParsedMarkdownTable[] {
  const lines = body.split(/\r?\n/);
  const tables: ParsedMarkdownTable[] = [];
  let currentHeading = "";
  let activeFence: string | null = null;
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];
    const nextFence = updateFenceState(line, activeFence);
    if (nextFence !== activeFence) {
      activeFence = nextFence;
      i++;
      continue;
    }
    if (activeFence) {
      i++;
      continue;
    }

    const hMatch = line.match(/^#{2,3}\s+(.+)$/);
    if (hMatch) {
      currentHeading = hMatch[1].trim();
      i++;
      continue;
    }

    if (line.trim().startsWith("|") && i + 1 < lines.length) {
      const nextLine = lines[i + 1];
      if (nextLine.trim().startsWith("|")) {
        const headers = splitMarkdownRow(line);
        const sep = splitMarkdownRow(nextLine);
        if (headers.length >= 2 && isSeparatorRow(sep)) {
          const rows: string[][] = [];
          let j = i + 2;
          while (j < lines.length && lines[j].trim().startsWith("|")) {
            const rawRow = lines[j].trim();
            if (!rawRow.endsWith("|")) {
              warnings.push(
                `[${sourceFile}] 表格行未闭合管道符，已容错解析：${rawRow.slice(0, 48)}`
              );
            }
            const cells = splitMarkdownRow(rawRow);
            if (cells.length !== headers.length) {
              warnings.push(
                `[${sourceFile}] 表格列数不匹配（表头 ${headers.length} 列，实测 ${cells.length} 列）：${rawRow.slice(0, 48)}`
              );
            }
            rows.push(cells);
            j++;
          }
          tables.push({ heading: currentHeading, headers, rows });
          i = j;
          continue;
        }
      }
    }
    i++;
  }

  return tables;
}

function findColumnIndex(headers: string[], keywords: string[]): number {
  for (let i = 0; i < headers.length; i++) {
    const h = headers[i].replace(/[`*]/g, "").trim();
    if (keywords.some((kw) => h.includes(kw))) {
      return i;
    }
  }
  return -1;
}

function parseL2BufferLines(body: string): L2BufferLine[] {
  const lines = body.split(/\r?\n/);
  let inSection = false;
  let activeFence: string | null = null;
  const out: L2BufferLine[] = [];

  for (const line of lines) {
    const nextFence = updateFenceState(line, activeFence);
    if (nextFence !== activeFence) {
      activeFence = nextFence;
      continue;
    }
    if (activeFence) continue;

    if (/^##\s+/.test(line)) {
      if (inSection) break;
      if (line.includes("救命缓冲句") || /L2.*缓冲/i.test(line)) {
        inSection = true;
      }
      continue;
    }
    if (!inSection) continue;

    const m = line.match(/^\s*(\d+)\.\s*(.+)$/);
    if (!m) continue;
    const index = Number(m[1]);
    const content = m[2].trim();
    const enMatch = content.match(/`([^`]+)`/);
    const en = enMatch ? enMatch[1].trim() : "";
    const zhMatch = content.match(/[（(]([^（）()]+)[）)]\s*$/);
    const zh = zhMatch ? zhMatch[1].trim() : "";
    if (en) {
      out.push({ index, en, zh });
    }
  }

  return out;
}

function parseFollowUpItem(raw: string): FollowUpDefenseItem {
  const cleaned = raw.trim().replace(/^[-*•]\s+/, "");
  const arrowParts = cleaned.split(/\s*→\s*/);
  if (arrowParts.length >= 2) {
    return {
      question: arrowParts[0].trim(),
      answer: arrowParts.slice(1).join(" → ").trim()
    };
  }
  const replySplit = cleaned.split(/\*\*(?:接招防线|接招|答复|回答)\*\*\s*[：:]\s*/);
  if (replySplit.length >= 2) {
    return {
      question: replySplit[0].trim(),
      answer: replySplit.slice(1).join(" ").trim()
    };
  }
  return { question: cleaned, answer: "" };
}

function parseGuideEntrySection(
  questionId: string,
  title: string,
  blockLines: string[],
  sourceFile: string
): SpokenGuideEntry {
  let moduleTag = "";
  let suggestedDuration = "";
  let coreConclusion = "";
  const actionHooks: string[] = [];
  const followUpDefenses: FollowUpDefenseItem[] = [];
  const pitfallBoundary: string[] = [];
  let l2English = "";
  let l2Keywords: string[] = [];

  type SectionMode =
    | "none"
    | "core"
    | "hooks"
    | "followups"
    | "pitfall"
    | "l2";
  let mode: SectionMode = "none";
  let pendingFollowUp: FollowUpDefenseItem | null = null;

  const flushPendingFollowUp = () => {
    if (pendingFollowUp) {
      followUpDefenses.push(pendingFollowUp);
      pendingFollowUp = null;
    }
  };

  const l2QuoteLines: string[] = [];

  for (const rawLine of blockLines) {
    const trimmed = rawLine.trim();
    if (!trimmed || trimmed === "---") continue;

    // Metadata line: > 标签：... ｜ 建议时长：45–60 秒  OR  *Track D · P6*
    if (mode === "none") {
      if (/^>\s*标签\s*[：:]/.test(trimmed)) {
        const meta = trimmed.replace(/^>\s*标签\s*[：:]\s*/, "");
        const parts = meta.split(/[｜|]/).map((p) => p.trim());
        moduleTag = parts[0] ?? "";
        const durPart = parts.find((p) => p.includes("建议时长") || p.includes("秒"));
        if (durPart) {
          suggestedDuration = durPart
            .replace(/^建议时长\s*[：:]\s*/, "")
            .trim();
        }
        continue;
      }
      if (/^\*[^*]+\*$/.test(trimmed)) {
        const inner = trimmed.slice(1, -1).trim();
        if (!moduleTag) moduleTag = inner;
        continue;
      }
    }

    // Top-level bullets define the 4+1 standard sections
    const topSectionMatch = rawLine.match(
      /^-\s+\*\*([^*]+)\*\*(?:[（(][^）)]*[）)])?\s*[：:]\s*(.*)$/
    );
    if (topSectionMatch) {
      const label = topSectionMatch[1].replace(/\s+/g, "").trim();
      const rest = topSectionMatch[2].trim();

      if (label.includes("核心结论")) {
        flushPendingFollowUp();
        mode = "core";
        coreConclusion = rest;
        continue;
      }
      if (label.includes("实战抓手")) {
        flushPendingFollowUp();
        mode = "hooks";
        if (rest) actionHooks.push(rest);
        continue;
      }
      if (label.includes("高频追问") || label.includes("追问与接招")) {
        flushPendingFollowUp();
        mode = "followups";
        if (rest) followUpDefenses.push(parseFollowUpItem(rest));
        continue;
      }
      if (label.includes("避坑") || label.includes("诚实边界")) {
        flushPendingFollowUp();
        mode = "pitfall";
        if (rest) pitfallBoundary.push(rest);
        continue;
      }
      if (/L2.*英文/i.test(label) || label.includes("英文口语版")) {
        flushPendingFollowUp();
        mode = "l2";
        if (rest) l2QuoteLines.push(rest.replace(/^>\s*/, ""));
        continue;
      }
    }

    // Nested / continuation content by section mode
    if (mode === "core") {
      coreConclusion = coreConclusion ? `${coreConclusion}\n${trimmed}` : trimmed;
    } else if (mode === "hooks") {
      if (/^[-*•]\s+/.test(trimmed)) {
        actionHooks.push(trimmed.replace(/^[-*•]\s+/, ""));
      } else if (actionHooks.length > 0) {
        actionHooks[actionHooks.length - 1] += ` ${trimmed}`;
      } else {
        actionHooks.push(trimmed);
      }
    } else if (mode === "followups") {
      const indent = rawLine.match(/^\s*/)?.[0].length ?? 0;
      if (indent >= 4 && pendingFollowUp && /^[-*•]\s+/.test(trimmed)) {
        const sub = trimmed
          .replace(/^[-*•]\s+/, "")
          .replace(/^\*\*(?:接招防线|接招|答复|回答)\*\*\s*[：:]\s*/, "")
          .trim();
        pendingFollowUp.answer = pendingFollowUp.answer
          ? `${pendingFollowUp.answer}\n${sub}`
          : sub;
      } else if (/^[-*•]\s+/.test(trimmed)) {
        flushPendingFollowUp();
        const item = parseFollowUpItem(trimmed);
        if (item.answer) {
          followUpDefenses.push(item);
        } else {
          pendingFollowUp = item;
        }
      } else if (pendingFollowUp) {
        pendingFollowUp.answer = pendingFollowUp.answer
          ? `${pendingFollowUp.answer} ${trimmed}`
          : trimmed;
      } else if (followUpDefenses.length > 0) {
        followUpDefenses[followUpDefenses.length - 1].answer += ` ${trimmed}`;
      }
    } else if (mode === "pitfall") {
      if (/^[-*•]\s+/.test(trimmed)) {
        pitfallBoundary.push(trimmed.replace(/^[-*•]\s+/, ""));
      } else if (pitfallBoundary.length > 0) {
        pitfallBoundary[pitfallBoundary.length - 1] += ` ${trimmed}`;
      } else {
        pitfallBoundary.push(trimmed);
      }
    } else if (mode === "l2") {
      const vocabMatch = trimmed.match(
        /^[-*•]\s+\*\*高频词汇\*\*\s*[：:]\s*(.+)$/
      );
      if (vocabMatch) {
        const rawVocab = vocabMatch[1];
        const backtickMatches = Array.from(rawVocab.matchAll(/`([^`]+)`/g)).map(
          (m) => m[1].trim()
        );
        if (backtickMatches.length > 0) {
          l2Keywords = backtickMatches.filter(Boolean);
        } else {
          l2Keywords = rawVocab
            .split(/[、,，;；]/)
            .map((s) => s.replace(/`/g, "").trim())
            .filter(Boolean);
        }
      } else if (trimmed.startsWith(">")) {
        l2QuoteLines.push(trimmed.replace(/^>\s?/, "").trim());
      } else if (l2QuoteLines.length > 0 && !trimmed.startsWith("-")) {
        l2QuoteLines.push(trimmed);
      }
    }
  }

  flushPendingFollowUp();
  l2English = l2QuoteLines.join(" ").replace(/\s+/g, " ").trim();

  return {
    questionId,
    title: title.trim(),
    sourceFile,
    moduleTag,
    suggestedDuration,
    oneLiner: "",
    pitfallGuard: "",
    ammoHint: "",
    coreConclusion,
    actionHooks,
    followUpDefenses,
    pitfallBoundary,
    l2English,
    l2Keywords
  };
}

export interface ParsedSpokenGuideModule {
  summaries: Record<string, SpokenGuideSummaryRow>;
  entries: SpokenGuideEntry[];
  l2BufferLines: L2BufferLine[];
  warnings: string[];
}

export function parseSpokenGuideModule(
  markdown: string,
  sourceFile = "unknown.md"
): ParsedSpokenGuideModule {
  const warnings: string[] = [];
  const summaries: Record<string, SpokenGuideSummaryRow> = {};
  const entries: SpokenGuideEntry[] = [];

  if (typeof markdown !== "string" || !markdown.trim()) {
    warnings.push(`[${sourceFile}] 文件内容为空，已跳过解析。`);
    return { summaries, entries, l2BufferLines: [], warnings };
  }

  const { body, lineOffset } = stripFrontmatterWithOffset(markdown);

  // 1. Parse summary / overview tables (01, 05, 07 variations; gracefully ignores 02 8-dim table & 04 missing table)
  const tables = extractMarkdownTables(body, warnings, sourceFile);
  for (const table of tables) {
    const idCol = findColumnIndex(table.headers, ["题号", "ID"]);
    if (idCol === -1) continue; // Non-question table (e.g. 万能 8 维口述骨架)

    const oneLinerCol = findColumnIndex(table.headers, [
      "一句话口诀",
      "一句话核心判断",
      "一句话"
    ]);
    const pitfallCol = findColumnIndex(table.headers, [
      "高频痛点防线",
      "痛点防线",
      "痛点",
      "防线"
    ]);
    const ammoCol = findColumnIndex(table.headers, ["主力弹药", "弹药"]);
    const tagCol = findColumnIndex(table.headers, ["标签", "类别"]);

    for (const row of table.rows) {
      const qid = extractQuestionId(row[idCol] ?? "");
      if (!qid) continue;
      const existing = summaries[qid] ?? {
        questionId: qid,
        oneLiner: "",
        pitfallGuard: "",
        ammoHint: "",
        tags: []
      };
      if (oneLinerCol !== -1 && row[oneLinerCol]) {
        existing.oneLiner = brToNewline(row[oneLinerCol]);
      }
      if (pitfallCol !== -1 && row[pitfallCol]) {
        existing.pitfallGuard = brToNewline(row[pitfallCol]);
      }
      if (ammoCol !== -1 && row[ammoCol]) {
        existing.ammoHint = brToNewline(row[ammoCol]);
      }
      if (tagCol !== -1 && row[tagCol]) {
        const tagTokens = row[tagCol]
          .split(/[·・,，/]/)
          .map((t) => t.replace(/[`*]/g, "").trim())
          .filter(Boolean);
        existing.tags = Array.from(new Set([...existing.tags, ...tagTokens]));
      }
      summaries[qid] = existing;
    }
  }

  // 2. Parse L2 English buffer lines (07-详解)
  const l2BufferLines = parseL2BufferLines(body);

  // 3. Split by ### Q-xxx headings (ignoring lines inside fenced code blocks)
  const lines = body.split(/\r?\n/);
  const headingIndices: Array<{
    idx: number;
    qid: string;
    title: string;
    rawHeading: string;
    lineNo: number;
  }> = [];
  let activeFence: string | null = null;
  for (let i = 0; i < lines.length; i++) {
    const nextFence = updateFenceState(lines[i], activeFence);
    if (nextFence !== activeFence) {
      activeFence = nextFence;
      continue;
    }
    if (activeFence) continue;

    const m = lines[i].match(
      /^###\s+`?(Q-\d{3})`?(?:\s*[·・:：\-]\s*(.*))?$/
    );
    if (m) {
      headingIndices.push({
        idx: i,
        qid: m[1],
        title: (m[2] ?? "").trim(),
        rawHeading: lines[i].replace(/^###\s+/, "").trim(),
        lineNo: lineOffset + i
      });
    }
  }

  for (let k = 0; k < headingIndices.length; k++) {
    const cur = headingIndices[k];
    const start = cur.idx + 1;
    let end =
      k + 1 < headingIndices.length ? headingIndices[k + 1].idx : lines.length;

    // Stop before next H2 section heading outside fenced code blocks
    let innerFence: string | null = null;
    for (let j = start; j < end; j++) {
      const nextInner = updateFenceState(lines[j], innerFence);
      if (nextInner !== innerFence) {
        innerFence = nextInner;
        continue;
      }
      if (!innerFence && /^##\s+/.test(lines[j])) {
        end = j;
        break;
      }
    }

    const entry = parseGuideEntrySection(
      cur.qid,
      cur.title,
      lines.slice(start, end),
      sourceFile
    );
    entry.sourceHeading = cur.rawHeading;
    entry.sourceLine = cur.lineNo;
    const sum = summaries[cur.qid];
    if (sum) {
      entry.oneLiner = sum.oneLiner;
      entry.pitfallGuard = sum.pitfallGuard;
      entry.ammoHint = sum.ammoHint;
      if (!entry.moduleTag && sum.tags.length > 0) {
        entry.moduleTag = sum.tags.join(" · ");
      }
    }
    entries.push(entry);
  }

  return { summaries, entries, l2BufferLines, warnings };
}

const CRITICAL_KEYWORDS = [
  "说反",
  "硬伤",
  "交白卷",
  "放弃",
  "空白",
  "同义反复",
  "口误",
  "跟网关没关系",
  "真的不懂",
  "零分"
];

function detectDiagnosticSeverity(
  status: DiagnosticRescueEntry["status"],
  lossReason: string,
  originalQuoteIssue: string
): DiagnosticRescueEntry["severity"] {
  const combined = `${lossReason} ${originalQuoteIssue}`;
  if (CRITICAL_KEYWORDS.some((kw) => combined.includes(kw))) {
    return "critical";
  }
  if (status === "red" || status === "yellow") {
    return "warning";
  }
  return "normal";
}

function parseDiagnosticStatus(
  raw: string
): DiagnosticRescueEntry["status"] {
  const lower = String(raw ?? "").toLowerCase();
  if (lower.includes("red") || raw.includes("🔴")) return "red";
  if (lower.includes("yellow") || raw.includes("🟡")) return "yellow";
  if (lower.includes("green") || raw.includes("🟢")) return "green";
  return "unknown";
}

export interface ParsedDiagnosticManual {
  entries: DiagnosticRescueEntry[];
  snapshotSummary: SpokenGuideBundle["snapshotSummary"];
  warnings: string[];
}

export function parseDiagnosticManual(
  markdown: string,
  sourceFile = "00-个人20次作答深度诊断与急救手册.md"
): ParsedDiagnosticManual {
  const warnings: string[] = [];
  const byId: Record<string, DiagnosticRescueEntry> = {};
  const snapshotSummary: SpokenGuideBundle["snapshotSummary"] = {
    distribution: "",
    avgScore: "",
    medianDuration: ""
  };

  if (typeof markdown !== "string" || !markdown.trim()) {
    warnings.push(`[${sourceFile}] 诊断手册为空，已跳过解析。`);
    return { entries: [], snapshotSummary, warnings };
  }

  const { body, lineOffset } = stripFrontmatterWithOffset(markdown);

  // Extract optional top-level snapshot summary
  const distMatch = body.match(/(\d+\s*绿\s*\/\s*\d+\s*黄\s*\/\s*\d+\s*红)/);
  if (distMatch) snapshotSummary.distribution = distMatch[1].trim();
  const avgMatch = body.match(/均分\s*\*?\*?([\d.]+\s*\/\s*10)\*?\*?/);
  if (avgMatch) snapshotSummary.avgScore = avgMatch[1].trim();
  const medMatch = body.match(/中位数\s*\*?\*?`?([\d.]+s)`?\*?\*?/);
  if (medMatch) snapshotSummary.medianDuration = medMatch[1].trim();

  const tables = extractMarkdownTables(body, warnings, sourceFile);
  for (const table of tables) {
    const idCol = findColumnIndex(table.headers, ["题号", "ID"]);
    if (idCol === -1) continue;

    const statusCol = findColumnIndex(table.headers, ["当前状态", "状态"]);
    const attemptsCol = findColumnIndex(table.headers, ["次数"]);
    const trailCol = findColumnIndex(table.headers, ["分数轨迹", "轨迹"]);
    const statsCol = findColumnIndex(table.headers, ["最佳/最近/均分", "均分"]);
    const durCol = findColumnIndex(table.headers, ["主问耗时", "耗时"]);
    const efCol = findColumnIndex(table.headers, ["SM-2 EF", "EF"]);
    const lossCol = findColumnIndex(table.headers, ["失分主因", "失分"]);

    const quoteCol = findColumnIndex(table.headers, ["原话", "致命问题"]);
    const rewriteCol = findColumnIndex(table.headers, ["急救改写", "改写话术"]);

    // Ignore non-diagnostic tables (e.g. 7-day sprint schedule with "目标题号")
    if (
      statusCol === -1 &&
      lossCol === -1 &&
      quoteCol === -1 &&
      rewriteCol === -1
    ) {
      continue;
    }

    for (const row of table.rows) {
      const qid = extractQuestionId(row[idCol] ?? "");
      if (!qid) continue;

      const cur: DiagnosticRescueEntry = byId[qid] ?? {
        questionId: qid,
        status: "unknown",
        attemptsCount: null,
        scoreTrail: "",
        statsSummary: "",
        mainDuration: "",
        easeFactor: "",
        lossReason: "",
        originalQuoteIssue: "",
        p7Rewrite: "",
        severity: "normal"
      };

      if (statusCol !== -1 && row[statusCol]) {
        cur.status = parseDiagnosticStatus(row[statusCol]);
      }
      if (attemptsCol !== -1 && row[attemptsCol]) {
        const n = parseInt(row[attemptsCol].replace(/[^\d]/g, ""), 10);
        if (!Number.isNaN(n)) cur.attemptsCount = n;
      }
      if (trailCol !== -1 && row[trailCol]) {
        cur.scoreTrail = row[trailCol].replace(/`/g, "").trim();
      }
      if (statsCol !== -1 && row[statsCol]) {
        cur.statsSummary = row[statsCol].replace(/`/g, "").trim();
      }
      if (durCol !== -1 && row[durCol]) {
        cur.mainDuration = row[durCol].replace(/`/g, "").trim();
      }
      if (efCol !== -1 && row[efCol]) {
        cur.easeFactor = row[efCol].replace(/`/g, "").trim();
      }
      if (lossCol !== -1 && row[lossCol]) {
        cur.lossReason = brToNewline(row[lossCol]);
      }
      if (quoteCol !== -1 && row[quoteCol]) {
        cur.originalQuoteIssue = brToNewline(row[quoteCol]);
      }
      if (rewriteCol !== -1 && row[rewriteCol]) {
        cur.p7Rewrite = stripOuterQuotes(brToNewline(row[rewriteCol]));
      }

      cur.severity = detectDiagnosticSeverity(
        cur.status,
        cur.lossReason,
        cur.originalQuoteIssue
      );
      byId[qid] = cur;
    }
  }

  return {
    entries: Object.values(byId),
    snapshotSummary,
    warnings
  };
}

export function mergeSpokenGuideBundle(parts: {
  modules: ParsedSpokenGuideModule[];
  diagnostic?: ParsedDiagnosticManual | null;
  loadedFiles?: string[];
  extraWarnings?: string[];
}): SpokenGuideBundle {
  const bundle = createEmptySpokenGuideBundle();
  bundle.loadedFiles = parts.loadedFiles ? [...parts.loadedFiles] : [];
  if (parts.extraWarnings) bundle.warnings.push(...parts.extraWarnings);

  for (const mod of parts.modules) {
    bundle.warnings.push(...mod.warnings);
    if (mod.l2BufferLines.length > 0 && bundle.l2BufferLines.length === 0) {
      bundle.l2BufferLines = mod.l2BufferLines;
    }
    for (const entry of mod.entries) {
      if (bundle.guidesById[entry.questionId]) {
        bundle.warnings.push(
          `发现重复题号 ${entry.questionId}（${entry.sourceFile}），已按后者覆盖。`
        );
      }
      bundle.guidesById[entry.questionId] = entry;
    }
    // Summary row exists without detailed section -> keep non-spoiler summary only
    for (const [qid, sum] of Object.entries(mod.summaries)) {
      if (!bundle.guidesById[qid]) {
        bundle.guidesById[qid] = {
          questionId: qid,
          title: "",
          sourceFile: "summary-only",
          moduleTag: sum.tags.join(" · "),
          suggestedDuration: "",
          oneLiner: sum.oneLiner,
          pitfallGuard: sum.pitfallGuard,
          ammoHint: sum.ammoHint,
          coreConclusion: "",
          actionHooks: [],
          followUpDefenses: [],
          pitfallBoundary: [],
          l2English: "",
          l2Keywords: []
        };
      }
    }
  }

  if (parts.diagnostic) {
    bundle.warnings.push(...parts.diagnostic.warnings);
    bundle.snapshotSummary = parts.diagnostic.snapshotSummary;
    for (const diag of parts.diagnostic.entries) {
      bundle.diagnosticsById[diag.questionId] = diag;
    }
  }

  return bundle;
}

export async function listMarkdownFilesReadOnly(
  app: App,
  folderPath: string
): Promise<{ files: string[]; warning?: string }> {
  const norm = normalizeFolder(folderPath);
  if (!norm) {
    return { files: [], warning: "未配置只读目录路径。" };
  }
  const adapter = app.vault.adapter as App["vault"]["adapter"] & {
    list?: (dir: string) => Promise<{ files: string[]; folders: string[] }>;
  };

  try {
    const exists = await adapter.exists(norm);
    if (!exists) {
      return { files: [], warning: `只读目录不存在：${norm}` };
    }
    if (typeof adapter.list !== "function") {
      return {
        files: [],
        warning: `当前 Vault 适配器不支持 list()，无法扫描目录：${norm}`
      };
    }
    const listed = await adapter.list(norm);
    const mdFiles = (listed.files ?? [])
      .filter((f) => /\.md$/i.test(f))
      .sort((a, b) => a.localeCompare(b, "zh-CN"));
    return { files: mdFiles };
  } catch (err) {
    return {
      files: [],
      warning: `扫描只读目录失败（${norm}）：${(err as Error)?.message ?? String(err)}`
    };
  }
}

export async function loadSpokenGuideBundle(
  app: App,
  folderPath: string
): Promise<SpokenGuideBundle> {
  const { files, warning } = await listMarkdownFilesReadOnly(app, folderPath);
  const extraWarnings: string[] = warning ? [warning] : [];
  if (files.length === 0) {
    return mergeSpokenGuideBundle({
      modules: [],
      diagnostic: null,
      loadedFiles: [],
      extraWarnings
    });
  }

  const modules: ParsedSpokenGuideModule[] = [];
  let diagnostic: ParsedDiagnosticManual | null = null;
  const loadedFiles: string[] = [];

  for (const filePath of files) {
    const fileName = filePath.split(/[/\\]/).pop() ?? filePath;
    if (fileName === "00-验收索引.md" || fileName.startsWith("0-验收")) {
      continue;
    }
    try {
      const content = await app.vault.adapter.read(filePath);
      if (
        /^00-.*诊断/.test(fileName) ||
        content.includes("20 次作答深度诊断与急救手册")
      ) {
        diagnostic = parseDiagnosticManual(content, fileName);
        loadedFiles.push(filePath);
      } else if (
        /^0[1-7]-详解-.*\.md$/.test(fileName) ||
        /^###\s+`?Q-\d{3}`?/m.test(content)
      ) {
        modules.push(parseSpokenGuideModule(content, fileName));
        loadedFiles.push(filePath);
      }
    } catch (err) {
      extraWarnings.push(
        `读取口语详答失败（${fileName}）：${(err as Error)?.message ?? String(err)}`
      );
    }
  }

  return mergeSpokenGuideBundle({
    modules,
    diagnostic,
    loadedFiles,
    extraWarnings
  });
}

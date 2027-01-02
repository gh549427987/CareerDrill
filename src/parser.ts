import type { DrillQuestion } from "./types";

function splitMarkdownRow(line: string): string[] {
  const trimmed = line.trim();
  if (!trimmed.startsWith("|") || !trimmed.endsWith("|")) {
    return [];
  }
  const inner = trimmed.slice(1, -1);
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

function parseWikiLink(raw: string): { target: string; note: string; heading: string } {
  const match = raw.match(/\[\[([^\]]+)\]\]/);
  if (!match) {
    return { target: raw.trim(), note: "", heading: "" };
  }
  const inside = match[1].replace(/\\\|/g, "|");
  const target = inside.split("|")[0].trim();
  const hashIdx = target.indexOf("#");
  if (hashIdx === -1) {
    return { target, note: target, heading: "" };
  }
  return {
    target,
    note: target.slice(0, hashIdx).trim(),
    heading: target.slice(hashIdx + 1).trim()
  };
}

export function formatSectionLabel(rawSection: string): string {
  const cleaned = String(rawSection ?? "")
    .replace(/^[一二三四五六七八九十]+[\s、.．]+/, "")
    .replace(/（`?Q-\d+`?[^）]*）/g, "")
    .replace(/\(`?Q-\d+`?[^)]*\)/g, "")
    .trim();
  if (!cleaned) return "综合";
  if (/测试基础与一面/.test(cleaned)) return "测试基础与快答";
  if (/经典现场测试用例设计/.test(cleaned)) return "现场用例设计";
  if (/测开工程化/.test(cleaned)) return "测开工程与压测";
  if (/Track\s*B/i.test(cleaned)) return "Track B · XR / Android / 硬件";
  if (/Track\s*D/i.test(cleaned)) return "Track D · AI 与 Agent 评测";
  if (/高压场景决策/.test(cleaned)) return "高压决策与协作";
  if (/外企高频|Behavioral/i.test(cleaned)) return "外企英文与行为面";
  return cleaned;
}

export function parseQuestionBank(markdown: string): DrillQuestion[] {
  const lines = markdown.split(/\r?\n/);
  const questions: DrillQuestion[] = [];
  let currentSection = "综合";

  for (const line of lines) {
    const sectionMatch = line.match(/^##\s+(.+)$/);
    if (sectionMatch) {
      // Strip trailing parenthetical ID range for cleaner tab/badge display
      currentSection = sectionMatch[1]
        .replace(/（`Q-\d+`[^）]*）/g, "")
        .replace(/\(`Q-\d+`[^)]*\)/g, "")
        .trim();
      continue;
    }

    if (!line.trim().startsWith("|")) {
      continue;
    }
    const cells = splitMarkdownRow(line);
    if (cells.length < 6) {
      continue;
    }
    const idMatch = cells[0].match(/`?(Q-\d{3})`?/);
    if (!idMatch) {
      continue;
    }
    const id = idMatch[1];
    const track = cells[1].replace(/`/g, "").trim();
    const level = cells[2].replace(/`/g, "").trim();
    const question = cells[3].trim();
    const anchor = cells[4].trim();
    const linkInfo = parseWikiLink(cells[5]);

    questions.push({
      id,
      section: currentSection,
      track,
      level,
      question,
      anchor,
      detailLink: linkInfo.target,
      detailNote: linkInfo.note,
      detailHeading: linkInfo.heading
    });
  }

  return questions;
}

import {
  insertL2PhraseNonDestructive,
  type L2PhraseInsertResult
} from "../englishL2Coach";
import type { DrillQuestion, SpokenGuideEntry } from "../types";

export interface NonSpoilerHint {
  hasDedicated: boolean;
  oneLiner: string;
  pitfallGuard: string;
  ammoHint: string;
  suggestedDuration: string;
  scaffold: string;
}

const DEFAULT_SCAFFOLD = "一句结论 → 一个真实项目动作 → 一个诚实边界";

function sanitizePlainText(input: string, maxLen = 220): string {
  return String(input ?? "")
    .replace(/\r\n/g, "\n")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, maxLen);
}

/**
 * Builds a strictly non-spoiler opening hint for AiCoachOrb.
 * NEVER exposes anchor, coreConclusion, ideal_answer_zh, or ideal_answer_en verbatim.
 */
export function buildNonSpoilerHint(
  guide: SpokenGuideEntry | null | undefined,
  question: DrillQuestion | null | undefined
): NonSpoilerHint {
  if (!guide) {
    return {
      hasDedicated: false,
      oneLiner: question?.track
        ? `暂无专属破题卡，围绕「${sanitizePlainText(question.track, 40)}」先搭三步骨架：${DEFAULT_SCAFFOLD}`
        : `暂无专属破题卡，建议先搭三步骨架：${DEFAULT_SCAFFOLD}`,
      pitfallGuard: "",
      ammoHint: "",
      suggestedDuration: "30–60s",
      scaffold: DEFAULT_SCAFFOLD
    };
  }

  const oneLiner = sanitizePlainText(guide.oneLiner, 180);
  const pitfallGuard = sanitizePlainText(guide.pitfallGuard, 180);
  const ammoHint = sanitizePlainText(guide.ammoHint, 140);
  const suggestedDuration = sanitizePlainText(guide.suggestedDuration, 32) || "30–60s";

  const hasDedicated = Boolean(oneLiner || pitfallGuard || ammoHint);

  return {
    hasDedicated,
    oneLiner:
      oneLiner ||
      `暂无专属口诀，建议先搭三步骨架：${DEFAULT_SCAFFOLD}`,
    pitfallGuard,
    ammoHint,
    suggestedDuration,
    scaffold: DEFAULT_SCAFFOLD
  };
}

/**
 * Non-destructive safe append of an L2 survival buffer phrase into the active draft.
 * Reuses Stage 3 deduplication & preserves existing Chinese/English text.
 */
export function appendL2PhraseSafe(
  currentDraft: string,
  phrase: string
): L2PhraseInsertResult {
  return insertL2PhraseNonDestructive(currentDraft, phrase);
}

/**
 * Builds a clean, copy-ready Markdown prompt so the candidate can paste any
 * interview question into an external AI for deep explanations and examples.
 */
export function buildAskAiPrompt(
  question: DrillQuestion | null | undefined,
  opts?: {
    draft?: string;
    guide?: SpokenGuideEntry | null;
    language?: "zh" | "en-l2";
  }
): string {
  if (!question) return "";
  const lines: string[] = [];
  const isEn = opts?.language === "en-l2";
  const draftText = String(opts?.draft ?? "").trim();

  if (isEn) {
    lines.push("你是一位外企资深面试教练，请帮我用 **L2 实用口语短句** 讲透并改写这道英文面试题：");
    lines.push("");
    lines.push(`- 题号：\`${question.id}\` | 赛道：${question.track} | 难度：${question.level}`);
    lines.push(`- 模块：${question.section}`);
    lines.push(`- 题干：${question.question}`);
    if (draftText) {
      lines.push(`- 我当前的回答/卡壳点：\n> ${draftText.replace(/\r?\n/g, "\n> ")}`);
    }
    lines.push("");
    lines.push("请输出：");
    lines.push("1. 一段 45–60 秒可直接开口背诵的短句版英文回答（每句 <= 18 词，避免生僻学术词）；");
    lines.push("2. 逐句中文意思 + 停顿重音提示；");
    lines.push("3. 2 个最容易被面试官追问的 follow-up 问题与一句话救命缓冲句。");
    return lines.join("\n");
  }

  lines.push("你是一位资深测试开发面试教练，请帮我彻底讲透下面这道面试题：");
  lines.push("");
  lines.push(`- 题号：\`${question.id}\` | 赛道：${question.track} | 难度：${question.level}`);
  lines.push(`- 所属模块：${question.section}`);
  lines.push(`- 题干：${question.question}`);
  if (draftText) {
    lines.push(`- 我目前的作答/疑惑点：\n> ${draftText.replace(/\r?\n/g, "\n> ")}`);
  }
  lines.push("");
  lines.push("请按以下结构回答（不要照抄教科书定义）：");
  lines.push("1. **通俗原理 + 真实工程例子**：用一个具体业务场景讲清楚它到底在解决什么问题；");
  lines.push("2. **易混概念对比表**：把面试官最爱追问的对比点拉成表格；");
  lines.push("3. **60 秒口述答案**：先给一句结论，再给 2–3 个实战抓手和 1 条边界取舍；");
  lines.push("4. **常见追问与防踩雷提醒**。");
  return lines.join("\n");
}

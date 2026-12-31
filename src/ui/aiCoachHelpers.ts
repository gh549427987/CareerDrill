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

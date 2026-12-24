import type { SessionSlot } from "./types";

export type MocItemKind = "question" | "composer" | "eval" | "history";

export interface MocItem {
  id: string;
  label: string;
  title: string;
  kind: MocItemKind;
}

/**
 * Build dynamic MOC anchors strictly scoped to the active question slot.
 * Each question in the session has completely independent eval rounds and history.
 */
export function buildQuestionMocItems(
  slot: SessionSlot | null,
  hasHistory: boolean
): MocItem[] {
  if (!slot) return [];

  const items: MocItem[] = [
    {
      id: "anchor-question",
      label: "题目",
      title: `定位到当前题目（${slot.question.id}）`,
      kind: "question"
    },
    {
      id: "anchor-composer",
      label: "作答",
      title: "定位到作答输入区",
      kind: "composer"
    }
  ];

  slot.evalRounds.forEach((round, idx) => {
    const isInitial = idx === 0;
    const label = isInitial ? "初评" : `追${idx}`;
    const score = round.evalResult?.score;
    const scoreText = typeof score === "number" ? `（${score}/10）` : "";
    items.push({
      id: `anchor-eval-${idx}`,
      label,
      title: isInitial
        ? `定位到初次AI评分${scoreText}`
        : `定位到第 ${idx} 轮追问评分${scoreText}`,
      kind: "eval"
    });
  });

  if (hasHistory) {
    items.push({
      id: "anchor-history",
      label: "历史",
      title: "定位并展开本题历史作答",
      kind: "history"
    });
  }

  return items;
}

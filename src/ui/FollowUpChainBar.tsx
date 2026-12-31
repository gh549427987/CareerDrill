import React from "react";
import {
  ArrowRight,
  CheckCircle2,
  Cpu,
  Flame,
  GitCompare,
  HeartHandshake,
  Loader2,
  RotateCcw
} from "lucide-react";
import {
  INTERVIEWER_PERSONA_LIST,
  MAX_ROUNDS_PER_SLOT,
  normalizePersona
} from "../engine";
import type { InterviewerPersona, SlotEvalRound } from "../types";
import { Badge, Button } from "./primitives";

const PERSONA_ICONS: Record<InterviewerPersona, React.ReactNode> = {
  "friendly-lead": <HeartHandshake size={13} />,
  "deep-architect": <Cpu size={13} />,
  "bar-raiser": <Flame size={13} />
};

const ROUND_LABELS = ["R1 主问", "R2 追问", "R3 收官"] as const;

export interface FollowUpChainBarProps {
  persona: InterviewerPersona;
  onSelectPersona: (persona: InterviewerPersona) => void;
  evalRounds: SlotEvalRound[];
  isPending?: boolean;
  maxRounds?: number;
}

export const FollowUpChainBar: React.FC<FollowUpChainBarProps> = ({
  persona,
  onSelectPersona,
  evalRounds,
  isPending = false,
  maxRounds = MAX_ROUNDS_PER_SLOT
}) => {
  const safePersona = normalizePersona(persona);
  const completedCount = evalRounds.length;
  const activeDisplayRound = Math.min(
    maxRounds,
    Math.max(1, isPending ? completedCount + 1 : Math.max(1, completedCount))
  );

  return (
    <div className="cd-followup-chain-bar" data-testid="followup-chain-bar">
      <div className="cd-row-between cd-wrap cd-gap-sm">
        {/* 3 Interviewer Persona Selector Pills (ZERO naked <select>) */}
        <div
          className="cd-persona-group"
          role="group"
          aria-label="面试官人格切换"
        >
          <span className="cd-scaffold-label">面试官</span>
          {INTERVIEWER_PERSONA_LIST.map((meta) => {
            const active = safePersona === meta.id;
            return (
              <button
                key={meta.id}
                type="button"
                data-persona={meta.id}
                className={`cd-persona-pill is-${meta.id} ${
                  active ? "is-active" : ""
                }`}
                aria-pressed={active}
                title={meta.description}
                onClick={() => onSelectPersona(meta.id)}
              >
                {PERSONA_ICONS[meta.id]}
                <span>{meta.label}</span>
              </button>
            );
          })}
        </div>

        {/* Visual Round Stepper (Round 1 / 3 -> Round 3 / 3) */}
        <div
          className="cd-round-stepper"
          role="list"
          aria-label="追问轮次进度"
        >
          <span className="cd-round-counter cd-mono cd-tabular">
            Round {activeDisplayRound} / {maxRounds}
          </span>
          {Array.from({ length: maxRounds }, (_, idx) => {
            const roundNum = idx + 1;
            const doneRound = evalRounds[idx];
            const isInFlight = isPending && roundNum === completedCount + 1;
            const isCurrent =
              !doneRound && !isInFlight && roundNum === completedCount + 1;
            const verdictCls = doneRound
              ? `is-${doneRound.evalResult.verdict}`
              : isInFlight
              ? "is-pending"
              : isCurrent
              ? "is-current"
              : "is-future";

            return (
              <React.Fragment key={roundNum}>
                <div
                  role="listitem"
                  className={`cd-round-node ${verdictCls}`}
                >
                  {doneRound ? (
                    <CheckCircle2 size={11} />
                  ) : isInFlight ? (
                    <Loader2 size={11} className="cd-spin" />
                  ) : null}
                  <span>{ROUND_LABELS[idx] ?? `R${roundNum}`}</span>
                  {doneRound && (
                    <span className="cd-mono cd-tabular cd-round-score">
                      {doneRound.evalResult.score}
                    </span>
                  )}
                </div>
                {roundNum < maxRounds && (
                  <span className="cd-round-arrow" aria-hidden="true">
                    →
                  </span>
                )}
              </React.Fragment>
            );
          })}
        </div>
      </div>
    </div>
  );
};

export interface FollowUpCompleteCardProps {
  maxRounds?: number;
  canCompareDiff: boolean;
  onOpenDiff: () => void;
  onNextQuestion: () => void;
  onRetryQuestion?: () => void;
}

export const FollowUpCompleteCard: React.FC<FollowUpCompleteCardProps> = ({
  maxRounds = MAX_ROUNDS_PER_SLOT,
  canCompareDiff,
  onOpenDiff,
  onNextQuestion,
  onRetryQuestion
}) => (
  <div
    className="cd-chain-complete-card"
    role="status"
    data-testid="followup-complete-card"
  >
    <div className="cd-row-between cd-wrap cd-gap-sm">
      <div className="cd-row-gap-xs cd-wrap">
        <CheckCircle2 size={16} className="cd-color-green cd-shrink-0" />
        <strong className="cd-chain-complete-title">
          已完成本轮 <span className="cd-mono cd-tabular">{maxRounds}/{maxRounds}</span> 追问链
        </strong>
        <Badge variant="green">收官完成</Badge>
      </div>
      <div className="cd-row-gap-xs cd-wrap">
        {canCompareDiff && (
          <Button size="sm" onClick={onOpenDiff}>
            <GitCompare size={13} /> 查看红转绿对比
          </Button>
        )}
        <Button variant="outline" size="sm" onClick={onNextQuestion}>
          切换下一题 <ArrowRight size={13} />
        </Button>
        {onRetryQuestion && (
          <Button variant="ghost" size="sm" onClick={onRetryQuestion}>
            <RotateCcw size={13} /> 重新练本题
          </Button>
        )}
      </div>
    </div>
    <div className="cd-muted-xs">
      已达单题追问上限（{maxRounds} 轮），建议立即复盘前后表达差异或切换下一题保持手感。
    </div>
  </div>
);

import React from "react";
import { ArrowDown, ArrowUp, Loader2 } from "lucide-react";
import type { MocItem } from "../moc";
import type { DrillController } from "../state";
import type { SessionSlot } from "../types";

export interface StudioFloatingControlsProps {
  ctrl: DrillController;
  showFloatingSwitcher: boolean;
  mocItems: MocItem[];
  activeMocId: string;
  slot: SessionSlot | null;
  onScrollToTop: () => void;
  onScrollToBottom: () => void;
  onScrollToAnchor: (id: string) => void;
}

export const StudioFloatingControls: React.FC<StudioFloatingControlsProps> = ({
  ctrl,
  showFloatingSwitcher,
  mocItems,
  activeMocId,
  slot,
  onScrollToTop,
  onScrollToBottom,
  onScrollToAnchor
}) => {
  return (
    <>
      {/* Floating Top Question Switcher (appears when "面试题进度" scrolls out of view) */}
      {showFloatingSwitcher && ctrl.sessionSlots.length > 0 && (
        <nav className="cd-float-switcher" aria-label="悬浮切换面试题">
          {ctrl.sessionSlots.map((s, idx) => {
            const isActive = idx === ctrl.activeSlotIndex;
            const lastR = s.evalRounds[s.evalRounds.length - 1];
            const statusCls =
              s.status === "grading"
                ? "is-grading"
                : s.status === "queued"
                ? "is-queued"
                : s.status === "error"
                ? "is-error"
                : lastR
                ? `is-done-${lastR.evalResult.verdict}`
                : "is-idle";

            const statusText =
              s.status === "grading"
                ? "批改中"
                : s.status === "queued"
                ? "排队"
                : s.status === "error"
                ? "失败"
                : lastR
                ? `${lastR.evalResult.score}分`
                : "待答";

            return (
              <button
                key={s.question.id}
                type="button"
                className={`cd-float-q ${statusCls} ${
                  isActive ? "is-active" : ""
                }`}
                title={`第 ${idx + 1} 题 · ${s.question.id}（${statusText}）\n${s.question.question}`}
                onClick={() => {
                  if (idx === ctrl.activeSlotIndex) {
                    onScrollToTop();
                  } else {
                    ctrl.selectSlot(idx);
                  }
                }}
              >
                <span className={`cd-float-dot ${statusCls}`} />
                <span className="cd-float-idx">{idx + 1}</span>
                <span className="cd-mono cd-float-qid">{s.question.id}</span>
                <span className="cd-float-meta">
                  {s.status === "grading" ? (
                    <Loader2 size={10} className="cd-spin" />
                  ) : (
                    statusText
                  )}
                </span>
              </button>
            );
          })}
        </nav>
      )}

      {/* Left-Side Vertical Current-Question MOC Floating Capsule */}
      {mocItems.length > 0 && (
        <nav className="cd-moc-dock" aria-label="当前题目目录导航">
          <button
            type="button"
            className="cd-moc-btn cd-moc-edge"
            aria-label="回到顶部"
            title="回到顶部"
            onClick={onScrollToTop}
          >
            <ArrowUp size={13} />
          </button>
          <div className="cd-moc-divider" />
          <div className="cd-moc-items">
            {mocItems.map((item) => {
              const isActive = activeMocId === item.id;
              let verdictCls = "";
              if (item.kind === "eval" && slot) {
                const idx = Number(item.id.replace("anchor-eval-", ""));
                const round = slot.evalRounds[idx];
                if (round?.evalResult?.verdict) {
                  verdictCls = `is-verdict-${round.evalResult.verdict}`;
                }
              }
              return (
                <button
                  key={item.id}
                  type="button"
                  className={`cd-moc-btn cd-moc-item ${verdictCls} ${
                    isActive ? "is-active" : ""
                  }`}
                  title={item.title}
                  onClick={() => onScrollToAnchor(item.id)}
                >
                  {verdictCls && (
                    <span className={`cd-moc-dot ${verdictCls}`} />
                  )}
                  <span>{item.label}</span>
                </button>
              );
            })}
          </div>
          <div className="cd-moc-divider" />
          <button
            type="button"
            className="cd-moc-btn cd-moc-edge"
            aria-label="直达底部"
            title="直达底部"
            onClick={onScrollToBottom}
          >
            <ArrowDown size={13} />
          </button>
        </nav>
      )}
    </>
  );
};

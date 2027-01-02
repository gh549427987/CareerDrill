import React, { useMemo, useState } from "react";
import {
  ChevronDown,
  Clock,
  FileText,
  GitCompare,
  RefreshCw,
  Search
} from "lucide-react";
import {
  extractHistoryDates,
  filterHistoryRecords,
  flattenDrillHistory
} from "../history";
import { formatLocalDate } from "../sm2";
import type { DrillController } from "../state";
import type { DrillAttempt } from "../types";
import { AttemptDetailView } from "./AttemptDetailView";
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  CustomSelect
} from "./primitives";
import { SmoothCollapse } from "./SmoothCollapse";
import { MasteryBadge } from "./shared";

export interface HistoryReviewTabProps {
  ctrl: DrillController;
  doneCount: number;
  onJumpToStudio: () => void;
  onOpenDiff: (
    questionId: string,
    questionText: string,
    attempts: DrillAttempt[]
  ) => void;
}

export const HistoryReviewTab: React.FC<HistoryReviewTabProps> = ({
  ctrl,
  doneCount,
  onJumpToStudio,
  onOpenDiff
}) => {
  const [historySearch, setHistorySearch] = useState("");
  const [historyVerdict, setHistoryVerdict] = useState<
    "ALL" | "green" | "yellow" | "red"
  >("ALL");
  const [historyDate, setHistoryDate] = useState<string>("ALL");
  const [historyOnlyFollowUp, setHistoryOnlyFollowUp] = useState(false);
  const [expandedHistoryIds, setExpandedHistoryIds] = useState<
    Record<string, boolean>
  >({});

  const questions = ctrl.plugin.questions;
  const items = ctrl.plugin.progressStore.items;

  const allHistory = useMemo(
    () => flattenDrillHistory(ctrl.plugin.progressStore, questions),
    [ctrl.plugin.progressStore, questions, ctrl.version]
  );

  const attemptCountsByQ = useMemo(() => {
    const map: Record<string, number> = {};
    for (const rec of allHistory) {
      map[rec.questionId] = (map[rec.questionId] ?? 0) + 1;
    }
    return map;
  }, [allHistory]);

  const historyDates = useMemo(
    () => extractHistoryDates(allHistory),
    [allHistory]
  );

  const filteredHistory = useMemo(
    () =>
      filterHistoryRecords(allHistory, {
        search: historySearch,
        verdict: historyVerdict,
        date: historyDate,
        onlyFollowUp: historyOnlyFollowUp
      }),
    [
      allHistory,
      historySearch,
      historyVerdict,
      historyDate,
      historyOnlyFollowUp
    ]
  );

  return (
    <div className="cd-stack-md">
      <Card>
        <CardHeader className="cd-stack-md">
          <div className="cd-row-between cd-wrap">
            <div className="cd-row-gap-xs cd-wrap">
              <CardTitle>作答记录与复盘回看</CardTitle>
              <Badge variant="outline" className="cd-mono cd-tabular">
                {allHistory.length} 次 · {doneCount} 题
              </Badge>
            </div>
            <div className="cd-row-gap-sm cd-wrap">
              <Button
                variant="outline"
                size="sm"
                onClick={() => ctrl.reloadData()}
              >
                <RefreshCw size={14} /> 刷新同步数据
              </Button>
              <Button
                size="sm"
                onClick={() =>
                  ctrl.openLogByDate(
                    historyDate === "ALL"
                      ? formatLocalDate(new Date())
                      : historyDate
                  )
                }
              >
                <FileText size={14} /> 打开当日日志
              </Button>
            </div>
          </div>

          <div className="cd-toolbar-row cd-wrap" style={{ padding: 0 }}>
            <div className="cd-search-box cd-flex-1">
              <Search size={14} className="cd-search-icon" />
              <input
                className="cd-search-input"
                placeholder="搜索题号 / 题目 / 我的原话 / AI 总评 / 遗漏点…"
                value={historySearch}
                onChange={(e) => setHistorySearch(e.target.value)}
              />
            </div>
            <CustomSelect
              className="cd-w-44"
              value={historyDate}
              options={[
                { value: "ALL", label: `全部日期（${allHistory.length}）` },
                ...historyDates.map((d) => ({
                  value: d.date,
                  label: `${d.date}（${d.count}）`
                }))
              ]}
              onChange={setHistoryDate}
            />
          </div>

          <div className="cd-row-gap-xs cd-wrap">
            {(
              [
                { id: "ALL", label: `全部 (${allHistory.length})`, dot: null },
                { id: "red", label: "错题 (0-5)", dot: "is-red" },
                { id: "yellow", label: "卡壳 (6-7)", dot: "is-yellow" },
                { id: "green", label: "掌握 (8-10)", dot: "is-green" }
              ] as Array<{
                id: "ALL" | "green" | "yellow" | "red";
                label: string;
                dot: string | null;
              }>
            ).map((item) => (
              <button
                key={item.id}
                type="button"
                className={`cd-filter-pill ${
                  historyVerdict === item.id ? "is-active" : ""
                }`}
                onClick={() => setHistoryVerdict(item.id)}
              >
                {item.dot && (
                  <span
                    aria-hidden="true"
                    className={`cd-status-dot ${item.dot}`}
                  />
                )}
                <span>{item.label}</span>
              </button>
            ))}
            <button
              type="button"
              className={`cd-filter-pill ${
                historyOnlyFollowUp ? "is-active" : ""
              }`}
              onClick={() => setHistoryOnlyFollowUp((v) => !v)}
            >
              仅看追问
            </button>
          </div>
        </CardHeader>
      </Card>

      {filteredHistory.length === 0 ? (
        <Card>
          <CardContent className="cd-empty-state">
            没有匹配的作答记录。
          </CardContent>
        </Card>
      ) : (
        <div className="cd-stack-sm">
          {filteredHistory.map((rec, idx) => {
            const hasManualToggle = Object.keys(expandedHistoryIds).length > 0;
            const isExpanded = hasManualToggle
              ? Boolean(expandedHistoryIds[rec.uid])
              : idx === 0;
            const toggle = () =>
              setExpandedHistoryIds((prev) => {
                const base =
                  Object.keys(prev).length === 0
                    ? { [filteredHistory[0].uid]: true }
                    : prev;
                return { ...base, [rec.uid]: !isExpanded };
              });

            return (
              <Card key={rec.uid} className="cd-history-card">
                <div className="cd-history-head-btn">
                  <button
                    type="button"
                    className="cd-history-head-main cd-history-toggle-main"
                    aria-expanded={isExpanded}
                    onClick={toggle}
                  >
                    <div className="cd-row-gap-xs cd-wrap">
                      <MasteryBadge
                        mastery={rec.attempt.verdict}
                        label={`${rec.attempt.score}/10`}
                      />
                      <Badge variant="default" className="cd-mono cd-tabular">
                        {rec.questionId}
                      </Badge>
                      <Badge variant="outline" className="cd-mono cd-tabular">
                        第 {rec.attemptIndex} 次
                      </Badge>
                      {rec.attempt.nonBlind && (
                        <Badge variant="amber">非盲答</Badge>
                      )}
                      {rec.attempt.isFollowUp && (
                        <Badge variant="secondary">追问</Badge>
                      )}
                      {typeof rec.attempt.calibratedScore === "number" && (
                        <Badge variant="green" className="cd-mono cd-tabular">
                          已校准 {rec.attempt.calibratedScore}分
                        </Badge>
                      )}
                      <span className="cd-muted-xs cd-mono cd-tabular">
                        <Clock size={11} /> {rec.date} {rec.timeLabel}
                      </span>
                    </div>
                    <div className="cd-history-qtitle">{rec.questionText}</div>
                    {!isExpanded && (
                      <div className="cd-history-preview">
                        {rec.attempt.userAnswer || "（空作答）"}
                      </div>
                    )}
                  </button>

                  <div className="cd-history-head-actions">
                    {(attemptCountsByQ[rec.questionId] ?? 0) >= 2 && (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() =>
                          onOpenDiff(
                            rec.questionId,
                            rec.questionText,
                            items[rec.questionId]?.history ?? []
                          )
                        }
                      >
                        <GitCompare size={13} /> 对比演进
                      </Button>
                    )}
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        ctrl.jumpToQuestionId(rec.questionId);
                        onJumpToStudio();
                      }}
                    >
                      重练此题
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => ctrl.openLogByDate(rec.date)}
                    >
                      <FileText size={13} /> 日志
                    </Button>
                    <button
                      type="button"
                      className="cd-history-chevron"
                      aria-label={isExpanded ? "收起详情" : "展开详情"}
                      aria-expanded={isExpanded}
                      onClick={toggle}
                      title={isExpanded ? "收起详情" : "展开详情"}
                    >
                      <span
                        className="cd-collapse-chevron--down"
                        data-open={isExpanded ? "true" : "false"}
                      >
                        <ChevronDown size={15} />
                      </span>
                    </button>
                  </div>
                </div>

                <SmoothCollapse id={`cd-hist-body-${rec.uid}`} open={isExpanded}>
                  <div className="cd-history-body">
                    <AttemptDetailView
                      ctrl={ctrl}
                      questionId={rec.questionId}
                      questionText={rec.questionText}
                      attempt={rec.attempt}
                      showManualFactButton
                    />
                  </div>
                </SmoothCollapse>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
};

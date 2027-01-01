import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Clock,
  Copy,
  Eye,
  EyeOff,
  FileText,
  Flag,
  Flame,
  Loader2,
  Pause,
  Play,
  RotateCcw,
  Send,
  Timer,
  Trash2,
  X
} from "lucide-react";
import { copyTextSafely } from "../dailySprint";
import {
  formatDurationMmSs,
  formatMockReportMarkdown,
  getMockTemplatePoolSummary,
  MOCK_TEMPLATES
} from "../mockInterview";
import { isCtrlOrMetaEnter } from "../shortcuts";
import { getMastery } from "../sm2";
import type { DrillController } from "../state";
import type { Mastery, MockInterviewReport } from "../types";
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle
} from "./primitives";
import { EvalFeedbackCard, MasteryBadge, useController } from "./shared";

const MockVerdictBadge: React.FC<{
  verdict: MockInterviewReport["verdict"];
  label: string;
}> = ({ verdict, label }) => {
  const variant =
    verdict === "pass" ? "green" : verdict === "borderline" ? "amber" : "red";
  return <Badge variant={variant}>{label}</Badge>;
};

const MockReportDetailPanel: React.FC<{
  report: MockInterviewReport;
  ctrl: DrillController;
  onRetry?: () => void;
  onBack?: () => void;
  onJumpToStudio?: () => void;
  highlighted?: boolean;
}> = ({
  report,
  ctrl,
  onRetry,
  onBack,
  onJumpToStudio,
  highlighted = false
}) => {
  const [copyState, setCopyState] = useState<"idle" | "copied" | "error">(
    "idle"
  );
  const [copyErrorMsg, setCopyErrorMsg] = useState("");
  const [remediationError, setRemediationError] = useState<string | null>(null);
  const copyTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
        copyTimerRef.current = null;
      }
    };
  }, []);

  const sortedWeaknesses = useMemo(
    () =>
      [...report.weaknesses].sort(
        (a, b) => a.score - b.score || a.questionId.localeCompare(b.questionId)
      ),
    [report.weaknesses]
  );

  const handleCopyMarkdown = async () => {
    if (copyTimerRef.current !== null) {
      window.clearTimeout(copyTimerRef.current);
      copyTimerRef.current = null;
    }
    const md = formatMockReportMarkdown(report);
    const res = await copyTextSafely(md);
    if (res.ok) {
      setCopyState("copied");
      setCopyErrorMsg("");
      copyTimerRef.current = window.setTimeout(() => {
        setCopyState("idle");
        copyTimerRef.current = null;
      }, 2500);
    } else {
      setCopyState("error");
      setCopyErrorMsg(
        "复制失败，请点击「打开 Markdown 报告」手动复制"
      );
    }
  };

  const handleRemediateSingle = (questionId: string) => {
    const ok = ctrl.jumpToQuestionId(questionId);
    if (!ok) {
      setRemediationError(
        `当前题库中未找到 ${questionId}，无法带入精练台定向复刷`
      );
      return;
    }
    setRemediationError(null);
    onJumpToStudio?.();
  };

  const handleRemediateBatch = () => {
    if (sortedWeaknesses.length === 0) return;
    const loaded = ctrl.loadQuestionsForRemediation(
      sortedWeaknesses.map((w) => w.questionId),
      "模考短板复刷"
    );
    if (loaded === 0) {
      setRemediationError("当前题库中未找到对应短板题目，无法带入精练台");
      return;
    }
    setRemediationError(null);
    onJumpToStudio?.();
  };

  const finishTime = report.finishedAt.slice(0, 16).replace("T", " ");
  return (
    <Card
      className={`cd-mock-report-detail ${
        highlighted ? `cd-mock-report--${report.verdict}` : ""
      }`}
    >
      <CardHeader className="cd-stack-sm">
        <div className="cd-row-between cd-wrap">
          <div className="cd-row-gap-xs cd-wrap">
            <MockVerdictBadge
              verdict={report.verdict}
              label={report.verdictLabel}
            />
            <Badge variant="default" className="cd-mono cd-tabular">
              {report.gradedCount > 0 ? `均分 ${report.avgScore}/10` : "暂无评分"}
            </Badge>
            <Badge variant="outline" className="cd-mono cd-tabular">
              用时 {formatDurationMmSs(report.durationUsedSec)} /{" "}
              {formatDurationMmSs(report.durationPlannedSec)}
            </Badge>
            {report.earlySubmit && <Badge variant="secondary">提前交卷</Badge>}
            {sortedWeaknesses.length === 0 && (
              <Badge variant="green" data-testid="mock-no-weakness-badge">
                无高危短板
              </Badge>
            )}
          </div>
          <div className="cd-row-gap-xs cd-wrap">
            {onBack && (
              <Button variant="ghost" size="sm" onClick={onBack}>
                <ArrowLeft size={13} /> 返回列表
              </Button>
            )}
            {onRetry && (
              <Button variant="outline" size="sm" onClick={onRetry}>
                <RotateCcw size={13} /> 再考一场
              </Button>
            )}
            {sortedWeaknesses.length > 0 && (
              <Button
                type="button"
                variant="destructive"
                size="sm"
                aria-label={`复刷全部 ${sortedWeaknesses.length} 道高危短板题`}
                onClick={handleRemediateBatch}
              >
                <Flame size={13} />
                复刷全部短板 ({sortedWeaknesses.length})
              </Button>
            )}
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => void handleCopyMarkdown()}
            >
              {copyState === "copied" ? (
                <Check size={13} />
              ) : (
                <Copy size={13} />
              )}
              {copyState === "copied" ? "已复制 Markdown" : "复制复盘 Markdown"}
            </Button>
            <Button
              size="sm"
              onClick={() => ctrl.openMockReportMarkdown(report)}
            >
              <FileText size={13} /> 打开 Markdown 报告
            </Button>
          </div>
        </div>
        {copyState === "copied" && (
          <div
            className="cd-copy-feedback is-ok"
            role="status"
            aria-live="polite"
          >
            <CheckCircle2 size={13} /> 已复制 Markdown 到剪贴板，可直接粘贴到复盘笔记
          </div>
        )}
        {copyState === "error" && (
          <div className="cd-copy-feedback is-error" role="alert">
            <AlertCircle size={13} /> {copyErrorMsg}
          </div>
        )}
        {remediationError && (
          <div className="cd-copy-feedback is-error" role="alert">
            <AlertCircle size={13} /> {remediationError}
          </div>
        )}
        <div>
          <CardTitle>{report.templateName}</CardTitle>
          <CardDescription>
            {finishTime} · {report.selectionNote} · 已出分 {report.gradedCount}/
            {report.totalQuestions} 题
          </CardDescription>
        </div>
      </CardHeader>

      <CardContent className="cd-stack-md">
        <div className="cd-mock-report-kpis">
          <div className="cd-mock-kpi">
            <span className="cd-muted-xs">总均分</span>
            <strong className="cd-mock-kpi-val cd-tabular">
              {report.gradedCount > 0 ? report.avgScore : "—"}
              <small>/10</small>
            </strong>
          </div>
          <div className="cd-mock-kpi">
            <span className="cd-muted-xs">过关判定</span>
            <strong className="cd-mock-kpi-val cd-tabular">{report.verdictLabel}</strong>
          </div>
          <div className="cd-mock-kpi">
            <span className="cd-muted-xs">出分 / 总题</span>
            <strong className="cd-mock-kpi-val cd-tabular">
              {report.gradedCount}/{report.totalQuestions}
            </strong>
          </div>
          <div className="cd-mock-kpi">
            <span className="cd-muted-xs">高危短板（≤5）</span>
            <strong
              className={`cd-mock-kpi-val cd-tabular ${
                report.weaknesses.length > 0 ? "cd-color-red" : "cd-color-green"
              }`}
            >
              {report.weaknesses.length}
            </strong>
          </div>
        </div>

        {/* Per-question Breakdown */}
        <div className="cd-stack-xs">
          <div className="cd-section-label">各题得分明细</div>
          <div className="cd-table-wrap">
            <table className="cd-table">
              <thead>
                <tr>
                  <th>#</th>
                  <th>题号</th>
                  <th>赛道</th>
                  <th>得分</th>
                  <th>题目与简评</th>
                </tr>
              </thead>
              <tbody>
                {report.items.map((it, idx) => (
                  <tr key={`${report.id}-${it.questionId}-${idx}`}>
                    <td className="cd-mono">{idx + 1}</td>
                    <td className="cd-mono cd-bold">{it.questionId}</td>
                    <td>
                      <Badge variant="outline">{it.track}</Badge>
                    </td>
                    <td>
                      {it.score !== null ? (
                        <MasteryBadge
                          mastery={
                            it.verdict === "green" ||
                            it.verdict === "yellow" ||
                            it.verdict === "red"
                              ? it.verdict
                              : "unseen"
                          }
                          label={`${it.score}/10`}
                        />
                      ) : (
                        <Badge variant="outline">
                          {it.verdict === "ungraded" ? "未出分" : "未作答"}
                        </Badge>
                      )}
                    </td>
                    <td className="cd-mock-detail-cell">
                      <div className="cd-mock-detail-q">{it.question}</div>
                      {it.summary && (
                        <div className="cd-muted-xs">{it.summary}</div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="cd-two-col">
          <div className="cd-callout cd-callout--green">
            <div className="cd-callout-title">
              <CheckCircle2 size={14} /> 优势亮点
            </div>
            {report.strengths.length === 0 ? (
              <div className="cd-muted-xs">暂无 ≥6 分亮点，补齐短板即可快速提分。</div>
            ) : (
              <ul className="cd-bullet-list">
                {report.strengths.map((s, i) => (
                  <li key={i}>{s}</li>
                ))}
              </ul>
            )}
          </div>

          <div className="cd-callout cd-callout--red">
            <div className="cd-callout-title">
              <AlertTriangle size={14} /> 高危短板（≤5 分）
            </div>
            {sortedWeaknesses.length === 0 ? (
              <div className="cd-muted-xs">本场无 ≤5 分高危短板！</div>
            ) : (
              <div className="cd-stack-xs">
                {sortedWeaknesses.map((w) => (
                  <div key={w.questionId} className="cd-mock-weak-item">
                    <div className="cd-row-between cd-wrap cd-gap-xs">
                      <div className="cd-row-gap-xs cd-wrap">
                        <Badge variant="red" className="cd-mono cd-tabular">
                          {w.score}/10
                        </Badge>
                        <span className="cd-mono cd-tabular cd-bold">
                          {w.questionId}
                        </span>
                      </div>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        aria-label={`将 ${w.questionId} 带入精练台定向复刷`}
                        onClick={() => handleRemediateSingle(w.questionId)}
                      >
                        <Flame size={12} /> 带入精练台定向复刷
                      </Button>
                    </div>
                    <div className="cd-mock-detail-q">{w.question}</div>
                    {w.missingPoints.length > 0 && (
                      <div className="cd-muted-xs">
                        遗漏：{w.missingPoints.join("；")}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        <div className="cd-callout cd-callout--bonus">
          <div className="cd-callout-title">
            <Flag size={14} /> 下一步攻坚建议
          </div>
          <ul className="cd-bullet-list">
            {report.nextActions.map((a, i) => (
              <li key={i}>{a}</li>
            ))}
          </ul>
          <div className="cd-muted-xs cd-mt-xs">
            Syncthing 同步路径：<code className="cd-ideal-code">{report.markdownPath}</code>
          </div>
        </div>
      </CardContent>
    </Card>
  );
};

export const MockInterviewTab: React.FC<{
  ctrl: DrillController;
  onJumpToStudio?: () => void;
}> = ({ ctrl, onJumpToStudio }) => {
  useController(ctrl);
  const [expandedReportIds, setExpandedReportIds] = useState<
    Record<string, boolean>
  >({});
  const [confirmAbandon, setConfirmAbandon] = useState(false);

  const questions = ctrl.plugin.questions;
  const items = ctrl.plugin.progressStore.items;
  const reports = ctrl.plugin.mockReportStore.reports;
  const session = ctrl.mockSession;
  const activeReport = ctrl.activeMockReport;

  const summaries = useMemo(
    () =>
      MOCK_TEMPLATES.map((tpl) => ({
        tpl,
        pool: getMockTemplatePoolSummary(tpl, questions, items)
      })),
    [questions, items, ctrl.version]
  );

  // Active Mock Session View
  if (session) {
    const slot = session.slots[session.activeSlotIndex] ?? session.slots[0];
    const q = slot?.question ?? null;
    const qProg = q ? items[q.id] : undefined;
    const qMastery: Mastery = q ? getMastery(items, q.id) : "unseen";
    const pendingMockTasks = ctrl.getMockPendingTaskCount(session.id);
    const answeredCount = session.slots.filter(
      (s) => s.status !== "idle" || s.evalRounds.length > 0
    ).length;
    const gradedCount = session.slots.filter(
      (s) => s.evalRounds.length > 0
    ).length;
    const nextIdleIdx = ctrl.getNextIdleMockSlotIndex(session.activeSlotIndex);
    const timerWarn = session.remainingSec <= 300 && session.remainingSec > 60;
    const timerUrgent = session.remainingSec <= 60;
    const isAwaiting = session.status === "awaiting-grades";
    const isPaused = session.status === "paused";
    const isSlotPending =
      slot !== undefined &&
      slot.evalRounds.length === 0 &&
      (slot.status === "queued" || slot.status === "grading");
    const isFollowUpPending =
      slot !== undefined &&
      slot.evalRounds.length > 0 &&
      (slot.status === "queued" || slot.status === "grading");

    return (
      <div className="cd-studio-stack">
        {/* Top Mock Session Control Bar */}
        <Card className="cd-mock-control-card">
          <CardContent className="cd-stack-sm">
            <div className="cd-row-between cd-wrap">
              <div className="cd-stack-xs">
                <div className="cd-row-gap-xs cd-wrap">
                  <Badge variant="default">模拟面试中</Badge>
                  <span className="cd-mock-session-name">
                    {session.template.name}
                  </span>
                </div>
                <span className="cd-muted-xs">
                  {session.selectionNote} · 已提交 {answeredCount}/
                  {session.slots.length} · 已出分 {gradedCount}/
                  {session.slots.length}
                </span>
              </div>

              <div className="cd-row-gap-sm cd-wrap">
                <div
                  className={`cd-timer-pill ${timerWarn ? "is-warn" : ""} ${
                    timerUrgent ? "is-urgent" : ""
                  } ${isPaused ? "is-paused" : ""}`}
                >
                  <Timer size={15} />
                  <span className="cd-mono cd-timer-text">
                    {formatDurationMmSs(session.remainingSec)}
                  </span>
                  {isPaused && <Badge variant="amber">已暂停</Badge>}
                </div>

                {!isAwaiting && (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => ctrl.toggleMockTimer()}
                  >
                    {isPaused ? (
                      <>
                        <Play size={13} /> 继续
                      </>
                    ) : (
                      <>
                        <Pause size={13} /> 暂停
                      </>
                    )}
                  </Button>
                )}

                <Button
                  size="sm"
                  disabled={ctrl.mockFinalizing}
                  onClick={() => ctrl.finishMockSession(true, isAwaiting)}
                >
                  <Flag size={13} />
                  {isAwaiting ? "立即快照生成报告" : "提前交卷"}
                </Button>

                {!confirmAbandon ? (
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => setConfirmAbandon(true)}
                  >
                    <X size={13} /> 放弃
                  </Button>
                ) : (
                  <div className="cd-row-gap-xs">
                    <Button
                      variant="destructive"
                      size="sm"
                      onClick={() => {
                        setConfirmAbandon(false);
                        ctrl.abandonMockSession();
                      }}
                    >
                      确认放弃
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => setConfirmAbandon(false)}
                    >
                      取消
                    </Button>
                  </div>
                )}
              </div>
            </div>

            {isAwaiting && (
              <div className="cd-queue-banner">
                <Loader2 size={14} className="cd-spin cd-color-accent" />
                <span>
                  已交卷，正在等待后台 <strong>{pendingMockTasks}</strong>{" "}
                  道题批改完成，全部出分后自动汇总评估报告并同步到 OB 库……
                </span>
              </div>
            )}

            {/* 5-Question Stepper */}
            <div className="cd-row-between cd-wrap">
              <span className="cd-section-label">
                本场进度：第 {session.activeSlotIndex + 1} /{" "}
                {session.slots.length} 题
              </span>
              <div className="cd-row-gap-xs">
                <Button
                  variant="outline"
                  size="sm"
                  disabled={session.activeSlotIndex <= 0}
                  onClick={() =>
                    ctrl.selectMockSlot(session.activeSlotIndex - 1)
                  }
                >
                  <ChevronLeft size={14} /> 上一题
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={
                    session.activeSlotIndex >= session.slots.length - 1
                  }
                  onClick={() =>
                    ctrl.selectMockSlot(session.activeSlotIndex + 1)
                  }
                >
                  下一题 <ChevronRight size={14} />
                </Button>
              </div>
            </div>

            <div className="cd-stepper-grid">
              {session.slots.map((s, idx) => {
                const isActive = idx === session.activeSlotIndex;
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

                return (
                  <button
                    key={s.question.id}
                    type="button"
                    className={`cd-step-pill ${statusCls} ${
                      isActive ? "is-active" : ""
                    }`}
                    onClick={() => ctrl.selectMockSlot(idx)}
                  >
                    <div className="cd-step-top">
                      <span className="cd-step-index">{idx + 1}</span>
                      <span className="cd-mono cd-step-id">
                        {s.question.id}
                      </span>
                    </div>
                    <div className="cd-step-bottom">
                      <span className={`cd-step-status-pill ${statusCls}`}>
                        {s.status === "grading" && (
                          <>
                            <Loader2 size={11} className="cd-spin" /> 批改中
                          </>
                        )}
                        {s.status === "queued" && (
                          <>
                            <Clock size={11} /> 排队中
                          </>
                        )}
                        {s.status === "error" && (
                          <>
                            <AlertCircle size={11} /> 失败
                          </>
                        )}
                        {s.status !== "grading" &&
                          s.status !== "queued" &&
                          s.status !== "error" &&
                          lastR && <span>{lastR.evalResult.score} / 10</span>}
                        {s.status === "idle" && !lastR && <span>待作答</span>}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          </CardContent>
        </Card>

        {/* Active Mock Question */}
        {slot && q && (
          <Card className={`cd-question-card cd-question-card--${qMastery}`}>
            <CardHeader>
              <div className="cd-row-between cd-wrap">
                <div className="cd-row-gap-xs cd-wrap">
                  <Badge variant="default">
                    第 {session.activeSlotIndex + 1} 题 · {q.id}
                  </Badge>
                  <Badge variant="secondary">{q.track}</Badge>
                  <Badge variant="outline">{q.level}</Badge>
                  <MasteryBadge
                    mastery={qMastery}
                    label={
                      qProg
                        ? `历史 ${qProg.attemptsCount} 次 · 均 ${qProg.avgScore}`
                        : "未刷"
                    }
                  />
                </div>
              </div>
              <CardTitle className="cd-q-headline">{q.question}</CardTitle>
              <CardDescription>{q.section}</CardDescription>
            </CardHeader>
            <CardContent className="cd-stack-sm">
              <div className="cd-row-gap-sm cd-wrap">
                {q.detailLink && (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => ctrl.openDetailLink(q.detailLink)}
                  >
                    <FileText size={14} /> 打开详答笔记
                  </Button>
                )}
                {q.anchor && (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => ctrl.toggleMockAnchor(q.id)}
                  >
                    {slot.showAnchor ? <EyeOff size={14} /> : <Eye size={14} />}
                    {slot.showAnchor ? "隐藏参考提示" : "卡壳时看提示锚点"}
                  </Button>
                )}
              </div>
              {slot.showAnchor && q.anchor && (
                <div className="cd-anchor-callout">
                  <div className="cd-callout-title">参考得分锚点</div>
                  <div>{q.anchor}</div>
                </div>
              )}
            </CardContent>
          </Card>
        )}

        {/* Active Mock Composer */}
        {slot && q && !isAwaiting && (
          <Card>
            <CardHeader>
              <div className="cd-row-between cd-wrap">
                <CardTitle>模拟面试口述 / 作答</CardTitle>
                <span className="cd-muted-xs">
                  {slot.draft.trim().length} 字 · 提交复用后台异步队列，倒计时持续走表
                </span>
              </div>
            </CardHeader>
            <CardContent className="cd-stack-sm">
              {isSlotPending && (
                <div className="cd-queue-banner">
                  <Loader2 size={14} className="cd-spin cd-color-accent" />
                  <span>
                    本题已送入后台批改队列（
                    {slot.status === "grading" ? "正在评分" : "排队中"}
                    ），可立即继续下一题！
                  </span>
                </div>
              )}
              {slot.status === "error" && (
                <div className="cd-callout cd-callout--red" role="alert">
                  <div className="cd-callout-title">
                    <AlertCircle size={14} />{" "}
                    {slot.errorMessage?.trim()
                      ? `批改失败：${slot.errorMessage.trim()}`
                      : "批改遇到未知错误，请重试或切换评分通道"}
                  </div>
                </div>
              )}
              <textarea
                className="cd-textarea cd-textarea--lg"
                placeholder="模拟真实面试口述（先给结论再展开 2–3 条硬证据与取舍）……&#10;按 Ctrl+Enter 加入后台批改队列并自动进入下一题！"
                value={slot.draft}
                onChange={(e) => ctrl.setMockSlotDraft(q.id, e.target.value)}
                onKeyDown={(e) => {
                  if (
                    isCtrlOrMetaEnter({
                      key: e.key,
                      code: e.code,
                      keyCode: e.keyCode,
                      ctrlKey: e.ctrlKey,
                      metaKey: e.metaKey,
                      altKey: e.altKey,
                      isComposing: e.nativeEvent.isComposing
                    })
                  ) {
                    e.preventDefault();
                    e.stopPropagation();
                    e.nativeEvent.stopImmediatePropagation();
                    ctrl.submitMockSlot(q.id, false, nextIdleIdx !== -1);
                  }
                }}
              />
              <div className="cd-row-between cd-wrap">
                <Button
                  variant="ghost"
                  size="sm"
                  disabled={!slot.draft}
                  onClick={() => ctrl.setMockSlotDraft(q.id, "")}
                >
                  <Trash2 size={14} /> 清空
                </Button>
                <div className="cd-row-gap-sm cd-wrap">
                  {nextIdleIdx !== -1 && (
                    <Button
                      variant="outline"
                      onClick={() => ctrl.submitMockSlot(q.id, false, false)}
                    >
                      仅提交留在本题
                    </Button>
                  )}
                  <Button
                    onClick={() =>
                      ctrl.submitMockSlot(q.id, false, nextIdleIdx !== -1)
                    }
                  >
                    <Send size={14} />
                    {nextIdleIdx !== -1
                      ? "提交并下一题（Ctrl+Enter）"
                      : "提交本题评分（Ctrl+Enter）"}
                  </Button>
                </div>
              </div>
            </CardContent>
          </Card>
        )}

        {/* Evaluation Feedback Rounds */}
        {slot &&
          q &&
          slot.evalRounds.map((evalRound, idx) => (
            <EvalFeedbackCard
              key={`mock-${q.id}-r${evalRound.round}-${idx}`}
              ctrl={ctrl}
              questionId={q.id}
              questionText={q.question}
              evalRound={evalRound}
              followUpDraft={slot.followUpDraft}
              isLatestRound={idx === slot.evalRounds.length - 1}
              isFollowUpPending={isFollowUpPending}
              progress={qProg}
              onDraftFollowUp={(val) => ctrl.setMockSlotFollowUpDraft(q.id, val)}
              onSubmitFollowUp={() => ctrl.submitMockSlot(q.id, true, false)}
              onNextQuestion={() => {
                const next = ctrl.getNextIdleMockSlotIndex(
                  session.activeSlotIndex
                );
                if (next !== -1) ctrl.selectMockSlot(next);
                else if (session.activeSlotIndex < session.slots.length - 1) {
                  ctrl.selectMockSlot(session.activeSlotIndex + 1);
                }
              }}
            />
          ))}
      </div>
    );
  }

  // Idle View: Freshly completed report (if any) + 4 Templates + History Reports List
  return (
    <div className="cd-stack-md">
      {activeReport && (
        <MockReportDetailPanel
          report={activeReport}
          ctrl={ctrl}
          highlighted
          onBack={() => ctrl.clearActiveMockReport()}
          onRetry={() => ctrl.startMockSession(activeReport.templateId)}
          onJumpToStudio={onJumpToStudio}
        />
      )}

      <Card>
        <CardHeader>
          <CardTitle>模拟整场面试模式</CardTitle>
          <CardDescription>
            从只读 TOP 100 题库智能抽题（优先覆盖真实红/黄薄弱题），整场倒计时可暂停/提前交卷，复用后台异步批改队列；完卷自动生成结构化 JSON + Markdown 评估报告写入{" "}
            <code className="cd-ideal-code">
              {ctrl.plugin.settings.dataFolder}
            </code>
            ，100% 随 Syncthing 同步。
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="cd-mock-tpl-grid">
            {summaries.map(({ tpl, pool }) => (
              <div key={tpl.id} className="cd-mock-tpl-card">
                <div className="cd-row-between cd-wrap">
                  <Badge variant={tpl.mode === "red-pressure" ? "red" : "default"}>
                    {tpl.subtitle}
                  </Badge>
                  <span className="cd-muted-xs cd-mono cd-tabular">
                    {tpl.mode === "red-pressure"
                      ? `当前红题 ${pool.matched}`
                      : `题池 ${pool.matched} · 错${pool.redCount} 边${pool.yellowCount} 未${pool.unseenCount}`}
                  </span>
                </div>
                <div className="cd-mock-tpl-title">{tpl.name}</div>
                <div className="cd-mock-tpl-desc">{tpl.description}</div>
                <Button
                  className="cd-mock-start-btn"
                  onClick={() => ctrl.startMockSession(tpl.id)}
                >
                  <Play size={14} /> 开始模拟面试
                </Button>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>

      {/* History Reports List */}
      <Card>
        <CardHeader>
          <div className="cd-row-between cd-wrap">
            <div>
              <CardTitle>历次模拟面试报告（{reports.length}）</CardTitle>
              <CardDescription>
                JSON：<code className="cd-ideal-code">mock-reports.json</code> · Markdown：
                <code className="cd-ideal-code">模拟面试报告/YYYY-MM-DD-HHmm-*.md</code>
              </CardDescription>
            </div>
          </div>
        </CardHeader>
        <CardContent className="cd-stack-sm">
          {reports.length === 0 ? (
            <div className="cd-empty-state">
              暂无模拟面试报告，点击上方任意模板即可开始第一场计时模考。
            </div>
          ) : (
            reports.map((rep) => {
              const isExpanded = Boolean(expandedReportIds[rep.id]);
              const toggle = () =>
                setExpandedReportIds((prev) => ({
                  ...prev,
                  [rep.id]: !prev[rep.id]
                }));

              return (
                <div key={rep.id} className="cd-mock-hist-item">
                  <div className="cd-mock-hist-btn">
                    <button
                      type="button"
                      className="cd-mock-hist-main cd-history-toggle-main"
                      aria-expanded={isExpanded}
                      onClick={toggle}
                    >
                      <div className="cd-row-gap-xs cd-wrap">
                        <MockVerdictBadge
                          verdict={rep.verdict}
                          label={rep.verdictLabel}
                        />
                        <Badge variant="outline" className="cd-mono cd-tabular">
                          {rep.gradedCount > 0 ? `${rep.avgScore}/10` : "—"}
                        </Badge>
                        {rep.weaknesses.length > 0 && (
                          <Badge variant="red" className="cd-mono cd-tabular">
                            短板 {rep.weaknesses.length}
                          </Badge>
                        )}
                        <span className="cd-muted-xs cd-mono cd-tabular">
                          <Clock size={11} />{" "}
                          {rep.finishedAt.slice(0, 16).replace("T", " ")} · 用时{" "}
                          {formatDurationMmSs(rep.durationUsedSec)}
                        </span>
                      </div>
                      <div className="cd-mock-hist-title">
                        {rep.templateName}
                      </div>
                    </button>

                    <div className="cd-history-head-actions">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => ctrl.openMockReportMarkdown(rep)}
                      >
                        <FileText size={13} /> 打开 MD
                      </Button>
                      <button
                        type="button"
                        className="cd-history-chevron"
                        aria-label={isExpanded ? "收起报告" : "展开完整报告"}
                        aria-expanded={isExpanded}
                        onClick={toggle}
                        title={isExpanded ? "收起报告" : "展开完整报告"}
                      >
                        {isExpanded ? (
                          <ChevronUp size={15} />
                        ) : (
                          <ChevronDown size={15} />
                        )}
                      </button>
                    </div>
                  </div>

                  {isExpanded && (
                    <div className="cd-mock-hist-body">
                      <MockReportDetailPanel
                        report={rep}
                        ctrl={ctrl}
                        onJumpToStudio={onJumpToStudio}
                      />
                    </div>
                  )}
                </div>
              );
            })
          )}
        </CardContent>
      </Card>
    </div>
  );
};

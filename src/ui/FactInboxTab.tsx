import React, { useState } from "react";
import { Lightbulb, Plus, Trash2 } from "lucide-react";
import type { DrillController } from "../state";
import type { DrillQuestion, PendingFact, SoftPointRule } from "../types";
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  CollapsibleSectionCard
} from "./primitives";
import { SmoothCollapse } from "./SmoothCollapse";

const INBOX_FACT_CATEGORIES = [
  "工作经历细节",
  "项目排障案例",
  "架构与质量体系",
  "英文表达亮点"
];

export interface FactInboxTabProps {
  ctrl: DrillController;
  questions: DrillQuestion[];
  pendingFacts: PendingFact[];
  approvedCount: number;
  allSoftRules: SoftPointRule[];
}

export const FactInboxTab: React.FC<FactInboxTabProps> = ({
  ctrl,
  questions,
  pendingFacts,
  approvedCount,
  allSoftRules
}) => {
  const [manualInboxOpen, setManualInboxOpen] = useState(false);
  const [manualInboxQid, setManualInboxQid] = useState("MANUAL");
  const [manualInboxCategory, setManualInboxCategory] = useState(
    INBOX_FACT_CATEGORIES[0]
  );
  const [manualInboxSummary, setManualInboxSummary] = useState("");
  const [manualInboxQuote, setManualInboxQuote] = useState("");
  const [savingManualInbox, setSavingManualInbox] = useState(false);

  return (
    <div className="cd-stack-md">
      <Card>
        <CardHeader className="cd-stack-sm">
          <div className="cd-row-between cd-wrap">
            <div className="cd-row-gap-xs cd-wrap">
              <CardTitle>新工作经验待审池</CardTitle>
              <Badge variant="amber" className="cd-mono cd-tabular">
                待审 {pendingFacts.length}
              </Badge>
              <Badge variant="outline" className="cd-mono cd-tabular">
                已沉淀 {approvedCount}
              </Badge>
            </div>
            <Button size="sm" onClick={() => setManualInboxOpen((v) => !v)}>
              <Plus size={14} /> 手动录入经验
            </Button>
          </div>

          <SmoothCollapse id="cd-manual-fact-collapse" open={manualInboxOpen}>
            <div className="cd-manual-fact-form">
              <div className="cd-row-between cd-wrap">
                <span className="cd-callout-title">
                  <Lightbulb size={14} /> 手动新增一条待审工作经验
                </span>
                <input
                  className="cd-soft-input"
                  style={{ width: 140 }}
                  placeholder="关联题号（如 Q-006）"
                  value={manualInboxQid}
                  onChange={(e) => setManualInboxQid(e.target.value)}
                />
              </div>
              <div className="cd-row-gap-xs cd-wrap">
                {INBOX_FACT_CATEGORIES.map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    className={`cd-filter-pill ${
                      manualInboxCategory === cat ? "is-active" : ""
                    }`}
                    onClick={() => setManualInboxCategory(cat)}
                  >
                    {cat}
                  </button>
                ))}
              </div>
              <input
                className="cd-soft-input"
                placeholder="一句话事实提炼（必填）：如“在弱网测试中用代理限速复现断连重传”"
                value={manualInboxSummary}
                onChange={(e) => setManualInboxSummary(e.target.value)}
              />
              <textarea
                className="cd-textarea cd-textarea--sm"
                placeholder="原话或项目细节描述（必填，保留真实数字/取舍/场景）"
                value={manualInboxQuote}
                onChange={(e) => setManualInboxQuote(e.target.value)}
              />
              <div className="cd-row-gap-sm">
                <Button
                  size="sm"
                  disabled={savingManualInbox}
                  onClick={async () => {
                    setSavingManualInbox(true);
                    try {
                      const created = await ctrl.addManualFact({
                        questionId: manualInboxQid || "MANUAL",
                        questionText:
                          manualInboxQid && manualInboxQid !== "MANUAL"
                            ? questions.find(
                                (q) => q.id === manualInboxQid.trim()
                              )?.question ?? manualInboxQid
                            : "手动录入工作经验",
                        quote: manualInboxQuote,
                        summary: manualInboxSummary,
                        category: manualInboxCategory
                      });
                      if (created) {
                        setManualInboxOpen(false);
                        setManualInboxSummary("");
                        setManualInboxQuote("");
                        setManualInboxQid("MANUAL");
                      }
                    } finally {
                      setSavingManualInbox(false);
                    }
                  }}
                >
                  保存到待审池
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => setManualInboxOpen(false)}
                >
                  取消
                </Button>
              </div>
            </div>
          </SmoothCollapse>
        </CardHeader>
      </Card>

      {pendingFacts.length === 0 ? (
        <Card>
          <CardContent className="cd-empty-state">暂无待审经验</CardContent>
        </Card>
      ) : (
        <div className={pendingFacts.length === 1 ? "cd-stack-md" : "cd-two-col"}>
          {pendingFacts.map((fact) => (
            <Card key={fact.id}>
              <CardHeader>
                <div className="cd-row-between">
                  <Badge variant="amber">{fact.category}</Badge>
                  <Badge variant="outline">{fact.questionId}</Badge>
                </div>
              </CardHeader>
              <CardContent className="cd-stack-sm">
                <input
                  className="cd-search-input"
                  value={fact.summary}
                  onChange={(e) =>
                    ctrl.updateFactSummary(fact.id, e.target.value)
                  }
                />
                <div className="cd-fact-quote">“{fact.quote}”</div>
                <div className="cd-muted-xs">
                  建议归属：{fact.suggested_target}
                </div>
                <div className="cd-row-gap-sm">
                  <Button size="sm" onClick={() => ctrl.approveFact(fact)}>
                    确认追加采集池
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => ctrl.dismissFact(fact)}
                  >
                    忽略
                  </Button>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      <CollapsibleSectionCard
        id="cd-soft-rules-list"
        title="个人评分校准清单"
        badges={
          <Badge variant="outline" className="cd-mono cd-tabular">
            {allSoftRules.length} 条
          </Badge>
        }
        defaultOpen={true}
      >
        {allSoftRules.length === 0 ? (
          <div className="cd-empty-state">暂无校准规则</div>
        ) : (
          <div className="cd-bonus-list">
            {allSoftRules.map((r) => (
              <div key={r.id} className="cd-bonus-item">
                <div className="cd-row-between cd-wrap">
                  <div className="cd-row-gap-xs cd-wrap">
                    <Badge
                      variant={r.scope === "global" ? "default" : "outline"}
                    >
                      {r.scope === "global"
                        ? "全局同类题"
                        : r.questionId ?? "单题"}
                    </Badge>
                    <span className="cd-bonus-point">{r.point}</span>
                  </div>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => ctrl.removeSoftRule(r.id)}
                  >
                    <Trash2 size={13} /> 取消忽略
                  </Button>
                </div>
                {r.note && (
                  <div className="cd-bonus-note">你的备注：{r.note}</div>
                )}
              </div>
            ))}
          </div>
        )}
      </CollapsibleSectionCard>
    </div>
  );
};

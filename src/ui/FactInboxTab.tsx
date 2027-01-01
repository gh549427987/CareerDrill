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
  CardTitle
} from "./primitives";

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
            <div>
              <CardTitle>新工作经验待审池</CardTitle>
              <CardDescription>
                待确认 {pendingFacts.length} 条 · 已沉淀 {approvedCount} 条。数据保存在 OB 库{" "}
                <code className="cd-ideal-code">
                  {ctrl.plugin.settings.dataFolder}
                </code>
                （<code>fact-inbox.json</code> &{" "}
                <code>rubric-overrides.json</code>），随 Syncthing 多设备同步。只有你点确认，才会追加到《_原话与细节采集池.md》。
              </CardDescription>
            </div>
            <Button size="sm" onClick={() => setManualInboxOpen((v) => !v)}>
              <Plus size={14} /> 手动录入经验
            </Button>
          </div>

          {manualInboxOpen && (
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
          )}
        </CardHeader>
      </Card>

      {pendingFacts.length === 0 ? (
        <Card>
          <CardContent className="cd-empty-state">
            暂无待审新经验。在刷题时顺口提及真实项目细节，AI 会自动抽取到这里等待你把关。
          </CardContent>
        </Card>
      ) : (
        <div className="cd-two-col">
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

      <Card>
        <CardHeader>
          <CardTitle>个人评分校准清单（仅了解 · 不扣分）</CardTitle>
          <CardDescription>
            共 {allSoftRules.length} 条规则（保存在 _drill_data/rubric-overrides.json）。这些点在下次批改时不会扣分，只会进入「提分提醒区」。
          </CardDescription>
        </CardHeader>
        <CardContent>
          {allSoftRules.length === 0 ? (
            <div className="cd-empty-state">
              暂无校准规则。在刷题评分卡片中点击任意「遗漏关键点」即可设为仅了解并添加备注。
            </div>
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
        </CardContent>
      </Card>
    </div>
  );
};

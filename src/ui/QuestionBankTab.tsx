import React, { useMemo, useState } from "react";
import { Search } from "lucide-react";
import { getMastery } from "../sm2";
import type { DrillController } from "../state";
import type { Mastery } from "../types";
import { JdPrepPanel } from "./JdPrepPanel";
import {
  Badge,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  CustomSelect
} from "./primitives";
import { MasteryBadge } from "./shared";

export interface QuestionBankStats {
  total: number;
  unseen: number;
  red: number;
  yellow: number;
  green: number;
}

export interface QuestionBankTabProps {
  ctrl: DrillController;
  stats: QuestionBankStats;
  sectionOptions: Array<{ value: string; label: string }>;
  jdPanelOpen: boolean;
  onJdPanelOpenChange: (open: boolean) => void;
  jdText: string;
  onJdTextChange: (text: string) => void;
  jdActivePresetId: string | null;
  onJdActivePresetIdChange: (id: string | null) => void;
  onJumpToStudio: (smoothScrollTop?: boolean) => void;
}

export const QuestionBankTab: React.FC<QuestionBankTabProps> = ({
  ctrl,
  stats,
  sectionOptions,
  jdPanelOpen,
  onJdPanelOpenChange,
  jdText,
  onJdTextChange,
  jdActivePresetId,
  onJdActivePresetIdChange,
  onJumpToStudio
}) => {
  const [search, setSearch] = useState("");
  const [masteryFilter, setMasteryFilter] = useState<"ALL" | Mastery>("ALL");
  const [bankSection, setBankSection] = useState("ALL");
  const [bankExtraFilter, setBankExtraFilter] = useState<
    "ALL" | "rescue" | "l2"
  >("ALL");

  const questions = ctrl.plugin.questions;
  const items = ctrl.plugin.progressStore.items;

  const filteredBank = useMemo(() => {
    const kw = search.trim().toLowerCase();
    return questions.filter((q) => {
      if (bankSection !== "ALL" && q.section !== bankSection) return false;
      const m = getMastery(items, q.id);
      if (masteryFilter !== "ALL" && m !== masteryFilter) return false;
      if (bankExtraFilter === "rescue" && !ctrl.hasRescueAlert(q.id)) {
        return false;
      }
      if (bankExtraFilter === "l2" && !ctrl.hasL2Guide(q.id)) return false;
      if (!kw) return true;
      return (
        q.id.toLowerCase().includes(kw) ||
        q.question.toLowerCase().includes(kw) ||
        q.track.toLowerCase().includes(kw) ||
        q.section.toLowerCase().includes(kw)
      );
    });
  }, [
    questions,
    items,
    search,
    masteryFilter,
    bankSection,
    bankExtraFilter,
    ctrl.version
  ]);

  return (
    <div className="cd-stack-md">
      <JdPrepPanel
        ctrl={ctrl}
        open={jdPanelOpen}
        onOpenChange={onJdPanelOpenChange}
        jdText={jdText}
        onJdTextChange={onJdTextChange}
        activePresetId={jdActivePresetId}
        onActivePresetIdChange={onJdActivePresetIdChange}
        onJumpToStudio={() => onJumpToStudio(true)}
      />
      <Card>
        <CardHeader className="cd-stack-md">
          <div className="cd-row-between cd-wrap">
            <div>
              <CardTitle>TOP {stats.total} 高频题库总览</CardTitle>
              <CardDescription>
                点击任意一行加入当前问卷并立即跳转；左侧只读源文档永不被修改。
              </CardDescription>
            </div>
            <div className="cd-row-gap-sm">
              <div className="cd-search-box">
                <Search size={14} className="cd-search-icon" />
                <input
                  className="cd-search-input"
                  placeholder="搜索题号 / 关键词 / 赛道…"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
              </div>
              <CustomSelect
                className="cd-w-44"
                value={bankSection}
                options={sectionOptions}
                onChange={setBankSection}
              />
            </div>
          </div>
          <div className="cd-row-gap-xs cd-wrap">
            {(
              [
                ["ALL", "全部"],
                ["unseen", `未刷 (${stats.unseen})`],
                ["red", `错题 (${stats.red})`],
                ["yellow", `卡壳 (${stats.yellow})`],
                ["green", `掌握 (${stats.green})`]
              ] as Array<["ALL" | Mastery, string]>
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                className={`cd-filter-pill ${
                  masteryFilter === id ? "is-active" : ""
                }`}
                onClick={() => setMasteryFilter(id)}
              >
                {label}
              </button>
            ))}
            <button
              type="button"
              className={`cd-filter-pill ${
                bankExtraFilter === "rescue" ? "is-active" : ""
              }`}
              aria-pressed={bankExtraFilter === "rescue"}
              onClick={() =>
                setBankExtraFilter((v) => (v === "rescue" ? "ALL" : "rescue"))
              }
            >
              有急救
            </button>
            <button
              type="button"
              className={`cd-filter-pill ${
                bankExtraFilter === "l2" ? "is-active" : ""
              }`}
              aria-pressed={bankExtraFilter === "l2"}
              onClick={() =>
                setBankExtraFilter((v) => (v === "l2" ? "ALL" : "l2"))
              }
            >
              有 L2
            </button>
          </div>
        </CardHeader>
        <CardContent className="cd-table-wrap">
          <table className="cd-table">
            <thead>
              <tr>
                <th>ID</th>
                <th>赛道</th>
                <th>难度</th>
                <th>面试高频题</th>
                <th>状态</th>
                <th>次数</th>
                <th>最近分</th>
                <th>下次复习</th>
              </tr>
            </thead>
            <tbody>
              {filteredBank.map((row) => {
                const p = items[row.id];
                const m = getMastery(items, row.id);
                return (
                  <tr
                    key={row.id}
                    className="cd-table-row"
                    onClick={() => {
                      ctrl.loadQuestion(row);
                      onJumpToStudio(false);
                    }}
                  >
                    <td className="cd-mono cd-tabular cd-bold">{row.id}</td>
                    <td>
                      <Badge variant="outline">{row.track}</Badge>
                    </td>
                    <td className="cd-muted-xs">{row.level}</td>
                    <td className="cd-table-q">
                      <div>{row.question}</div>
                      {(Boolean(ctrl.getSpokenGuide(row.id)) ||
                        ctrl.hasRescueAlert(row.id) ||
                        ctrl.hasL2Guide(row.id)) && (
                        <div className="cd-bank-badges">
                          {ctrl.getSpokenGuide(row.id) && (
                            <Badge
                              variant="outline"
                              className="cd-bank-micro-badge"
                            >
                              详答
                            </Badge>
                          )}
                          {ctrl.hasRescueAlert(row.id) && (
                            <Badge variant="red" className="cd-bank-micro-badge">
                              急救
                            </Badge>
                          )}
                          {ctrl.hasL2Guide(row.id) && (
                            <Badge
                              variant="secondary"
                              className="cd-bank-micro-badge"
                            >
                              L2
                            </Badge>
                          )}
                        </div>
                      )}
                    </td>
                    <td>
                      <MasteryBadge mastery={m} />
                    </td>
                    <td className="cd-mono cd-tabular">{p?.attemptsCount ?? 0}</td>
                    <td className="cd-mono cd-tabular cd-bold">
                      {p ? `${p.lastScore}/10` : "—"}
                    </td>
                    <td className="cd-muted-xs cd-mono cd-tabular">
                      {p?.nextReviewDate ?? "—"}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {filteredBank.length === 0 && (
            <div className="cd-empty-state">无匹配题目</div>
          )}
        </CardContent>
      </Card>
    </div>
  );
};

import React, { useEffect, useMemo, useState } from "react";
import { Notice } from "obsidian";
import {
  AlertTriangle,
  Briefcase,
  ChevronRight,
  Clipboard,
  FlaskConical,
  Globe,
  Layers,
  ShieldCheck
} from "lucide-react";
import type { ProjectAmmoCard, RankedProjectAmmo } from "../types";
import { Badge, Button, Card, CardContent } from "./primitives";
import { renderInlineRichText } from "./shared";
import { SmoothCollapse } from "./SmoothCollapse";
import { isForeignL2QuestionId } from "./SpokenGuidePanel";

type AmmoFilter = "ALL" | "Track B" | "Track D" | "Track C" | "TIER_S" | "TIER_A";

const AMMO_FILTERS: Array<{ id: AmmoFilter; label: string }> = [
  { id: "ALL", label: "全部" },
  { id: "Track B", label: "Track B" },
  { id: "Track D", label: "Track D" },
  { id: "Track C", label: "Track C" },
  { id: "TIER_S", label: "仅 S 级" },
  { id: "TIER_A", label: "仅 A 级" }
];

async function copyHookSafely(text: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(text);
    new Notice("已复制英文口述钩子");
  } catch {
    new Notice("复制英文口述钩子失败，请手动选中复制");
  }
}

const AmmoCardItem: React.FC<{
  card: ProjectAmmoCard;
  matchReasons?: string[];
  defaultOpen: boolean;
  showEnglishHook: boolean;
}> = ({ card, matchReasons, defaultOpen, showEnglishHook }) => {
  const [open, setOpen] = useState(defaultOpen);
  const [unverifiedOpen, setUnverifiedOpen] = useState(false);

  useEffect(() => {
    setOpen(defaultOpen);
  }, [defaultOpen, card.id]);

  const isS = card.tier === "S";
  const isPersonal = card.originKind === "personal-experiment";
  const bodyId = `cd-ammo-body-${card.id}`;
  const unvId = `cd-ammo-unv-${card.id}`;

  return (
    <div
      className={`cd-ammo-item ${
        card.doNotCite
          ? "is-do-not-cite"
          : isS
          ? "is-tier-s"
          : isPersonal
          ? "is-tier-a"
          : "is-tier-a-commercial"
      }`}
      data-ammo-tier={card.tier}
      data-ammo-origin={card.originKind}
      data-ammo-donotcite={card.doNotCite ? "true" : "false"}
      data-ammo-id={card.id}
    >
      <button
        type="button"
        className="cd-ammo-item-head"
        aria-expanded={open}
        aria-controls={bodyId}
        onClick={() => setOpen((v) => !v)}
      >
        <div className="cd-ammo-head-left">
          <span
            className="cd-collapse-chevron"
            data-open={open ? "true" : "false"}
          >
            <ChevronRight size={14} />
          </span>
          {card.doNotCite ? (
            <AlertTriangle size={14} className="cd-color-red cd-shrink-0" />
          ) : isPersonal ? (
            <FlaskConical size={14} className="cd-color-accent cd-shrink-0" />
          ) : (
            <ShieldCheck size={14} className="cd-color-green cd-shrink-0" />
          )}
          <span className="cd-ammo-title">{card.title}</span>
        </div>
        <div className="cd-row-gap-xs cd-wrap cd-ammo-badges">
          <Badge variant={isS && !isPersonal ? "green" : "outline"}>
            {card.tierBadgeLabel}
          </Badge>
          {card.doNotCite && <Badge variant="red">待确认 · 严禁引用</Badge>}
          {card.hasUnverified && (
            <Badge variant="amber" className="cd-mono cd-tabular">
              待核实 {card.unverifiedFlags.length}
            </Badge>
          )}
        </div>
      </button>

      {/* Uncollapsed prominent guardrail banner for unconfirmed / do-not-cite cards */}
      {card.doNotCite && (
        <div className="cd-ammo-donotcite-banner" role="alert">
          <AlertTriangle size={14} className="cd-shrink-0" />
          <div>
            <strong>待确认 · 严禁面试引用</strong>
            {card.doNotCiteReason && (
              <div className="cd-ammo-donotcite-reason">
                {renderInlineRichText(card.doNotCiteReason)}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Disclaimer ONLY for personal预研/实验 projects (NOT commercial A-tier!) */}
      {isPersonal && (
        <div className="cd-ammo-a-disclaimer">
          个人预研 / 实验项目（非商业交付项目，防混淆）
        </div>
      )}

      {matchReasons && matchReasons.length > 0 && (
        <div className="cd-ammo-reasons">
          {matchReasons.map((r, i) => (
            <span key={i} className="cd-ammo-reason-chip">
              {r}
            </span>
          ))}
        </div>
      )}

      <SmoothCollapse id={bodyId} open={open}>
        <div className="cd-ammo-body">
          {card.oneLinePitch && (
            <div className="cd-ammo-pitch">
              {renderInlineRichText(card.oneLinePitch)}
            </div>
          )}

          {card.statusStatement && (
            <div className="cd-muted-xs cd-ammo-status">
              {renderInlineRichText(card.statusStatement)}
            </div>
          )}

          {card.highlights.length > 0 && (
            <div className="cd-stack-xs">
              <div className="cd-section-label">核心实证口径</div>
              <ul className="cd-ideal-ul">
                {card.highlights.map((h, i) => (
                  <li key={i} className="cd-ideal-li">
                    {renderInlineRichText(h)}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {card.honestBoundaries.length > 0 && (
            <div className="cd-ammo-boundaries">
              <div className="cd-section-label">诚实边界（防夸大）</div>
              <ul className="cd-ideal-ul">
                {card.honestBoundaries.map((b, i) => (
                  <li key={i} className="cd-ideal-li">
                    {renderInlineRichText(b)}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {card.hasUnverified && card.unverifiedFlags.length > 0 && (
            <div className="cd-ammo-unverified-box">
              <button
                type="button"
                className="cd-ammo-unverified-toggle"
                aria-expanded={unverifiedOpen}
                aria-controls={unvId}
                onClick={() => setUnverifiedOpen((v) => !v)}
              >
                <span className="cd-row-gap-xs">
                  <AlertTriangle size={13} />
                  <span>
                    待核实 / 开放项（<span className="cd-mono cd-tabular">{card.unverifiedFlags.length}</span>）
                  </span>
                </span>
                <span
                  className="cd-collapse-chevron"
                  data-open={unverifiedOpen ? "true" : "false"}
                >
                  <ChevronRight size={13} />
                </span>
              </button>
              <SmoothCollapse id={unvId} open={unverifiedOpen}>
                <ul className="cd-ideal-ul cd-ammo-unverified-list">
                  {card.unverifiedFlags.map((flag, i) => (
                    <li key={i} className="cd-ideal-li">
                      {flag}
                    </li>
                  ))}
                </ul>
              </SmoothCollapse>
            </div>
          )}

          {showEnglishHook && card.englishHook && (
            <div className="cd-guide-l2-box">
              <div className="cd-row-between cd-wrap cd-gap-xs">
                <div className="cd-callout-title">
                  <Globe size={13} className="cd-color-accent" /> 英文口述钩子
                </div>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  aria-label={`复制 ${card.title} 的英文口述钩子`}
                  title="复制英文口述钩子"
                  onClick={() => copyHookSafely(card.englishHook)}
                >
                  <Clipboard size={12} /> 复制
                </Button>
              </div>
              <blockquote className="cd-guide-l2-quote">
                {card.englishHook}
              </blockquote>
            </div>
          )}
        </div>
      </SmoothCollapse>
    </div>
  );
};

export const ProjectAmmoPanel: React.FC<{
  questionId: string;
  ranked: RankedProjectAmmo[];
  allCards: ProjectAmmoCard[];
  isPostSubmit: boolean;
}> = ({ questionId, ranked, allCards, isPostSubmit }) => {
  const [browseAll, setBrowseAll] = useState(false);
  const [filter, setFilter] = useState<AmmoFilter>("ALL");

  useEffect(() => {
    setBrowseAll(false);
    setFilter("ALL");
  }, [questionId]);

  const isL2 = isForeignL2QuestionId(questionId);
  const filteredAll = useMemo(() => {
    return allCards.filter((card) => {
      if (filter === "ALL") return true;
      if (filter === "TIER_S") return card.tier === "S";
      if (filter === "TIER_A") return card.tier === "A";
      return card.tracks.includes(filter);
    });
  }, [allCards, filter]);

  const sCount = allCards.filter((c) => c.tier === "S").length;
  const aCount = allCards.filter((c) => c.tier === "A").length;
  const panelBodyId = `cd-ammo-panel-body-${questionId}`;

  return (
    <Card className="cd-ammo-card" data-testid="project-ammo-panel">
      <div className="cd-ammo-panel-head">
        <div className="cd-row-gap-xs cd-wrap">
          <Briefcase size={15} className="cd-color-accent" />
          <span className="cd-guide-title">个人项目弹药卡</span>
          <Badge variant="outline" className="cd-mono cd-tabular">
            S:{sCount} · A:{aCount}
          </Badge>
          {!browseAll && ranked.length > 0 && (
            <Badge variant="secondary" className="cd-mono cd-tabular">
              命中 {ranked.length}
            </Badge>
          )}
        </div>
        <Button
          variant={browseAll ? "secondary" : "outline"}
          size="sm"
          aria-expanded={browseAll}
          aria-controls={panelBodyId}
          onClick={() => setBrowseAll((v) => !v)}
        >
          <Layers size={13} />
          {browseAll ? "返回本题关联" : "浏览全部弹药库"}
        </Button>
      </div>

      <CardContent id={panelBodyId} className="cd-stack-sm cd-ammo-panel-body">
        {browseAll ? (
          <>
            <div className="cd-row-gap-xs cd-wrap" role="group" aria-label="项目弹药筛选">
              {AMMO_FILTERS.map((f) => (
                <button
                  key={f.id}
                  type="button"
                  className={`cd-filter-pill ${filter === f.id ? "is-active" : ""}`}
                  aria-pressed={filter === f.id}
                  onClick={() => setFilter(f.id)}
                >
                  {f.label}
                </button>
              ))}
            </div>
            {filteredAll.length === 0 ? (
              <div className="cd-empty-state">当前筛选条件下暂无项目弹药卡。</div>
            ) : (
              <div className="cd-stack-sm">
                {filteredAll.map((card) => (
                  <AmmoCardItem
                    key={card.id}
                    card={card}
                    defaultOpen={false}
                    showEnglishHook={true}
                  />
                ))}
              </div>
            )}
          </>
        ) : ranked.length === 0 ? (
          <div className="cd-ammo-empty-hint">
            未强关联特定项目，可点击右上角「浏览全部弹药库」查看全部 S/A 级项目卡。
          </div>
        ) : (
          <div className="cd-stack-sm">
            {ranked.map((r, idx) => (
              <AmmoCardItem
                key={r.card.id}
                card={r.card}
                matchReasons={r.matchReasons}
                defaultOpen={isPostSubmit && idx === 0}
                showEnglishHook={isL2 || isPostSubmit}
              />
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
};

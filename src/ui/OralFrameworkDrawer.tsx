import React from "react";
import { BookMarked, ChevronUp, Sparkles } from "lucide-react";
import { ORAL_FRAMEWORK_CARDS } from "../cheatSheet";
import { Badge, Button, Card, CardContent } from "./primitives";

export const OralFrameworkDrawer: React.FC<{
  open: boolean;
  onClose: () => void;
  onOpenCheatSheet?: () => void;
}> = ({ open, onClose, onOpenCheatSheet }) => {
  if (!open) return null;

  return (
    <Card className="cd-framework-drawer" role="region" aria-label="P7 口语框架速查抽屉">
      <CardContent className="cd-stack-sm">
        <div className="cd-row-between cd-wrap">
          <div className="cd-row-gap-xs">
            <BookMarked size={15} className="cd-color-accent" />
            <span className="cd-section-label">P7 口语框架速查卡</span>
            <Badge variant="outline">默认折叠 · 扫一眼再开口</Badge>
          </div>
          <div className="cd-row-gap-xs">
            {onOpenCheatSheet && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={onOpenCheatSheet}
                data-testid="drawer-open-cheatsheet-btn"
              >
                <Sparkles size={13} /> 考前一页纸
              </Button>
            )}
            <Button variant="ghost" size="sm" onClick={onClose}>
              <ChevronUp size={14} /> 收起
            </Button>
          </div>
        </div>

        <div className="cd-framework-grid">
          {ORAL_FRAMEWORK_CARDS.map((card) => (
            <div key={card.id} className="cd-framework-card">
              <div className="cd-row-between cd-wrap">
                <span className="cd-framework-title">{card.title}</span>
                <Badge variant="default">{card.badge}</Badge>
              </div>
              <div className="cd-framework-summary">{card.summary}</div>
              <div className="cd-framework-steps">
                {card.steps.map((s) => (
                  <div key={s.key} className="cd-framework-step">
                    <span className="cd-framework-step-key">{s.key}</span>
                    <span className="cd-framework-step-text">{s.text}</span>
                  </div>
                ))}
              </div>
              <div className="cd-framework-pitfall">{card.pitfall}</div>
            </div>
          ))}
        </div>
      </CardContent>
    </Card>
  );
};

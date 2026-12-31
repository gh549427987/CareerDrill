import React, { useEffect, useRef } from "react";
import { Keyboard, X } from "lucide-react";
import { SHORTCUT_DEFINITIONS } from "../shortcuts";
import { Button } from "./primitives";

export const ShortcutCheatDialog: React.FC<{
  open: boolean;
  onClose: () => void;
  restoreFocusRef?: React.RefObject<HTMLElement>;
}> = ({ open, onClose, restoreFocusRef }) => {
  const closeBtnRef = useRef<HTMLButtonElement | null>(null);
  const prevFocusedRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (open) {
      prevFocusedRef.current =
        (document.activeElement as HTMLElement | null) ?? null;
      const timer = window.setTimeout(() => {
        closeBtnRef.current?.focus();
      }, 0);
      return () => window.clearTimeout(timer);
    } else if (prevFocusedRef.current || restoreFocusRef?.current) {
      const target = prevFocusedRef.current ?? restoreFocusRef?.current ?? null;
      prevFocusedRef.current = null;
      if (target && typeof target.focus === "function" && target.isConnected) {
        target.focus();
      }
    }
  }, [open, restoreFocusRef]);

  if (!open) return null;

  const groups: Array<"助手与弹窗" | "作答效率" | "视图导航"> = [
    "助手与弹窗",
    "作答效率",
    "视图导航"
  ];

  return (
    <div
      className="cd-shortcut-overlay"
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="cd-shortcut-dialog jhua-dialog-in"
        role="dialog"
        aria-modal="true"
        aria-labelledby="cd-shortcut-dialog-title"
      >
        <div className="cd-shortcut-head">
          <div className="cd-row-gap-xs">
            <Keyboard size={16} className="cd-color-accent" />
            <h2 id="cd-shortcut-dialog-title" className="cd-shortcut-title">
              键盘快捷键速查
            </h2>
          </div>
          <Button
            ref={closeBtnRef}
            variant="ghost"
            size="icon"
            aria-label="关闭快捷键速查"
            title="关闭快捷键速查 (Esc)"
            onClick={onClose}
          >
            <X size={15} />
          </Button>
        </div>

        <div className="cd-shortcut-body">
          {groups.map((groupName) => {
            const list = SHORTCUT_DEFINITIONS.filter(
              (item) => item.group === groupName
            );
            return (
              <div key={groupName} className="cd-shortcut-group">
                <div className="cd-shortcut-group-title">{groupName}</div>
                <div className="cd-shortcut-list">
                  {list.map((item) => (
                    <div key={item.id} className="cd-shortcut-row">
                      <div className="cd-shortcut-desc">
                        <span className="cd-shortcut-label">{item.label}</span>
                        {item.note && (
                          <span className="cd-muted-xs">{item.note}</span>
                        )}
                      </div>
                      <kbd className="cd-kbd cd-mono cd-tabular">
                        {item.keys}
                      </kbd>
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};

import React, { useEffect, useRef, useState } from "react";
import { ChevronDown, Palette } from "lucide-react";
import type { DrillController } from "../state";
import {
  UI_COLOR_PALETTES,
  UI_SURFACE_EDITIONS,
  type UiColorPalette,
  type UiSurfaceEdition
} from "../types";

export interface AtelierThemePickerProps {
  ctrl: DrillController;
  surfaceEdition: UiSurfaceEdition;
  colorPalette: UiColorPalette;
}

export const AtelierThemePicker: React.FC<AtelierThemePickerProps> = ({
  ctrl,
  surfaceEdition,
  colorPalette
}) => {
  const wrapRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [mounted, setMounted] = useState(false);
  const [visible, setVisible] = useState(false);

  const isAtelier = surfaceEdition.startsWith("atelier");
  const activeEdition =
    UI_SURFACE_EDITIONS.find((e) => e.id === surfaceEdition) ??
    UI_SURFACE_EDITIONS[0];
  const activePalette =
    UI_COLOR_PALETTES.find((p) => p.id === colorPalette) ??
    UI_COLOR_PALETTES[0];

  useEffect(() => {
    if (open) {
      setMounted(true);
      const raf = window.requestAnimationFrame(() => setVisible(true));
      return () => window.cancelAnimationFrame(raf);
    }
    setVisible(false);
    const timer = window.setTimeout(() => setMounted(false), 200);
    return () => window.clearTimeout(timer);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Node | null;
      if (wrapRef.current && target && !wrapRef.current.contains(target)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        setOpen(false);
      }
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown, true);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown, true);
    };
  }, [open]);

  return (
    <div ref={wrapRef} className="cd-theme-picker">
      <button
        type="button"
        className={`cd-theme-picker-trigger ${
          isAtelier ? "is-atelier" : "is-icon"
        }`}
        aria-label="切换外观与配色"
        aria-haspopup="dialog"
        aria-expanded={open}
        title={
          isAtelier
            ? `外观：${activeEdition.label} · ${activePalette.label}`
            : "切换 Atelier 外观与配色"
        }
        onClick={() => setOpen((v) => !v)}
      >
        {isAtelier ? (
          <>
            <span
              className="cd-theme-picker-swatch"
              style={{ backgroundColor: activePalette.swatch }}
              aria-hidden="true"
            />
            <span className="cd-theme-picker-label">{activeEdition.label}</span>
            <ChevronDown
              size={13}
              className={`cd-select-chevron ${open ? "is-open" : ""}`}
            />
          </>
        ) : (
          <Palette size={15} />
        )}
      </button>

      {mounted && (
        <div
          className="cd-theme-picker-popover"
          role="dialog"
          aria-label="界面外观与配色设置"
          data-open={visible ? "true" : "false"}
        >
          <div className="cd-theme-picker-section">
            <div className="cd-theme-picker-heading">外观风格</div>
            <div className="cd-theme-picker-grid">
              {UI_SURFACE_EDITIONS.map((ed) => {
                const active = surfaceEdition === ed.id;
                return (
                  <button
                    key={ed.id}
                    type="button"
                    data-surface-option={ed.id}
                    aria-pressed={active}
                    title={ed.desc}
                    className={`cd-theme-picker-item ${
                      active ? "is-active" : ""
                    }`}
                    onClick={() => {
                      void ctrl.setSurfaceEdition(ed.id);
                    }}
                  >
                    <span>{ed.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="cd-theme-picker-section">
            <div className="cd-theme-picker-heading">
              <span>主题配色</span>
              <span className="cd-theme-picker-current">
                {activePalette.label}
              </span>
            </div>
            <div className="cd-theme-picker-swatches">
              {UI_COLOR_PALETTES.map((p) => {
                const active = colorPalette === p.id;
                return (
                  <button
                    key={p.id}
                    type="button"
                    data-palette-option={p.id}
                    aria-label={`配色：${p.label}`}
                    aria-pressed={active}
                    title={p.label}
                    className={`cd-theme-picker-dot-btn ${
                      active ? "is-active" : ""
                    }`}
                    onClick={() => {
                      if (!isAtelier) {
                        void ctrl.setSurfaceEdition("atelier-3d");
                      }
                      void ctrl.setColorPalette(p.id);
                    }}
                  >
                    <span
                      className="cd-theme-picker-dot"
                      style={{ backgroundColor: p.swatch }}
                    />
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

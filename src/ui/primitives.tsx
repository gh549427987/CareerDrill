import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { Check, ChevronDown, ChevronRight } from "lucide-react";
import { SmoothCollapse } from "./SmoothCollapse";

function cn(...parts: Array<string | undefined | false | null>): string {
  return parts.filter(Boolean).join(" ");
}

/* Button (shadcn/ui style) */
export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: "default" | "secondary" | "outline" | "ghost" | "destructive";
  size?: "sm" | "md" | "icon";
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ variant = "default", size = "md", className, ...props }, ref) => (
    <button
      ref={ref}
      className={cn(
        "cd-btn",
        `cd-btn--${variant}`,
        `cd-btn--${size}`,
        className
      )}
      {...props}
    />
  )
);
Button.displayName = "Button";

/* Card */
export const Card: React.FC<React.HTMLAttributes<HTMLDivElement>> = ({
  className,
  ...props
}) => <div className={cn("cd-card", className)} {...props} />;

export const CardHeader: React.FC<React.HTMLAttributes<HTMLDivElement>> = ({
  className,
  ...props
}) => <div className={cn("cd-card-header", className)} {...props} />;

export const CardTitle: React.FC<React.HTMLAttributes<HTMLHeadingElement>> = ({
  className,
  ...props
}) => <h3 className={cn("cd-card-title", className)} {...props} />;

export const CardDescription: React.FC<
  React.HTMLAttributes<HTMLParagraphElement>
> = ({ className, ...props }) => (
  <p className={cn("cd-card-desc", className)} {...props} />
);

export const CardContent: React.FC<React.HTMLAttributes<HTMLDivElement>> = ({
  className,
  ...props
}) => <div className={cn("cd-card-content", className)} {...props} />;

/* Badge */
export interface BadgeProps extends React.HTMLAttributes<HTMLSpanElement> {
  variant?: "default" | "secondary" | "outline" | "green" | "amber" | "red";
}

export const Badge: React.FC<BadgeProps> = ({
  variant = "secondary",
  className,
  ...props
}) => (
  <span className={cn("cd-badge", `cd-badge--${variant}`, className)} {...props} />
);

/* Progress Bar */
export const ProgressBar: React.FC<{
  value?: number;
  indeterminate?: boolean;
  className?: string;
}> = ({ value = 0, indeterminate = false, className }) => (
  <div className={cn("cd-progress", className)}>
    <div
      className={cn(
        "cd-progress-fill",
        indeterminate && "is-indeterminate"
      )}
      style={
        indeterminate
          ? undefined
          : { width: `${Math.max(0, Math.min(100, value))}%` }
      }
    />
  </div>
);

/* Segmented Tabs */
export interface TabItem {
  id: string;
  label: string;
  icon?: React.ReactNode;
  badge?: number;
}

export const TabsBar: React.FC<{
  items: TabItem[];
  activeId: string;
  onChange: (id: string) => void;
  className?: string;
}> = ({ items, activeId, onChange, className }) => {
  const listRef = useRef<HTMLDivElement>(null);
  const indicatorRef = useRef<HTMLSpanElement>(null);
  const btnRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const animRef = useRef<Animation | null>(null);
  const prevActiveIdRef = useRef<string | null>(null);
  const prevRectRef = useRef<{ x: number; y: number; w: number; h: number } | null>(null);
  const [hasIndicator, setHasIndicator] = useState(false);

  const measureRect = useCallback((el: HTMLElement | null) => {
    const listEl = listRef.current;
    if (!listEl || !el) return null;
    const listRect = listEl.getBoundingClientRect();
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    return {
      x: rect.left - listRect.left - listEl.clientLeft,
      y: rect.top - listRect.top - listEl.clientTop,
      w: rect.width,
      h: rect.height
    };
  }, []);

  const applyRect = useCallback(
    (rect: { x: number; y: number; w: number; h: number }) => {
      const indEl = indicatorRef.current;
      if (!indEl) return;
      indEl.style.transform = `translate3d(${rect.x}px, ${rect.y}px, 0)`;
      indEl.style.width = `${rect.w}px`;
      indEl.style.height = `${rect.h}px`;
    },
    []
  );

  useLayoutEffect(() => {
    const activeBtn = btnRefs.current[activeId];
    const indEl = indicatorRef.current;
    const nextRect = measureRect(activeBtn);
    if (!nextRect || !indEl) {
      setHasIndicator(false);
      return;
    }

    const activeChanged =
      prevActiveIdRef.current !== null && prevActiveIdRef.current !== activeId;
    const fromRect = activeChanged
      ? measureRect(indEl) ?? prevRectRef.current
      : null;

    if (animRef.current) {
      animRef.current.cancel();
      animRef.current = null;
    }

    applyRect(nextRect);
    setHasIndicator(true);

    if (
      activeChanged &&
      fromRect &&
      typeof indEl.animate === "function" &&
      (Math.abs(fromRect.x - nextRect.x) > 0.5 ||
        Math.abs(fromRect.y - nextRect.y) > 0.5 ||
        Math.abs(fromRect.w - nextRect.w) > 0.5 ||
        Math.abs(fromRect.h - nextRect.h) > 0.5)
    ) {
      const anim = indEl.animate(
        [
          {
            transform: `translate3d(${fromRect.x}px, ${fromRect.y}px, 0)`,
            width: `${fromRect.w}px`,
            height: `${fromRect.h}px`
          },
          {
            transform: `translate3d(${nextRect.x}px, ${nextRect.y}px, 0)`,
            width: `${nextRect.w}px`,
            height: `${nextRect.h}px`
          }
        ],
        {
          duration: 340,
          easing: "cubic-bezier(0.22, 1, 0.36, 1)",
          fill: "none"
        }
      );
      animRef.current = anim;
      anim.onfinish = () => {
        if (animRef.current === anim) animRef.current = null;
      };
      anim.oncancel = () => {
        if (animRef.current === anim) animRef.current = null;
      };
    }

    prevActiveIdRef.current = activeId;
    prevRectRef.current = nextRect;
  }, [activeId, items.length, measureRect, applyRect]);

  useEffect(() => {
    const el = listRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const syncPosition = () => {
      if (animRef.current) return;
      const nextRect = measureRect(btnRefs.current[activeId]);
      if (!nextRect) return;
      applyRect(nextRect);
      prevRectRef.current = nextRect;
      setHasIndicator(true);
    };
    const ro = new ResizeObserver(syncPosition);
    ro.observe(el);
    window.addEventListener("resize", syncPosition);
    return () => {
      ro.disconnect();
      window.removeEventListener("resize", syncPosition);
    };
  }, [activeId, measureRect, applyRect]);

  useEffect(() => {
    return () => {
      if (animRef.current) {
        animRef.current.cancel();
        animRef.current = null;
      }
    };
  }, []);

  return (
    <div
      ref={listRef}
      className={cn("cd-tabs-list", className)}
      role="tablist"
      data-has-indicator={hasIndicator ? "true" : "false"}
    >
      <span
        ref={indicatorRef}
        className="cd-tabs-indicator"
        aria-hidden="true"
        style={{ opacity: hasIndicator ? 1 : 0 }}
      />
      {items.map((item) => {
        const active = item.id === activeId;
        return (
          <button
            key={item.id}
            ref={(el) => {
              btnRefs.current[item.id] = el;
            }}
            type="button"
            role="tab"
            aria-selected={active}
            className={cn("cd-tabs-trigger", active && "is-active")}
            onClick={() => onChange(item.id)}
          >
            {item.icon}
            <span>{item.label}</span>
            {typeof item.badge === "number" && item.badge > 0 && (
              <span className="cd-tabs-badge">{item.badge}</span>
            )}
          </button>
        );
      })}
    </div>
  );
};

/* Custom Select Dropdown (Replaces ugly native <select>) */
export interface SelectOption {
  value: string;
  label: string;
}

export const CustomSelect: React.FC<{
  value: string;
  options: SelectOption[];
  onChange: (value: string) => void;
  placeholder?: string;
  className?: string;
  ariaLabel?: string;
}> = ({ value, options, onChange, placeholder = "请选择", className, ariaLabel }) => {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const onClickOutside = (ev: MouseEvent) => {
      if (ref.current && !ref.current.contains(ev.target as Node)) {
        setOpen(false);
      }
    };
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key === "Escape" && !ev.isComposing) {
        ev.preventDefault();
        ev.stopPropagation();
        setOpen(false);
        triggerRef.current?.focus();
      }
    };
    document.addEventListener("mousedown", onClickOutside);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onClickOutside);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const active = options.find((o) => o.value === value);

  const [mounted, setMounted] = useState(open);
  const [visible, setVisible] = useState(open);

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

  return (
    <div ref={ref} className={cn("cd-select-wrap", className)}>
      <button
        ref={triggerRef}
        type="button"
        className={cn("cd-select-trigger", open && "is-open")}
        aria-expanded={open}
        aria-haspopup="listbox"
        aria-label={ariaLabel}
        onClick={() => setOpen((o) => !o)}
      >
        <span className="cd-select-label">{active?.label ?? placeholder}</span>
        <ChevronDown size={14} className={cn("cd-select-chevron", open && "is-open")} />
      </button>
      {mounted && (
        <div
          className="cd-select-popover"
          role="listbox"
          data-open={visible ? "true" : "false"}
        >
          {options.map((opt) => {
            const selected = opt.value === value;
            return (
              <button
                key={opt.value}
                type="button"
                role="option"
                aria-selected={selected}
                className={cn("cd-select-option", selected && "is-selected")}
                onClick={() => {
                  onChange(opt.value);
                  setOpen(false);
                }}
              >
                <span className="cd-select-opt-label">{opt.label}</span>
                {selected && <Check size={14} />}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};

export const Separator: React.FC<{ className?: string }> = ({ className }) => (
  <div className={cn("cd-separator", className)} />
);

export interface CollapsibleSectionCardProps {
  id: string;
  title: React.ReactNode;
  icon?: React.ReactNode;
  badges?: React.ReactNode;
  actions?: React.ReactNode;
  defaultOpen?: boolean;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  className?: string;
  bodyClassName?: string;
  testId?: string;
  "data-testid"?: string;
  ariaLabel?: string;
  "aria-label"?: string;
  children: React.ReactNode;
}

/**
 * Unified collapsible section card matching the "30-60s Spoken Guide" aesthetic:
 * tinted header band + rotating chevron + SmoothCollapse animation.
 * Action buttons sit in a sibling container (never nested inside the toggle button).
 */
export const CollapsibleSectionCard: React.FC<CollapsibleSectionCardProps> = ({
  id,
  title,
  icon,
  badges,
  actions,
  defaultOpen = true,
  open: controlledOpen,
  onOpenChange,
  className,
  bodyClassName,
  testId,
  "data-testid": dataTestId,
  ariaLabel,
  "aria-label": ariaLabelAttr,
  children
}) => {
  const [innerOpen, setInnerOpen] = useState(defaultOpen);
  const isControlled = controlledOpen !== undefined;
  const isOpen = isControlled ? controlledOpen : innerOpen;
  const chevronRef = useRef<HTMLSpanElement>(null);
  const chevronAnimRef = useRef<Animation | null>(null);
  const prevChevronOpenRef = useRef<boolean | null>(null);

  useLayoutEffect(() => {
    const el = chevronRef.current;
    if (!el) return;
    el.style.transition = "none";
    const toTransform = isOpen ? "rotate(90deg)" : "rotate(0deg)";
    if (prevChevronOpenRef.current === null) {
      prevChevronOpenRef.current = isOpen;
      el.style.transform = toTransform;
      return;
    }
    if (prevChevronOpenRef.current === isOpen) return;
    prevChevronOpenRef.current = isOpen;

    const wasAnimating = chevronAnimRef.current !== null;
    const rawTransform = wasAnimating ? getComputedStyle(el).transform : "none";
    const fromTransform =
      rawTransform && rawTransform !== "none"
        ? rawTransform
        : isOpen
          ? "rotate(0deg)"
          : "rotate(90deg)";

    if (chevronAnimRef.current) {
      chevronAnimRef.current.cancel();
      chevronAnimRef.current = null;
    }

    el.style.transform = toTransform;
    if (typeof el.animate !== "function") return;
    const anim = el.animate(
      [{ transform: fromTransform }, { transform: toTransform }],
      {
        duration: 300,
        easing: "cubic-bezier(0.22, 1, 0.36, 1)",
        fill: "none"
      }
    );
    chevronAnimRef.current = anim;
    anim.onfinish = () => {
      if (chevronAnimRef.current === anim) chevronAnimRef.current = null;
    };
    anim.oncancel = () => {
      if (chevronAnimRef.current === anim) chevronAnimRef.current = null;
    };
  }, [isOpen]);

  useEffect(() => {
    return () => {
      if (chevronAnimRef.current) {
        chevronAnimRef.current.cancel();
        chevronAnimRef.current = null;
      }
    };
  }, []);

  const toggle = () => {
    const next = !isOpen;
    if (!isControlled) setInnerOpen(next);
    onOpenChange?.(next);
  };

  return (
    <Card
      className={cn("cd-collapsible-card", className)}
      data-testid={dataTestId ?? testId}
      aria-label={ariaLabelAttr ?? ariaLabel}
    >
      <div className={cn("cd-collapsible-head", isOpen && "is-open")}>
        <button
          type="button"
          className="cd-collapsible-toggle"
          aria-expanded={isOpen}
          aria-controls={id}
          onClick={toggle}
        >
          <span
            ref={chevronRef}
            className="cd-collapse-chevron"
            data-open={isOpen ? "true" : "false"}
          >
            <ChevronRight size={15} />
          </span>
          {icon}
          <span className="cd-collapsible-title">{title}</span>
          {badges && <span className="cd-collapsible-badges">{badges}</span>}
        </button>
        {actions && <div className="cd-collapsible-actions">{actions}</div>}
      </div>
      <SmoothCollapse id={id} open={isOpen}>
        <CardContent className={cn("cd-collapsible-body", bodyClassName)}>
          {children}
        </CardContent>
      </SmoothCollapse>
    </Card>
  );
};

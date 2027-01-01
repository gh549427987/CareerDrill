import React, { useEffect, useRef, useState } from "react";
import { Check, ChevronDown } from "lucide-react";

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
}> = ({ items, activeId, onChange, className }) => (
  <div className={cn("cd-tabs-list", className)} role="tablist">
    {items.map((item) => {
      const active = item.id === activeId;
      return (
        <button
          key={item.id}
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
}> = ({ value, options, onChange, placeholder = "请选择", className }) => {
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

  return (
    <div ref={ref} className={cn("cd-select-wrap", className)}>
      <button
        ref={triggerRef}
        type="button"
        className={cn("cd-select-trigger", open && "is-open")}
        aria-expanded={open}
        aria-haspopup="listbox"
        onClick={() => setOpen((o) => !o)}
      >
        <span className="cd-select-label">{active?.label ?? placeholder}</span>
        <ChevronDown size={14} className={cn("cd-select-chevron", open && "is-open")} />
      </button>
      {open && (
        <div className="cd-select-popover" role="listbox">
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

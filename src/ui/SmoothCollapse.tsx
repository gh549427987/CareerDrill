import React, { useEffect, useState } from "react";

export interface SmoothCollapseProps {
  id?: string;
  open: boolean;
  children: React.ReactNode;
  className?: string;
  /** Optional: unmount inner subtree after close transition finishes to avoid duplicate hidden DOM. */
  unmountWhenClosed?: boolean;
}

/**
 * Smooth grid-template-rows (0fr -> 1fr) collapse primitive.
 * Pairs with trigger buttons carrying aria-expanded={open} and aria-controls={id}.
 */
export const SmoothCollapse: React.FC<SmoothCollapseProps> = ({
  id,
  open,
  children,
  className,
  unmountWhenClosed = false
}) => {
  const [rendered, setRendered] = useState(!unmountWhenClosed || open);

  useEffect(() => {
    if (!unmountWhenClosed) {
      setRendered(true);
      return;
    }
    if (open) {
      setRendered(true);
      return;
    }
    const timer = window.setTimeout(() => setRendered(false), 290);
    return () => window.clearTimeout(timer);
  }, [open, unmountWhenClosed]);

  return (
    <div
      id={id}
      aria-hidden={!open}
      data-open={open ? "true" : "false"}
      className={`cd-smooth-collapse ${className ?? ""}`.trim()}
    >
      <div className="cd-smooth-collapse-inner">
        {rendered ? children : null}
      </div>
    </div>
  );
};

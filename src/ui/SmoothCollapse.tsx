import React from "react";

export interface SmoothCollapseProps {
  id?: string;
  open: boolean;
  children: React.ReactNode;
  className?: string;
}

/**
 * Smooth grid-template-rows (0fr -> 1fr) collapse primitive.
 * Pairs with trigger buttons carrying aria-expanded={open} and aria-controls={id}.
 */
export const SmoothCollapse: React.FC<SmoothCollapseProps> = ({
  id,
  open,
  children,
  className
}) => (
  <div
    id={id}
    aria-hidden={!open}
    data-open={open ? "true" : "false"}
    className={`cd-smooth-collapse ${className ?? ""}`.trim()}
  >
    <div className="cd-smooth-collapse-inner">{children}</div>
  </div>
);

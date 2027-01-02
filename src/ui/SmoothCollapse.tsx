import React, { useLayoutEffect, useRef, useState } from "react";

export interface SmoothCollapseProps {
  id?: string;
  open: boolean;
  children: React.ReactNode;
  className?: string;
  /** Optional: unmount inner subtree after close transition finishes to avoid duplicate hidden DOM. */
  unmountWhenClosed?: boolean;
}

const COLLAPSE_EASING = "cubic-bezier(0.22, 1, 0.36, 1)";
const OPEN_DURATION = 340;
const CLOSE_DURATION = 300;

/**
 * Smooth height/opacity/translate collapse primitive powered by Web Animations API.
 * Interruptible mid-flight on rapid toggles and immune to CSS transition suppression.
 * Pairs with trigger buttons carrying aria-expanded={open} and aria-controls={id}.
 */
export const SmoothCollapse: React.FC<SmoothCollapseProps> = ({
  id,
  open,
  children,
  className,
  unmountWhenClosed = false
}) => {
  const outerRef = useRef<HTMLDivElement>(null);
  const innerRef = useRef<HTMLDivElement>(null);
  const outerAnimRef = useRef<Animation | null>(null);
  const innerAnimRef = useRef<Animation | null>(null);
  const prevOpenRef = useRef<boolean | null>(null);
  const [rendered, setRendered] = useState(!unmountWhenClosed || open);

  const shouldRender = !unmountWhenClosed || open || rendered;

  useLayoutEffect(() => {
    const outer = outerRef.current;
    const inner = innerRef.current;
    if (!outer || !inner) return;

    const cancelAnims = () => {
      if (outerAnimRef.current) {
        outerAnimRef.current.cancel();
        outerAnimRef.current = null;
      }
      if (innerAnimRef.current) {
        innerAnimRef.current.cancel();
        innerAnimRef.current = null;
      }
    };

    const applyOpenRest = () => {
      outer.style.display = "block";
      outer.style.height = "auto";
      outer.style.opacity = "1";
      outer.style.visibility = "visible";
      outer.style.pointerEvents = "auto";
      outer.style.overflow = "";
      inner.style.transform = "translateY(0px)";
    };

    const applyClosedRest = () => {
      outer.style.display = "block";
      outer.style.height = "0px";
      outer.style.opacity = "0";
      outer.style.visibility = "hidden";
      outer.style.pointerEvents = "none";
      outer.style.overflow = "hidden";
      inner.style.transform = "translateY(-8px)";
    };

    if (prevOpenRef.current === null) {
      prevOpenRef.current = open;
      if (open) {
        applyOpenRest();
        if (unmountWhenClosed) setRendered(true);
      } else {
        applyClosedRest();
        if (unmountWhenClosed) setRendered(false);
      }
      return;
    }

    if (prevOpenRef.current === open) return;
    prevOpenRef.current = open;

    if (open && unmountWhenClosed && !rendered) {
      setRendered(true);
    }

    const fromHeight = outer.getBoundingClientRect().height;
    const computedOuter = getComputedStyle(outer);
    const parsedOpacity = parseFloat(computedOuter.opacity);
    const fromOpacity = Number.isFinite(parsedOpacity)
      ? parsedOpacity
      : open
        ? 0
        : 1;
    const rawInnerTransform = getComputedStyle(inner).transform;
    const fromInnerTransform =
      rawInnerTransform && rawInnerTransform !== "none"
        ? rawInnerTransform
        : open
          ? "translateY(-8px)"
          : "translateY(0px)";

    cancelAnims();

    if (typeof outer.animate !== "function") {
      if (open) {
        applyOpenRest();
      } else {
        applyClosedRest();
        if (unmountWhenClosed) setRendered(false);
      }
      return;
    }

    if (open) {
      outer.style.display = "block";
      outer.style.overflow = "hidden";
      outer.style.visibility = "visible";
      outer.style.pointerEvents = "auto";
      outer.style.opacity = "1";
      outer.style.height = "auto";
      const targetHeight = outer.getBoundingClientRect().height;

      if (targetHeight <= 0.5) {
        applyOpenRest();
        return;
      }

      outer.style.height = `${targetHeight}px`;
      inner.style.transform = "translateY(0px)";

      const outerAnim = outer.animate(
        [
          { height: `${fromHeight}px`, opacity: fromOpacity },
          { height: `${targetHeight}px`, opacity: 1 }
        ],
        {
          duration: OPEN_DURATION,
          easing: COLLAPSE_EASING,
          fill: "none"
        }
      );
      const innerAnim = inner.animate(
        [{ transform: fromInnerTransform }, { transform: "translateY(0px)" }],
        {
          duration: OPEN_DURATION,
          easing: COLLAPSE_EASING,
          fill: "none"
        }
      );
      outerAnimRef.current = outerAnim;
      innerAnimRef.current = innerAnim;

      outerAnim.onfinish = () => {
        if (outerAnimRef.current !== outerAnim) return;
        outerAnimRef.current = null;
        innerAnimRef.current = null;
        applyOpenRest();
      };
      outerAnim.oncancel = () => {
        if (outerAnimRef.current === outerAnim) outerAnimRef.current = null;
      };
      innerAnim.oncancel = () => {
        if (innerAnimRef.current === innerAnim) innerAnimRef.current = null;
      };
    } else {
      outer.style.display = "block";
      outer.style.overflow = "hidden";
      outer.style.visibility = "visible";
      outer.style.pointerEvents = "none";
      outer.style.height = "0px";
      outer.style.opacity = "0";
      inner.style.transform = "translateY(-8px)";

      if (fromHeight <= 0.5) {
        applyClosedRest();
        if (unmountWhenClosed) setRendered(false);
        return;
      }

      const outerAnim = outer.animate(
        [
          { height: `${fromHeight}px`, opacity: fromOpacity },
          { height: "0px", opacity: 0 }
        ],
        {
          duration: CLOSE_DURATION,
          easing: COLLAPSE_EASING,
          fill: "none"
        }
      );
      const innerAnim = inner.animate(
        [{ transform: fromInnerTransform }, { transform: "translateY(-8px)" }],
        {
          duration: CLOSE_DURATION,
          easing: COLLAPSE_EASING,
          fill: "none"
        }
      );
      outerAnimRef.current = outerAnim;
      innerAnimRef.current = innerAnim;

      outerAnim.onfinish = () => {
        if (outerAnimRef.current !== outerAnim) return;
        outerAnimRef.current = null;
        innerAnimRef.current = null;
        applyClosedRest();
        if (unmountWhenClosed) setRendered(false);
      };
      outerAnim.oncancel = () => {
        if (outerAnimRef.current === outerAnim) outerAnimRef.current = null;
      };
      innerAnim.oncancel = () => {
        if (innerAnimRef.current === innerAnim) innerAnimRef.current = null;
      };
    }
  }, [open, rendered, unmountWhenClosed]);

  useLayoutEffect(() => {
    return () => {
      if (outerAnimRef.current) {
        outerAnimRef.current.cancel();
        outerAnimRef.current = null;
      }
      if (innerAnimRef.current) {
        innerAnimRef.current.cancel();
        innerAnimRef.current = null;
      }
    };
  }, []);

  return (
    <div
      ref={outerRef}
      id={id}
      aria-hidden={!open}
      data-open={open ? "true" : "false"}
      className={`cd-smooth-collapse ${className ?? ""}`.trim()}
    >
      <div ref={innerRef} className="cd-smooth-collapse-inner">
        {shouldRender ? children : null}
      </div>
    </div>
  );
};

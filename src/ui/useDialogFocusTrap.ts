import { useEffect, useRef } from "react";
import type React from "react";

export interface UseDialogFocusTrapOptions {
  open: boolean;
  containerRef: React.RefObject<HTMLElement | null>;
  onClose: () => void;
  initialFocusRef?: React.RefObject<HTMLElement | null>;
  restoreFocusRef?: React.RefObject<HTMLElement | null>;
}

const FOCUSABLE_SELECTOR = [
  "button:not([disabled])",
  "[href]",
  "input:not([disabled])",
  "select:not([disabled])",
  "textarea:not([disabled])",
  '[tabindex]:not([tabindex="-1"])'
].join(", ");

// Tracks open modal tokens in LIFO order so nested/overlapping dialogs only
// allow the top-most dialog to intercept Tab / Shift+Tab / Escape.
const activeDialogStack: symbol[] = [];

function isHiddenOrDisabled(el: HTMLElement): boolean {
  if (el.hasAttribute("hidden")) return true;
  if (el.getAttribute("aria-hidden") === "true") return true;
  if ((el as HTMLButtonElement).disabled === true) return true;
  return false;
}

function isVisibleFocusable(el: HTMLElement, container: HTMLElement): boolean {
  let curr: HTMLElement | null = el;
  let insideFixed = false;

  while (curr) {
    if (isHiddenOrDisabled(curr)) return false;
    if (typeof window !== "undefined" && typeof window.getComputedStyle === "function") {
      const style = window.getComputedStyle(curr);
      if (style.display === "none" || style.visibility === "hidden") {
        return false;
      }
      if (style.position === "fixed") {
        insideFixed = true;
      }
    }
    if (curr === container) break;
    curr = curr.parentElement;
  }

  if (el.offsetParent === null && !insideFixed) {
    // Allow fixed-position elements or non-layout environments where offsetParent is unavailable
    if (typeof window !== "undefined" && typeof window.getComputedStyle === "function") {
      const pos = window.getComputedStyle(el).position;
      if (pos !== "fixed") return false;
    }
  }

  return true;
}

function getFocusableElements(container: HTMLElement): HTMLElement[] {
  const candidates = Array.from(
    container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)
  );
  return candidates.filter((el) => isVisibleFocusable(el, container));
}

function safeFocus(el: HTMLElement | null | undefined): boolean {
  if (!el || !el.isConnected || typeof el.focus !== "function") {
    return false;
  }
  try {
    el.focus();
    return true;
  } catch {
    return false;
  }
}

export function useDialogFocusTrap(options: UseDialogFocusTrapOptions): void {
  const { open, containerRef, onClose, initialFocusRef, restoreFocusRef } = options;
  const onCloseRef = useRef(onClose);
  const restoreFocusRefHolder = useRef(restoreFocusRef);
  const prevFocusedRef = useRef<HTMLElement | null>(null);
  const wasOpenRef = useRef(false);
  const tokenRef = useRef<symbol>(Symbol("dialog-focus-trap"));

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    restoreFocusRefHolder.current = restoreFocusRef;
  }, [restoreFocusRef]);

  useEffect(() => {
    const token = tokenRef.current;

    if (!open) {
      if (wasOpenRef.current) {
        wasOpenRef.current = false;
        const idx = activeDialogStack.lastIndexOf(token);
        if (idx !== -1) activeDialogStack.splice(idx, 1);

        const fallback = restoreFocusRefHolder.current?.current ?? null;
        const target = prevFocusedRef.current ?? fallback;
        prevFocusedRef.current = null;
        if (!safeFocus(target) && fallback && fallback !== target) {
          safeFocus(fallback);
        }
      }
      return;
    }

    wasOpenRef.current = true;
    const existingIdx = activeDialogStack.lastIndexOf(token);
    if (existingIdx !== -1) activeDialogStack.splice(existingIdx, 1);
    activeDialogStack.push(token);

    prevFocusedRef.current =
      typeof document !== "undefined"
        ? ((document.activeElement as HTMLElement | null) ?? null)
        : null;

    const focusTimer = window.setTimeout(() => {
      const container = containerRef.current;
      if (!container) return;

      const preferred = initialFocusRef?.current ?? null;
      if (preferred && container.contains(preferred) && safeFocus(preferred)) {
        return;
      }

      const focusables = getFocusableElements(container);
      if (focusables.length > 0) {
        safeFocus(focusables[0]);
      } else {
        safeFocus(container);
      }
    }, 0);

    const onKeyDown = (e: KeyboardEvent) => {
      // Only the top-most open dialog handles focus trapping and Escape
      if (
        activeDialogStack.length > 0 &&
        activeDialogStack[activeDialogStack.length - 1] !== token
      ) {
        return;
      }

      const container = containerRef.current;
      if (!container) return;

      if (e.key === "Escape") {
        if (e.isComposing) return;
        // Let nested CustomSelect dropdowns/listboxes handle Escape first instead of closing the dialog
        if (
          typeof container.querySelector === "function" &&
          container.querySelector('.cd-select-popover, [role="listbox"]')
        ) {
          return;
        }
        e.preventDefault();
        e.stopPropagation();
        onCloseRef.current();
        return;
      }

      if (e.key !== "Tab") return;

      const focusables = getFocusableElements(container);
      if (focusables.length === 0) {
        e.preventDefault();
        return;
      }

      const active = document.activeElement as HTMLElement | null;
      const activeIdx = active ? focusables.indexOf(active) : -1;
      const outsideOrContainer =
        !active || !container.contains(active) || active === container;

      if (e.shiftKey) {
        if (outsideOrContainer || activeIdx <= 0) {
          e.preventDefault();
          safeFocus(focusables[focusables.length - 1]);
        }
      } else {
        if (outsideOrContainer || activeIdx === -1 || activeIdx >= focusables.length - 1) {
          e.preventDefault();
          safeFocus(focusables[0]);
        }
      }
    };

    window.addEventListener("keydown", onKeyDown, true);

    return () => {
      window.clearTimeout(focusTimer);
      window.removeEventListener("keydown", onKeyDown, true);
      const idx = activeDialogStack.lastIndexOf(token);
      if (idx !== -1) activeDialogStack.splice(idx, 1);
    };
  }, [open, containerRef, initialFocusRef]);

  // Safety net: restore focus if the dialog component unmounts while still open
  useEffect(() => {
    const token = tokenRef.current;
    return () => {
      const idx = activeDialogStack.lastIndexOf(token);
      if (idx !== -1) activeDialogStack.splice(idx, 1);
      if (wasOpenRef.current) {
        wasOpenRef.current = false;
        const fallback = restoreFocusRefHolder.current?.current ?? null;
        const target = prevFocusedRef.current ?? fallback;
        prevFocusedRef.current = null;
        if (!safeFocus(target) && fallback && fallback !== target) {
          safeFocus(fallback);
        }
      }
    };
  }, []);
}

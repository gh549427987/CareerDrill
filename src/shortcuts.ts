export type ShortcutTabId =
  | "learn"
  | "studio"
  | "mock"
  | "history"
  | "bank"
  | "analytics"
  | "inbox"
  | "english";

export const ALT_TAB_ORDER: readonly ShortcutTabId[] = [
  "studio",
  "english",
  "mock",
  "history",
  "bank",
  "analytics",
  "inbox"
];

export interface ShortcutDefinition {
  id: string;
  keys: string;
  label: string;
  group: "助手与弹窗" | "作答效率" | "视图导航";
  note?: string;
}

export const SHORTCUT_DEFINITIONS: readonly ShortcutDefinition[] = [
  {
    id: "coach-orb",
    keys: "Ctrl/Cmd + K",
    label: "展开 / 收起 AI 教练悬浮球",
    group: "助手与弹窗",
    note: "输入框聚焦时也生效"
  },
  {
    id: "shortcuts",
    keys: "?",
    label: "打开 / 关闭快捷键速查",
    group: "助手与弹窗",
    note: "输入框聚焦时自动屏蔽"
  },
  {
    id: "escape",
    keys: "Esc",
    label: "按层级关闭最顶层浮层",
    group: "助手与弹窗",
    note: "速查弹窗 → 考前一页纸 → 演进对比 → AI 教练面板"
  },
  {
    id: "submit",
    keys: "Ctrl/Cmd + Enter",
    label: "提交当前作答 / 追问评分",
    group: "作答效率"
  },
  {
    id: "next-q",
    keys: "Alt + N",
    label: "跳到下一题",
    group: "作答效率"
  },
  {
    id: "toggle-hint",
    keys: "Alt + H",
    label: "切换当前题「不剧透破题提示」",
    group: "作答效率"
  },
  {
    id: "tab-1",
    keys: "Alt + 1",
    label: "刷题工作台",
    group: "视图导航"
  },
  {
    id: "tab-2",
    keys: "Alt + 2",
    label: "外企英语",
    group: "视图导航"
  },
  {
    id: "tab-3",
    keys: "Alt + 3",
    label: "模拟面试",
    group: "视图导航"
  },
  {
    id: "tab-4",
    keys: "Alt + 4",
    label: "作答记录",
    group: "视图导航"
  },
  {
    id: "tab-5",
    keys: "Alt + 5",
    label: "题库总览",
    group: "视图导航"
  },
  {
    id: "tab-6",
    keys: "Alt + 6",
    label: "数据仪表盘",
    group: "视图导航"
  },
  {
    id: "tab-7",
    keys: "Alt + 7",
    label: "经验与校准",
    group: "视图导航"
  }
];

export interface EditableLikeTarget {
  tagName?: string;
  isContentEditable?: boolean;
  getAttribute?: (name: string) => string | null;
  closest?: (selector: string) => unknown;
}

export interface ShortcutKeyInput {
  key: string;
  code?: string;
  keyCode?: number;
  ctrlKey?: boolean;
  metaKey?: boolean;
  altKey?: boolean;
  shiftKey?: boolean;
  isComposing?: boolean;
  target?: unknown;
}

export interface ShortcutContext {
  availableTabs?: readonly string[];
  shortcutDialogOpen?: boolean;
  cheatSheetDialogOpen?: boolean;
  diffDialogOpen?: boolean;
  coachOrbOpen?: boolean;
}

export type ShortcutAction =
  | { type: "toggle-shortcuts" }
  | { type: "toggle-coach-orb" }
  | {
      type: "close-top-layer";
      layer: "shortcuts" | "cheat-sheet" | "diff" | "coach-orb";
    }
  | { type: "submit-active" }
  | { type: "next-question" }
  | { type: "toggle-blind-hint" }
  | { type: "switch-tab"; tab: ShortcutTabId };

/**
 * Returns true if the event target is an editable text entry control where
 * bare single-key shortcuts like "?" must NEVER hijack typing.
 */
export function isEditableTarget(target: unknown): boolean {
  if (!target || typeof target !== "object") return false;
  const el = target as EditableLikeTarget;

  const tag = typeof el.tagName === "string" ? el.tagName.toUpperCase() : "";
  if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") {
    return true;
  }

  if (el.isContentEditable === true) {
    return true;
  }

  if (typeof el.getAttribute === "function") {
    const ce = el.getAttribute("contenteditable");
    if (ce !== null && ce !== undefined) {
      const norm = String(ce).toLowerCase();
      if (norm === "" || norm === "true" || norm === "plaintext-only") {
        return true;
      }
    }
    const role = el.getAttribute("role");
    if (typeof role === "string" && role.toLowerCase() === "textbox") {
      return true;
    }
  }

  if (typeof el.closest === "function") {
    try {
      const hit = el.closest(
        'input, textarea, select, [contenteditable="true"], [contenteditable=""], [role="textbox"]'
      );
      if (hit) return true;
    } catch {
      // ignore selector issues on mock objects
    }
  }

  return false;
}

/**
 * Returns true for Ctrl/Cmd + Enter (including NumpadEnter, LF "\n", and keyCode 13)
 * while ignoring IME composition and AltGr/Alt combinations.
 */
export function isCtrlOrMetaEnter(event: ShortcutKeyInput): boolean {
  if (event.isComposing) return false;
  const ctrlOrMeta = Boolean(event.ctrlKey || event.metaKey);
  if (!ctrlOrMeta || Boolean(event.altKey)) return false;
  const key = String(event.key ?? "");
  const code = String(event.code ?? "");
  return (
    key === "Enter" ||
    key === "\n" ||
    code === "Enter" ||
    code === "NumpadEnter" ||
    event.keyCode === 13
  );
}

/**
 * Pure keyboard shortcut resolver with strict focus safety and Escape layering.
 */
export function resolveShortcutAction(
  event: ShortcutKeyInput,
  ctx: ShortcutContext = {}
): ShortcutAction | null {
  if (event.isComposing) return null;
  const key = String(event.key ?? "");
  const ctrlOrMeta = Boolean(event.ctrlKey || event.metaKey);
  const alt = Boolean(event.altKey);

  // 1. Escape closes strictly the single top-most floating layer.
  if (key === "Escape") {
    if (ctx.shortcutDialogOpen) {
      return { type: "close-top-layer", layer: "shortcuts" };
    }
    if (ctx.cheatSheetDialogOpen) {
      return { type: "close-top-layer", layer: "cheat-sheet" };
    }
    if (ctx.diffDialogOpen) {
      return { type: "close-top-layer", layer: "diff" };
    }
    if (ctx.coachOrbOpen) {
      return { type: "close-top-layer", layer: "coach-orb" };
    }
    return null;
  }

  // 2. Ctrl/Cmd + K toggles AI Coach Orb even inside textareas.
  if (ctrlOrMeta && !alt && key.toLowerCase() === "k") {
    return { type: "toggle-coach-orb" };
  }

  // 3. Ctrl/Cmd + Enter submits active composer.
  if (isCtrlOrMetaEnter(event)) {
    return { type: "submit-active" };
  }

  // 4. Alt navigation & quick drill shortcuts.
  if (alt && !ctrlOrMeta) {
    const lower = key.toLowerCase();
    if (lower === "n") {
      return { type: "next-question" };
    }
    if (lower === "h") {
      return { type: "toggle-blind-hint" };
    }
    if (key >= "1" && key <= "7") {
      const idx = Number(key) - 1;
      const tab = ALT_TAB_ORDER[idx];
      if (!tab) return null;
      const allowed = ctx.availableTabs ?? ALT_TAB_ORDER;
      if (idx >= allowed.length || !allowed.includes(tab)) {
        return null;
      }
      return { type: "switch-tab", tab };
    }
    return null;
  }

  // 5. Bare "?" opens ShortcutCheatDialog only outside editable controls.
  if (key === "?" && !ctrlOrMeta && !alt) {
    if (isEditableTarget(event.target)) return null;
    return { type: "toggle-shortcuts" };
  }

  return null;
}

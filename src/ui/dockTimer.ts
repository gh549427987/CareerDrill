export const DOCK_AUTO_COLLAPSE_SUCCESS_MS = 15_000;
export const DOCK_AUTO_COLLAPSE_ERROR_MS = 30_000;

export interface DockTaskCounts {
  running: number;
  queued: number;
  done: number;
  error: number;
}

export interface DockTimerClock {
  now(): number;
  setTimeout(fn: () => void, ms: number): unknown;
  clearTimeout(handle: unknown): void;
}

export interface DockTimerSnapshot {
  active: boolean;
  paused: boolean;
  remainingMs: number;
  totalMs: number;
}

/**
 * Pure TTL delay resolver for TaskQueueDock auto-collapse:
 * - Any running/queued task -> null (never auto-collapse)
 * - No finished tasks -> null
 * - At least one failed task -> 30000ms
 * - All finished cleanly -> 15000ms
 */
export function computeDockAutoCollapseDelayMs(
  counts: DockTaskCounts
): number | null {
  if (counts.running > 0 || counts.queued > 0) return null;
  if (counts.done + counts.error === 0) return null;
  if (counts.error > 0) return DOCK_AUTO_COLLAPSE_ERROR_MS;
  return DOCK_AUTO_COLLAPSE_SUCCESS_MS;
}

const DEFAULT_CLOCK: DockTimerClock = {
  now: () => Date.now(),
  setTimeout: (fn, ms) => setTimeout(fn, ms),
  clearTimeout: (handle) => clearTimeout(handle as ReturnType<typeof setTimeout>)
};

/**
 * Injectable-clock TTL timer supporting pause-on-hover/focus, resume, and cancel.
 * Zero DOM dependencies so Node tests can verify exact millisecond behavior.
 */
export class DockTtlTimer {
  private readonly onExpire: () => void;
  private readonly clock: DockTimerClock;
  private readonly onChange?: (snapshot: DockTimerSnapshot) => void;

  private handle: unknown = null;
  private active = false;
  private paused = false;
  private totalMs = 0;
  private remainingMs = 0;
  private deadlineMs = 0;

  constructor(
    onExpire: () => void,
    clock: DockTimerClock = DEFAULT_CLOCK,
    onChange?: (snapshot: DockTimerSnapshot) => void
  ) {
    this.onExpire = onExpire;
    this.clock = clock;
    this.onChange = onChange;
  }

  private clearHandle(): void {
    if (this.handle !== null) {
      this.clock.clearTimeout(this.handle);
      this.handle = null;
    }
  }

  private emit(): void {
    this.onChange?.(this.getSnapshot());
  }

  private schedule(delayMs: number): void {
    this.clearHandle();
    const safeDelay = Math.max(0, delayMs);
    this.remainingMs = safeDelay;
    this.deadlineMs = this.clock.now() + safeDelay;
    this.handle = this.clock.setTimeout(() => {
      this.handle = null;
      this.active = false;
      this.paused = false;
      this.remainingMs = 0;
      this.deadlineMs = 0;
      this.emit();
      this.onExpire();
    }, safeDelay);
  }

  start(delayMs: number): void {
    if (!Number.isFinite(delayMs) || delayMs <= 0) {
      this.cancel();
      return;
    }
    this.active = true;
    this.paused = false;
    this.totalMs = delayMs;
    this.schedule(delayMs);
    this.emit();
  }

  pause(): void {
    if (!this.active || this.paused) return;
    this.remainingMs = Math.max(0, this.deadlineMs - this.clock.now());
    this.clearHandle();
    this.paused = true;
    this.emit();
  }

  resume(): void {
    if (!this.active || !this.paused) return;
    this.paused = false;
    if (this.remainingMs <= 0) {
      this.active = false;
      this.remainingMs = 0;
      this.deadlineMs = 0;
      this.emit();
      this.onExpire();
      return;
    }
    this.schedule(this.remainingMs);
    this.emit();
  }

  cancel(): void {
    const hadState = this.active || this.handle !== null || this.paused;
    this.clearHandle();
    this.active = false;
    this.paused = false;
    this.totalMs = 0;
    this.remainingMs = 0;
    this.deadlineMs = 0;
    if (hadState) this.emit();
  }

  getSnapshot(): DockTimerSnapshot {
    if (!this.active) {
      return { active: false, paused: false, remainingMs: 0, totalMs: 0 };
    }
    const remainingMs = this.paused
      ? this.remainingMs
      : Math.max(0, this.deadlineMs - this.clock.now());
    return {
      active: true,
      paused: this.paused,
      remainingMs,
      totalMs: this.totalMs
    };
  }
}

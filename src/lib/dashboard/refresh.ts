import { REPORT_TIMEZONE } from "@/lib/validations/reports";

export const AUTO_REFRESH_INTERVAL_MS = 60_000;
export const REFRESH_WATCHDOG_MS = 15_000;

/**
 * Formats an ISO timestamp strictly in Asia/Jakarta (WIB) as `HH:mm:ss`
 * so SSR and client hydration produce identical output regardless of host timezone.
 */
export function formatUpdatedTimeWib(isoString: string): string {
  const parsed = new Date(isoString);
  if (Number.isNaN(parsed.getTime())) {
    return "—";
  }

  return new Intl.DateTimeFormat("en-GB", {
    timeZone: REPORT_TIMEZONE,
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  }).format(parsed);
}

/**
 * Computes milliseconds remaining until the next scheduled refresh.
 * Returns 0 when the interval has already elapsed.
 */
export function computeNextRefreshDelayMs(
  lastUpdatedMs: number,
  nowMs: number,
  intervalMs: number = AUTO_REFRESH_INTERVAL_MS
): number {
  if (!Number.isFinite(lastUpdatedMs) || !Number.isFinite(nowMs)) {
    return intervalMs;
  }
  const elapsed = Math.max(0, nowMs - lastUpdatedMs);
  return Math.max(0, intervalMs - elapsed);
}

export interface RefreshEligibilityInput {
  isVisible: boolean;
  isAutoEnabled: boolean;
  isOnline: boolean;
  isRefreshing: boolean;
  lastUpdatedMs: number;
  nowMs: number;
  intervalMs?: number;
}

/**
 * Determines whether returning to a visible tab should trigger an immediate refresh.
 */
export function shouldRefreshOnVisibilityResume(
  input: RefreshEligibilityInput
): boolean {
  if (
    !input.isVisible ||
    !input.isAutoEnabled ||
    !input.isOnline ||
    input.isRefreshing
  ) {
    return false;
  }

  return (
    computeNextRefreshDelayMs(
      input.lastUpdatedMs,
      input.nowMs,
      input.intervalMs ?? AUTO_REFRESH_INTERVAL_MS
    ) === 0
  );
}

export interface VisibilityTarget {
  readonly visibilityState: string;
  addEventListener(type: "visibilitychange", listener: () => void): void;
  removeEventListener(type: "visibilitychange", listener: () => void): void;
}

export interface VisibilitySchedulerOptions {
  target: VisibilityTarget;
  intervalMs?: number;
  getNowMs?: () => number;
  getLastUpdatedMs: () => number;
  isAutoEnabled: () => boolean;
  isOnline: () => boolean;
  isRefreshing: () => boolean;
  onRefresh: () => void;
}

/**
 * Visibility-aware single-timer refresh scheduler.
 * - Pauses (clears timer) immediately when the tab becomes hidden.
 * - On visibility resume, refreshes immediately iff >= intervalMs elapsed;
 *   otherwise schedules only the remaining delay.
 * - Guarantees deterministic timer and listener cleanup on dispose().
 */
export function createVisibilityRefreshScheduler(
  options: VisibilitySchedulerOptions
): { schedule: () => void; clear: () => void; dispose: () => void } {
  const intervalMs = options.intervalMs ?? AUTO_REFRESH_INTERVAL_MS;
  const getNowMs = options.getNowMs ?? (() => Date.now());
  let timerId: ReturnType<typeof setTimeout> | null = null;
  let disposed = false;

  function clear(): void {
    if (timerId !== null) {
      clearTimeout(timerId);
      timerId = null;
    }
  }

  function schedule(): void {
    clear();
    if (disposed) return;
    if (!options.isAutoEnabled()) return;
    if (options.target.visibilityState !== "visible") return;

    const delayMs = computeNextRefreshDelayMs(
      options.getLastUpdatedMs(),
      getNowMs(),
      intervalMs
    );

    timerId = setTimeout(() => {
      timerId = null;
      if (disposed) return;
      if (
        options.target.visibilityState === "visible" &&
        options.isAutoEnabled() &&
        options.isOnline() &&
        !options.isRefreshing()
      ) {
        options.onRefresh();
      }
    }, delayMs);
  }

  function handleVisibilityChange(): void {
    if (disposed) return;

    if (options.target.visibilityState !== "visible") {
      clear();
      return;
    }

    const shouldTriggerNow = shouldRefreshOnVisibilityResume({
      isVisible: true,
      isAutoEnabled: options.isAutoEnabled(),
      isOnline: options.isOnline(),
      isRefreshing: options.isRefreshing(),
      lastUpdatedMs: options.getLastUpdatedMs(),
      nowMs: getNowMs(),
      intervalMs,
    });

    if (shouldTriggerNow) {
      clear();
      options.onRefresh();
    } else {
      schedule();
    }
  }

  options.target.addEventListener("visibilitychange", handleVisibilityChange);
  schedule();

  function dispose(): void {
    disposed = true;
    clear();
    options.target.removeEventListener(
      "visibilitychange",
      handleVisibilityChange
    );
  }

  return { schedule, clear, dispose };
}

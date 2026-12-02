import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  AUTO_REFRESH_INTERVAL_MS,
  computeNextRefreshDelayMs,
  createVisibilityRefreshScheduler,
  formatUpdatedTimeWib,
  shouldRefreshOnVisibilityResume,
  type VisibilityTarget,
} from "@/lib/dashboard/refresh";

function createFakeVisibilityTarget(initialState: "visible" | "hidden" = "visible") {
  let state: "visible" | "hidden" = initialState;
  const listeners = new Set<() => void>();

  const target: VisibilityTarget = {
    get visibilityState() {
      return state;
    },
    addEventListener(_type, listener) {
      listeners.add(listener);
    },
    removeEventListener(_type, listener) {
      listeners.delete(listener);
    },
  };

  return {
    target,
    listenerCount: () => listeners.size,
    setState(next: "visible" | "hidden") {
      state = next;
      for (const listener of listeners) {
        listener();
      }
    },
  };
}

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

describe("Dashboard Refresh Helpers — Timing & WIB Formatting", () => {
  it("formats timestamps deterministically in Asia/Jakarta (WIB) across UTC midnight", () => {
    // 2025-07-01 17:15:05Z => 2025-07-02 00:15:05 WIB
    expect(formatUpdatedTimeWib("2025-07-01T17:15:05.000Z")).toBe("00:15:05");
    // 2025-07-02 01:00:00Z => 2025-07-02 08:00:00 WIB
    expect(formatUpdatedTimeWib("2025-07-02T01:00:00.000Z")).toBe("08:00:00");
    expect(formatUpdatedTimeWib("not-a-timestamp")).toBe("—");
  });

  it("computes full 60s delay, partial remaining delay, and 0 when elapsed", () => {
    const base = 1_700_000_000_000;
    expect(computeNextRefreshDelayMs(base, base)).toBe(AUTO_REFRESH_INTERVAL_MS);
    expect(computeNextRefreshDelayMs(base, base + 25_000)).toBe(35_000);
    expect(computeNextRefreshDelayMs(base, base + 60_000)).toBe(0);
    expect(computeNextRefreshDelayMs(base, base + 95_000)).toBe(0);
  });

  it("evaluates visibility resume eligibility across paused, offline, in-flight, and elapsed states", () => {
    const base = 1_700_000_000_000;

    // Eligible: visible + auto + online + idle + >= 60s elapsed
    expect(
      shouldRefreshOnVisibilityResume({
        isVisible: true,
        isAutoEnabled: true,
        isOnline: true,
        isRefreshing: false,
        lastUpdatedMs: base,
        nowMs: base + 60_000,
      })
    ).toBe(true);

    // Not elapsed yet (< 60s)
    expect(
      shouldRefreshOnVisibilityResume({
        isVisible: true,
        isAutoEnabled: true,
        isOnline: true,
        isRefreshing: false,
        lastUpdatedMs: base,
        nowMs: base + 40_000,
      })
    ).toBe(false);

    // Hidden / paused / offline / in-flight must all return false
    expect(
      shouldRefreshOnVisibilityResume({
        isVisible: false,
        isAutoEnabled: true,
        isOnline: true,
        isRefreshing: false,
        lastUpdatedMs: base,
        nowMs: base + 120_000,
      })
    ).toBe(false);
    expect(
      shouldRefreshOnVisibilityResume({
        isVisible: true,
        isAutoEnabled: false,
        isOnline: true,
        isRefreshing: false,
        lastUpdatedMs: base,
        nowMs: base + 120_000,
      })
    ).toBe(false);
    expect(
      shouldRefreshOnVisibilityResume({
        isVisible: true,
        isAutoEnabled: true,
        isOnline: false,
        isRefreshing: false,
        lastUpdatedMs: base,
        nowMs: base + 120_000,
      })
    ).toBe(false);
    expect(
      shouldRefreshOnVisibilityResume({
        isVisible: true,
        isAutoEnabled: true,
        isOnline: true,
        isRefreshing: true,
        lastUpdatedMs: base,
        nowMs: base + 120_000,
      })
    ).toBe(false);
  });
});

describe("Dashboard Visibility Refresh Scheduler — Polling, Resume & Cleanup", () => {
  it("triggers after 60s when visible, pauses when hidden, and refreshes immediately on resume after >= 60s", () => {
    let now = 1_700_000_000_000;
    const lastUpdated = now;
    const vis = createFakeVisibilityTarget("visible");
    const onRefresh = vi.fn();

    const scheduler = createVisibilityRefreshScheduler({
      target: vis.target,
      getNowMs: () => now,
      getLastUpdatedMs: () => lastUpdated,
      isAutoEnabled: () => true,
      isOnline: () => true,
      isRefreshing: () => false,
      onRefresh,
    });

    // Advance 30s -> should NOT fire yet
    now += 30_000;
    vi.advanceTimersByTime(30_000);
    expect(onRefresh).not.toHaveBeenCalled();

    // Hide tab -> timer cleared, advancing 90s while hidden must NOT fire
    vis.setState("hidden");
    now += 90_000;
    vi.advanceTimersByTime(90_000);
    expect(onRefresh).not.toHaveBeenCalled();

    // Return to visible after >= 60s elapsed -> fires immediately once
    vis.setState("visible");
    expect(onRefresh).toHaveBeenCalledTimes(1);

    scheduler.dispose();
  });

  it("schedules only the remaining delay when returning to visible before 60s elapsed", () => {
    let now = 1_700_000_000_000;
    const lastUpdated = now;
    const vis = createFakeVisibilityTarget("visible");
    const onRefresh = vi.fn();

    const scheduler = createVisibilityRefreshScheduler({
      target: vis.target,
      getNowMs: () => now,
      getLastUpdatedMs: () => lastUpdated,
      isAutoEnabled: () => true,
      isOnline: () => true,
      isRefreshing: () => false,
      onRefresh,
    });

    // Hide at t=0, return at t=40s -> 20s remaining
    vis.setState("hidden");
    now += 40_000;
    vis.setState("visible");
    expect(onRefresh).not.toHaveBeenCalled();

    now += 19_000;
    vi.advanceTimersByTime(19_000);
    expect(onRefresh).not.toHaveBeenCalled();

    now += 1_000;
    vi.advanceTimersByTime(1_000);
    expect(onRefresh).toHaveBeenCalledTimes(1);

    scheduler.dispose();
  });

  it("blocks automatic triggers while paused, offline, or in-flight and cleans up listeners/timers on dispose", () => {
    const now = 1_700_000_000_000;
    const vis = createFakeVisibilityTarget("visible");
    const onRefresh = vi.fn();
    let autoEnabled = true;
    let online = true;
    let refreshing = true;

    const scheduler = createVisibilityRefreshScheduler({
      target: vis.target,
      getNowMs: () => now,
      getLastUpdatedMs: () => now,
      isAutoEnabled: () => autoEnabled,
      isOnline: () => online,
      isRefreshing: () => refreshing,
      onRefresh,
    });

    expect(vis.listenerCount()).toBe(1);

    // Timer fires while in-flight -> must NOT trigger overlapping refresh
    vi.advanceTimersByTime(AUTO_REFRESH_INTERVAL_MS);
    expect(onRefresh).not.toHaveBeenCalled();

    // Offline -> must NOT trigger
    refreshing = false;
    online = false;
    scheduler.schedule();
    vi.advanceTimersByTime(AUTO_REFRESH_INTERVAL_MS);
    expect(onRefresh).not.toHaveBeenCalled();

    // Paused -> must NOT trigger
    online = true;
    autoEnabled = false;
    scheduler.schedule();
    vi.advanceTimersByTime(AUTO_REFRESH_INTERVAL_MS);
    expect(onRefresh).not.toHaveBeenCalled();

    // Dispose removes listener and cancels pending timers cleanly
    autoEnabled = true;
    scheduler.schedule();
    scheduler.dispose();
    expect(vis.listenerCount()).toBe(0);
    vi.advanceTimersByTime(AUTO_REFRESH_INTERVAL_MS);
    expect(onRefresh).not.toHaveBeenCalled();
  });

  it("recovers cleanly after an offline period once connectivity returns", () => {
    let now = 1_700_000_000_000;
    const lastUpdated = now;
    const vis = createFakeVisibilityTarget("visible");
    const onRefresh = vi.fn();
    let online = false;

    const scheduler = createVisibilityRefreshScheduler({
      target: vis.target,
      getNowMs: () => now,
      getLastUpdatedMs: () => lastUpdated,
      isAutoEnabled: () => true,
      isOnline: () => online,
      isRefreshing: () => false,
      onRefresh,
    });

    // 60s elapses while offline -> no request fired
    now += AUTO_REFRESH_INTERVAL_MS;
    vi.advanceTimersByTime(AUTO_REFRESH_INTERVAL_MS);
    expect(onRefresh).not.toHaveBeenCalled();

    // Reconnect while visible after >= 60s elapsed -> eligible for immediate refresh
    online = true;
    expect(
      shouldRefreshOnVisibilityResume({
        isVisible: vis.target.visibilityState === "visible",
        isAutoEnabled: true,
        isOnline: online,
        isRefreshing: false,
        lastUpdatedMs: lastUpdated,
        nowMs: now,
      })
    ).toBe(true);

    // Rescheduling after reconnect while < 60s elapsed schedules remaining time cleanly
    scheduler.schedule();
    vi.advanceTimersByTime(0);
    expect(onRefresh).toHaveBeenCalledTimes(1);

    scheduler.dispose();
  });
});

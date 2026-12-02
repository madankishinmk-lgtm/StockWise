"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useTransition,
} from "react";
import { useRouter } from "next/navigation";
import {
  AUTO_REFRESH_INTERVAL_MS,
  createVisibilityRefreshScheduler,
  formatUpdatedTimeWib,
  REFRESH_WATCHDOG_MS,
  shouldRefreshOnVisibilityResume,
} from "@/lib/dashboard/refresh";
import { cn } from "@/lib/utils";

interface DashboardRefreshControlsProps {
  lastUpdatedIso: string;
}

function parseIsoMs(iso: string): number {
  const ms = Date.parse(iso);
  return Number.isFinite(ms) ? ms : Date.now();
}

export function DashboardRefreshControls({
  lastUpdatedIso,
}: DashboardRefreshControlsProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [autoEnabled, setAutoEnabled] = useState(true);
  const [refreshError, setRefreshError] = useState<string | null>(null);

  // Synchronous concurrency guards coordinated with React transition state.
  // `isLockedRef` is acquired synchronously before startTransition and is NEVER
  // released while `isPendingRef.current` remains true.
  const isLockedRef = useRef(false);
  const isPendingRef = useRef(false);
  const wasPendingRef = useRef(false);
  const autoEnabledRef = useRef(autoEnabled);
  const lastUpdatedIsoRef = useRef(lastUpdatedIso);
  const lastUpdatedMsRef = useRef<number>(parseIsoMs(lastUpdatedIso));
  const baselineIsoOnRefreshRef = useRef<string | null>(null);
  const watchdogTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const schedulerRef = useRef<ReturnType<
    typeof createVisibilityRefreshScheduler
  > | null>(null);

  useEffect(() => {
    isPendingRef.current = isPending;
  }, [isPending]);

  useEffect(() => {
    autoEnabledRef.current = autoEnabled;
  }, [autoEnabled]);

  const clearWatchdog = useCallback(() => {
    if (watchdogTimerRef.current !== null) {
      clearTimeout(watchdogTimerRef.current);
      watchdogTimerRef.current = null;
    }
  }, []);

  const triggerRefresh = useCallback(() => {
    // Prevent overlapping manual and automatic refresh requests.
    if (isLockedRef.current || isPendingRef.current) {
      return;
    }

    if (typeof navigator !== "undefined" && navigator.onLine === false) {
      setRefreshError(
        "Offline — unable to refresh. Check your connection and retry."
      );
      return;
    }

    schedulerRef.current?.clear();
    clearWatchdog();

    isLockedRef.current = true;
    baselineIsoOnRefreshRef.current = lastUpdatedIsoRef.current;
    setRefreshError(null);

    // Watchdog surfaces a retryable error if refresh stalls, without releasing
    // the lock while the underlying React transition is still pending.
    watchdogTimerRef.current = setTimeout(() => {
      watchdogTimerRef.current = null;
      if (isPendingRef.current) {
        setRefreshError(
          "Refresh is taking longer than expected. Waiting for the current request to finish."
        );
      } else {
        isLockedRef.current = false;
        setRefreshError(
          "Refresh did not complete. Click Refresh to try again."
        );
      }
    }, REFRESH_WATCHDOG_MS);

    startTransition(() => {
      router.refresh();
    });
  }, [clearWatchdog, router]);

  // Handle server refresh completion when `lastUpdatedIso` advances.
  useEffect(() => {
    if (lastUpdatedIso !== lastUpdatedIsoRef.current) {
      lastUpdatedIsoRef.current = lastUpdatedIso;
      lastUpdatedMsRef.current = parseIsoMs(lastUpdatedIso);
      baselineIsoOnRefreshRef.current = null;
      clearWatchdog();
      if (!isPendingRef.current) {
        isLockedRef.current = false;
      }
      setRefreshError(null);
      schedulerRef.current?.schedule();
    }
  }, [lastUpdatedIso, clearWatchdog]);

  // Coordinate lock release when React transition settles.
  useEffect(() => {
    if (wasPendingRef.current && !isPending) {
      clearWatchdog();
      isLockedRef.current = false;

      if (
        baselineIsoOnRefreshRef.current !== null &&
        baselineIsoOnRefreshRef.current === lastUpdatedIsoRef.current
      ) {
        setRefreshError(
          "Unable to confirm updated data. Click Refresh to retry."
        );
      } else {
        setRefreshError(null);
      }

      baselineIsoOnRefreshRef.current = null;
      schedulerRef.current?.schedule();
    }
    wasPendingRef.current = isPending;
  }, [isPending, clearWatchdog]);

  // Visibility-aware 60-second automatic refresh lifecycle with guaranteed cleanup.
  useEffect(() => {
    if (typeof document === "undefined") {
      return;
    }

    const scheduler = createVisibilityRefreshScheduler({
      target: document,
      intervalMs: AUTO_REFRESH_INTERVAL_MS,
      getLastUpdatedMs: () => lastUpdatedMsRef.current,
      isAutoEnabled: () => autoEnabledRef.current,
      isOnline: () =>
        typeof navigator === "undefined" ? true : navigator.onLine !== false,
      isRefreshing: () => isLockedRef.current || isPendingRef.current,
      onRefresh: triggerRefresh,
    });

    schedulerRef.current = scheduler;

    function handleOnline(): void {
      setRefreshError(null);
      const shouldTriggerNow = shouldRefreshOnVisibilityResume({
        isVisible: document.visibilityState === "visible",
        isAutoEnabled: autoEnabledRef.current,
        isOnline: true,
        isRefreshing: isLockedRef.current || isPendingRef.current,
        lastUpdatedMs: lastUpdatedMsRef.current,
        nowMs: Date.now(),
        intervalMs: AUTO_REFRESH_INTERVAL_MS,
      });

      if (shouldTriggerNow) {
        triggerRefresh();
      } else {
        scheduler.schedule();
      }
    }

    if (typeof window !== "undefined") {
      window.addEventListener("online", handleOnline);
    }

    return () => {
      if (typeof window !== "undefined") {
        window.removeEventListener("online", handleOnline);
      }
      scheduler.dispose();
      schedulerRef.current = null;
      clearWatchdog();
    };
  }, [triggerRefresh, clearWatchdog]);

  // Reschedule or clear timer immediately when user toggles Auto On / Paused.
  useEffect(() => {
    if (autoEnabled) {
      schedulerRef.current?.schedule();
    } else {
      schedulerRef.current?.clear();
    }
  }, [autoEnabled]);

  const formattedWib = formatUpdatedTimeWib(lastUpdatedIso);

  return (
    <div className="flex flex-col items-start gap-1.5 sm:items-end">
      <div className="flex flex-wrap items-center gap-2">
        <span
          className="text-xs text-[var(--color-text-muted)]"
          aria-live="polite"
        >
          Updated {formattedWib} WIB
        </span>

        <button
          type="button"
          onClick={() => setAutoEnabled((prev) => !prev)}
          aria-pressed={autoEnabled}
          className={cn(
            "rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors",
            autoEnabled
              ? "border-[var(--color-border)] bg-[var(--color-surface-secondary)] text-[var(--color-text-secondary)] hover:bg-[var(--color-amber-50)]"
              : "border-yellow-200 bg-yellow-50 text-yellow-800 hover:bg-yellow-100"
          )}
        >
          {autoEnabled ? "Auto: On (60s)" : "Auto: Paused"}
        </button>

        <button
          type="button"
          onClick={triggerRefresh}
          disabled={isPending}
          className="rounded-lg border border-[var(--color-border)] bg-white px-3 py-1 text-xs font-medium text-[var(--color-text-primary)] shadow-xs transition-colors hover:border-[var(--color-amber-300)] hover:bg-[var(--color-amber-50)] disabled:cursor-not-allowed disabled:opacity-60"
        >
          {isPending ? "Refreshing…" : "Refresh"}
        </button>
      </div>

      {refreshError && (
        <p
          role="alert"
          className="rounded-md border border-red-200 bg-red-50 px-2.5 py-1 text-[11px] text-red-700"
        >
          {refreshError}
        </p>
      )}
    </div>
  );
}

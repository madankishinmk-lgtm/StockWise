"use client";

import { useState } from "react";
import {
  detectDatePreset,
  formatCalendarDate,
  getPresetDateRange,
  REPORT_DATE_PRESETS,
  type ReportDatePresetKey,
  type ReportDateRange,
} from "@/lib/reports/dates";
import { validateReportDateRange } from "@/lib/validations/reports";
import { cn } from "@/lib/utils";

interface DateRangeBarProps {
  activeRange: ReportDateRange;
  todayIso: string;
  isPending: boolean;
  onApplyRange: (range: ReportDateRange) => void;
  onRefresh: () => void;
}

export function DateRangeBar({
  activeRange,
  todayIso,
  isPending,
  onApplyRange,
  onRefresh,
}: DateRangeBarProps) {
  const [draftStart, setDraftStart] = useState(activeRange.startDate);
  const [draftEnd, setDraftEnd] = useState(activeRange.endDate);
  const [validationError, setValidationError] = useState<string | null>(null);

  const activePreset: ReportDatePresetKey = detectDatePreset(
    activeRange,
    todayIso
  );

  function handlePresetClick(
    presetKey: Exclude<ReportDatePresetKey, "custom">
  ) {
    const next = getPresetDateRange(presetKey, todayIso);
    setDraftStart(next.startDate);
    setDraftEnd(next.endDate);
    setValidationError(null);
    onApplyRange(next);
  }

  function handleApplyCustom(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const result = validateReportDateRange({
      startDate: draftStart,
      endDate: draftEnd,
    });

    if (!result.valid) {
      setValidationError(result.error);
      return;
    }

    setValidationError(null);
    onApplyRange(result.data);
  }

  const isDirty =
    draftStart !== activeRange.startDate || draftEnd !== activeRange.endDate;

  return (
    <div className="rounded-xl border border-[var(--color-border)] bg-white p-4 shadow-sm">
      <div className="flex flex-col gap-4">
        {/* Preset buttons & active period indicator */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div
            className="flex flex-wrap items-center gap-1.5"
            role="group"
            aria-label="Date range presets"
          >
            {REPORT_DATE_PRESETS.map((preset) => {
              const isSelected = activePreset === preset.key;
              return (
                <button
                  key={preset.key}
                  type="button"
                  disabled={isPending}
                  onClick={() => handlePresetClick(preset.key)}
                  className={cn(
                    "rounded-lg px-3 py-1.5 text-xs font-medium transition-colors",
                    isSelected
                      ? "bg-[var(--color-amber-600)] text-white shadow-xs"
                      : "border border-[var(--color-border)] bg-[var(--color-surface-secondary)] text-[var(--color-text-secondary)] hover:bg-[var(--color-amber-50)] hover:text-[var(--color-amber-900)]",
                    isPending && "cursor-not-allowed opacity-60"
                  )}
                >
                  {preset.label}
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--color-text-muted)]">
            <span className="rounded-md bg-[var(--color-surface-secondary)] px-2.5 py-1 font-medium text-[var(--color-text-secondary)]">
              {formatCalendarDate(activeRange.startDate)} –{" "}
              {formatCalendarDate(activeRange.endDate)} (WIB)
            </span>
            <button
              type="button"
              onClick={onRefresh}
              disabled={isPending}
              className="rounded-lg border border-[var(--color-border)] bg-white px-2.5 py-1 font-medium text-[var(--color-text-secondary)] transition-colors hover:bg-[var(--color-surface-secondary)] disabled:opacity-60"
            >
              {isPending ? "Updating…" : "Refresh"}
            </button>
          </div>
        </div>

        {/* Custom range form (applied on submit only — zero per-keystroke calls) */}
        <form
          onSubmit={handleApplyCustom}
          className="flex flex-wrap items-end gap-3 border-t border-[var(--color-border)] pt-3"
        >
          <div className="flex min-w-[140px] flex-1 flex-col gap-1 sm:max-w-[180px]">
            <label
              htmlFor="report-start-date"
              className="text-xs font-medium text-[var(--color-text-secondary)]"
            >
              Start Date
            </label>
            <input
              id="report-start-date"
              type="date"
              value={draftStart}
              max={draftEnd || undefined}
              onChange={(e) => {
                setDraftStart(e.target.value);
                setValidationError(null);
              }}
              className="rounded-lg border border-[var(--color-border)] bg-white px-2.5 py-1.5 text-xs text-[var(--color-text-primary)] focus:border-[var(--color-amber-500)] focus:outline-none"
              required
            />
          </div>

          <div className="flex min-w-[140px] flex-1 flex-col gap-1 sm:max-w-[180px]">
            <label
              htmlFor="report-end-date"
              className="text-xs font-medium text-[var(--color-text-secondary)]"
            >
              End Date
            </label>
            <input
              id="report-end-date"
              type="date"
              value={draftEnd}
              min={draftStart || undefined}
              onChange={(e) => {
                setDraftEnd(e.target.value);
                setValidationError(null);
              }}
              className="rounded-lg border border-[var(--color-border)] bg-white px-2.5 py-1.5 text-xs text-[var(--color-text-primary)] focus:border-[var(--color-amber-500)] focus:outline-none"
              required
            />
          </div>

          <button
            type="submit"
            disabled={isPending}
            className={cn(
              "rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors",
              isDirty
                ? "bg-[var(--color-amber-600)] text-white hover:bg-[var(--color-amber-700)]"
                : "border border-[var(--color-border)] bg-[var(--color-surface-secondary)] text-[var(--color-text-secondary)] hover:bg-[var(--color-amber-50)]",
              isPending && "cursor-not-allowed opacity-60"
            )}
          >
            Apply Range
          </button>

          <p className="text-[11px] text-[var(--color-text-muted)]">
            Max 366 inclusive days · Timezone: Asia/Jakarta (WIB)
          </p>
        </form>

        {validationError && (
          <div
            role="alert"
            className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700"
          >
            {validationError}
          </div>
        )}
      </div>
    </div>
  );
}

"use client";

import { useState } from "react";
import { EmptyState } from "@/components/ui/EmptyState";
import { cn, formatCurrency } from "@/lib/utils";

export interface TrendChartSeries {
  key: string;
  label: string;
  color: string;
  format?: "currency" | "integer";
}

export interface TrendChartDatum {
  label: string;
  sublabel?: string;
  values: Record<string, number>;
  meta?: string;
}

interface TrendChartProps {
  data: readonly TrendChartDatum[];
  series: readonly TrendChartSeries[];
  valueFormat?: "currency" | "integer";
  emptyTitle: string;
  emptyDescription: string;
  isLoading?: boolean;
  errorMessage?: string | null;
  onRetry?: () => void;
  ariaLabel: string;
}

function formatCompactTick(value: number, format: "currency" | "integer"): string {
  if (format === "integer") {
    return new Intl.NumberFormat("en-US", {
      notation: value >= 1000 ? "compact" : "standard",
      maximumFractionDigits: 1,
    }).format(value);
  }
  if (Math.abs(value) >= 1_000_000_000) {
    return `Rp ${(value / 1_000_000_000).toFixed(1)}B`;
  }
  if (Math.abs(value) >= 1_000_000) {
    return `Rp ${(value / 1_000_000).toFixed(1)}M`;
  }
  if (Math.abs(value) >= 1_000) {
    return `Rp ${(value / 1_000).toFixed(0)}K`;
  }
  return `Rp ${Math.round(value)}`;
}

function formatTooltipValue(
  value: number,
  format: "currency" | "integer"
): string {
  if (format === "currency") {
    return formatCurrency(value);
  }
  return new Intl.NumberFormat("en-US").format(value);
}

export function TrendChart({
  data,
  series,
  valueFormat = "currency",
  emptyTitle,
  emptyDescription,
  isLoading = false,
  errorMessage = null,
  onRetry,
  ariaLabel,
}: TrendChartProps) {
  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null);

  if (errorMessage) {
    return (
      <div
        role="alert"
        className="flex flex-col items-start justify-between gap-3 rounded-lg border border-red-200 bg-red-50 p-4 sm:flex-row sm:items-center"
      >
        <p className="text-xs text-red-700">{errorMessage}</p>
        {onRetry && (
          <button
            type="button"
            onClick={onRetry}
            className="shrink-0 rounded-md border border-red-300 bg-white px-3 py-1 text-xs font-medium text-red-700 hover:bg-red-50"
          >
            Retry
          </button>
        )}
      </div>
    );
  }

  const hasNonZeroData = data.some((point) =>
    series.some((s) => (point.values[s.key] ?? 0) !== 0)
  );

  if (!isLoading && (data.length === 0 || !hasNonZeroData)) {
    return <EmptyState title={emptyTitle} description={emptyDescription} />;
  }

  // SVG coordinate system
  const width = 760;
  const height = 250;
  const padLeft = 72;
  const padRight = 20;
  const padTop = 18;
  const padBottom = 36;
  const plotWidth = width - padLeft - padRight;
  const plotHeight = height - padTop - padBottom;

  let maxVal = 0;
  let minVal = 0;
  for (const point of data) {
    for (const s of series) {
      const v = point.values[s.key] ?? 0;
      if (v > maxVal) maxVal = v;
      if (v < minVal) minVal = v;
    }
  }
  if (maxVal === minVal) {
    maxVal = minVal + 1;
  }
  const range = maxVal - minVal;
  const yTicks = [0, 0.25, 0.5, 0.75, 1].map((t) => minVal + t * range);

  const getX = (index: number) => {
    if (data.length <= 1) return padLeft + plotWidth / 2;
    return padLeft + (index / (data.length - 1)) * plotWidth;
  };

  const getY = (value: number) => {
    const ratio = (value - minVal) / range;
    return padTop + plotHeight - ratio * plotHeight;
  };

  const maxVisibleLabels = 7;
  const labelStep = Math.max(1, Math.ceil(data.length / maxVisibleLabels));
  const activePoint =
    hoveredIndex !== null && hoveredIndex >= 0 && hoveredIndex < data.length
      ? data[hoveredIndex]
      : null;

  return (
    <div className="relative space-y-3">
      {/* Legend + active tooltip summary */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex flex-wrap items-center gap-3">
          {series.map((s) => (
            <span
              key={s.key}
              className="inline-flex items-center gap-1.5 font-medium text-[var(--color-text-secondary)]"
            >
              <span
                className="h-2.5 w-2.5 rounded-full"
                style={{ backgroundColor: s.color }}
                aria-hidden="true"
              />
              {s.label}
            </span>
          ))}
        </div>

        <div className="min-h-[20px] text-right text-xs text-[var(--color-text-muted)]">
          {activePoint ? (
            <span className="inline-flex flex-wrap items-center gap-2 rounded-md bg-[var(--color-surface-secondary)] px-2.5 py-0.5 text-[var(--color-text-primary)]">
              <strong className="font-semibold">
                {activePoint.sublabel ?? activePoint.label}
              </strong>
              {series.map((s) => (
                <span key={s.key} className="whitespace-nowrap">
                  <span style={{ color: s.color }}>●</span> {s.label}:{" "}
                  <strong>
                    {formatTooltipValue(
                      activePoint.values[s.key] ?? 0,
                      s.format ?? valueFormat
                    )}
                  </strong>
                </span>
              ))}
              {activePoint.meta && (
                <span className="text-[var(--color-text-muted)]">
                  ({activePoint.meta})
                </span>
              )}
            </span>
          ) : (
            <span>Hover or focus a point to inspect exact values</span>
          )}
        </div>
      </div>

      {/* Responsive SVG chart */}
      <div className="relative w-full overflow-x-auto">
        {isLoading && (
          <div className="absolute inset-0 z-10 flex items-center justify-center rounded-lg bg-white/75 backdrop-blur-[1px]">
            <span className="rounded-md border border-[var(--color-border)] bg-white px-3 py-1.5 text-xs font-medium text-[var(--color-text-secondary)] shadow-xs">
              Loading trend…
            </span>
          </div>
        )}

        <svg
          viewBox={`0 0 ${width} ${height}`}
          role="img"
          aria-label={ariaLabel}
          className={cn(
            "h-[220px] w-full min-w-[320px] select-none sm:h-[250px]",
            isLoading && "opacity-60"
          )}
          onMouseLeave={() => setHoveredIndex(null)}
        >
          {/* Horizontal gridlines & Y-axis ticks */}
          {yTicks.map((tick, idx) => {
            const y = getY(tick);
            return (
              <g key={idx}>
                <line
                  x1={padLeft}
                  y1={y}
                  x2={width - padRight}
                  y2={y}
                  stroke="#e7e5e4"
                  strokeDasharray={idx === 0 ? undefined : "3 3"}
                  strokeWidth={1}
                />
                <text
                  x={padLeft - 8}
                  y={y + 3.5}
                  textAnchor="end"
                  className="fill-[#78716c] text-[10px]"
                >
                  {formatCompactTick(tick, valueFormat)}
                </text>
              </g>
            );
          })}

          {/* Hover vertical guide */}
          {hoveredIndex !== null && hoveredIndex < data.length && (
            <line
              x1={getX(hoveredIndex)}
              y1={padTop}
              x2={getX(hoveredIndex)}
              y2={padTop + plotHeight}
              stroke="#d97706"
              strokeDasharray="3 3"
              strokeWidth={1}
            />
          )}

          {/* Series paths */}
          {series.map((s) => {
            const pointsAttr = data
              .map((d, i) => `${getX(i)},${getY(d.values[s.key] ?? 0)}`)
              .join(" ");

            return (
              <g key={s.key}>
                {data.length > 1 && (
                  <polyline
                    fill="none"
                    stroke={s.color}
                    strokeWidth={2.25}
                    strokeLinejoin="round"
                    strokeLinecap="round"
                    points={pointsAttr}
                  />
                )}
                {data.map((d, i) => {
                  const cx = getX(i);
                  const cy = getY(d.values[s.key] ?? 0);
                  const isHovered = hoveredIndex === i;
                  return (
                    <circle
                      key={`${s.key}-${i}`}
                      cx={cx}
                      cy={cy}
                      r={isHovered ? 4.5 : data.length <= 16 ? 3 : 2}
                      fill={s.color}
                      stroke="#ffffff"
                      strokeWidth={1.5}
                    />
                  );
                })}
              </g>
            );
          })}

          {/* X-axis labels (thinned to avoid crowding) */}
          {data.map((d, i) => {
            const isFirstOrLast = i === 0 || i === data.length - 1;
            if (!isFirstOrLast && i % labelStep !== 0) return null;
            return (
              <text
                key={`x-${i}`}
                x={getX(i)}
                y={height - 10}
                textAnchor={
                  i === 0 ? "start" : i === data.length - 1 ? "end" : "middle"
                }
                className="fill-[#78716c] text-[10px]"
              >
                {d.label}
              </text>
            );
          })}

          {/* Invisible hover/focus hit targets per bucket */}
          {data.map((d, i) => {
            const x = getX(i);
            const sliceWidth =
              data.length > 1 ? plotWidth / (data.length - 1) : plotWidth;
            const rectX = Math.max(padLeft, x - sliceWidth / 2);
            const rectW = Math.min(width - padRight - rectX, sliceWidth);

            return (
              <rect
                key={`hit-${i}`}
                x={rectX}
                y={padTop}
                width={Math.max(8, rectW)}
                height={plotHeight}
                fill="transparent"
                tabIndex={0}
                aria-label={`${d.sublabel ?? d.label}`}
                onMouseEnter={() => setHoveredIndex(i)}
                onFocus={() => setHoveredIndex(i)}
                onBlur={() => setHoveredIndex(null)}
              />
            );
          })}
        </svg>
      </div>
    </div>
  );
}

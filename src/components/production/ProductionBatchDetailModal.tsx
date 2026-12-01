"use client";

import { useEffect, useId } from "react";
import { Badge } from "@/components/ui/Badge";
import { formatDateTime } from "@/lib/utils";
import type { ProductionBatchOperationalRecord } from "@/services/production";

interface ProductionBatchDetailModalProps {
  batch: ProductionBatchOperationalRecord;
  onClose: () => void;
}

function formatQty(value: string): string {
  const num = Number(value);
  if (!Number.isFinite(num)) return value;
  return new Intl.NumberFormat("en-US", {
    minimumFractionDigits: 0,
    maximumFractionDigits: 3,
  }).format(num);
}

export function ProductionBatchDetailModal({
  batch,
  onClose,
}: ProductionBatchDetailModalProps) {
  const titleId = useId();

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        onClose();
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-stone-900/50 p-4"
      role="presentation"
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          onClose();
        }
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="w-full max-w-xl rounded-xl border border-[var(--color-border)] bg-white shadow-xl"
      >
        <div className="flex items-start justify-between border-b border-[var(--color-border)] px-5 py-4">
          <div>
            <h2
              id={titleId}
              className="font-mono text-base font-semibold text-[var(--color-text-primary)]"
            >
              {batch.reference_code}
            </h2>
            <p className="mt-0.5 text-xs text-[var(--color-text-muted)]">
              {batch.product_name} ({batch.product_code})
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close dialog"
            className="rounded-lg p-1.5 text-[var(--color-text-muted)] hover:bg-[var(--color-surface-secondary)] hover:text-[var(--color-text-primary)]"
          >
            <svg
              className="h-4 w-4"
              viewBox="0 0 20 20"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.75"
              aria-hidden="true"
            >
              <path d="M5 5l10 10M15 5L5 15" strokeLinecap="round" />
            </svg>
          </button>
        </div>

        <div className="space-y-4 p-5">
          <dl className="grid grid-cols-2 gap-3 rounded-lg border border-[var(--color-border-subtle)] bg-[var(--color-background)] p-3 text-xs sm:grid-cols-3">
            <div>
              <dt className="text-[11px] text-[var(--color-text-muted)]">
                Quantity Produced
              </dt>
              <dd className="mt-0.5 font-mono font-semibold text-[var(--color-success)]">
                +{batch.quantity_produced} pcs
              </dd>
            </div>
            <div>
              <dt className="text-[11px] text-[var(--color-text-muted)]">
                Produced By
              </dt>
              <dd className="mt-0.5 font-medium text-[var(--color-text-primary)]">
                {batch.produced_by_name}
              </dd>
            </div>
            <div className="col-span-2 sm:col-span-1">
              <dt className="text-[11px] text-[var(--color-text-muted)]">
                Produced At
              </dt>
              <dd className="mt-0.5 text-[var(--color-text-secondary)]">
                {formatDateTime(batch.produced_at)}
              </dd>
            </div>
          </dl>

          {batch.notes && (
            <div className="rounded-lg border border-[var(--color-border-subtle)] bg-white px-3.5 py-2.5 text-xs">
              <p className="text-[11px] font-medium text-[var(--color-text-muted)]">
                Notes
              </p>
              <p className="mt-0.5 text-[var(--color-text-primary)]">
                {batch.notes}
              </p>
            </div>
          )}

          <div>
            <h3 className="mb-2 text-xs font-semibold text-[var(--color-text-primary)]">
              Ingredients Consumed
            </h3>
            <div className="overflow-x-auto rounded-lg border border-[var(--color-border)]">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-[var(--color-border)] bg-[var(--color-surface-secondary)] text-[11px] font-semibold uppercase tracking-wide text-[var(--color-text-muted)]">
                    <th className="px-3 py-2">Code</th>
                    <th className="px-3 py-2">Ingredient</th>
                    <th className="px-3 py-2 text-right">Consumed</th>
                    <th className="px-3 py-2">Unit</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--color-border-subtle)]">
                  {batch.consumptions.map((line) => (
                    <tr key={line.id}>
                      <td className="whitespace-nowrap px-3 py-2 font-mono text-[var(--color-text-secondary)]">
                        {line.ingredient_code}
                      </td>
                      <td className="px-3 py-2 font-medium text-[var(--color-text-primary)]">
                        {line.ingredient_name}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2 text-right font-mono font-semibold text-[var(--color-danger)]">
                        −{formatQty(line.consumed_quantity)}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2">
                        <Badge variant="amber" size="sm">
                          {line.base_unit}
                        </Badge>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="flex items-center justify-end border-t border-[var(--color-border)] pt-4">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-[var(--color-border)] bg-white px-4 py-2 text-xs font-medium text-[var(--color-text-secondary)] hover:bg-[var(--color-surface-secondary)]"
            >
              Close
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

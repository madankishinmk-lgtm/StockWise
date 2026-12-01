"use client";

import { useEffect, useId } from "react";
import { Badge } from "@/components/ui/Badge";
import { formatDateTime } from "@/lib/utils";
import type { ProductRecipeSummary } from "@/services/recipes";

interface RecipeDetailModalProps {
  recipe: ProductRecipeSummary;
  canManage: boolean;
  onClose: () => void;
  onEdit?: () => void;
}

function formatQty(value: string): string {
  const num = Number(value);
  if (!Number.isFinite(num)) return value;
  return new Intl.NumberFormat("en-US", {
    minimumFractionDigits: 0,
    maximumFractionDigits: 3,
  }).format(num);
}

export function RecipeDetailModal({
  recipe,
  canManage,
  onClose,
  onEdit,
}: RecipeDetailModalProps) {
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
            <div className="flex flex-wrap items-center gap-2">
              <h2
                id={titleId}
                className="text-base font-semibold text-[var(--color-text-primary)]"
              >
                {recipe.product_name}
              </h2>
              <Badge
                variant={recipe.is_active ? "success" : "default"}
                size="sm"
              >
                {recipe.is_active ? "Active" : "Inactive"}
              </Badge>
            </div>
            <p className="mt-0.5 font-mono text-xs text-[var(--color-text-muted)]">
              {recipe.product_code} · Output: {recipe.batch_output_quantity} pcs
              per batch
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
          <div className="grid grid-cols-3 gap-3 rounded-lg border border-[var(--color-border-subtle)] bg-[var(--color-background)] p-3 text-xs">
            <div>
              <p className="text-[11px] text-[var(--color-text-muted)]">
                Batch Output
              </p>
              <p className="mt-0.5 font-mono font-semibold text-[var(--color-text-primary)]">
                {recipe.batch_output_quantity} pcs
              </p>
            </div>
            <div>
              <p className="text-[11px] text-[var(--color-text-muted)]">
                Ingredients
              </p>
              <p className="mt-0.5 font-semibold text-[var(--color-text-primary)]">
                {recipe.ingredient_count} item
                {recipe.ingredient_count === 1 ? "" : "s"}
              </p>
            </div>
            <div>
              <p className="text-[11px] text-[var(--color-text-muted)]">
                Last Updated
              </p>
              <p className="mt-0.5 text-[var(--color-text-secondary)]">
                {formatDateTime(recipe.updated_at)}
              </p>
            </div>
          </div>

          <div className="overflow-x-auto rounded-lg border border-[var(--color-border)]">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-[var(--color-border)] bg-[var(--color-surface-secondary)] text-[11px] font-semibold uppercase tracking-wide text-[var(--color-text-muted)]">
                  <th className="px-3 py-2.5">Code</th>
                  <th className="px-3 py-2.5">Ingredient</th>
                  <th className="px-3 py-2.5 text-right">Quantity</th>
                  <th className="px-3 py-2.5">Unit</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--color-border-subtle)]">
                {recipe.items.map((item) => (
                  <tr key={item.id}>
                    <td className="whitespace-nowrap px-3 py-2.5 font-mono text-[var(--color-text-secondary)]">
                      {item.ingredient_code}
                    </td>
                    <td className="px-3 py-2.5 font-medium text-[var(--color-text-primary)]">
                      <span>{item.ingredient_name}</span>
                      {!item.ingredient_is_active && (
                        <Badge variant="default" size="sm" className="ml-2">
                          Inactive
                        </Badge>
                      )}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2.5 text-right font-mono font-semibold text-[var(--color-text-primary)]">
                      {formatQty(item.quantity_required)}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2.5">
                      <Badge variant="amber" size="sm">
                        {item.base_unit}
                      </Badge>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="flex items-center justify-end gap-2.5 border-t border-[var(--color-border)] pt-4">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-[var(--color-border)] bg-white px-4 py-2 text-xs font-medium text-[var(--color-text-secondary)] hover:bg-[var(--color-surface-secondary)]"
            >
              Close
            </button>
            {canManage && onEdit && (
              <button
                type="button"
                onClick={onEdit}
                className="rounded-lg bg-[var(--color-amber-600)] px-4 py-2 text-xs font-medium text-white shadow-sm hover:bg-[var(--color-amber-700)]"
              >
                Edit Recipe
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

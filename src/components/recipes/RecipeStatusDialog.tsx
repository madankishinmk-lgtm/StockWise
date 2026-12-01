"use client";

import { useEffect, useId, useState, useTransition } from "react";
import { toggleRecipeStatusAction } from "@/app/actions/recipes";
import type { ProductRecipeSummary } from "@/services/recipes";

interface RecipeStatusDialogProps {
  recipe: ProductRecipeSummary;
  onClose: () => void;
  onSuccess: (message: string) => void;
}

export function RecipeStatusDialog({
  recipe,
  onClose,
  onSuccess,
}: RecipeStatusDialogProps) {
  const titleId = useId();
  const descriptionId = useId();
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const isDeactivating = recipe.is_active;
  const nextIsActive = !recipe.is_active;

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape" && !isPending) {
        onClose();
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isPending, onClose]);

  function handleConfirm() {
    if (isPending) return;
    setError(null);

    startTransition(async () => {
      const result = await toggleRecipeStatusAction(
        recipe.product_id,
        nextIsActive
      );

      if (result.success) {
        onSuccess(result.message);
        return;
      }

      setError(result.message);
    });
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-stone-900/50 p-4"
      role="presentation"
      onClick={(event) => {
        if (event.target === event.currentTarget && !isPending) {
          onClose();
        }
      }}
    >
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={descriptionId}
        className="w-full max-w-md rounded-xl border border-[var(--color-border)] bg-white p-5 shadow-xl"
      >
        <h2
          id={titleId}
          className="text-base font-semibold text-[var(--color-text-primary)]"
        >
          {isDeactivating ? "Deactivate Recipe" : "Reactivate Recipe"}
        </h2>

        <p
          id={descriptionId}
          className="mt-2 text-xs leading-relaxed text-[var(--color-text-secondary)]"
        >
          {isDeactivating ? (
            <>
              Are you sure you want to deactivate the recipe for{" "}
              <span className="font-semibold text-[var(--color-text-primary)]">
                {recipe.product_name}
              </span>{" "}
              (<span className="font-mono">{recipe.product_code}</span>)?
              Deactivated recipes cannot be selected for new production batches,
              while all recipe lines and historical production records remain
              preserved.
            </>
          ) : (
            <>
              Reactivate the recipe for{" "}
              <span className="font-semibold text-[var(--color-text-primary)]">
                {recipe.product_name}
              </span>{" "}
              (<span className="font-mono">{recipe.product_code}</span>) so it
              is marked active again?
            </>
          )}
        </p>

        {error && (
          <div
            role="alert"
            className="mt-3 rounded-lg border border-red-200 bg-[var(--color-danger-bg)] px-3 py-2 text-xs text-[var(--color-danger)]"
          >
            {error}
          </div>
        )}

        <div className="mt-5 flex items-center justify-end gap-2.5">
          <button
            type="button"
            onClick={onClose}
            disabled={isPending}
            className="rounded-lg border border-[var(--color-border)] bg-white px-4 py-2 text-xs font-medium text-[var(--color-text-secondary)] hover:bg-[var(--color-surface-secondary)] disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleConfirm}
            disabled={isPending}
            className={
              isDeactivating
                ? "rounded-lg bg-[var(--color-danger)] px-4 py-2 text-xs font-medium text-white shadow-sm hover:bg-red-700 disabled:cursor-not-allowed disabled:opacity-60"
                : "rounded-lg bg-[var(--color-amber-600)] px-4 py-2 text-xs font-medium text-white shadow-sm hover:bg-[var(--color-amber-700)] disabled:cursor-not-allowed disabled:opacity-60"
            }
          >
            {isPending
              ? isDeactivating
                ? "Deactivating..."
                : "Reactivating..."
              : isDeactivating
                ? "Deactivate"
                : "Reactivate"}
          </button>
        </div>
      </div>
    </div>
  );
}

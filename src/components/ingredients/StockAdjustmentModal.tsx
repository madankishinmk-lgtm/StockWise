"use client";

import { useEffect, useId, useMemo, useRef, useState, useTransition } from "react";
import { recordStockAdjustmentAction } from "@/app/actions/stock";
import {
  computePreviewAdjustedQuantity,
  validateStockAdjustmentInput,
  type StockAdjustmentDirection,
  type StockAdjustmentFieldErrors,
} from "@/lib/validations/stock";
import type { IngredientWithStock } from "@/services/ingredients";

interface StockAdjustmentModalProps {
  activeIngredients: IngredientWithStock[];
  initialIngredientId?: string | null;
  onClose: () => void;
  onSuccess: (message: string) => void;
}

const COMMON_REASONS = [
  "Physical count correction",
  "Spoilage / expired",
  "Spillage / damage",
];

function generateIdempotencyKey(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return "00000000-0000-4000-8000-000000000000";
}

export function StockAdjustmentModal({
  activeIngredients,
  initialIngredientId = null,
  onClose,
  onSuccess,
}: StockAdjustmentModalProps) {
  const titleId = useId();
  const ingredientSelectId = useId();
  const quantityId = useId();
  const reasonId = useId();
  const notesId = useId();

  const defaultIngredientId =
    initialIngredientId &&
    activeIngredients.some((item) => item.id === initialIngredientId)
      ? initialIngredientId
      : (activeIngredients[0]?.id ?? "");

  const [ingredientId, setIngredientId] = useState(defaultIngredientId);
  const [direction, setDirection] =
    useState<StockAdjustmentDirection>("decrease");
  const [quantity, setQuantity] = useState("");
  const [reason, setReason] = useState("");
  const [notes, setNotes] = useState("");
  const [idempotencyKey] = useState<string>(() => generateIdempotencyKey());
  const [fieldErrors, setFieldErrors] = useState<StockAdjustmentFieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const quantityInputRef = useRef<HTMLInputElement>(null);

  const selectedIngredient = useMemo(
    () => activeIngredients.find((item) => item.id === ingredientId) ?? null,
    [activeIngredients, ingredientId]
  );

  const preview = useMemo(() => {
    if (!selectedIngredient) return null;
    return computePreviewAdjustedQuantity(
      selectedIngredient.quantity_on_hand,
      direction,
      quantity
    );
  }, [selectedIngredient, direction, quantity]);

  useEffect(() => {
    quantityInputRef.current?.focus();
  }, []);

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape" && !isPending) {
        onClose();
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isPending, onClose]);

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isPending || !selectedIngredient) return;

    setFormError(null);

    const clientCheck = validateStockAdjustmentInput({
      ingredient_id: ingredientId,
      direction,
      quantity,
      reason,
      notes,
      idempotency_key: idempotencyKey,
    });

    if (!clientCheck.valid) {
      setFieldErrors(clientCheck.fieldErrors);
      setFormError(
        "Please fix the highlighted fields before recording the adjustment."
      );
      return;
    }

    if (preview?.wouldGoNegative) {
      setFieldErrors({
        quantity: "Decrease quantity cannot exceed current stock on hand.",
      });
      setFormError("Resulting stock cannot be negative.");
      return;
    }

    setFieldErrors({});

    const formData = new FormData();
    formData.set("ingredient_id", clientCheck.data.ingredient_id);
    formData.set("direction", clientCheck.data.direction);
    formData.set("quantity", clientCheck.data.quantity_decimal);
    formData.set("reason", clientCheck.data.reason);
    if (clientCheck.data.notes) {
      formData.set("notes", clientCheck.data.notes);
    }
    formData.set("idempotency_key", clientCheck.data.idempotency_key);

    startTransition(async () => {
      const result = await recordStockAdjustmentAction(
        { status: "idle", message: null, fieldErrors: {}, receipt: null },
        formData
      );

      if (result.status === "success") {
        onSuccess(
          result.message ??
            `Stock adjustment recorded for ${selectedIngredient.name}.`
        );
        return;
      }

      setFieldErrors(result.fieldErrors ?? {});
      setFormError(
        result.message ?? "Unable to record stock adjustment. Please try again."
      );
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
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="w-full max-w-lg rounded-xl border border-[var(--color-border)] bg-white shadow-xl"
      >
        <div className="flex items-start justify-between border-b border-[var(--color-border)] px-5 py-4">
          <div>
            <h2
              id={titleId}
              className="text-base font-semibold text-[var(--color-text-primary)]"
            >
              Adjust Ingredient Stock
            </h2>
            <p className="mt-0.5 text-xs text-[var(--color-text-muted)]">
              Record an auditable increase or decrease stock movement with a
              mandatory reason.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={isPending}
            aria-label="Close dialog"
            className="rounded-lg p-1.5 text-[var(--color-text-muted)] hover:bg-[var(--color-surface-secondary)] hover:text-[var(--color-text-primary)] disabled:opacity-50"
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

        {activeIngredients.length === 0 ? (
          <div className="p-5">
            <p className="text-xs text-[var(--color-text-secondary)]">
              No active ingredients are available. Add or reactivate an
              ingredient before adjusting stock.
            </p>
            <div className="mt-4 flex justify-end">
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg border border-[var(--color-border)] bg-white px-4 py-2 text-xs font-medium text-[var(--color-text-secondary)] hover:bg-[var(--color-surface-secondary)]"
              >
                Close
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} noValidate className="space-y-4 p-5">
            {formError && (
              <div
                role="alert"
                className="rounded-lg border border-red-200 bg-[var(--color-danger-bg)] px-3.5 py-2.5 text-xs text-[var(--color-danger)]"
              >
                {formError}
              </div>
            )}

            <div>
              <label
                htmlFor={ingredientSelectId}
                className="block text-xs font-medium text-[var(--color-text-primary)]"
              >
                Ingredient <span className="text-[var(--color-danger)]">*</span>
              </label>
              <select
                id={ingredientSelectId}
                name="ingredient_id"
                value={ingredientId}
                disabled={isPending}
                onChange={(event) => {
                  setIngredientId(event.target.value);
                  if (fieldErrors.ingredient_id) {
                    setFieldErrors((prev) => ({
                      ...prev,
                      ingredient_id: undefined,
                    }));
                  }
                }}
                className="mt-1.5 block w-full rounded-lg border border-[var(--color-border)] bg-white px-3 py-2 text-sm text-[var(--color-text-primary)] focus:border-[var(--color-amber-500)] focus:outline-none disabled:bg-[var(--color-surface-secondary)]"
              >
                {activeIngredients.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.code} — {item.name} ({item.quantity_on_hand}{" "}
                    {item.base_unit})
                  </option>
                ))}
              </select>
            </div>

            {selectedIngredient && (
              <div className="flex items-center justify-between rounded-lg border border-[var(--color-border-subtle)] bg-[var(--color-background)] px-3.5 py-2.5 text-xs">
                <span className="text-[var(--color-text-muted)]">
                  Current Stock On Hand
                </span>
                <span className="font-mono font-semibold text-[var(--color-text-primary)]">
                  {selectedIngredient.quantity_on_hand}{" "}
                  {selectedIngredient.base_unit}
                </span>
              </div>
            )}

            <fieldset>
              <legend className="block text-xs font-medium text-[var(--color-text-primary)]">
                Adjustment Type{" "}
                <span className="text-[var(--color-danger)]">*</span>
              </legend>
              <div className="mt-1.5 grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  disabled={isPending}
                  aria-pressed={direction === "increase"}
                  onClick={() => setDirection("increase")}
                  className={
                    direction === "increase"
                      ? "rounded-lg border-2 border-[var(--color-success)] bg-[var(--color-success-bg)] px-3 py-2 text-xs font-semibold text-[var(--color-success)]"
                      : "rounded-lg border border-[var(--color-border)] bg-white px-3 py-2 text-xs font-medium text-[var(--color-text-secondary)] hover:bg-[var(--color-surface-secondary)]"
                  }
                >
                  + Increase Stock
                </button>
                <button
                  type="button"
                  disabled={isPending}
                  aria-pressed={direction === "decrease"}
                  onClick={() => setDirection("decrease")}
                  className={
                    direction === "decrease"
                      ? "rounded-lg border-2 border-[var(--color-danger)] bg-[var(--color-danger-bg)] px-3 py-2 text-xs font-semibold text-[var(--color-danger)]"
                      : "rounded-lg border border-[var(--color-border)] bg-white px-3 py-2 text-xs font-medium text-[var(--color-text-secondary)] hover:bg-[var(--color-surface-secondary)]"
                  }
                >
                  − Decrease Stock
                </button>
              </div>
            </fieldset>

            <div>
              <label
                htmlFor={quantityId}
                className="block text-xs font-medium text-[var(--color-text-primary)]"
              >
                Adjustment Quantity ({selectedIngredient?.base_unit ?? "unit"}){" "}
                <span className="text-[var(--color-danger)]">*</span>
              </label>
              <input
                ref={quantityInputRef}
                id={quantityId}
                name="quantity"
                type="text"
                inputMode="decimal"
                required
                value={quantity}
                disabled={isPending}
                onChange={(event) => {
                  setQuantity(event.target.value);
                  if (fieldErrors.quantity) {
                    setFieldErrors((prev) => ({
                      ...prev,
                      quantity: undefined,
                    }));
                  }
                }}
                placeholder="e.g. 250"
                aria-invalid={Boolean(
                  fieldErrors.quantity || preview?.wouldGoNegative
                )}
                aria-describedby={
                  fieldErrors.quantity ? `${quantityId}-error` : undefined
                }
                className="mt-1.5 block w-full rounded-lg border border-[var(--color-border)] bg-white px-3 py-2 text-sm text-[var(--color-text-primary)] placeholder:text-[var(--color-text-muted)] focus:border-[var(--color-amber-500)] focus:outline-none disabled:bg-[var(--color-surface-secondary)]"
              />
              {fieldErrors.quantity && (
                <p
                  id={`${quantityId}-error`}
                  className="mt-1 text-xs text-[var(--color-danger)]"
                >
                  {fieldErrors.quantity}
                </p>
              )}
            </div>

            {/* Resulting Stock Preview */}
            {selectedIngredient && (
              <div
                className={
                  preview?.wouldGoNegative
                    ? "rounded-lg border border-red-200 bg-[var(--color-danger-bg)] px-3.5 py-2.5 text-xs text-[var(--color-danger)]"
                    : "rounded-lg border border-[var(--color-border)] bg-[var(--color-surface-secondary)] px-3.5 py-2.5 text-xs text-[var(--color-text-secondary)]"
                }
              >
                <div className="flex items-center justify-between">
                  <span className="font-medium">Resulting Stock Quantity</span>
                  <span className="font-mono font-semibold">
                    {preview !== null
                      ? `${preview.resultingQuantity} ${selectedIngredient.base_unit}`
                      : "—"}
                  </span>
                </div>
                {preview?.wouldGoNegative && (
                  <p className="mt-1 text-[11px]">
                    Resulting stock cannot be negative. Reduce the decrease
                    amount.
                  </p>
                )}
              </div>
            )}

            <div>
              <label
                htmlFor={reasonId}
                className="block text-xs font-medium text-[var(--color-text-primary)]"
              >
                Reason <span className="text-[var(--color-danger)]">*</span>
              </label>
              <input
                id={reasonId}
                name="reason"
                type="text"
                required
                maxLength={120}
                value={reason}
                disabled={isPending}
                onChange={(event) => {
                  setReason(event.target.value);
                  if (fieldErrors.reason) {
                    setFieldErrors((prev) => ({ ...prev, reason: undefined }));
                  }
                }}
                placeholder="e.g. Spoilage, physical stock count correction"
                aria-invalid={Boolean(fieldErrors.reason)}
                aria-describedby={
                  fieldErrors.reason ? `${reasonId}-error` : undefined
                }
                className="mt-1.5 block w-full rounded-lg border border-[var(--color-border)] bg-white px-3 py-2 text-sm text-[var(--color-text-primary)] placeholder:text-[var(--color-text-muted)] focus:border-[var(--color-amber-500)] focus:outline-none disabled:bg-[var(--color-surface-secondary)]"
              />
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {COMMON_REASONS.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    disabled={isPending}
                    onClick={() => {
                      setReason(preset);
                      if (fieldErrors.reason) {
                        setFieldErrors((prev) => ({
                          ...prev,
                          reason: undefined,
                        }));
                      }
                    }}
                    className="rounded-full border border-[var(--color-border)] bg-[var(--color-background)] px-2.5 py-0.5 text-[11px] text-[var(--color-text-secondary)] hover:bg-[var(--color-surface-secondary)]"
                  >
                    {preset}
                  </button>
                ))}
              </div>
              {fieldErrors.reason && (
                <p
                  id={`${reasonId}-error`}
                  className="mt-1 text-xs text-[var(--color-danger)]"
                >
                  {fieldErrors.reason}
                </p>
              )}
            </div>

            <div>
              <label
                htmlFor={notesId}
                className="block text-xs font-medium text-[var(--color-text-primary)]"
              >
                Additional Notes{" "}
                <span className="text-[var(--color-text-muted)]">(optional)</span>
              </label>
              <textarea
                id={notesId}
                name="notes"
                rows={2}
                maxLength={300}
                value={notes}
                disabled={isPending}
                onChange={(event) => {
                  setNotes(event.target.value);
                  if (fieldErrors.notes) {
                    setFieldErrors((prev) => ({ ...prev, notes: undefined }));
                  }
                }}
                placeholder="Optional audit details"
                aria-invalid={Boolean(fieldErrors.notes)}
                className="mt-1.5 block w-full rounded-lg border border-[var(--color-border)] bg-white px-3 py-2 text-sm text-[var(--color-text-primary)] placeholder:text-[var(--color-text-muted)] focus:border-[var(--color-amber-500)] focus:outline-none disabled:bg-[var(--color-surface-secondary)]"
              />
              {fieldErrors.notes && (
                <p className="mt-1 text-xs text-[var(--color-danger)]">
                  {fieldErrors.notes}
                </p>
              )}
            </div>

            <div className="flex items-center justify-end gap-2.5 border-t border-[var(--color-border)] pt-4">
              <button
                type="button"
                onClick={onClose}
                disabled={isPending}
                className="rounded-lg border border-[var(--color-border)] bg-white px-4 py-2 text-xs font-medium text-[var(--color-text-secondary)] hover:bg-[var(--color-surface-secondary)] disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isPending || Boolean(preview?.wouldGoNegative)}
                className="inline-flex items-center gap-2 rounded-lg bg-[var(--color-amber-600)] px-4 py-2 text-xs font-medium text-white shadow-sm hover:bg-[var(--color-amber-700)] disabled:cursor-not-allowed disabled:opacity-60"
              >
                {isPending ? "Recording Adjustment..." : "Record Adjustment"}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}

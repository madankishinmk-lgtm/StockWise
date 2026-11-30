"use client";

import { useEffect, useId, useMemo, useRef, useState, useTransition } from "react";
import { recordStockIntakeAction } from "@/app/actions/stock";
import { BASE_UNIT_LABELS } from "@/lib/validations/ingredients";
import {
  computePreviewIntakeTotal,
  validateStockIntakeInput,
  type StockIntakeFieldErrors,
} from "@/lib/validations/stock";
import { formatCurrency } from "@/lib/utils";
import type { IngredientWithStock } from "@/services/ingredients";

interface StockIntakeModalProps {
  activeIngredients: IngredientWithStock[];
  initialIngredientId?: string | null;
  onClose: () => void;
  onSuccess: (message: string) => void;
}

function generateIdempotencyKey(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return "00000000-0000-4000-8000-000000000000";
}

export function StockIntakeModal({
  activeIngredients,
  initialIngredientId = null,
  onClose,
  onSuccess,
}: StockIntakeModalProps) {
  const titleId = useId();
  const ingredientSelectId = useId();
  const quantityId = useId();
  const unitCostId = useId();
  const supplierId = useId();
  const notesId = useId();

  const defaultIngredientId =
    initialIngredientId &&
    activeIngredients.some((item) => item.id === initialIngredientId)
      ? initialIngredientId
      : (activeIngredients[0]?.id ?? "");

  const [ingredientId, setIngredientId] = useState(defaultIngredientId);
  const [quantity, setQuantity] = useState("");
  const [unitCost, setUnitCost] = useState("");
  const [supplierName, setSupplierName] = useState("");
  const [notes, setNotes] = useState("");
  const [idempotencyKey] = useState<string>(() => generateIdempotencyKey());
  const [fieldErrors, setFieldErrors] = useState<StockIntakeFieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const quantityInputRef = useRef<HTMLInputElement>(null);

  const selectedIngredient = useMemo(
    () => activeIngredients.find((item) => item.id === ingredientId) ?? null,
    [activeIngredients, ingredientId]
  );

  const estimatedTotal = useMemo(
    () => computePreviewIntakeTotal(quantity, unitCost),
    [quantity, unitCost]
  );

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

    const clientCheck = validateStockIntakeInput({
      ingredient_id: ingredientId,
      quantity,
      unit_cost: unitCost,
      supplier_name: supplierName,
      notes,
      idempotency_key: idempotencyKey,
    });

    if (!clientCheck.valid) {
      setFieldErrors(clientCheck.fieldErrors);
      setFormError("Please fix the highlighted fields before recording intake.");
      return;
    }

    setFieldErrors({});

    const formData = new FormData();
    formData.set("ingredient_id", clientCheck.data.ingredient_id);
    formData.set("quantity", clientCheck.data.quantity_decimal);
    formData.set("unit_cost", clientCheck.data.unit_cost_decimal);
    if (clientCheck.data.supplier_name) {
      formData.set("supplier_name", clientCheck.data.supplier_name);
    }
    if (clientCheck.data.notes) {
      formData.set("notes", clientCheck.data.notes);
    }
    formData.set("idempotency_key", clientCheck.data.idempotency_key);

    startTransition(async () => {
      const result = await recordStockIntakeAction(
        { status: "idle", message: null, fieldErrors: {}, receipt: null },
        formData
      );

      if (result.status === "success") {
        onSuccess(
          result.message ??
            `Stock intake recorded for ${selectedIngredient.name}.`
        );
        return;
      }

      setFieldErrors(result.fieldErrors ?? {});
      setFormError(
        result.message ?? "Unable to record stock intake. Please try again."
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
              Record Stock Intake
            </h2>
            <p className="mt-0.5 text-xs text-[var(--color-text-muted)]">
              Add incoming raw ingredient stock and update weighted-average cost
              atomically.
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
              ingredient before recording stock intake.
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
                aria-invalid={Boolean(fieldErrors.ingredient_id)}
                className="mt-1.5 block w-full rounded-lg border border-[var(--color-border)] bg-white px-3 py-2 text-sm text-[var(--color-text-primary)] focus:border-[var(--color-amber-500)] focus:outline-none disabled:bg-[var(--color-surface-secondary)]"
              >
                {activeIngredients.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.code} — {item.name} ({item.base_unit})
                  </option>
                ))}
              </select>
              {fieldErrors.ingredient_id && (
                <p className="mt-1 text-xs text-[var(--color-danger)]">
                  {fieldErrors.ingredient_id}
                </p>
              )}
            </div>

            {selectedIngredient && (
              <div className="grid grid-cols-3 gap-2 rounded-lg border border-[var(--color-border-subtle)] bg-[var(--color-background)] p-3 text-xs">
                <div>
                  <p className="text-[11px] text-[var(--color-text-muted)]">
                    Code
                  </p>
                  <p className="mt-0.5 font-mono font-medium text-[var(--color-text-primary)]">
                    {selectedIngredient.code}
                  </p>
                </div>
                <div>
                  <p className="text-[11px] text-[var(--color-text-muted)]">
                    Canonical Unit
                  </p>
                  <p className="mt-0.5 font-medium text-[var(--color-text-primary)]">
                    {BASE_UNIT_LABELS[selectedIngredient.base_unit]}
                  </p>
                </div>
                <div>
                  <p className="text-[11px] text-[var(--color-text-muted)]">
                    Current Stock
                  </p>
                  <p className="mt-0.5 font-mono font-medium text-[var(--color-text-primary)]">
                    {selectedIngredient.quantity_on_hand}{" "}
                    {selectedIngredient.base_unit}
                  </p>
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label
                  htmlFor={quantityId}
                  className="block text-xs font-medium text-[var(--color-text-primary)]"
                >
                  Quantity Received ({selectedIngredient?.base_unit ?? "unit"}){" "}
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
                  placeholder="e.g. 5000"
                  aria-invalid={Boolean(fieldErrors.quantity)}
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

              <div>
                <label
                  htmlFor={unitCostId}
                  className="block text-xs font-medium text-[var(--color-text-primary)]"
                >
                  Unit Cost (IDR / {selectedIngredient?.base_unit ?? "unit"}){" "}
                  <span className="text-[var(--color-danger)]">*</span>
                </label>
                <input
                  id={unitCostId}
                  name="unit_cost"
                  type="text"
                  inputMode="decimal"
                  required
                  value={unitCost}
                  disabled={isPending}
                  onChange={(event) => {
                    setUnitCost(event.target.value);
                    if (fieldErrors.unit_cost) {
                      setFieldErrors((prev) => ({
                        ...prev,
                        unit_cost: undefined,
                      }));
                    }
                  }}
                  placeholder="e.g. 15.50"
                  aria-invalid={Boolean(fieldErrors.unit_cost)}
                  aria-describedby={
                    fieldErrors.unit_cost
                      ? `${unitCostId}-error`
                      : `${unitCostId}-hint`
                  }
                  className="mt-1.5 block w-full rounded-lg border border-[var(--color-border)] bg-white px-3 py-2 text-sm text-[var(--color-text-primary)] placeholder:text-[var(--color-text-muted)] focus:border-[var(--color-amber-500)] focus:outline-none disabled:bg-[var(--color-surface-secondary)]"
                />
                {fieldErrors.unit_cost ? (
                  <p
                    id={`${unitCostId}-error`}
                    className="mt-1 text-xs text-[var(--color-danger)]"
                  >
                    {fieldErrors.unit_cost}
                  </p>
                ) : (
                  <p
                    id={`${unitCostId}-hint`}
                    className="mt-1 text-[11px] text-[var(--color-text-muted)]"
                  >
                    Up to 4 decimal places per canonical unit.
                  </p>
                )}
              </div>
            </div>

            {/* Estimated Total Intake Cost */}
            <div className="rounded-lg border border-[var(--color-amber-200)] bg-[var(--color-amber-50)] px-3.5 py-2.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-[var(--color-amber-900)]">
                  Estimated Total Intake Cost
                </span>
                <span className="font-mono text-sm font-semibold text-[var(--color-amber-900)]">
                  {estimatedTotal !== null
                    ? formatCurrency(estimatedTotal)
                    : "—"}
                </span>
              </div>
              <p className="mt-0.5 text-[11px] text-[var(--color-amber-800)]">
                Authoritative total and weighted-average valuation are calculated
                in PostgreSQL on save.
              </p>
            </div>

            <div>
              <label
                htmlFor={supplierId}
                className="block text-xs font-medium text-[var(--color-text-primary)]"
              >
                Supplier Name <span className="text-[var(--color-text-muted)]">(optional)</span>
              </label>
              <input
                id={supplierId}
                name="supplier_name"
                type="text"
                maxLength={120}
                value={supplierName}
                disabled={isPending}
                onChange={(event) => {
                  setSupplierName(event.target.value);
                  if (fieldErrors.supplier_name) {
                    setFieldErrors((prev) => ({
                      ...prev,
                      supplier_name: undefined,
                    }));
                  }
                }}
                placeholder="e.g. PT Bogasari Flour Mills"
                aria-invalid={Boolean(fieldErrors.supplier_name)}
                className="mt-1.5 block w-full rounded-lg border border-[var(--color-border)] bg-white px-3 py-2 text-sm text-[var(--color-text-primary)] placeholder:text-[var(--color-text-muted)] focus:border-[var(--color-amber-500)] focus:outline-none disabled:bg-[var(--color-surface-secondary)]"
              />
              {fieldErrors.supplier_name && (
                <p className="mt-1 text-xs text-[var(--color-danger)]">
                  {fieldErrors.supplier_name}
                </p>
              )}
            </div>

            <div>
              <label
                htmlFor={notesId}
                className="block text-xs font-medium text-[var(--color-text-primary)]"
              >
                Notes / Reference{" "}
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
                placeholder="e.g. Invoice #INV-2026-041, morning delivery"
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
                disabled={isPending}
                className="inline-flex items-center gap-2 rounded-lg bg-[var(--color-amber-600)] px-4 py-2 text-xs font-medium text-white shadow-sm hover:bg-[var(--color-amber-700)] disabled:cursor-not-allowed disabled:opacity-60"
              >
                {isPending ? "Recording Intake..." : "Record Stock Intake"}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}

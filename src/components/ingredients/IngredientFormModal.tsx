"use client";

import { useEffect, useId, useRef, useState, useTransition } from "react";
import {
  createIngredientAction,
  updateIngredientAction,
} from "@/app/actions/ingredients";
import {
  BASE_UNITS,
  BASE_UNIT_LABELS,
  validateIngredientInput,
  type IngredientFieldErrors,
} from "@/lib/validations/ingredients";
import type { BaseUnit, Ingredient } from "@/types";

interface IngredientFormModalProps {
  mode: "create" | "edit";
  ingredient?: Ingredient | null;
  onClose: () => void;
  onSuccess: (message: string) => void;
}

export function IngredientFormModal({
  mode,
  ingredient = null,
  onClose,
  onSuccess,
}: IngredientFormModalProps) {
  const titleId = useId();
  const codeId = useId();
  const nameId = useId();
  const unitId = useId();
  const thresholdId = useId();

  const [code, setCode] = useState(ingredient?.code ?? "");
  const [name, setName] = useState(ingredient?.name ?? "");
  const [baseUnit, setBaseUnit] = useState<BaseUnit>(
    ingredient?.base_unit ?? "g"
  );
  const [minStockThreshold, setMinStockThreshold] = useState(
    ingredient?.min_stock_threshold ?? "0"
  );
  const [fieldErrors, setFieldErrors] = useState<IngredientFieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const codeInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    codeInputRef.current?.focus();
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
    if (isPending) return;

    setFormError(null);

    const clientCheck = validateIngredientInput({
      code,
      name,
      base_unit: baseUnit,
      min_stock_threshold: minStockThreshold,
    });

    if (!clientCheck.valid) {
      setFieldErrors(clientCheck.fieldErrors);
      setFormError("Please fix the highlighted fields before saving.");
      return;
    }

    setFieldErrors({});

    const formData = new FormData();
    if (mode === "edit" && ingredient) {
      formData.set("id", ingredient.id);
    }
    formData.set("code", clientCheck.data.code);
    formData.set("name", clientCheck.data.name);
    formData.set("base_unit", clientCheck.data.base_unit);
    formData.set(
      "min_stock_threshold",
      clientCheck.data.min_stock_threshold_decimal
    );

    startTransition(async () => {
      const initialState = {
        status: "idle" as const,
        message: null,
        fieldErrors: {},
        ingredient: null,
      };

      const result =
        mode === "create"
          ? await createIngredientAction(initialState, formData)
          : await updateIngredientAction(initialState, formData);

      if (result.status === "success") {
        onSuccess(
          result.message ??
            (mode === "create"
              ? "Ingredient created successfully."
              : "Ingredient updated successfully.")
        );
        return;
      }

      setFieldErrors(result.fieldErrors ?? {});
      setFormError(
        result.message ?? "Unable to save ingredient. Please try again."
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
              {mode === "create" ? "Add Ingredient" : "Edit Ingredient"}
            </h2>
            <p className="mt-0.5 text-xs text-[var(--color-text-muted)]">
              {mode === "create"
                ? "Add a raw bakery ingredient tracked in canonical base units (g, ml, pcs)."
                : "Update master details for this ingredient."}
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
              htmlFor={codeId}
              className="block text-xs font-medium text-[var(--color-text-primary)]"
            >
              Ingredient Code <span className="text-[var(--color-danger)]">*</span>
            </label>
            <input
              ref={codeInputRef}
              id={codeId}
              name="code"
              type="text"
              required
              maxLength={32}
              value={code}
              disabled={isPending}
              onChange={(event) => {
                setCode(event.target.value.toUpperCase());
                if (fieldErrors.code) {
                  setFieldErrors((prev) => ({ ...prev, code: undefined }));
                }
              }}
              placeholder="e.g. ING-FLOUR-01"
              aria-invalid={Boolean(fieldErrors.code)}
              aria-describedby={fieldErrors.code ? `${codeId}-error` : `${codeId}-hint`}
              className="mt-1.5 block w-full rounded-lg border border-[var(--color-border)] bg-white px-3 py-2 font-mono text-sm text-[var(--color-text-primary)] placeholder:text-[var(--color-text-muted)] focus:border-[var(--color-amber-500)] focus:outline-none disabled:bg-[var(--color-surface-secondary)]"
            />
            {fieldErrors.code ? (
              <p
                id={`${codeId}-error`}
                className="mt-1 text-xs text-[var(--color-danger)]"
              >
                {fieldErrors.code}
              </p>
            ) : (
              <p
                id={`${codeId}-hint`}
                className="mt-1 text-[11px] text-[var(--color-text-muted)]"
              >
                2–32 characters: uppercase letters, numbers, hyphens, or underscores.
              </p>
            )}
          </div>

          <div>
            <label
              htmlFor={nameId}
              className="block text-xs font-medium text-[var(--color-text-primary)]"
            >
              Ingredient Name <span className="text-[var(--color-danger)]">*</span>
            </label>
            <input
              id={nameId}
              name="name"
              type="text"
              required
              maxLength={120}
              value={name}
              disabled={isPending}
              onChange={(event) => {
                setName(event.target.value);
                if (fieldErrors.name) {
                  setFieldErrors((prev) => ({ ...prev, name: undefined }));
                }
              }}
              placeholder="e.g. High-Protein Wheat Flour"
              aria-invalid={Boolean(fieldErrors.name)}
              aria-describedby={fieldErrors.name ? `${nameId}-error` : undefined}
              className="mt-1.5 block w-full rounded-lg border border-[var(--color-border)] bg-white px-3 py-2 text-sm text-[var(--color-text-primary)] placeholder:text-[var(--color-text-muted)] focus:border-[var(--color-amber-500)] focus:outline-none disabled:bg-[var(--color-surface-secondary)]"
            />
            {fieldErrors.name && (
              <p
                id={`${nameId}-error`}
                className="mt-1 text-xs text-[var(--color-danger)]"
              >
                {fieldErrors.name}
              </p>
            )}
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor={unitId}
                className="block text-xs font-medium text-[var(--color-text-primary)]"
              >
                Canonical Base Unit{" "}
                <span className="text-[var(--color-danger)]">*</span>
              </label>
              <select
                id={unitId}
                name="base_unit"
                required
                value={baseUnit}
                disabled={isPending}
                onChange={(event) => {
                  setBaseUnit(event.target.value as BaseUnit);
                  if (fieldErrors.base_unit) {
                    setFieldErrors((prev) => ({
                      ...prev,
                      base_unit: undefined,
                    }));
                  }
                }}
                aria-invalid={Boolean(fieldErrors.base_unit)}
                aria-describedby={
                  fieldErrors.base_unit ? `${unitId}-error` : `${unitId}-hint`
                }
                className="mt-1.5 block w-full rounded-lg border border-[var(--color-border)] bg-white px-3 py-2 text-sm text-[var(--color-text-primary)] focus:border-[var(--color-amber-500)] focus:outline-none disabled:bg-[var(--color-surface-secondary)]"
              >
                {BASE_UNITS.map((unit) => (
                  <option key={unit} value={unit}>
                    {BASE_UNIT_LABELS[unit]}
                  </option>
                ))}
              </select>
              {fieldErrors.base_unit ? (
                <p
                  id={`${unitId}-error`}
                  className="mt-1 text-xs text-[var(--color-danger)]"
                >
                  {fieldErrors.base_unit}
                </p>
              ) : (
                <p
                  id={`${unitId}-hint`}
                  className="mt-1 text-[11px] text-[var(--color-text-muted)]"
                >
                  {mode === "edit"
                    ? "Locked once stock, recipes, or movements exist."
                    : "Store dry goods in g, liquids in ml, and countable items in pcs."}
                </p>
              )}
            </div>

            <div>
              <label
                htmlFor={thresholdId}
                className="block text-xs font-medium text-[var(--color-text-primary)]"
              >
                Min Stock Threshold ({baseUnit})
              </label>
              <input
                id={thresholdId}
                name="min_stock_threshold"
                type="text"
                inputMode="decimal"
                value={minStockThreshold}
                disabled={isPending}
                onChange={(event) => {
                  setMinStockThreshold(event.target.value);
                  if (fieldErrors.min_stock_threshold) {
                    setFieldErrors((prev) => ({
                      ...prev,
                      min_stock_threshold: undefined,
                    }));
                  }
                }}
                placeholder="0"
                aria-invalid={Boolean(fieldErrors.min_stock_threshold)}
                aria-describedby={
                  fieldErrors.min_stock_threshold
                    ? `${thresholdId}-error`
                    : `${thresholdId}-hint`
                }
                className="mt-1.5 block w-full rounded-lg border border-[var(--color-border)] bg-white px-3 py-2 text-sm text-[var(--color-text-primary)] placeholder:text-[var(--color-text-muted)] focus:border-[var(--color-amber-500)] focus:outline-none disabled:bg-[var(--color-surface-secondary)]"
              />
              {fieldErrors.min_stock_threshold ? (
                <p
                  id={`${thresholdId}-error`}
                  className="mt-1 text-xs text-[var(--color-danger)]"
                >
                  {fieldErrors.min_stock_threshold}
                </p>
              ) : (
                <p
                  id={`${thresholdId}-hint`}
                  className="mt-1 text-[11px] text-[var(--color-text-muted)]"
                >
                  Low-stock alert level (up to 3 decimals, ≥ 0).
                </p>
              )}
            </div>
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
              {isPending
                ? mode === "create"
                  ? "Adding..."
                  : "Saving..."
                : mode === "create"
                  ? "Add Ingredient"
                  : "Save Changes"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

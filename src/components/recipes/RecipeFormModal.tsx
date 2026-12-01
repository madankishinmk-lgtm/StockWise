"use client";

import { useEffect, useId, useMemo, useState, useTransition } from "react";
import { createRecipeAction, updateRecipeAction } from "@/app/actions/recipes";
import {
  validateRecipeInput,
  type RecipeFieldErrors,
} from "@/lib/validations/recipes";
import type {
  ProductRecipeSummary,
  RecipeIngredientOption,
  RecipeProductOption,
} from "@/services/recipes";

interface RecipeFormModalProps {
  mode: "create" | "edit";
  recipe?: ProductRecipeSummary | null;
  availableProducts: RecipeProductOption[];
  ingredients: RecipeIngredientOption[];
  onClose: () => void;
  onSuccess: (message: string) => void;
}

interface FormIngredientRow {
  rowKey: string;
  ingredient_id: string;
  quantity_required: string;
}

export function RecipeFormModal({
  mode,
  recipe = null,
  availableProducts,
  ingredients,
  onClose,
  onSuccess,
}: RecipeFormModalProps) {
  const titleId = useId();
  const productSelectId = useId();
  const batchOutputId = useId();

  const activeIngredients = useMemo(
    () => ingredients.filter((i) => i.is_active),
    [ingredients]
  );

  const ingredientMap = useMemo(
    () => new Map(ingredients.map((i) => [i.id, i])),
    [ingredients]
  );

  const [productId, setProductId] = useState(
    mode === "edit" && recipe
      ? recipe.product_id
      : (availableProducts[0]?.id ?? "")
  );

  const [batchOutput, setBatchOutput] = useState(
    mode === "edit" && recipe ? String(recipe.batch_output_quantity) : "1"
  );

  const [rows, setRows] = useState<FormIngredientRow[]>(() => {
    if (mode === "edit" && recipe && recipe.items.length > 0) {
      return recipe.items.map((item, idx) => ({
        rowKey: `existing-${item.ingredient_id}-${idx}`,
        ingredient_id: item.ingredient_id,
        quantity_required: item.quantity_required,
      }));
    }
    return [
      {
        rowKey: "row-0",
        ingredient_id: activeIngredients[0]?.id ?? "",
        quantity_required: "",
      },
    ];
  });

  const [nextRowSeq, setNextRowSeq] = useState(rows.length + 1);
  const [fieldErrors, setFieldErrors] = useState<RecipeFieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape" && !isPending) {
        onClose();
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isPending, onClose]);

  const selectedIngredientIds = useMemo(
    () => new Set(rows.map((r) => r.ingredient_id).filter(Boolean)),
    [rows]
  );

  function addIngredientRow() {
    const unusedActive = activeIngredients.find(
      (i) => !selectedIngredientIds.has(i.id)
    );
    setRows((prev) => [
      ...prev,
      {
        rowKey: `row-${nextRowSeq}`,
        ingredient_id: unusedActive?.id ?? "",
        quantity_required: "",
      },
    ]);
    setNextRowSeq((prev) => prev + 1);
  }

  function removeIngredientRow(rowKey: string) {
    setRows((prev) =>
      prev.length > 1 ? prev.filter((r) => r.rowKey !== rowKey) : prev
    );
    setFieldErrors((prev) => ({
      ...prev,
      items: undefined,
      itemErrors: undefined,
    }));
  }

  function updateRow(
    rowKey: string,
    patch: Partial<Pick<FormIngredientRow, "ingredient_id" | "quantity_required">>
  ) {
    setRows((prev) =>
      prev.map((row) => (row.rowKey === rowKey ? { ...row, ...patch } : row))
    );
    setFieldErrors((prev) => ({
      ...prev,
      items: undefined,
      itemErrors: undefined,
    }));
  }

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isPending) return;

    setFormError(null);

    const payloadItems = rows.map((row) => ({
      ingredient_id: row.ingredient_id,
      quantity_required: row.quantity_required,
    }));

    const clientCheck = validateRecipeInput({
      product_id: productId,
      batch_output_quantity: batchOutput,
      items: payloadItems,
    });

    if (!clientCheck.valid) {
      setFieldErrors(clientCheck.fieldErrors);
      setFormError("Please fix the highlighted recipe fields before saving.");
      return;
    }

    setFieldErrors({});

    const formData = new FormData();
    formData.set("product_id", clientCheck.data.product_id);
    formData.set(
      "batch_output_quantity",
      String(clientCheck.data.batch_output_quantity)
    );
    formData.set(
      "items_json",
      JSON.stringify(
        clientCheck.data.items.map((item) => ({
          ingredient_id: item.ingredient_id,
          quantity_required: item.quantity_required_decimal,
        }))
      )
    );

    startTransition(async () => {
      const initialState = {
        status: "idle" as const,
        message: null,
        fieldErrors: {},
        receipt: null,
      };

      const result =
        mode === "create"
          ? await createRecipeAction(initialState, formData)
          : await updateRecipeAction(initialState, formData);

      if (result.status === "success") {
        onSuccess(
          result.message ??
            (mode === "create"
              ? "Recipe created successfully."
              : "Recipe updated successfully.")
        );
        return;
      }

      setFieldErrors(result.fieldErrors ?? {});
      setFormError(
        result.message ?? "Unable to save recipe. Please try again."
      );
    });
  }

  const canAddMoreRows = rows.length < activeIngredients.length;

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
        className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-xl border border-[var(--color-border)] bg-white shadow-xl"
      >
        <div className="flex items-start justify-between border-b border-[var(--color-border)] px-5 py-4">
          <div>
            <h2
              id={titleId}
              className="text-base font-semibold text-[var(--color-text-primary)]"
            >
              {mode === "create" ? "Create Recipe" : "Edit Recipe"}
            </h2>
            <p className="mt-0.5 text-xs text-[var(--color-text-muted)]">
              Define batch output (pieces) and raw ingredient quantities in
              canonical base units (g, ml, pcs).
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

        <form onSubmit={handleSubmit} noValidate className="space-y-5 p-5">
          {formError && (
            <div
              role="alert"
              className="rounded-lg border border-red-200 bg-[var(--color-danger-bg)] px-3.5 py-2.5 text-xs text-[var(--color-danger)]"
            >
              {formError}
            </div>
          )}

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div className="sm:col-span-2">
              <label
                htmlFor={productSelectId}
                className="block text-xs font-medium text-[var(--color-text-primary)]"
              >
                Finished Product{" "}
                <span className="text-[var(--color-danger)]">*</span>
              </label>
              {mode === "edit" && recipe ? (
                <div className="mt-1.5 rounded-lg border border-[var(--color-border)] bg-[var(--color-surface-secondary)] px-3 py-2 text-sm text-[var(--color-text-primary)]">
                  <span className="font-mono text-xs text-[var(--color-text-muted)]">
                    {recipe.product_code}
                  </span>{" "}
                  — {recipe.product_name}
                </div>
              ) : (
                <select
                  id={productSelectId}
                  name="product_id"
                  value={productId}
                  disabled={isPending}
                  onChange={(event) => {
                    setProductId(event.target.value);
                    if (fieldErrors.product_id) {
                      setFieldErrors((prev) => ({
                        ...prev,
                        product_id: undefined,
                      }));
                    }
                  }}
                  aria-invalid={Boolean(fieldErrors.product_id)}
                  className="mt-1.5 block w-full rounded-lg border border-[var(--color-border)] bg-white px-3 py-2 text-sm text-[var(--color-text-primary)] focus:border-[var(--color-amber-500)] focus:outline-none disabled:bg-[var(--color-surface-secondary)]"
                >
                  {availableProducts.map((product) => (
                    <option key={product.id} value={product.id}>
                      {product.code} — {product.name}
                    </option>
                  ))}
                </select>
              )}
              {fieldErrors.product_id && (
                <p className="mt-1 text-xs text-[var(--color-danger)]">
                  {fieldErrors.product_id}
                </p>
              )}
            </div>

            <div>
              <label
                htmlFor={batchOutputId}
                className="block text-xs font-medium text-[var(--color-text-primary)]"
              >
                Batch Output (pcs){" "}
                <span className="text-[var(--color-danger)]">*</span>
              </label>
              <input
                id={batchOutputId}
                name="batch_output_quantity"
                type="text"
                inputMode="numeric"
                required
                value={batchOutput}
                disabled={isPending}
                onChange={(event) => {
                  setBatchOutput(event.target.value);
                  if (fieldErrors.batch_output_quantity) {
                    setFieldErrors((prev) => ({
                      ...prev,
                      batch_output_quantity: undefined,
                    }));
                  }
                }}
                placeholder="e.g. 10"
                aria-invalid={Boolean(fieldErrors.batch_output_quantity)}
                className="mt-1.5 block w-full rounded-lg border border-[var(--color-border)] bg-white px-3 py-2 text-sm text-[var(--color-text-primary)] focus:border-[var(--color-amber-500)] focus:outline-none disabled:bg-[var(--color-surface-secondary)]"
              />
              {fieldErrors.batch_output_quantity && (
                <p className="mt-1 text-xs text-[var(--color-danger)]">
                  {fieldErrors.batch_output_quantity}
                </p>
              )}
            </div>
          </div>

          {/* Ingredient Lines */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-xs font-semibold text-[var(--color-text-primary)]">
                  Required Ingredients
                </h3>
                <p className="text-[11px] text-[var(--color-text-muted)]">
                  Each ingredient may appear only once per recipe. Quantities are
                  per batch.
                </p>
              </div>
              <button
                type="button"
                disabled={isPending || !canAddMoreRows}
                onClick={addIngredientRow}
                className="rounded-lg border border-[var(--color-amber-200)] bg-[var(--color-amber-50)] px-3 py-1.5 text-xs font-medium text-[var(--color-amber-800)] hover:bg-[var(--color-amber-100)] disabled:cursor-not-allowed disabled:opacity-50"
              >
                + Add Ingredient
              </button>
            </div>

            {fieldErrors.items && (
              <p className="text-xs text-[var(--color-danger)]">
                {fieldErrors.items}
              </p>
            )}

            <div className="space-y-2.5">
              {rows.map((row, index) => {
                const selectedIng = ingredientMap.get(row.ingredient_id);
                const lineErr = fieldErrors.itemErrors?.[index];

                // Allow active ingredients + this row's currently assigned ingredient (even if later deactivated)
                const rowOptions = ingredients.filter(
                  (ing) => ing.is_active || ing.id === row.ingredient_id
                );

                return (
                  <div
                    key={row.rowKey}
                    className="rounded-lg border border-[var(--color-border)] bg-[var(--color-background)] p-3"
                  >
                    <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-12 sm:items-start">
                      <div className="sm:col-span-7">
                        <label
                          htmlFor={`recipe-ing-${row.rowKey}`}
                          className="block text-[11px] font-medium text-[var(--color-text-secondary)]"
                        >
                          Ingredient #{index + 1}
                        </label>
                        <select
                          id={`recipe-ing-${row.rowKey}`}
                          value={row.ingredient_id}
                          disabled={isPending}
                          onChange={(event) =>
                            updateRow(row.rowKey, {
                              ingredient_id: event.target.value,
                            })
                          }
                          aria-invalid={Boolean(lineErr?.ingredient_id)}
                          className="mt-1 block w-full rounded-lg border border-[var(--color-border)] bg-white px-2.5 py-1.5 text-xs text-[var(--color-text-primary)] focus:border-[var(--color-amber-500)] focus:outline-none"
                        >
                          <option value="">Select ingredient...</option>
                          {rowOptions.map((ing) => (
                            <option
                              key={ing.id}
                              value={ing.id}
                              disabled={
                                ing.id !== row.ingredient_id &&
                                selectedIngredientIds.has(ing.id)
                              }
                            >
                              {ing.code} — {ing.name} ({ing.base_unit})
                              {!ing.is_active ? " [Inactive]" : ""}
                            </option>
                          ))}
                        </select>
                        {lineErr?.ingredient_id && (
                          <p className="mt-1 text-[11px] text-[var(--color-danger)]">
                            {lineErr.ingredient_id}
                          </p>
                        )}
                      </div>

                      <div className="sm:col-span-3">
                        <label
                          htmlFor={`recipe-qty-${row.rowKey}`}
                          className="block text-[11px] font-medium text-[var(--color-text-secondary)]"
                        >
                          Quantity ({selectedIng?.base_unit ?? "unit"})
                        </label>
                        <input
                          id={`recipe-qty-${row.rowKey}`}
                          type="text"
                          inputMode="decimal"
                          value={row.quantity_required}
                          disabled={isPending}
                          onChange={(event) =>
                            updateRow(row.rowKey, {
                              quantity_required: event.target.value,
                            })
                          }
                          placeholder="e.g. 500"
                          aria-invalid={Boolean(lineErr?.quantity_required)}
                          className="mt-1 block w-full rounded-lg border border-[var(--color-border)] bg-white px-2.5 py-1.5 text-xs text-[var(--color-text-primary)] focus:border-[var(--color-amber-500)] focus:outline-none"
                        />
                        {lineErr?.quantity_required && (
                          <p className="mt-1 text-[11px] text-[var(--color-danger)]">
                            {lineErr.quantity_required}
                          </p>
                        )}
                      </div>

                      <div className="flex items-end sm:col-span-2 sm:pt-5">
                        <button
                          type="button"
                          disabled={isPending || rows.length <= 1}
                          onClick={() => removeIngredientRow(row.rowKey)}
                          className="w-full rounded-lg border border-red-200 bg-white px-2.5 py-1.5 text-xs font-medium text-[var(--color-danger)] hover:bg-[var(--color-danger-bg)] disabled:cursor-not-allowed disabled:opacity-40"
                        >
                          Remove
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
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
                  ? "Creating..."
                  : "Saving..."
                : mode === "create"
                  ? "Create Recipe"
                  : "Save Recipe"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

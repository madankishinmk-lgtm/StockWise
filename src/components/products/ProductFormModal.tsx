"use client";

import { useEffect, useId, useRef, useState, useTransition } from "react";
import {
  createProductAction,
  updateProductAction,
} from "@/app/actions/products";
import {
  validateProductInput,
  type ProductFieldErrors,
} from "@/lib/validations/products";
import type { Product } from "@/types";

interface ProductFormModalProps {
  mode: "create" | "edit";
  product?: Product | null;
  onClose: () => void;
  onSuccess: (message: string) => void;
}

export function ProductFormModal({
  mode,
  product = null,
  onClose,
  onSuccess,
}: ProductFormModalProps) {
  const titleId = useId();
  const codeId = useId();
  const nameId = useId();
  const priceId = useId();
  const minStockId = useId();
  const descId = useId();

  const [code, setCode] = useState(product?.code ?? "");
  const [name, setName] = useState(product?.name ?? "");
  const [sellingPrice, setSellingPrice] = useState(
    product?.selling_price ?? ""
  );
  const [minStockThreshold, setMinStockThreshold] = useState(
    product ? String(product.min_stock_threshold) : "0"
  );
  const [description, setDescription] = useState(product?.description ?? "");
  const [fieldErrors, setFieldErrors] = useState<ProductFieldErrors>({});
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

    const clientCheck = validateProductInput({
      code,
      name,
      description,
      selling_price: sellingPrice,
      min_stock_threshold: minStockThreshold,
    });

    if (!clientCheck.valid) {
      setFieldErrors(clientCheck.fieldErrors);
      setFormError("Please fix the highlighted fields before saving.");
      return;
    }

    setFieldErrors({});

    const formData = new FormData();
    if (mode === "edit" && product) {
      formData.set("id", product.id);
    }
    formData.set("code", clientCheck.data.code);
    formData.set("name", clientCheck.data.name);
    formData.set("selling_price", clientCheck.data.selling_price_decimal);
    formData.set(
      "min_stock_threshold",
      String(clientCheck.data.min_stock_threshold)
    );
    if (clientCheck.data.description) {
      formData.set("description", clientCheck.data.description);
    }

    startTransition(async () => {
      const initialState = {
        status: "idle" as const,
        message: null,
        fieldErrors: {},
        product: null,
      };

      const result =
        mode === "create"
          ? await createProductAction(initialState, formData)
          : await updateProductAction(initialState, formData);

      if (result.status === "success") {
        onSuccess(
          result.message ??
            (mode === "create"
              ? "Product created successfully."
              : "Product updated successfully.")
        );
        return;
      }

      setFieldErrors(result.fieldErrors ?? {});
      setFormError(
        result.message ?? "Unable to save product. Please try again."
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
              {mode === "create" ? "Add Product" : "Edit Product"}
            </h2>
            <p className="mt-0.5 text-xs text-[var(--color-text-muted)]">
              {mode === "create"
                ? "Add a finished bakery product to the catalog with its IDR selling price."
                : "Update catalog details. Historical sales and production snapshots remain unchanged."}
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
              Product Code / SKU{" "}
              <span className="text-[var(--color-danger)]">*</span>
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
              placeholder="e.g. PRD-CROISSANT-01"
              aria-invalid={Boolean(fieldErrors.code)}
              aria-describedby={
                fieldErrors.code ? `${codeId}-error` : `${codeId}-hint`
              }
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
                2–32 characters: uppercase letters, numbers, hyphens, or
                underscores.
              </p>
            )}
          </div>

          <div>
            <label
              htmlFor={nameId}
              className="block text-xs font-medium text-[var(--color-text-primary)]"
            >
              Product Name <span className="text-[var(--color-danger)]">*</span>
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
              placeholder="e.g. Butter Croissant"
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
                htmlFor={priceId}
                className="block text-xs font-medium text-[var(--color-text-primary)]"
              >
                Selling Price (IDR){" "}
                <span className="text-[var(--color-danger)]">*</span>
              </label>
              <input
                id={priceId}
                name="selling_price"
                type="text"
                inputMode="decimal"
                required
                value={sellingPrice}
                disabled={isPending}
                onChange={(event) => {
                  setSellingPrice(event.target.value);
                  if (fieldErrors.selling_price) {
                    setFieldErrors((prev) => ({
                      ...prev,
                      selling_price: undefined,
                    }));
                  }
                }}
                placeholder="e.g. 18000"
                aria-invalid={Boolean(fieldErrors.selling_price)}
                aria-describedby={
                  fieldErrors.selling_price
                    ? `${priceId}-error`
                    : `${priceId}-hint`
                }
                className="mt-1.5 block w-full rounded-lg border border-[var(--color-border)] bg-white px-3 py-2 text-sm text-[var(--color-text-primary)] placeholder:text-[var(--color-text-muted)] focus:border-[var(--color-amber-500)] focus:outline-none disabled:bg-[var(--color-surface-secondary)]"
              />
              {fieldErrors.selling_price ? (
                <p
                  id={`${priceId}-error`}
                  className="mt-1 text-xs text-[var(--color-danger)]"
                >
                  {fieldErrors.selling_price}
                </p>
              ) : (
                <p
                  id={`${priceId}-hint`}
                  className="mt-1 text-[11px] text-[var(--color-text-muted)]"
                >
                  Must be greater than 0 (up to 2 decimal places).
                </p>
              )}
            </div>

            <div>
              <label
                htmlFor={minStockId}
                className="block text-xs font-medium text-[var(--color-text-primary)]"
              >
                Min Stock Threshold (pcs)
              </label>
              <input
                id={minStockId}
                name="min_stock_threshold"
                type="text"
                inputMode="numeric"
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
                    ? `${minStockId}-error`
                    : `${minStockId}-hint`
                }
                className="mt-1.5 block w-full rounded-lg border border-[var(--color-border)] bg-white px-3 py-2 text-sm text-[var(--color-text-primary)] placeholder:text-[var(--color-text-muted)] focus:border-[var(--color-amber-500)] focus:outline-none disabled:bg-[var(--color-surface-secondary)]"
              />
              {fieldErrors.min_stock_threshold ? (
                <p
                  id={`${minStockId}-error`}
                  className="mt-1 text-xs text-[var(--color-danger)]"
                >
                  {fieldErrors.min_stock_threshold}
                </p>
              ) : (
                <p
                  id={`${minStockId}-hint`}
                  className="mt-1 text-[11px] text-[var(--color-text-muted)]"
                >
                  Whole units (≥ 0) for low-stock alerts.
                </p>
              )}
            </div>
          </div>

          <div>
            <label
              htmlFor={descId}
              className="block text-xs font-medium text-[var(--color-text-primary)]"
            >
              Description{" "}
              <span className="text-[var(--color-text-muted)]">(optional)</span>
            </label>
            <textarea
              id={descId}
              name="description"
              rows={3}
              maxLength={500}
              value={description}
              disabled={isPending}
              onChange={(event) => {
                setDescription(event.target.value);
                if (fieldErrors.description) {
                  setFieldErrors((prev) => ({
                    ...prev,
                    description: undefined,
                  }));
                }
              }}
              placeholder="e.g. Flaky laminated French-style butter pastry baked fresh daily."
              aria-invalid={Boolean(fieldErrors.description)}
              aria-describedby={
                fieldErrors.description ? `${descId}-error` : undefined
              }
              className="mt-1.5 block w-full rounded-lg border border-[var(--color-border)] bg-white px-3 py-2 text-sm text-[var(--color-text-primary)] placeholder:text-[var(--color-text-muted)] focus:border-[var(--color-amber-500)] focus:outline-none disabled:bg-[var(--color-surface-secondary)]"
            />
            {fieldErrors.description && (
              <p
                id={`${descId}-error`}
                className="mt-1 text-xs text-[var(--color-danger)]"
              >
                {fieldErrors.description}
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
              {isPending
                ? mode === "create"
                  ? "Adding..."
                  : "Saving..."
                : mode === "create"
                  ? "Add Product"
                  : "Save Changes"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

"use client";

import { useEffect, useId, useMemo, useState, useTransition } from "react";
import { recordProductionBatchAction } from "@/app/actions/production";
import { Badge } from "@/components/ui/Badge";
import {
  computeProductionPreview,
  validateProductionInput,
  type ProductionFieldErrors,
} from "@/lib/validations/production";
import type {
  ProducibleProduct,
  ProductionBatchReceipt,
} from "@/services/production";

interface RecordProductionModalProps {
  producibleProducts: ProducibleProduct[];
  onClose: () => void;
  onSuccess: (receipt: ProductionBatchReceipt, productName: string) => void;
}

function generateIdempotencyKey(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `prod-${crypto.randomUUID()}`;
  }
  return `prod-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function formatQty(value: number | string): string {
  const num = typeof value === "string" ? Number(value) : value;
  if (!Number.isFinite(num)) return String(value);
  return new Intl.NumberFormat("en-US", {
    minimumFractionDigits: 0,
    maximumFractionDigits: 3,
  }).format(num);
}

export function RecordProductionModal({
  producibleProducts,
  onClose,
  onSuccess,
}: RecordProductionModalProps) {
  const titleId = useId();
  const productSelectId = useId();
  const batchCountId = useId();
  const notesId = useId();

  const [productId, setProductId] = useState(
    producibleProducts[0]?.product_id ?? ""
  );
  const [batchCount, setBatchCount] = useState("1");
  const [notes, setNotes] = useState("");
  // Preserved across retries of the same pending request; regenerated only
  // when starting a genuinely different product/batch_count request.
  const [idempotencyKey, setIdempotencyKey] = useState<string>(() =>
    generateIdempotencyKey()
  );
  const [fieldErrors, setFieldErrors] = useState<ProductionFieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const selectedProduct = useMemo(
    () =>
      producibleProducts.find((p) => p.product_id === productId) ?? null,
    [producibleProducts, productId]
  );

  const preview = useMemo(() => {
    if (!selectedProduct) return null;
    return computeProductionPreview(
      batchCount,
      selectedProduct.batch_output_quantity,
      selectedProduct.ingredients
    );
  }, [selectedProduct, batchCount]);

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape" && !isPending) {
        onClose();
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isPending, onClose]);

  function handleProductChange(nextProductId: string) {
    setProductId(nextProductId);
    setIdempotencyKey(generateIdempotencyKey());
    setFormError(null);
    setFieldErrors((prev) => ({ ...prev, product_id: undefined }));
  }

  function handleBatchCountChange(nextCount: string) {
    setBatchCount(nextCount);
    setIdempotencyKey(generateIdempotencyKey());
    setFormError(null);
    setFieldErrors((prev) => ({ ...prev, batch_count: undefined }));
  }

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isPending || !selectedProduct) return;

    setFormError(null);

    const clientCheck = validateProductionInput({
      product_id: productId,
      batch_count: batchCount,
      idempotency_key: idempotencyKey,
      notes,
    });

    if (!clientCheck.valid) {
      setFieldErrors(clientCheck.fieldErrors);
      setFormError("Please fix the highlighted fields before recording.");
      return;
    }

    if (preview?.has_insufficient_stock) {
      setFieldErrors({
        batch_count:
          "Insufficient ingredient stock for the requested batch count.",
      });
      setFormError(
        "One or more required ingredients do not have enough stock on hand."
      );
      return;
    }

    setFieldErrors({});

    const formData = new FormData();
    formData.set("product_id", clientCheck.data.product_id);
    formData.set("batch_count", String(clientCheck.data.batch_count));
    formData.set("idempotency_key", clientCheck.data.idempotency_key);
    if (clientCheck.data.notes) {
      formData.set("notes", clientCheck.data.notes);
    }

    startTransition(async () => {
      const result = await recordProductionBatchAction(
        { status: "idle", message: null, fieldErrors: {}, receipt: null },
        formData
      );

      if (result.status === "success" && result.receipt) {
        onSuccess(result.receipt, selectedProduct.product_name);
        return;
      }

      setFieldErrors(result.fieldErrors ?? {});
      setFormError(
        result.message ??
          "Unable to record production batch. Please try again."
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
        className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-xl border border-[var(--color-border)] bg-white shadow-xl"
      >
        <div className="flex items-start justify-between border-b border-[var(--color-border)] px-5 py-4">
          <div>
            <h2
              id={titleId}
              className="text-base font-semibold text-[var(--color-text-primary)]"
            >
              Record Production Batch
            </h2>
            <p className="mt-0.5 text-xs text-[var(--color-text-muted)]">
              Atomically deduct required raw ingredients and increment finished
              product stock.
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

        {producibleProducts.length === 0 ? (
          <div className="p-5">
            <p className="text-xs text-[var(--color-text-secondary)]">
              No active products currently have an active recipe with active
              ingredients. Define or activate a recipe first.
            </p>
            <div className="mt-4 flex justify-end">
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg border border-[var(--color-border)] bg-white px-4 py-2 text-xs font-medium text-[var(--color-text-secondary)]"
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

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div className="sm:col-span-2">
                <label
                  htmlFor={productSelectId}
                  className="block text-xs font-medium text-[var(--color-text-primary)]"
                >
                  Product &amp; Recipe{" "}
                  <span className="text-[var(--color-danger)]">*</span>
                </label>
                <select
                  id={productSelectId}
                  name="product_id"
                  value={productId}
                  disabled={isPending}
                  onChange={(event) => handleProductChange(event.target.value)}
                  aria-invalid={Boolean(fieldErrors.product_id)}
                  className="mt-1.5 block w-full rounded-lg border border-[var(--color-border)] bg-white px-3 py-2 text-sm text-[var(--color-text-primary)] focus:border-[var(--color-amber-500)] focus:outline-none disabled:bg-[var(--color-surface-secondary)]"
                >
                  {producibleProducts.map((product) => (
                    <option key={product.product_id} value={product.product_id}>
                      {product.product_code} — {product.product_name} (
                      {product.batch_output_quantity} pcs/batch)
                    </option>
                  ))}
                </select>
                {fieldErrors.product_id && (
                  <p className="mt-1 text-xs text-[var(--color-danger)]">
                    {fieldErrors.product_id}
                  </p>
                )}
              </div>

              <div>
                <label
                  htmlFor={batchCountId}
                  className="block text-xs font-medium text-[var(--color-text-primary)]"
                >
                  Number of Batches{" "}
                  <span className="text-[var(--color-danger)]">*</span>
                </label>
                <input
                  id={batchCountId}
                  name="batch_count"
                  type="text"
                  inputMode="numeric"
                  required
                  value={batchCount}
                  disabled={isPending}
                  onChange={(event) =>
                    handleBatchCountChange(event.target.value)
                  }
                  placeholder="e.g. 2"
                  aria-invalid={Boolean(
                    fieldErrors.batch_count || preview?.has_insufficient_stock
                  )}
                  className="mt-1.5 block w-full rounded-lg border border-[var(--color-border)] bg-white px-3 py-2 text-sm text-[var(--color-text-primary)] focus:border-[var(--color-amber-500)] focus:outline-none disabled:bg-[var(--color-surface-secondary)]"
                />
                {fieldErrors.batch_count && (
                  <p className="mt-1 text-xs text-[var(--color-danger)]">
                    {fieldErrors.batch_count}
                  </p>
                )}
              </div>
            </div>

            {selectedProduct && (
              <div className="grid grid-cols-3 gap-3 rounded-lg border border-[var(--color-amber-200)] bg-[var(--color-amber-50)] p-3 text-xs">
                <div>
                  <p className="text-[11px] text-[var(--color-amber-800)]">
                    Recipe Output
                  </p>
                  <p className="mt-0.5 font-mono font-semibold text-[var(--color-amber-900)]">
                    {selectedProduct.batch_output_quantity} pcs / batch
                  </p>
                </div>
                <div>
                  <p className="text-[11px] text-[var(--color-amber-800)]">
                    Total to Produce
                  </p>
                  <p className="mt-0.5 font-mono font-semibold text-[var(--color-amber-900)]">
                    {preview ? `${preview.quantity_produced} pcs` : "—"}
                  </p>
                </div>
                <div>
                  <p className="text-[11px] text-[var(--color-amber-800)]">
                    Current Finished Stock
                  </p>
                  <p className="mt-0.5 font-mono font-semibold text-[var(--color-amber-900)]">
                    {selectedProduct.current_product_stock} pcs
                  </p>
                </div>
              </div>
            )}

            {/* Live Ingredient Requirement Preview */}
            {preview && (
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-semibold text-[var(--color-text-primary)]">
                    Ingredient Requirements Preview
                  </h3>
                  <span className="text-[11px] text-[var(--color-text-muted)]">
                    Advisory preview — verified atomically in database
                  </span>
                </div>

                <div className="overflow-x-auto rounded-lg border border-[var(--color-border)]">
                  <table className="w-full border-collapse text-left text-xs">
                    <thead>
                      <tr className="border-b border-[var(--color-border)] bg-[var(--color-surface-secondary)] text-[11px] font-semibold uppercase tracking-wide text-[var(--color-text-muted)]">
                        <th className="px-3 py-2">Ingredient</th>
                        <th className="px-3 py-2 text-right">Per Batch</th>
                        <th className="px-3 py-2 text-right">Total Req.</th>
                        <th className="px-3 py-2 text-right">Available</th>
                        <th className="px-3 py-2 text-right">Remaining</th>
                        <th className="px-3 py-2">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--color-border-subtle)]">
                      {preview.rows.map((row) => (
                        <tr key={row.ingredient_id}>
                          <td className="px-3 py-2">
                            <p className="font-medium text-[var(--color-text-primary)]">
                              {row.ingredient_name}
                            </p>
                            <p className="font-mono text-[10px] text-[var(--color-text-muted)]">
                              {row.ingredient_code}
                            </p>
                          </td>
                          <td className="whitespace-nowrap px-3 py-2 text-right font-mono text-[var(--color-text-secondary)]">
                            {formatQty(row.quantity_per_batch)} {row.base_unit}
                          </td>
                          <td className="whitespace-nowrap px-3 py-2 text-right font-mono font-semibold text-[var(--color-text-primary)]">
                            {formatQty(row.total_required)} {row.base_unit}
                          </td>
                          <td className="whitespace-nowrap px-3 py-2 text-right font-mono text-[var(--color-text-secondary)]">
                            {formatQty(row.available_stock)} {row.base_unit}
                          </td>
                          <td
                            className={
                              row.sufficient
                                ? "whitespace-nowrap px-3 py-2 text-right font-mono text-[var(--color-text-secondary)]"
                                : "whitespace-nowrap px-3 py-2 text-right font-mono font-semibold text-[var(--color-danger)]"
                            }
                          >
                            {formatQty(row.remaining_stock)} {row.base_unit}
                          </td>
                          <td className="whitespace-nowrap px-3 py-2">
                            <Badge
                              variant={row.sufficient ? "success" : "danger"}
                              size="sm"
                            >
                              {row.sufficient ? "Sufficient" : "Insufficient"}
                            </Badge>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {preview.has_insufficient_stock && (
                  <p role="alert" className="text-xs text-[var(--color-danger)]">
                    Insufficient ingredient stock to produce{" "}
                    {preview.quantity_produced} pcs. Reduce batch count or
                    record stock intake first.
                  </p>
                )}
              </div>
            )}

            <div>
              <label
                htmlFor={notesId}
                className="block text-xs font-medium text-[var(--color-text-primary)]"
              >
                Production Notes{" "}
                <span className="text-[var(--color-text-muted)]">(optional)</span>
              </label>
              <textarea
                id={notesId}
                name="notes"
                rows={2}
                maxLength={500}
                value={notes}
                disabled={isPending}
                onChange={(event) => {
                  setNotes(event.target.value);
                  if (fieldErrors.notes) {
                    setFieldErrors((prev) => ({ ...prev, notes: undefined }));
                  }
                }}
                placeholder="e.g. Morning oven batch #1"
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
                disabled={
                  isPending ||
                  !preview ||
                  Boolean(preview.has_insufficient_stock)
                }
                className="inline-flex items-center gap-2 rounded-lg bg-[var(--color-amber-600)] px-4 py-2 text-xs font-medium text-white shadow-sm hover:bg-[var(--color-amber-700)] disabled:cursor-not-allowed disabled:opacity-60"
              >
                {isPending ? "Recording Production..." : "Confirm Production"}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}

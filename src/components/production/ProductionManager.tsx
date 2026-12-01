"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Badge } from "@/components/ui/Badge";
import { EmptyState } from "@/components/ui/EmptyState";
import { PageHeader } from "@/components/ui/PageHeader";
import { SectionCard } from "@/components/ui/SectionCard";
import { ProductionBatchDetailModal } from "@/components/production/ProductionBatchDetailModal";
import { RecordProductionModal } from "@/components/production/RecordProductionModal";
import { formatDateTime } from "@/lib/utils";
import type {
  ProducibleProduct,
  ProductionBatchOperationalRecord,
  ProductionBatchReceipt,
  ProductionHistoryPagination,
} from "@/services/production";

interface ProductionManagerProps {
  producibleProducts: ProducibleProduct[];
  batches: ProductionBatchOperationalRecord[];
  pagination: ProductionHistoryPagination;
  initialError: string | null;
}

export function ProductionManager({
  producibleProducts,
  batches,
  pagination,
  initialError,
}: ProductionManagerProps) {
  const router = useRouter();
  const [isRefreshing, startRefresh] = useTransition();

  const [isRecordModalOpen, setIsRecordModalOpen] = useState(false);
  const [selectedBatch, setSelectedBatch] =
    useState<ProductionBatchOperationalRecord | null>(null);
  const [lastReceipt, setLastReceipt] = useState<{
    receipt: ProductionBatchReceipt;
    productName: string;
  } | null>(null);

  const pageUnitsProduced = batches.reduce(
    (sum, b) => sum + b.quantity_produced,
    0
  );

  function handleRecordSuccess(
    receipt: ProductionBatchReceipt,
    productName: string
  ) {
    setIsRecordModalOpen(false);
    setLastReceipt({ receipt, productName });
    startRefresh(() => {
      router.refresh();
    });
  }

  function goToPage(nextPage: number) {
    const url = nextPage > 1 ? `/production?page=${nextPage}` : "/production";
    startRefresh(() => {
      router.push(url);
    });
  }

  const startItem =
    pagination.totalCount === 0
      ? 0
      : (pagination.page - 1) * pagination.pageSize + 1;
  const endItem = Math.min(
    pagination.page * pagination.pageSize,
    pagination.totalCount
  );

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <PageHeader
        title="Production"
        description="Record completed bakery production batches to deduct raw ingredients and increase finished-product stock."
        action={
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={isRefreshing}
              onClick={() => startRefresh(() => router.refresh())}
              className="rounded-lg border border-[var(--color-border)] bg-white px-3.5 py-2 text-xs font-medium text-[var(--color-text-secondary)] hover:bg-[var(--color-surface-secondary)] disabled:opacity-50"
            >
              {isRefreshing ? "Refreshing..." : "Refresh"}
            </button>
            <button
              type="button"
              disabled={producibleProducts.length === 0}
              title={
                producibleProducts.length === 0
                  ? "At least one active product with an active recipe is required"
                  : undefined
              }
              onClick={() => {
                setLastReceipt(null);
                setIsRecordModalOpen(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--color-amber-600)] px-4 py-2 text-xs font-medium text-white shadow-sm hover:bg-[var(--color-amber-700)] disabled:cursor-not-allowed disabled:opacity-50"
            >
              <svg
                className="h-4 w-4"
                viewBox="0 0 20 20"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                aria-hidden="true"
              >
                <path d="M10 4v12M4 10h12" strokeLinecap="round" />
              </svg>
              Record Production
            </button>
          </div>
        }
      />

      {/* Operational Production Receipt Banner (No Financial Fields) */}
      {lastReceipt && (
        <div
          role="status"
          className="flex flex-wrap items-start justify-between gap-3 rounded-xl border border-green-200 bg-[var(--color-success-bg)] px-4 py-3 text-xs text-[var(--color-success)]"
        >
          <div className="space-y-0.5">
            <p className="font-semibold">
              {lastReceipt.receipt.was_duplicate
                ? `Production batch ${lastReceipt.receipt.reference_code} was already recorded.`
                : `Production batch ${lastReceipt.receipt.reference_code} recorded successfully.`}
            </p>
            <p className="text-[var(--color-text-secondary)]">
              <span className="font-medium text-[var(--color-text-primary)]">
                {lastReceipt.productName}
              </span>{" "}
              ·{" "}
              <span className="font-mono font-semibold text-[var(--color-success)]">
                +{lastReceipt.receipt.quantity_produced} pcs
              </span>{" "}
              · {formatDateTime(lastReceipt.receipt.produced_at)}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setLastReceipt(null)}
            aria-label="Dismiss receipt"
            className="shrink-0 rounded px-1.5 py-0.5 text-xs font-medium underline-offset-2 hover:underline"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Operational Summary Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="rounded-xl border border-[var(--color-border)] bg-white p-4 shadow-sm">
          <p className="text-xs font-medium text-[var(--color-text-muted)]">
            Producible Products
          </p>
          <p className="mt-1 text-2xl font-semibold text-[var(--color-text-primary)]">
            {producibleProducts.length}
          </p>
        </div>
        <div className="rounded-xl border border-[var(--color-border)] bg-white p-4 shadow-sm">
          <p className="text-xs font-medium text-[var(--color-text-muted)]">
            Total Batches Recorded
          </p>
          <p className="mt-1 text-2xl font-semibold text-[var(--color-text-primary)]">
            {pagination.totalCount}
          </p>
        </div>
        <div className="rounded-xl border border-[var(--color-border)] bg-white p-4 shadow-sm">
          <p className="text-xs font-medium text-[var(--color-text-muted)]">
            Units Produced (This Page)
          </p>
          <p className="mt-1 text-2xl font-semibold text-[var(--color-success)]">
            {pageUnitsProduced} pcs
          </p>
        </div>
      </div>

      {/* Production History */}
      <SectionCard
        title="Production History"
        description="Immutable operational log of completed production batches (newest first)."
      >
        {initialError ? (
          <div
            role="alert"
            className="flex flex-col items-center justify-center rounded-lg border border-red-200 bg-[var(--color-danger-bg)] px-6 py-10 text-center"
          >
            <p className="text-sm font-medium text-[var(--color-danger)]">
              Unable to load production history
            </p>
            <p className="mt-1 max-w-md text-xs text-[var(--color-text-secondary)]">
              {initialError}
            </p>
            <button
              type="button"
              onClick={() => startRefresh(() => router.refresh())}
              className="mt-4 rounded-lg border border-[var(--color-border)] bg-white px-4 py-2 text-xs font-medium text-[var(--color-text-primary)] hover:bg-[var(--color-surface-secondary)]"
            >
              Retry
            </button>
          </div>
        ) : batches.length === 0 ? (
          <EmptyState
            title="No production batches recorded yet"
            description={
              producibleProducts.length > 0
                ? "Record your first bakery production batch to atomically deduct raw ingredients and stock finished products."
                : "Ensure you have at least one active product with an active recipe and sufficient ingredient stock."
            }
            action={
              producibleProducts.length > 0 ? (
                <button
                  type="button"
                  onClick={() => setIsRecordModalOpen(true)}
                  className="rounded-lg bg-[var(--color-amber-600)] px-4 py-2 text-xs font-medium text-white shadow-sm hover:bg-[var(--color-amber-700)]"
                >
                  Record First Batch
                </button>
              ) : undefined
            }
          />
        ) : (
          <>
            {/* Desktop Table */}
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-[var(--color-border)] text-[11px] font-semibold uppercase tracking-wide text-[var(--color-text-muted)]">
                    <th className="py-3 pr-4">Reference</th>
                    <th className="px-4 py-3">Product</th>
                    <th className="px-4 py-3 text-right">Produced</th>
                    <th className="px-4 py-3">Produced By</th>
                    <th className="px-4 py-3">Date &amp; Time</th>
                    <th className="py-3 pl-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--color-border-subtle)]">
                  {batches.map((batch) => (
                    <tr
                      key={batch.id}
                      className="hover:bg-[var(--color-background)]"
                    >
                      <td className="whitespace-nowrap py-3 pr-4 font-mono text-xs font-medium text-[var(--color-text-primary)]">
                        {batch.reference_code}
                      </td>
                      <td className="px-4 py-3">
                        <p className="font-medium text-[var(--color-text-primary)]">
                          {batch.product_name}
                        </p>
                        <p className="font-mono text-[11px] text-[var(--color-text-muted)]">
                          {batch.product_code}
                        </p>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-right font-mono font-semibold text-[var(--color-success)]">
                        +{batch.quantity_produced} pcs
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-[var(--color-text-secondary)]">
                        {batch.produced_by_name}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-[var(--color-text-muted)]">
                        {formatDateTime(batch.produced_at)}
                      </td>
                      <td className="whitespace-nowrap py-3 pl-4 text-right">
                        <button
                          type="button"
                          onClick={() => setSelectedBatch(batch)}
                          className="rounded-md border border-[var(--color-border)] bg-white px-2.5 py-1 text-xs font-medium text-[var(--color-text-primary)] hover:bg-[var(--color-surface-secondary)]"
                        >
                          Details
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Mobile Card List */}
            <div className="space-y-3 md:hidden">
              {batches.map((batch) => (
                <div
                  key={batch.id}
                  className="rounded-lg border border-[var(--color-border)] bg-[var(--color-background)] p-4"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="font-mono text-xs font-semibold text-[var(--color-text-primary)]">
                        {batch.reference_code}
                      </p>
                      <p className="mt-0.5 text-sm font-medium text-[var(--color-text-primary)]">
                        {batch.product_name}
                      </p>
                    </div>
                    <Badge variant="success" size="sm">
                      +{batch.quantity_produced} pcs
                    </Badge>
                  </div>
                  <p className="mt-2 text-xs text-[var(--color-text-muted)]">
                    {batch.produced_by_name} ·{" "}
                    {formatDateTime(batch.produced_at)}
                  </p>
                  <div className="mt-3 border-t border-[var(--color-border)] pt-3">
                    <button
                      type="button"
                      onClick={() => setSelectedBatch(batch)}
                      className="w-full rounded-lg border border-[var(--color-border)] bg-white px-3 py-1.5 text-xs font-medium text-[var(--color-text-primary)] hover:bg-[var(--color-surface-secondary)]"
                    >
                      View Consumption Details
                    </button>
                  </div>
                </div>
              ))}
            </div>

            {/* Pagination */}
            <nav
              aria-label="Production history pagination"
              className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-[var(--color-border)] pt-4 text-xs"
            >
              <span className="text-[var(--color-text-muted)]">
                Showing {startItem}–{endItem} of {pagination.totalCount} batch
                {pagination.totalCount === 1 ? "" : "es"} (Page{" "}
                {pagination.page} of {pagination.totalPages})
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={!pagination.hasPreviousPage || isRefreshing}
                  onClick={() => goToPage(pagination.page - 1)}
                  className="rounded-lg border border-[var(--color-border)] bg-white px-3 py-1.5 font-medium text-[var(--color-text-primary)] hover:bg-[var(--color-surface-secondary)] disabled:cursor-not-allowed disabled:opacity-50"
                >
                  Previous
                </button>
                <button
                  type="button"
                  disabled={!pagination.hasNextPage || isRefreshing}
                  onClick={() => goToPage(pagination.page + 1)}
                  className="rounded-lg border border-[var(--color-border)] bg-white px-3 py-1.5 font-medium text-[var(--color-text-primary)] hover:bg-[var(--color-surface-secondary)] disabled:cursor-not-allowed disabled:opacity-50"
                >
                  Next
                </button>
              </div>
            </nav>
          </>
        )}
      </SectionCard>

      {isRecordModalOpen && (
        <RecordProductionModal
          producibleProducts={producibleProducts}
          onClose={() => setIsRecordModalOpen(false)}
          onSuccess={handleRecordSuccess}
        />
      )}

      {selectedBatch && (
        <ProductionBatchDetailModal
          batch={selectedBatch}
          onClose={() => setSelectedBatch(null)}
        />
      )}
    </div>
  );
}

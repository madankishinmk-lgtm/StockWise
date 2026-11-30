"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Badge } from "@/components/ui/Badge";
import { EmptyState } from "@/components/ui/EmptyState";
import { PageHeader } from "@/components/ui/PageHeader";
import { SectionCard } from "@/components/ui/SectionCard";
import { ProductFormModal } from "@/components/products/ProductFormModal";
import { ProductStatusDialog } from "@/components/products/ProductStatusDialog";
import { formatCurrency, formatDate, truncate } from "@/lib/utils";
import type { ProductWithStock } from "@/services/products";
import type { UserRole } from "@/types";

interface ProductsManagerProps {
  initialProducts: ProductWithStock[];
  initialError: string | null;
  canManage: boolean;
  userRole: UserRole;
}

type StatusFilter = "all" | "active" | "inactive";

export function ProductsManager({
  initialProducts,
  initialError,
  canManage,
  userRole,
}: ProductsManagerProps) {
  const router = useRouter();

  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");

  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    message: string;
  } | null>(null);

  const [modalState, setModalState] = useState<
    | { open: false }
    | { open: true; mode: "create" }
    | { open: true; mode: "edit"; product: ProductWithStock }
  >({ open: false });

  const [statusDialogProduct, setStatusDialogProduct] =
    useState<ProductWithStock | null>(null);

  const canFilterInactive = userRole !== "cashier";

  const activeCount = useMemo(
    () => initialProducts.filter((item) => item.is_active).length,
    [initialProducts]
  );

  const inactiveCount = initialProducts.length - activeCount;

  const filteredProducts = useMemo(() => {
    const normalizedQuery = searchQuery.trim().toLowerCase();

    return initialProducts.filter((item) => {
      if (canFilterInactive) {
        if (statusFilter === "active" && !item.is_active) return false;
        if (statusFilter === "inactive" && item.is_active) return false;
      }

      if (normalizedQuery.length > 0) {
        const matchesName = item.name.toLowerCase().includes(normalizedQuery);
        const matchesCode = item.code.toLowerCase().includes(normalizedQuery);
        if (!matchesName && !matchesCode) return false;
      }

      return true;
    });
  }, [initialProducts, searchQuery, statusFilter, canFilterInactive]);

  const hasActiveFilters =
    searchQuery.trim().length > 0 ||
    (canFilterInactive && statusFilter !== "all");

  function handleMutationSuccess(message: string) {
    setModalState({ open: false });
    setStatusDialogProduct(null);
    setFeedback({ type: "success", message });
    router.refresh();
  }

  function clearFilters() {
    setSearchQuery("");
    setStatusFilter("all");
  }

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <PageHeader
        title="Products"
        description="Manage finished bakery products, IDR selling prices, and catalog availability."
        action={
          canManage ? (
            <button
              type="button"
              onClick={() => {
                setFeedback(null);
                setModalState({ open: true, mode: "create" });
              }}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--color-amber-600)] px-4 py-2 text-xs font-medium text-white shadow-sm hover:bg-[var(--color-amber-700)]"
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
              Add Product
            </button>
          ) : undefined
        }
      />

      {!canManage && (
        <div
          role="note"
          className="rounded-lg border border-[var(--color-border)] bg-[var(--color-surface-secondary)] px-4 py-3 text-xs text-[var(--color-text-secondary)]"
        >
          <span className="font-medium text-[var(--color-text-primary)]">
            Read-only access:
          </span>{" "}
          {userRole === "cashier"
            ? "Cashiers can view active bakery products and selling prices. Only the Bakery Owner can add, edit, or deactivate products."
            : "Production Staff can view bakery products and finished-stock quantities. Only the Bakery Owner can add, edit, or deactivate products."}
        </div>
      )}

      {feedback && (
        <div
          role={feedback.type === "error" ? "alert" : "status"}
          className={
            feedback.type === "error"
              ? "flex items-center justify-between gap-3 rounded-lg border border-red-200 bg-[var(--color-danger-bg)] px-4 py-3 text-xs text-[var(--color-danger)]"
              : "flex items-center justify-between gap-3 rounded-lg border border-green-200 bg-[var(--color-success-bg)] px-4 py-3 text-xs text-[var(--color-success)]"
          }
        >
          <span>{feedback.message}</span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            aria-label="Dismiss notification"
            className="shrink-0 rounded px-1.5 py-0.5 text-xs font-medium underline-offset-2 hover:underline"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Summary metrics */}
      <div
        className={
          canFilterInactive
            ? "grid grid-cols-1 gap-4 sm:grid-cols-3"
            : "grid grid-cols-1 gap-4 sm:grid-cols-2"
        }
      >
        <div className="rounded-xl border border-[var(--color-border)] bg-white p-4 shadow-sm">
          <p className="text-xs font-medium text-[var(--color-text-muted)]">
            {canFilterInactive ? "Total Products" : "Active Products"}
          </p>
          <p className="mt-1 text-2xl font-semibold text-[var(--color-text-primary)]">
            {initialProducts.length}
          </p>
        </div>
        {canFilterInactive && (
          <>
            <div className="rounded-xl border border-[var(--color-border)] bg-white p-4 shadow-sm">
              <p className="text-xs font-medium text-[var(--color-text-muted)]">
                Active
              </p>
              <p className="mt-1 text-2xl font-semibold text-[var(--color-success)]">
                {activeCount}
              </p>
            </div>
            <div className="rounded-xl border border-[var(--color-border)] bg-white p-4 shadow-sm">
              <p className="text-xs font-medium text-[var(--color-text-muted)]">
                Inactive
              </p>
              <p className="mt-1 text-2xl font-semibold text-[var(--color-text-secondary)]">
                {inactiveCount}
              </p>
            </div>
          </>
        )}
      </div>

      <SectionCard
        title="Product Catalog"
        description="Finished bakery products tracked in indivisible integer units (pcs) with IDR selling prices."
      >
        {/* Search and Filter Controls */}
        <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="relative flex-1 sm:max-w-sm">
            <label htmlFor="product-search" className="sr-only">
              Search products by name or code
            </label>
            <input
              id="product-search"
              type="search"
              value={searchQuery}
              onChange={(event) => setSearchQuery(event.target.value)}
              placeholder="Search by product name or code..."
              className="block w-full rounded-lg border border-[var(--color-border)] bg-white py-2 pl-3 pr-8 text-xs text-[var(--color-text-primary)] placeholder:text-[var(--color-text-muted)] focus:border-[var(--color-amber-500)] focus:outline-none"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {canFilterInactive && (
              <div>
                <label htmlFor="product-status-filter" className="sr-only">
                  Filter by status
                </label>
                <select
                  id="product-status-filter"
                  value={statusFilter}
                  onChange={(event) =>
                    setStatusFilter(event.target.value as StatusFilter)
                  }
                  className="rounded-lg border border-[var(--color-border)] bg-white px-3 py-2 text-xs text-[var(--color-text-primary)] focus:border-[var(--color-amber-500)] focus:outline-none"
                >
                  <option value="all">All statuses</option>
                  <option value="active">Active only</option>
                  <option value="inactive">Inactive only</option>
                </select>
              </div>
            )}

            {hasActiveFilters && (
              <button
                type="button"
                onClick={clearFilters}
                className="rounded-lg border border-[var(--color-border)] bg-[var(--color-surface-secondary)] px-3 py-2 text-xs font-medium text-[var(--color-text-secondary)] hover:bg-[var(--color-border-subtle)]"
              >
                Clear
              </button>
            )}
          </div>
        </div>

        {/* Error state */}
        {initialError ? (
          <div
            role="alert"
            className="flex flex-col items-center justify-center rounded-lg border border-red-200 bg-[var(--color-danger-bg)] px-6 py-10 text-center"
          >
            <p className="text-sm font-medium text-[var(--color-danger)]">
              Unable to load products
            </p>
            <p className="mt-1 max-w-md text-xs text-[var(--color-text-secondary)]">
              {initialError}
            </p>
            <button
              type="button"
              onClick={() => router.refresh()}
              className="mt-4 rounded-lg border border-[var(--color-border)] bg-white px-4 py-2 text-xs font-medium text-[var(--color-text-primary)] hover:bg-[var(--color-surface-secondary)]"
            >
              Retry
            </button>
          </div>
        ) : initialProducts.length === 0 ? (
          <EmptyState
            title="No products yet"
            description={
              canManage
                ? "Start building your bakery catalog by adding finished items such as bread, croissants, donuts, or cakes."
                : "No finished bakery products are currently available in the catalog."
            }
            action={
              canManage ? (
                <button
                  type="button"
                  onClick={() => setModalState({ open: true, mode: "create" })}
                  className="rounded-lg bg-[var(--color-amber-600)] px-4 py-2 text-xs font-medium text-white shadow-sm hover:bg-[var(--color-amber-700)]"
                >
                  Add First Product
                </button>
              ) : undefined
            }
          />
        ) : filteredProducts.length === 0 ? (
          <EmptyState
            title="No matching products"
            description="No products match your current search or filter criteria."
            action={
              <button
                type="button"
                onClick={clearFilters}
                className="rounded-lg border border-[var(--color-border)] bg-white px-4 py-2 text-xs font-medium text-[var(--color-text-primary)] hover:bg-[var(--color-surface-secondary)]"
              >
                Clear Filters
              </button>
            }
          />
        ) : (
          <>
            {/* Desktop Table */}
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-[var(--color-border)] text-[11px] font-semibold uppercase tracking-wide text-[var(--color-text-muted)]">
                    <th className="py-3 pr-4">Code</th>
                    <th className="px-4 py-3">Product</th>
                    <th className="px-4 py-3 text-right">Selling Price</th>
                    <th className="px-4 py-3 text-right">Finished Stock</th>
                    <th className="px-4 py-3 text-right">Min Threshold</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3">Updated</th>
                    {canManage && (
                      <th className="py-3 pl-4 text-right">Actions</th>
                    )}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--color-border-subtle)]">
                  {filteredProducts.map((item) => (
                    <tr
                      key={item.id}
                      className="align-top hover:bg-[var(--color-background)]"
                    >
                      <td className="whitespace-nowrap py-3 pr-4 font-mono text-xs font-medium text-[var(--color-text-primary)]">
                        {item.code}
                      </td>
                      <td className="px-4 py-3">
                        <p className="font-medium text-[var(--color-text-primary)]">
                          {item.name}
                        </p>
                        {item.description && (
                          <p
                            className="mt-0.5 text-[11px] text-[var(--color-text-muted)]"
                            title={item.description}
                          >
                            {truncate(item.description, 80)}
                          </p>
                        )}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-right font-mono font-medium text-[var(--color-text-primary)]">
                        {formatCurrency(item.selling_price)}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-right font-mono text-[var(--color-text-secondary)]">
                        {item.quantity_on_hand} pcs
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-right font-mono text-[var(--color-text-secondary)]">
                        {item.min_stock_threshold} pcs
                      </td>
                      <td className="whitespace-nowrap px-4 py-3">
                        <Badge
                          variant={item.is_active ? "success" : "default"}
                          size="sm"
                        >
                          {item.is_active ? "Active" : "Inactive"}
                        </Badge>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-[var(--color-text-muted)]">
                        {formatDate(item.updated_at)}
                      </td>
                      {canManage && (
                        <td className="whitespace-nowrap py-3 pl-4 text-right">
                          <div className="inline-flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => {
                                setFeedback(null);
                                setModalState({
                                  open: true,
                                  mode: "edit",
                                  product: item,
                                });
                              }}
                              className="rounded-md border border-[var(--color-border)] bg-white px-2.5 py-1 text-xs font-medium text-[var(--color-text-primary)] hover:bg-[var(--color-surface-secondary)]"
                            >
                              Edit
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setFeedback(null);
                                setStatusDialogProduct(item);
                              }}
                              className={
                                item.is_active
                                  ? "rounded-md border border-red-200 bg-white px-2.5 py-1 text-xs font-medium text-[var(--color-danger)] hover:bg-[var(--color-danger-bg)]"
                                  : "rounded-md border border-green-200 bg-white px-2.5 py-1 text-xs font-medium text-[var(--color-success)] hover:bg-[var(--color-success-bg)]"
                              }
                            >
                              {item.is_active ? "Deactivate" : "Reactivate"}
                            </button>
                          </div>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Mobile Card List */}
            <div className="space-y-3 md:hidden">
              {filteredProducts.map((item) => (
                <div
                  key={item.id}
                  className="rounded-lg border border-[var(--color-border)] bg-[var(--color-background)] p-4"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-sm font-semibold text-[var(--color-text-primary)]">
                        {item.name}
                      </p>
                      <p className="mt-0.5 font-mono text-xs text-[var(--color-text-muted)]">
                        {item.code}
                      </p>
                    </div>
                    <Badge
                      variant={item.is_active ? "success" : "default"}
                      size="sm"
                    >
                      {item.is_active ? "Active" : "Inactive"}
                    </Badge>
                  </div>

                  {item.description && (
                    <p className="mt-2 text-xs text-[var(--color-text-secondary)]">
                      {item.description}
                    </p>
                  )}

                  <dl className="mt-3 grid grid-cols-2 gap-2 text-xs">
                    <div>
                      <dt className="text-[11px] text-[var(--color-text-muted)]">
                        Selling Price
                      </dt>
                      <dd className="mt-0.5 font-mono font-medium text-[var(--color-text-primary)]">
                        {formatCurrency(item.selling_price)}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[11px] text-[var(--color-text-muted)]">
                        Finished Stock
                      </dt>
                      <dd className="mt-0.5 font-mono text-[var(--color-text-primary)]">
                        {item.quantity_on_hand} pcs
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[11px] text-[var(--color-text-muted)]">
                        Min Threshold
                      </dt>
                      <dd className="mt-0.5 font-mono text-[var(--color-text-primary)]">
                        {item.min_stock_threshold} pcs
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[11px] text-[var(--color-text-muted)]">
                        Updated
                      </dt>
                      <dd className="mt-0.5 text-[var(--color-text-secondary)]">
                        {formatDate(item.updated_at)}
                      </dd>
                    </div>
                  </dl>

                  {canManage && (
                    <div className="mt-3 flex items-center gap-2 border-t border-[var(--color-border)] pt-3">
                      <button
                        type="button"
                        onClick={() => {
                          setFeedback(null);
                          setModalState({
                            open: true,
                            mode: "edit",
                            product: item,
                          });
                        }}
                        className="flex-1 rounded-lg border border-[var(--color-border)] bg-white px-3 py-1.5 text-xs font-medium text-[var(--color-text-primary)] hover:bg-[var(--color-surface-secondary)]"
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setFeedback(null);
                          setStatusDialogProduct(item);
                        }}
                        className={
                          item.is_active
                            ? "flex-1 rounded-lg border border-red-200 bg-white px-3 py-1.5 text-xs font-medium text-[var(--color-danger)] hover:bg-[var(--color-danger-bg)]"
                            : "flex-1 rounded-lg border border-green-200 bg-white px-3 py-1.5 text-xs font-medium text-[var(--color-success)] hover:bg-[var(--color-success-bg)]"
                        }
                      >
                        {item.is_active ? "Deactivate" : "Reactivate"}
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </>
        )}
      </SectionCard>

      {canManage && modalState.open && (
        <ProductFormModal
          key={
            modalState.mode === "create"
              ? "create-product"
              : `edit-product-${modalState.product.id}`
          }
          mode={modalState.mode}
          product={modalState.mode === "edit" ? modalState.product : null}
          onClose={() => setModalState({ open: false })}
          onSuccess={handleMutationSuccess}
        />
      )}

      {canManage && statusDialogProduct && (
        <ProductStatusDialog
          key={`product-status-${statusDialogProduct.id}-${statusDialogProduct.is_active}`}
          product={statusDialogProduct}
          onClose={() => setStatusDialogProduct(null)}
          onSuccess={handleMutationSuccess}
        />
      )}
    </div>
  );
}

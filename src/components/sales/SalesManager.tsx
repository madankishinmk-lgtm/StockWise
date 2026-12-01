"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { completeSaleAction } from "@/app/actions/sales";
import { Badge } from "@/components/ui/Badge";
import { EmptyState } from "@/components/ui/EmptyState";
import { PageHeader } from "@/components/ui/PageHeader";
import { SectionCard } from "@/components/ui/SectionCard";
import { SaleReceiptModal } from "@/components/sales/SaleReceiptModal";
import {
  computeAdvisoryCartSummary,
  validateSaleInput,
  type ValidatedSaleCartItem,
} from "@/lib/validations/sales";
import { formatCurrency, formatDateTime } from "@/lib/utils";
import type {
  SaleOperationalRecord,
  SalesHistoryPagination,
  SellableProduct,
} from "@/services/sales";
import type { UserRole } from "@/types";

interface SalesManagerProps {
  products: SellableProduct[];
  sales: SaleOperationalRecord[];
  pagination: SalesHistoryPagination;
  initialTab: "pos" | "history";
  initialError: string | null;
  currentUserName: string;
  userRole: UserRole;
}

function generateSaleIdempotencyKey(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `sale-${crypto.randomUUID()}`;
  }
  return `sale-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export function SalesManager({
  products,
  sales,
  pagination,
  initialTab,
  initialError,
  currentUserName,
  userRole,
}: SalesManagerProps) {
  const router = useRouter();
  const [activeTab, setActiveTab] = useState<"pos" | "history">(initialTab);

  // POS product filters
  const [searchQuery, setSearchQuery] = useState("");
  const [inStockOnly, setInStockOnly] = useState(false);

  // Cart & idempotency key lifecycle:
  // Preserved across retries of the same logical cart; regenerated whenever
  // cart contents/quantities change or after a successful checkout.
  const [cart, setCart] = useState<ValidatedSaleCartItem[]>([]);
  const [notes, setNotes] = useState("");
  const [idempotencyKey, setIdempotencyKey] = useState<string>(() =>
    generateSaleIdempotencyKey()
  );
  const [checkoutError, setCheckoutError] = useState<string | null>(null);
  const [isCheckingOut, startCheckout] = useTransition();
  const [isNavigating, startNavigate] = useTransition();

  // Receipt modal state (used for both post-checkout and history detail)
  const [receiptModalState, setReceiptModalState] = useState<{
    sale: SaleOperationalRecord;
    wasDuplicate: boolean;
  } | null>(null);

  const productMap = useMemo(
    () => new Map(products.map((p) => [p.id, p])),
    [products]
  );

  const cartQuantityMap = useMemo(
    () => new Map(cart.map((c) => [c.product_id, c.quantity_sold])),
    [cart]
  );

  const filteredProducts = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    return products.filter((p) => {
      if (inStockOnly && p.quantity_on_hand <= 0) return false;
      if (query.length > 0) {
        const matchesName = p.name.toLowerCase().includes(query);
        const matchesCode = p.code.toLowerCase().includes(query);
        if (!matchesName && !matchesCode) return false;
      }
      return true;
    });
  }, [products, searchQuery, inStockOnly]);

  const cartSummary = useMemo(
    () => computeAdvisoryCartSummary(cart, productMap),
    [cart, productMap]
  );

  function mutateCart(
    updater: (prev: ValidatedSaleCartItem[]) => ValidatedSaleCartItem[]
  ) {
    setCart(updater);
    setIdempotencyKey(generateSaleIdempotencyKey());
    setCheckoutError(null);
  }

  function addToCart(product: SellableProduct) {
    if (product.quantity_on_hand <= 0) return;

    mutateCart((prev) => {
      const existing = prev.find((item) => item.product_id === product.id);
      if (existing) {
        if (existing.quantity_sold >= product.quantity_on_hand) return prev;
        return prev.map((item) =>
          item.product_id === product.id
            ? { ...item, quantity_sold: item.quantity_sold + 1 }
            : item
        );
      }
      return [...prev, { product_id: product.id, quantity_sold: 1 }];
    });
  }

  function updateCartQuantity(productId: string, nextQty: number) {
    const product = productMap.get(productId);
    if (!product) return;

    if (nextQty <= 0) {
      mutateCart((prev) => prev.filter((item) => item.product_id !== productId));
      return;
    }

    const cappedQty = Math.min(nextQty, Math.max(1, product.quantity_on_hand));
    mutateCart((prev) =>
      prev.map((item) =>
        item.product_id === productId
          ? { ...item, quantity_sold: cappedQty }
          : item
      )
    );
  }

  function removeFromCart(productId: string) {
    mutateCart((prev) => prev.filter((item) => item.product_id !== productId));
  }

  function clearCart() {
    mutateCart(() => []);
    setNotes("");
  }

  function handleCheckout(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isCheckingOut || cart.length === 0) return;

    setCheckoutError(null);

    const validation = validateSaleInput({
      items: cart,
      idempotency_key: idempotencyKey,
      notes,
    });

    if (!validation.valid) {
      setCheckoutError(
        validation.fieldErrors.items ??
          validation.fieldErrors.notes ??
          validation.fieldErrors.idempotency_key ??
          "Please review your cart before confirming checkout."
      );
      return;
    }

    if (cartSummary.has_stock_issue) {
      setCheckoutError(
        "One or more cart items exceed available finished-product stock."
      );
      return;
    }

    // Snapshot operational line items for immediate post-checkout receipt display
    const receiptItemsSnapshot = cartSummary.lines.map((line) => ({
      id: line.product_id,
      product_id: line.product_id,
      product_code: line.product_code,
      product_name: line.product_name,
      quantity_sold: line.quantity_sold,
      unit_price_snapshot: String(line.unit_price),
      line_revenue: String(line.line_revenue),
    }));
    const itemCountSnapshot = cartSummary.total_items;

    const formData = new FormData();
    formData.set("items_json", JSON.stringify(validation.data.items));
    formData.set("idempotency_key", validation.data.idempotency_key);
    if (validation.data.notes) {
      formData.set("notes", validation.data.notes);
    }

    startCheckout(async () => {
      const result = await completeSaleAction(
        { status: "idle", message: null, fieldErrors: {}, receipt: null },
        formData
      );

      if (result.status === "success" && result.receipt) {
        const completedSale: SaleOperationalRecord = {
          id: result.receipt.sale_id,
          reference_code: result.receipt.reference_code,
          sold_by: result.receipt.sold_by,
          sold_by_name: currentUserName,
          total_revenue: result.receipt.total_revenue,
          notes: result.receipt.notes,
          sold_at: result.receipt.sold_at,
          item_count: itemCountSnapshot,
          items: receiptItemsSnapshot,
        };

        setCart([]);
        setNotes("");
        setIdempotencyKey(generateSaleIdempotencyKey());
        setReceiptModalState({
          sale: completedSale,
          wasDuplicate: result.receipt.was_duplicate,
        });
        router.refresh();
        return;
      }

      // Preserve idempotencyKey so retrying the same failed request stays idempotent
      setCheckoutError(
        result.message ?? "Unable to complete sale. Please try again."
      );
    });
  }

  function goToHistoryPage(nextPage: number) {
    const url =
      nextPage > 1
        ? `/sales?tab=history&page=${nextPage}`
        : "/sales?tab=history";
    setActiveTab("history");
    startNavigate(() => {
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
        title="Sales / POS"
        description="Record point-of-sale transactions (deducts finished-product stock only) and view authorized sales receipts."
        action={
          <div className="inline-flex rounded-lg border border-[var(--color-border)] bg-[var(--color-surface-secondary)] p-1">
            <button
              type="button"
              onClick={() => setActiveTab("pos")}
              className={
                activeTab === "pos"
                  ? "rounded-md bg-white px-3.5 py-1.5 text-xs font-semibold text-[var(--color-text-primary)] shadow-sm"
                  : "rounded-md px-3.5 py-1.5 text-xs font-medium text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)]"
              }
            >
              Point of Sale
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("history")}
              className={
                activeTab === "history"
                  ? "rounded-md bg-white px-3.5 py-1.5 text-xs font-semibold text-[var(--color-text-primary)] shadow-sm"
                  : "rounded-md px-3.5 py-1.5 text-xs font-medium text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)]"
              }
            >
              Sales History ({pagination.totalCount})
            </button>
          </div>
        }
      />

      {initialError && (
        <div
          role="alert"
          className="flex items-center justify-between gap-3 rounded-lg border border-red-200 bg-[var(--color-danger-bg)] px-4 py-3 text-xs text-[var(--color-danger)]"
        >
          <span>{initialError}</span>
          <button
            type="button"
            onClick={() => router.refresh()}
            className="rounded border border-red-200 bg-white px-2.5 py-1 font-medium hover:bg-red-50"
          >
            Retry
          </button>
        </div>
      )}

      {activeTab === "pos" ? (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Left: Product Selector */}
          <div className="lg:col-span-7">
            <SectionCard
              title="Bakery Products"
              description="Select active finished products to add to the customer cart."
            >
              <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="relative flex-1">
                  <label htmlFor="pos-product-search" className="sr-only">
                    Search products by name or code
                  </label>
                  <input
                    id="pos-product-search"
                    type="search"
                    value={searchQuery}
                    onChange={(event) => setSearchQuery(event.target.value)}
                    placeholder="Search by product name or code..."
                    className="block w-full rounded-lg border border-[var(--color-border)] bg-white px-3 py-2 text-xs text-[var(--color-text-primary)] placeholder:text-[var(--color-text-muted)] focus:border-[var(--color-amber-500)] focus:outline-none"
                  />
                </div>
                <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-[var(--color-text-secondary)]">
                  <input
                    type="checkbox"
                    checked={inStockOnly}
                    onChange={(event) => setInStockOnly(event.target.checked)}
                    className="h-3.5 w-3.5 rounded border-[var(--color-border)] accent-[var(--color-amber-600)]"
                  />
                  In stock only
                </label>
              </div>

              {products.length === 0 ? (
                <EmptyState
                  title="No active products available"
                  description="Add active bakery products and record production batches before selling."
                />
              ) : filteredProducts.length === 0 ? (
                <EmptyState
                  title="No matching products"
                  description="No products match your search or stock filter."
                  action={
                    <button
                      type="button"
                      onClick={() => {
                        setSearchQuery("");
                        setInStockOnly(false);
                      }}
                      className="rounded-lg border border-[var(--color-border)] bg-white px-3 py-1.5 text-xs font-medium text-[var(--color-text-primary)]"
                    >
                      Clear Filters
                    </button>
                  }
                />
              ) : (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  {filteredProducts.map((product) => {
                    const outOfStock = product.quantity_on_hand <= 0;
                    const inCartQty = cartQuantityMap.get(product.id) ?? 0;
                    const atLimit = inCartQty >= product.quantity_on_hand;

                    return (
                      <div
                        key={product.id}
                        className={
                          outOfStock
                            ? "flex flex-col justify-between rounded-lg border border-[var(--color-border-subtle)] bg-[var(--color-surface-secondary)] p-3.5 opacity-70"
                            : "flex flex-col justify-between rounded-lg border border-[var(--color-border)] bg-[var(--color-background)] p-3.5 transition-colors hover:border-[var(--color-amber-400)]"
                        }
                      >
                        <div>
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              <p className="text-sm font-semibold text-[var(--color-text-primary)]">
                                {product.name}
                              </p>
                              <p className="font-mono text-[11px] text-[var(--color-text-muted)]">
                                {product.code}
                              </p>
                            </div>
                            <Badge
                              variant={outOfStock ? "default" : "success"}
                              size="sm"
                            >
                              {outOfStock
                                ? "Out of stock"
                                : `${product.quantity_on_hand} pcs`}
                            </Badge>
                          </div>
                          <p className="mt-2 font-mono text-sm font-semibold text-[var(--color-amber-800)]">
                            {formatCurrency(product.selling_price)}
                          </p>
                        </div>

                        <button
                          type="button"
                          disabled={outOfStock || atLimit || isCheckingOut}
                          onClick={() => addToCart(product)}
                          className="mt-3 w-full rounded-lg bg-[var(--color-amber-600)] px-3 py-1.5 text-xs font-medium text-white shadow-sm hover:bg-[var(--color-amber-700)] disabled:cursor-not-allowed disabled:bg-stone-300 disabled:text-stone-600"
                        >
                          {outOfStock
                            ? "Unavailable"
                            : atLimit
                              ? `Max in Cart (${inCartQty})`
                              : inCartQty > 0
                                ? `+ Add Another (${inCartQty} in cart)`
                                : "+ Add to Cart"}
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </SectionCard>
          </div>

          {/* Right: Cart & Checkout */}
          <div className="lg:col-span-5">
            <div className="lg:sticky lg:top-6">
              <SectionCard
                title="Current Cart"
                description="Advisory preview — final totals and stock checks are verified atomically in PostgreSQL."
                headerAction={
                  cart.length > 0 ? (
                    <button
                      type="button"
                      disabled={isCheckingOut}
                      onClick={clearCart}
                      className="text-xs font-medium text-[var(--color-danger)] hover:underline disabled:opacity-50"
                    >
                      Clear
                    </button>
                  ) : undefined
                }
              >
                <form onSubmit={handleCheckout} noValidate className="space-y-4">
                  {checkoutError && (
                    <div
                      role="alert"
                      className="rounded-lg border border-red-200 bg-[var(--color-danger-bg)] px-3.5 py-2.5 text-xs text-[var(--color-danger)]"
                    >
                      {checkoutError}
                    </div>
                  )}

                  {cartSummary.lines.length === 0 ? (
                    <div className="rounded-lg border border-dashed border-[var(--color-border)] px-4 py-8 text-center text-xs text-[var(--color-text-muted)]">
                      Cart is empty. Select available bakery products to start a
                      sale.
                    </div>
                  ) : (
                    <div className="divide-y divide-[var(--color-border-subtle)] rounded-lg border border-[var(--color-border)]">
                      {cartSummary.lines.map((line) => (
                        <div key={line.product_id} className="p-3 text-xs">
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              <p className="font-medium text-[var(--color-text-primary)]">
                                {line.product_name}
                              </p>
                              <p className="font-mono text-[11px] text-[var(--color-text-muted)]">
                                {formatCurrency(line.unit_price)} each
                              </p>
                            </div>
                            <button
                              type="button"
                              disabled={isCheckingOut}
                              onClick={() => removeFromCart(line.product_id)}
                              aria-label={`Remove ${line.product_name}`}
                              className="text-[11px] text-[var(--color-danger)] hover:underline"
                            >
                              Remove
                            </button>
                          </div>

                          <div className="mt-2 flex items-center justify-between gap-2">
                            <div className="inline-flex items-center rounded-lg border border-[var(--color-border)] bg-white">
                              <button
                                type="button"
                                disabled={isCheckingOut}
                                onClick={() =>
                                  updateCartQuantity(
                                    line.product_id,
                                    line.quantity_sold - 1
                                  )
                                }
                                aria-label={`Decrease ${line.product_name} quantity`}
                                className="px-2.5 py-1 text-xs font-semibold text-[var(--color-text-primary)] hover:bg-[var(--color-surface-secondary)]"
                              >
                                −
                              </button>
                              <span className="min-w-[2rem] text-center font-mono text-xs font-semibold">
                                {line.quantity_sold}
                              </span>
                              <button
                                type="button"
                                disabled={
                                  isCheckingOut ||
                                  line.quantity_sold >= line.available_stock
                                }
                                onClick={() =>
                                  updateCartQuantity(
                                    line.product_id,
                                    line.quantity_sold + 1
                                  )
                                }
                                aria-label={`Increase ${line.product_name} quantity`}
                                className="px-2.5 py-1 text-xs font-semibold text-[var(--color-text-primary)] hover:bg-[var(--color-surface-secondary)] disabled:opacity-40"
                              >
                                +
                              </button>
                            </div>
                            <span className="font-mono font-semibold text-[var(--color-text-primary)]">
                              {formatCurrency(line.line_revenue)}
                            </span>
                          </div>

                          {line.exceeds_stock && (
                            <p className="mt-1 text-[11px] text-[var(--color-danger)]">
                              Exceeds available stock ({line.available_stock}{" "}
                              pcs).
                            </p>
                          )}
                        </div>
                      ))}
                    </div>
                  )}

                  <div>
                    <label
                      htmlFor="pos-sale-notes"
                      className="block text-xs font-medium text-[var(--color-text-primary)]"
                    >
                      Sale Notes{" "}
                      <span className="text-[var(--color-text-muted)]">
                        (optional)
                      </span>
                    </label>
                    <textarea
                      id="pos-sale-notes"
                      rows={2}
                      maxLength={500}
                      value={notes}
                      disabled={isCheckingOut}
                      onChange={(event) => setNotes(event.target.value)}
                      placeholder="e.g. Takeaway box, walk-in customer"
                      className="mt-1 block w-full rounded-lg border border-[var(--color-border)] bg-white px-3 py-2 text-xs text-[var(--color-text-primary)] placeholder:text-[var(--color-text-muted)] focus:border-[var(--color-amber-500)] focus:outline-none"
                    />
                  </div>

                  <div className="rounded-lg border border-[var(--color-amber-200)] bg-[var(--color-amber-50)] px-3.5 py-3">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-[var(--color-amber-900)]">
                        Total ({cartSummary.total_items} pc
                        {cartSummary.total_items === 1 ? "" : "s"})
                      </span>
                      <span className="font-mono text-base font-bold text-[var(--color-amber-900)]">
                        {formatCurrency(cartSummary.total_revenue)}
                      </span>
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={
                      isCheckingOut ||
                      cartSummary.lines.length === 0 ||
                      cartSummary.has_stock_issue
                    }
                    className="w-full rounded-lg bg-[var(--color-amber-600)] px-4 py-2.5 text-xs font-semibold text-white shadow-sm hover:bg-[var(--color-amber-700)] disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    {isCheckingOut ? "Completing Sale..." : "Complete Sale"}
                  </button>
                </form>
              </SectionCard>
            </div>
          </div>
        </div>
      ) : (
        /* Sales History Tab */
        <SectionCard
          title="Sales History"
          description={
            userRole === "cashier"
              ? "Showing operational receipts for sales recorded by your account."
              : "Showing operational receipts for all recorded bakery sales (newest first)."
          }
        >
          {sales.length === 0 ? (
            <EmptyState
              title="No sales recorded yet"
              description="Completed POS transactions will appear here with printable operational receipts."
              action={
                <button
                  type="button"
                  onClick={() => setActiveTab("pos")}
                  className="rounded-lg bg-[var(--color-amber-600)] px-4 py-2 text-xs font-medium text-white shadow-sm hover:bg-[var(--color-amber-700)]"
                >
                  Open Point of Sale
                </button>
              }
            />
          ) : (
            <>
              <div className="hidden overflow-x-auto md:block">
                <table className="w-full border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-[var(--color-border)] text-[11px] font-semibold uppercase tracking-wide text-[var(--color-text-muted)]">
                      <th className="py-3 pr-4">Reference</th>
                      <th className="px-4 py-3">Date &amp; Time</th>
                      <th className="px-4 py-3">Cashier</th>
                      <th className="px-4 py-3 text-right">Items</th>
                      <th className="px-4 py-3 text-right">Total Revenue</th>
                      <th className="py-3 pl-4 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--color-border-subtle)]">
                    {sales.map((sale) => (
                      <tr
                        key={sale.id}
                        className="hover:bg-[var(--color-background)]"
                      >
                        <td className="whitespace-nowrap py-3 pr-4 font-mono font-medium text-[var(--color-text-primary)]">
                          {sale.reference_code}
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 text-[var(--color-text-secondary)]">
                          {formatDateTime(sale.sold_at)}
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 text-[var(--color-text-secondary)]">
                          {sale.sold_by_name}
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 text-right font-mono text-[var(--color-text-secondary)]">
                          {sale.item_count} pcs
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 text-right font-mono font-semibold text-[var(--color-text-primary)]">
                          {formatCurrency(sale.total_revenue)}
                        </td>
                        <td className="whitespace-nowrap py-3 pl-4 text-right">
                          <button
                            type="button"
                            onClick={() =>
                              setReceiptModalState({
                                sale,
                                wasDuplicate: false,
                              })
                            }
                            className="rounded-md border border-[var(--color-border)] bg-white px-2.5 py-1 text-xs font-medium text-[var(--color-text-primary)] hover:bg-[var(--color-surface-secondary)]"
                          >
                            Receipt
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="space-y-3 md:hidden">
                {sales.map((sale) => (
                  <div
                    key={sale.id}
                    className="rounded-lg border border-[var(--color-border)] bg-[var(--color-background)] p-4"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="font-mono text-xs font-semibold text-[var(--color-text-primary)]">
                          {sale.reference_code}
                        </p>
                        <p className="mt-0.5 text-xs text-[var(--color-text-muted)]">
                          {formatDateTime(sale.sold_at)} · {sale.sold_by_name}
                        </p>
                      </div>
                      <span className="font-mono text-sm font-bold text-[var(--color-text-primary)]">
                        {formatCurrency(sale.total_revenue)}
                      </span>
                    </div>
                    <div className="mt-3 flex items-center justify-between border-t border-[var(--color-border)] pt-3 text-xs">
                      <span className="text-[var(--color-text-muted)]">
                        {sale.item_count} pc{sale.item_count === 1 ? "" : "s"}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setReceiptModalState({ sale, wasDuplicate: false })
                        }
                        className="rounded-lg border border-[var(--color-border)] bg-white px-3 py-1.5 font-medium text-[var(--color-text-primary)]"
                      >
                        View Receipt
                      </button>
                    </div>
                  </div>
                ))}
              </div>

              <nav
                aria-label="Sales history pagination"
                className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-[var(--color-border)] pt-4 text-xs"
              >
                <span className="text-[var(--color-text-muted)]">
                  Showing {startItem}–{endItem} of {pagination.totalCount} sale
                  {pagination.totalCount === 1 ? "" : "s"} (Page{" "}
                  {pagination.page} of {pagination.totalPages})
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={!pagination.hasPreviousPage || isNavigating}
                    onClick={() => goToHistoryPage(pagination.page - 1)}
                    className="rounded-lg border border-[var(--color-border)] bg-white px-3 py-1.5 font-medium text-[var(--color-text-primary)] hover:bg-[var(--color-surface-secondary)] disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    Previous
                  </button>
                  <button
                    type="button"
                    disabled={!pagination.hasNextPage || isNavigating}
                    onClick={() => goToHistoryPage(pagination.page + 1)}
                    className="rounded-lg border border-[var(--color-border)] bg-white px-3 py-1.5 font-medium text-[var(--color-text-primary)] hover:bg-[var(--color-surface-secondary)] disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    Next
                  </button>
                </div>
              </nav>
            </>
          )}
        </SectionCard>
      )}

      {receiptModalState && (
        <SaleReceiptModal
          sale={receiptModalState.sale}
          wasDuplicate={receiptModalState.wasDuplicate}
          onClose={() => setReceiptModalState(null)}
        />
      )}
    </div>
  );
}

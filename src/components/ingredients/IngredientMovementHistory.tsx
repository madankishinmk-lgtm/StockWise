"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Badge } from "@/components/ui/Badge";
import { EmptyState } from "@/components/ui/EmptyState";
import { PageHeader } from "@/components/ui/PageHeader";
import { SectionCard } from "@/components/ui/SectionCard";
import {
  INGREDIENT_MOVEMENT_TYPES,
  MOVEMENT_TYPE_META,
  REFERENCE_TYPE_LABELS,
  type ValidatedMovementHistoryFilters,
} from "@/lib/validations/movements";
import { formatDateTime } from "@/lib/utils";
import type {
  IngredientMovementHistoryItem,
  MovementHistoryPagination,
  MovementIngredientOption,
} from "@/services/movements";
import type { BaseUnit } from "@/types";

interface IngredientMovementHistoryProps {
  items: IngredientMovementHistoryItem[];
  ingredients: MovementIngredientOption[];
  pagination: MovementHistoryPagination;
  filters: ValidatedMovementHistoryFilters;
  initialError: string | null;
}

function formatQtyNumber(value: string): string {
  const num = Number(value);
  if (!Number.isFinite(num)) return value;
  return new Intl.NumberFormat("en-US", {
    minimumFractionDigits: 0,
    maximumFractionDigits: 3,
  }).format(num);
}

function formatSignedQuantity(
  quantityChange: string,
  unit: BaseUnit
): string {
  const num = Number(quantityChange);
  if (!Number.isFinite(num)) return `${quantityChange} ${unit}`;
  const formatted = new Intl.NumberFormat("en-US", {
    minimumFractionDigits: 0,
    maximumFractionDigits: 3,
  }).format(Math.abs(num));
  const prefix = num > 0 ? "+" : "−";
  return `${prefix}${formatted} ${unit}`;
}

function buildMovementsUrl(params: {
  q?: string;
  ingredient?: string | null;
  type?: string | null;
  from?: string | null;
  to?: string | null;
  page?: number;
}): string {
  const query = new URLSearchParams();
  if (params.q && params.q.trim().length > 0) query.set("q", params.q.trim());
  if (params.ingredient) query.set("ingredient", params.ingredient);
  if (params.type && params.type !== "all") query.set("type", params.type);
  if (params.from) query.set("from", params.from);
  if (params.to) query.set("to", params.to);
  if (params.page && params.page > 1) query.set("page", String(params.page));

  const qs = query.toString();
  return qs.length > 0 ? `/ingredients/movements?${qs}` : "/ingredients/movements";
}

export function IngredientMovementHistory({
  items,
  ingredients,
  pagination,
  filters,
  initialError,
}: IngredientMovementHistoryProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  const [q, setQ] = useState(filters.q);
  const [ingredientId, setIngredientId] = useState(filters.ingredientId ?? "");
  const [movementType, setMovementType] = useState(filters.movementType ?? "all");
  const [dateFrom, setDateFrom] = useState(filters.dateFrom ?? "");
  const [dateTo, setDateTo] = useState(filters.dateTo ?? "");
  const [clientFilterError, setClientFilterError] = useState<string | null>(
    null
  );

  const hasActiveFilters =
    filters.q.length > 0 ||
    filters.ingredientId !== null ||
    filters.movementType !== null ||
    filters.dateFrom !== null ||
    filters.dateTo !== null;

  function applyFilters(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setClientFilterError(null);

    if (dateFrom && dateTo && dateFrom > dateTo) {
      setClientFilterError("Start date cannot be after end date.");
      return;
    }

    const targetUrl = buildMovementsUrl({
      q,
      ingredient: ingredientId || null,
      type: movementType === "all" ? null : movementType,
      from: dateFrom || null,
      to: dateTo || null,
      page: 1,
    });

    startTransition(() => {
      router.push(targetUrl);
    });
  }

  function clearAllFilters() {
    setClientFilterError(null);
    setQ("");
    setIngredientId("");
    setMovementType("all");
    setDateFrom("");
    setDateTo("");

    startTransition(() => {
      router.push("/ingredients/movements");
    });
  }

  function goToPage(nextPage: number) {
    const targetUrl = buildMovementsUrl({
      q: filters.q,
      ingredient: filters.ingredientId,
      type: filters.movementType,
      from: filters.dateFrom,
      to: filters.dateTo,
      page: nextPage,
    });

    startTransition(() => {
      router.push(targetUrl);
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
        title="Ingredient Movement History"
        description="Read-only operational audit trail of raw ingredient stock intakes, manual adjustments, and production consumption."
        action={
          <Link
            href="/ingredients"
            className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--color-border)] bg-white px-3.5 py-2 text-xs font-medium text-[var(--color-text-primary)] shadow-sm hover:bg-[var(--color-surface-secondary)]"
          >
            ← Back to Ingredients
          </Link>
        }
      />

      <SectionCard
        title="Movement Ledger"
        description="Operational quantities only (financial valuations and unit costs are excluded). Sorted newest first."
      >
        {/* Filter Form */}
        <form
          onSubmit={applyFilters}
          className="mb-5 space-y-3 rounded-lg border border-[var(--color-border-subtle)] bg-[var(--color-background)] p-4"
        >
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
            <div>
              <label
                htmlFor="movement-search"
                className="block text-[11px] font-medium text-[var(--color-text-secondary)]"
              >
                Search Ingredient
              </label>
              <input
                id="movement-search"
                type="search"
                value={q}
                disabled={isPending}
                onChange={(event) => setQ(event.target.value)}
                placeholder="Name or code..."
                className="mt-1 block w-full rounded-lg border border-[var(--color-border)] bg-white px-3 py-1.5 text-xs text-[var(--color-text-primary)] placeholder:text-[var(--color-text-muted)] focus:border-[var(--color-amber-500)] focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="movement-ingredient"
                className="block text-[11px] font-medium text-[var(--color-text-secondary)]"
              >
                Ingredient
              </label>
              <select
                id="movement-ingredient"
                value={ingredientId}
                disabled={isPending}
                onChange={(event) => setIngredientId(event.target.value)}
                className="mt-1 block w-full rounded-lg border border-[var(--color-border)] bg-white px-3 py-1.5 text-xs text-[var(--color-text-primary)] focus:border-[var(--color-amber-500)] focus:outline-none"
              >
                <option value="">All ingredients</option>
                {ingredients.map((ing) => (
                  <option key={ing.id} value={ing.id}>
                    {ing.code} — {ing.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="movement-type"
                className="block text-[11px] font-medium text-[var(--color-text-secondary)]"
              >
                Movement Type
              </label>
              <select
                id="movement-type"
                value={movementType}
                disabled={isPending}
                onChange={(event) => setMovementType(event.target.value)}
                className="mt-1 block w-full rounded-lg border border-[var(--color-border)] bg-white px-3 py-1.5 text-xs text-[var(--color-text-primary)] focus:border-[var(--color-amber-500)] focus:outline-none"
              >
                <option value="all">All types</option>
                {INGREDIENT_MOVEMENT_TYPES.map((type) => (
                  <option key={type} value={type}>
                    {MOVEMENT_TYPE_META[type].label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="movement-from"
                className="block text-[11px] font-medium text-[var(--color-text-secondary)]"
              >
                From Date
              </label>
              <input
                id="movement-from"
                type="date"
                value={dateFrom}
                disabled={isPending}
                onChange={(event) => setDateFrom(event.target.value)}
                className="mt-1 block w-full rounded-lg border border-[var(--color-border)] bg-white px-3 py-1.5 text-xs text-[var(--color-text-primary)] focus:border-[var(--color-amber-500)] focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="movement-to"
                className="block text-[11px] font-medium text-[var(--color-text-secondary)]"
              >
                To Date
              </label>
              <input
                id="movement-to"
                type="date"
                value={dateTo}
                disabled={isPending}
                onChange={(event) => setDateTo(event.target.value)}
                className="mt-1 block w-full rounded-lg border border-[var(--color-border)] bg-white px-3 py-1.5 text-xs text-[var(--color-text-primary)] focus:border-[var(--color-amber-500)] focus:outline-none"
              />
            </div>
          </div>

          {clientFilterError && (
            <p role="alert" className="text-xs text-[var(--color-danger)]">
              {clientFilterError}
            </p>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <p className="text-[11px] text-[var(--color-text-muted)]">
              {pagination.totalCount > 0
                ? `Showing ${startItem}–${endItem} of ${pagination.totalCount} movement${pagination.totalCount === 1 ? "" : "s"}`
                : "0 movements found"}
            </p>
            <div className="flex items-center gap-2">
              {hasActiveFilters && (
                <button
                  type="button"
                  disabled={isPending}
                  onClick={clearAllFilters}
                  className="rounded-lg border border-[var(--color-border)] bg-white px-3 py-1.5 text-xs font-medium text-[var(--color-text-secondary)] hover:bg-[var(--color-surface-secondary)] disabled:opacity-50"
                >
                  Clear Filters
                </button>
              )}
              <button
                type="submit"
                disabled={isPending}
                className="rounded-lg bg-[var(--color-amber-600)] px-3.5 py-1.5 text-xs font-medium text-white shadow-sm hover:bg-[var(--color-amber-700)] disabled:opacity-60"
              >
                {isPending ? "Applying..." : "Apply Filters"}
              </button>
            </div>
          </div>
        </form>

        {/* Error State */}
        {initialError ? (
          <div
            role="alert"
            className="flex flex-col items-center justify-center rounded-lg border border-red-200 bg-[var(--color-danger-bg)] px-6 py-10 text-center"
          >
            <p className="text-sm font-medium text-[var(--color-danger)]">
              Unable to load movement history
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
        ) : items.length === 0 ? (
          <EmptyState
            title={
              hasActiveFilters
                ? "No matching movements"
                : "No ingredient movements yet"
            }
            description={
              hasActiveFilters
                ? "No historical movements match your current search or filter criteria."
                : "Stock intakes, manual adjustments, and production consumptions will appear here automatically once recorded."
            }
            action={
              hasActiveFilters ? (
                <button
                  type="button"
                  onClick={clearAllFilters}
                  className="rounded-lg border border-[var(--color-border)] bg-white px-4 py-2 text-xs font-medium text-[var(--color-text-primary)] hover:bg-[var(--color-surface-secondary)]"
                >
                  Clear Filters
                </button>
              ) : undefined
            }
          />
        ) : (
          <>
            {/* Desktop Table */}
            <div className="hidden overflow-x-auto lg:block">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-[var(--color-border)] text-[11px] font-semibold uppercase tracking-wide text-[var(--color-text-muted)]">
                    <th className="py-3 pr-3">Date &amp; Time</th>
                    <th className="px-3 py-3">Ingredient</th>
                    <th className="px-3 py-3">Type</th>
                    <th className="px-3 py-3 text-right">Quantity Moved</th>
                    <th className="px-3 py-3 text-right">Before → After</th>
                    <th className="px-3 py-3">Reference</th>
                    <th className="py-3 pl-3">Details</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--color-border-subtle)]">
                  {items.map((item) => {
                    const meta = MOVEMENT_TYPE_META[item.movement_type];
                    const refLabel = item.reference_type
                      ? (REFERENCE_TYPE_LABELS[item.reference_type] ??
                        item.reference_type)
                      : null;

                    return (
                      <tr
                        key={item.id}
                        className="align-top hover:bg-[var(--color-background)]"
                      >
                        <td className="whitespace-nowrap py-3 pr-3 text-[var(--color-text-secondary)]">
                          {formatDateTime(item.moved_at)}
                        </td>
                        <td className="px-3 py-3">
                          <p className="font-medium text-[var(--color-text-primary)]">
                            {item.ingredient_name}
                          </p>
                          <p className="font-mono text-[11px] text-[var(--color-text-muted)]">
                            {item.ingredient_code}
                          </p>
                        </td>
                        <td className="whitespace-nowrap px-3 py-3">
                          <Badge variant={meta.badgeVariant} size="sm">
                            {meta.direction === "in" ? "↑ " : "↓ "}
                            {meta.shortLabel}
                          </Badge>
                        </td>
                        <td
                          className={
                            meta.direction === "in"
                              ? "whitespace-nowrap px-3 py-3 text-right font-mono font-semibold text-[var(--color-success)]"
                              : "whitespace-nowrap px-3 py-3 text-right font-mono font-semibold text-[var(--color-danger)]"
                          }
                        >
                          {formatSignedQuantity(
                            item.quantity_change,
                            item.base_unit
                          )}
                        </td>
                        <td className="whitespace-nowrap px-3 py-3 text-right font-mono text-[var(--color-text-secondary)]">
                          {formatQtyNumber(item.quantity_before)} →{" "}
                          {formatQtyNumber(item.quantity_after)}{" "}
                          <span className="text-[var(--color-text-muted)]">
                            {item.base_unit}
                          </span>
                        </td>
                        <td className="px-3 py-3 text-[var(--color-text-secondary)]">
                          {refLabel ? (
                            <div>
                              <p className="font-medium">{refLabel}</p>
                              {item.reference_id && (
                                <p
                                  className="font-mono text-[11px] text-[var(--color-text-muted)]"
                                  title={item.reference_id}
                                >
                                  {item.reference_id.slice(0, 8)}
                                </p>
                              )}
                            </div>
                          ) : (
                            <span className="text-[var(--color-text-muted)]">
                              —
                            </span>
                          )}
                        </td>
                        <td className="max-w-xs py-3 pl-3 text-[var(--color-text-secondary)]">
                          {item.supplier && (
                            <p>
                              <span className="font-medium text-[var(--color-text-primary)]">
                                Supplier:
                              </span>{" "}
                              {item.supplier}
                            </p>
                          )}
                          {item.reason && (
                            <p>
                              <span className="font-medium text-[var(--color-text-primary)]">
                                Reason:
                              </span>{" "}
                              {item.reason}
                            </p>
                          )}
                          {item.notes && (
                            <p className="text-[var(--color-text-muted)]">
                              {item.notes}
                            </p>
                          )}
                          {!item.supplier && !item.reason && !item.notes && (
                            <span className="text-[var(--color-text-muted)]">
                              —
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Mobile & Tablet Cards */}
            <div className="space-y-3 lg:hidden">
              {items.map((item) => {
                const meta = MOVEMENT_TYPE_META[item.movement_type];
                const refLabel = item.reference_type
                  ? (REFERENCE_TYPE_LABELS[item.reference_type] ??
                    item.reference_type)
                  : null;

                return (
                  <article
                    key={item.id}
                    className="rounded-lg border border-[var(--color-border)] bg-[var(--color-background)] p-4"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="text-sm font-semibold text-[var(--color-text-primary)]">
                          {item.ingredient_name}
                        </p>
                        <p className="font-mono text-xs text-[var(--color-text-muted)]">
                          {item.ingredient_code} ·{" "}
                          {formatDateTime(item.moved_at)}
                        </p>
                      </div>
                      <Badge variant={meta.badgeVariant} size="sm">
                        {meta.direction === "in" ? "↑ " : "↓ "}
                        {meta.shortLabel}
                      </Badge>
                    </div>

                    <dl className="mt-3 grid grid-cols-2 gap-2 text-xs">
                      <div>
                        <dt className="text-[11px] text-[var(--color-text-muted)]">
                          Quantity Moved
                        </dt>
                        <dd
                          className={
                            meta.direction === "in"
                              ? "mt-0.5 font-mono font-semibold text-[var(--color-success)]"
                              : "mt-0.5 font-mono font-semibold text-[var(--color-danger)]"
                          }
                        >
                          {formatSignedQuantity(
                            item.quantity_change,
                            item.base_unit
                          )}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-[11px] text-[var(--color-text-muted)]">
                          Before → After
                        </dt>
                        <dd className="mt-0.5 font-mono text-[var(--color-text-primary)]">
                          {formatQtyNumber(item.quantity_before)} →{" "}
                          {formatQtyNumber(item.quantity_after)}{" "}
                          {item.base_unit}
                        </dd>
                      </div>
                      {refLabel && (
                        <div>
                          <dt className="text-[11px] text-[var(--color-text-muted)]">
                            Reference
                          </dt>
                          <dd className="mt-0.5 text-[var(--color-text-secondary)]">
                            {refLabel}
                            {item.reference_id
                              ? ` (${item.reference_id.slice(0, 8)})`
                              : ""}
                          </dd>
                        </div>
                      )}
                      {item.supplier && (
                        <div>
                          <dt className="text-[11px] text-[var(--color-text-muted)]">
                            Supplier
                          </dt>
                          <dd className="mt-0.5 text-[var(--color-text-secondary)]">
                            {item.supplier}
                          </dd>
                        </div>
                      )}
                      {item.reason && (
                        <div className="col-span-2">
                          <dt className="text-[11px] text-[var(--color-text-muted)]">
                            Reason
                          </dt>
                          <dd className="mt-0.5 text-[var(--color-text-secondary)]">
                            {item.reason}
                          </dd>
                        </div>
                      )}
                      {item.notes && (
                        <div className="col-span-2">
                          <dt className="text-[11px] text-[var(--color-text-muted)]">
                            Notes
                          </dt>
                          <dd className="mt-0.5 text-[var(--color-text-muted)]">
                            {item.notes}
                          </dd>
                        </div>
                      )}
                    </dl>
                  </article>
                );
              })}
            </div>

            {/* Pagination Footer */}
            <nav
              aria-label="Movement history pagination"
              className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-[var(--color-border)] pt-4 text-xs"
            >
              <span className="text-[var(--color-text-muted)]">
                Page{" "}
                <span className="font-medium text-[var(--color-text-primary)]">
                  {pagination.page}
                </span>{" "}
                of{" "}
                <span className="font-medium text-[var(--color-text-primary)]">
                  {pagination.totalPages}
                </span>
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={!pagination.hasPreviousPage || isPending}
                  onClick={() => goToPage(pagination.page - 1)}
                  className="rounded-lg border border-[var(--color-border)] bg-white px-3 py-1.5 font-medium text-[var(--color-text-primary)] hover:bg-[var(--color-surface-secondary)] disabled:cursor-not-allowed disabled:opacity-50"
                >
                  Previous
                </button>
                <button
                  type="button"
                  disabled={!pagination.hasNextPage || isPending}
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
    </div>
  );
}

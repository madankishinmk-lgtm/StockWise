"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Badge } from "@/components/ui/Badge";
import { EmptyState } from "@/components/ui/EmptyState";
import { PageHeader } from "@/components/ui/PageHeader";
import { SectionCard } from "@/components/ui/SectionCard";
import { IngredientFormModal } from "@/components/ingredients/IngredientFormModal";
import { IngredientStatusDialog } from "@/components/ingredients/IngredientStatusDialog";
import { StockAdjustmentModal } from "@/components/ingredients/StockAdjustmentModal";
import { StockIntakeModal } from "@/components/ingredients/StockIntakeModal";
import { BASE_UNITS, BASE_UNIT_LABELS } from "@/lib/validations/ingredients";
import { formatDate } from "@/lib/utils";
import type { IngredientWithStock } from "@/services/ingredients";
import type { BaseUnit } from "@/types";

interface IngredientsManagerProps {
  initialIngredients: IngredientWithStock[];
  initialError: string | null;
  canManage: boolean;
}

type StatusFilter = "all" | "active" | "inactive";
type UnitFilter = "all" | BaseUnit;

function formatQuantity(value: string, unit: BaseUnit): string {
  const num = Number(value);
  if (!Number.isFinite(num)) {
    return `${value} ${unit}`;
  }
  const formatted = new Intl.NumberFormat("en-US", {
    minimumFractionDigits: 0,
    maximumFractionDigits: 3,
  }).format(num);
  return `${formatted} ${unit}`;
}

export function IngredientsManager({
  initialIngredients,
  initialError,
  canManage,
}: IngredientsManagerProps) {
  const router = useRouter();

  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [unitFilter, setUnitFilter] = useState<UnitFilter>("all");

  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    message: string;
  } | null>(null);

  const [modalState, setModalState] = useState<
    | { open: false }
    | { open: true; mode: "create" }
    | { open: true; mode: "edit"; ingredient: IngredientWithStock }
  >({ open: false });

  const [statusDialogIngredient, setStatusDialogIngredient] =
    useState<IngredientWithStock | null>(null);

  const [stockModalState, setStockModalState] = useState<
    | { open: false }
    | { open: true; kind: "intake"; ingredientId: string | null }
    | { open: true; kind: "adjustment"; ingredientId: string | null }
  >({ open: false });

  const activeIngredients = useMemo(
    () => initialIngredients.filter((item) => item.is_active),
    [initialIngredients]
  );

  const activeCount = activeIngredients.length;

  const inactiveCount = initialIngredients.length - activeCount;

  const filteredIngredients = useMemo(() => {
    const normalizedQuery = searchQuery.trim().toLowerCase();

    return initialIngredients.filter((item) => {
      if (statusFilter === "active" && !item.is_active) return false;
      if (statusFilter === "inactive" && item.is_active) return false;
      if (unitFilter !== "all" && item.base_unit !== unitFilter) return false;

      if (normalizedQuery.length > 0) {
        const matchesName = item.name.toLowerCase().includes(normalizedQuery);
        const matchesCode = item.code.toLowerCase().includes(normalizedQuery);
        if (!matchesName && !matchesCode) return false;
      }

      return true;
    });
  }, [initialIngredients, searchQuery, statusFilter, unitFilter]);

  const hasActiveFilters =
    searchQuery.trim().length > 0 ||
    statusFilter !== "all" ||
    unitFilter !== "all";

  function handleMutationSuccess(message: string) {
    setModalState({ open: false });
    setStatusDialogIngredient(null);
    setStockModalState({ open: false });
    setFeedback({ type: "success", message });
    router.refresh();
  }

  function clearFilters() {
    setSearchQuery("");
    setStatusFilter("all");
    setUnitFilter("all");
  }

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <PageHeader
        title="Ingredients"
        description="Manage raw bakery ingredient master data, stock intake, stock adjustments, and reorder thresholds."
        action={
          <div className="flex flex-wrap items-center gap-2">
            <Link
              href="/ingredients/movements"
              className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--color-border)] bg-white px-3.5 py-2 text-xs font-medium text-[var(--color-text-primary)] shadow-sm hover:bg-[var(--color-surface-secondary)]"
            >
              Movement History
            </Link>
            {canManage && (
              <>
                <button
                  type="button"
                  disabled={activeIngredients.length === 0}
                  onClick={() => {
                    setFeedback(null);
                    setStockModalState({
                      open: true,
                      kind: "intake",
                      ingredientId: null,
                    });
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--color-border)] bg-white px-3.5 py-2 text-xs font-medium text-[var(--color-text-primary)] shadow-sm hover:bg-[var(--color-surface-secondary)] disabled:cursor-not-allowed disabled:opacity-50"
                >
                  Stock Intake
                </button>
                <button
                  type="button"
                  disabled={activeIngredients.length === 0}
                  onClick={() => {
                    setFeedback(null);
                    setStockModalState({
                      open: true,
                      kind: "adjustment",
                      ingredientId: null,
                    });
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--color-border)] bg-white px-3.5 py-2 text-xs font-medium text-[var(--color-text-primary)] shadow-sm hover:bg-[var(--color-surface-secondary)] disabled:cursor-not-allowed disabled:opacity-50"
                >
                  Adjust Stock
                </button>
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
                  Add Ingredient
                </button>
              </>
            )}
          </div>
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
          Production Staff can view and search raw ingredients. Only the Bakery
          Owner can add, edit, or deactivate ingredient records.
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
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="rounded-xl border border-[var(--color-border)] bg-white p-4 shadow-sm">
          <p className="text-xs font-medium text-[var(--color-text-muted)]">
            Total Ingredients
          </p>
          <p className="mt-1 text-2xl font-semibold text-[var(--color-text-primary)]">
            {initialIngredients.length}
          </p>
        </div>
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
      </div>

      <SectionCard
        title="Ingredient Catalog"
        description="Showing master records from PostgreSQL with current operational stock quantities."
      >
        {/* Search and Filter Controls */}
        <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="relative flex-1 sm:max-w-sm">
            <label htmlFor="ingredient-search" className="sr-only">
              Search ingredients by name or code
            </label>
            <input
              id="ingredient-search"
              type="search"
              value={searchQuery}
              onChange={(event) => setSearchQuery(event.target.value)}
              placeholder="Search by ingredient name or code..."
              className="block w-full rounded-lg border border-[var(--color-border)] bg-white py-2 pl-3 pr-8 text-xs text-[var(--color-text-primary)] placeholder:text-[var(--color-text-muted)] focus:border-[var(--color-amber-500)] focus:outline-none"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div>
              <label htmlFor="ingredient-status-filter" className="sr-only">
                Filter by status
              </label>
              <select
                id="ingredient-status-filter"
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

            <div>
              <label htmlFor="ingredient-unit-filter" className="sr-only">
                Filter by base unit
              </label>
              <select
                id="ingredient-unit-filter"
                value={unitFilter}
                onChange={(event) =>
                  setUnitFilter(event.target.value as UnitFilter)
                }
                className="rounded-lg border border-[var(--color-border)] bg-white px-3 py-2 text-xs text-[var(--color-text-primary)] focus:border-[var(--color-amber-500)] focus:outline-none"
              >
                <option value="all">All units</option>
                {BASE_UNITS.map((unit) => (
                  <option key={unit} value={unit}>
                    {BASE_UNIT_LABELS[unit]}
                  </option>
                ))}
              </select>
            </div>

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
              Unable to load ingredients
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
        ) : initialIngredients.length === 0 ? (
          <EmptyState
            title="No ingredients yet"
            description={
              canManage
                ? "Start building your bakery catalog by adding raw ingredients such as flour, sugar, butter, milk, or eggs."
                : "No raw ingredients have been added to the catalog yet."
            }
            action={
              canManage ? (
                <button
                  type="button"
                  onClick={() => setModalState({ open: true, mode: "create" })}
                  className="rounded-lg bg-[var(--color-amber-600)] px-4 py-2 text-xs font-medium text-white shadow-sm hover:bg-[var(--color-amber-700)]"
                >
                  Add First Ingredient
                </button>
              ) : undefined
            }
          />
        ) : filteredIngredients.length === 0 ? (
          <EmptyState
            title="No matching ingredients"
            description="No ingredients match your current search or filter criteria."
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
                    <th className="px-4 py-3">Ingredient Name</th>
                    <th className="px-4 py-3">Base Unit</th>
                    <th className="px-4 py-3 text-right">On Hand</th>
                    <th className="px-4 py-3 text-right">Min Threshold</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3">Updated</th>
                    {canManage && (
                      <th className="py-3 pl-4 text-right">Actions</th>
                    )}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--color-border-subtle)]">
                  {filteredIngredients.map((item) => (
                    <tr
                      key={item.id}
                      className="hover:bg-[var(--color-background)]"
                    >
                      <td className="whitespace-nowrap py-3 pr-4 font-mono text-xs font-medium text-[var(--color-text-primary)]">
                        {item.code}
                      </td>
                      <td className="px-4 py-3 font-medium text-[var(--color-text-primary)]">
                        {item.name}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3">
                        <Badge variant="amber" size="sm">
                          {item.base_unit}
                        </Badge>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-right font-mono text-[var(--color-text-secondary)]">
                        {formatQuantity(item.quantity_on_hand, item.base_unit)}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-right font-mono text-[var(--color-text-secondary)]">
                        {formatQuantity(
                          item.min_stock_threshold,
                          item.base_unit
                        )}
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
                          <div className="inline-flex items-center gap-1.5">
                            {item.is_active && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setFeedback(null);
                                    setStockModalState({
                                      open: true,
                                      kind: "intake",
                                      ingredientId: item.id,
                                    });
                                  }}
                                  className="rounded-md border border-[var(--color-amber-200)] bg-[var(--color-amber-50)] px-2.5 py-1 text-xs font-medium text-[var(--color-amber-800)] hover:bg-[var(--color-amber-100)]"
                                >
                                  Stock In
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setFeedback(null);
                                    setStockModalState({
                                      open: true,
                                      kind: "adjustment",
                                      ingredientId: item.id,
                                    });
                                  }}
                                  className="rounded-md border border-[var(--color-border)] bg-white px-2.5 py-1 text-xs font-medium text-[var(--color-text-secondary)] hover:bg-[var(--color-surface-secondary)]"
                                >
                                  Adjust
                                </button>
                              </>
                            )}
                            <button
                              type="button"
                              onClick={() => {
                                setFeedback(null);
                                setModalState({
                                  open: true,
                                  mode: "edit",
                                  ingredient: item,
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
                                setStatusDialogIngredient(item);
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
              {filteredIngredients.map((item) => (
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

                  <dl className="mt-3 grid grid-cols-2 gap-2 text-xs">
                    <div>
                      <dt className="text-[11px] text-[var(--color-text-muted)]">
                        Base Unit
                      </dt>
                      <dd className="mt-0.5 font-medium text-[var(--color-text-primary)]">
                        {BASE_UNIT_LABELS[item.base_unit]}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[11px] text-[var(--color-text-muted)]">
                        On Hand
                      </dt>
                      <dd className="mt-0.5 font-mono text-[var(--color-text-primary)]">
                        {formatQuantity(item.quantity_on_hand, item.base_unit)}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[11px] text-[var(--color-text-muted)]">
                        Min Threshold
                      </dt>
                      <dd className="mt-0.5 font-mono text-[var(--color-text-primary)]">
                        {formatQuantity(
                          item.min_stock_threshold,
                          item.base_unit
                        )}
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
                    <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-[var(--color-border)] pt-3">
                      {item.is_active && (
                        <>
                          <button
                            type="button"
                            onClick={() => {
                              setFeedback(null);
                              setStockModalState({
                                open: true,
                                kind: "intake",
                                ingredientId: item.id,
                              });
                            }}
                            className="flex-1 rounded-lg border border-[var(--color-amber-200)] bg-[var(--color-amber-50)] px-3 py-1.5 text-xs font-medium text-[var(--color-amber-800)] hover:bg-[var(--color-amber-100)]"
                          >
                            Stock In
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setFeedback(null);
                              setStockModalState({
                                open: true,
                                kind: "adjustment",
                                ingredientId: item.id,
                              });
                            }}
                            className="flex-1 rounded-lg border border-[var(--color-border)] bg-white px-3 py-1.5 text-xs font-medium text-[var(--color-text-secondary)] hover:bg-[var(--color-surface-secondary)]"
                          >
                            Adjust
                          </button>
                        </>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          setFeedback(null);
                          setModalState({
                            open: true,
                            mode: "edit",
                            ingredient: item,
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
                          setStatusDialogIngredient(item);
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
        <IngredientFormModal
          key={
            modalState.mode === "create"
              ? "create-ingredient"
              : `edit-ingredient-${modalState.ingredient.id}`
          }
          mode={modalState.mode}
          ingredient={
            modalState.mode === "edit" ? modalState.ingredient : null
          }
          onClose={() => setModalState({ open: false })}
          onSuccess={handleMutationSuccess}
        />
      )}

      {canManage && statusDialogIngredient && (
        <IngredientStatusDialog
          key={`status-${statusDialogIngredient.id}-${statusDialogIngredient.is_active}`}
          ingredient={statusDialogIngredient}
          onClose={() => setStatusDialogIngredient(null)}
          onSuccess={handleMutationSuccess}
        />
      )}

      {canManage && stockModalState.open && stockModalState.kind === "intake" && (
        <StockIntakeModal
          key={`stock-intake-${stockModalState.ingredientId ?? "any"}`}
          activeIngredients={activeIngredients}
          initialIngredientId={stockModalState.ingredientId}
          onClose={() => setStockModalState({ open: false })}
          onSuccess={handleMutationSuccess}
        />
      )}

      {canManage &&
        stockModalState.open &&
        stockModalState.kind === "adjustment" && (
          <StockAdjustmentModal
            key={`stock-adjustment-${stockModalState.ingredientId ?? "any"}`}
            activeIngredients={activeIngredients}
            initialIngredientId={stockModalState.ingredientId}
            onClose={() => setStockModalState({ open: false })}
            onSuccess={handleMutationSuccess}
          />
        )}
    </div>
  );
}

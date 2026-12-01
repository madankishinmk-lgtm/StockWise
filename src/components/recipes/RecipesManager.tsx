"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Badge } from "@/components/ui/Badge";
import { EmptyState } from "@/components/ui/EmptyState";
import { PageHeader } from "@/components/ui/PageHeader";
import { SectionCard } from "@/components/ui/SectionCard";
import { RecipeDetailModal } from "@/components/recipes/RecipeDetailModal";
import { RecipeFormModal } from "@/components/recipes/RecipeFormModal";
import { RecipeStatusDialog } from "@/components/recipes/RecipeStatusDialog";
import { formatDate } from "@/lib/utils";
import type {
  ProductRecipeSummary,
  RecipeIngredientOption,
  RecipeProductOption,
} from "@/services/recipes";

interface RecipesManagerProps {
  initialRecipes: ProductRecipeSummary[];
  products: RecipeProductOption[];
  ingredients: RecipeIngredientOption[];
  initialError: string | null;
  canManage: boolean;
}

type StatusFilter = "all" | "active" | "inactive";

export function RecipesManager({
  initialRecipes,
  products,
  ingredients,
  initialError,
  canManage,
}: RecipesManagerProps) {
  const router = useRouter();

  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");

  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    message: string;
  } | null>(null);

  const [detailRecipe, setDetailRecipe] =
    useState<ProductRecipeSummary | null>(null);

  const [modalState, setModalState] = useState<
    | { open: false }
    | { open: true; mode: "create" }
    | { open: true; mode: "edit"; recipe: ProductRecipeSummary }
  >({ open: false });

  const [statusDialogRecipe, setStatusDialogRecipe] =
    useState<ProductRecipeSummary | null>(null);

  const existingRecipeProductIds = useMemo(
    () => new Set(initialRecipes.map((r) => r.product_id)),
    [initialRecipes]
  );

  // Active products that do not yet have a recipe
  const availableProductsForCreate = useMemo(
    () =>
      products.filter(
        (p) => p.is_active && !existingRecipeProductIds.has(p.id)
      ),
    [products, existingRecipeProductIds]
  );

  const hasActiveIngredients = useMemo(
    () => ingredients.some((i) => i.is_active),
    [ingredients]
  );

  const canCreateNewRecipe =
    availableProductsForCreate.length > 0 && hasActiveIngredients;

  const activeCount = useMemo(
    () => initialRecipes.filter((r) => r.is_active).length,
    [initialRecipes]
  );
  const inactiveCount = initialRecipes.length - activeCount;

  const filteredRecipes = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();

    return initialRecipes.filter((recipe) => {
      if (statusFilter === "active" && !recipe.is_active) return false;
      if (statusFilter === "inactive" && recipe.is_active) return false;

      if (query.length > 0) {
        const matchesName = recipe.product_name.toLowerCase().includes(query);
        const matchesCode = recipe.product_code.toLowerCase().includes(query);
        if (!matchesName && !matchesCode) return false;
      }

      return true;
    });
  }, [initialRecipes, searchQuery, statusFilter]);

  const hasActiveFilters =
    searchQuery.trim().length > 0 || statusFilter !== "all";

  function handleMutationSuccess(message: string) {
    setModalState({ open: false });
    setStatusDialogRecipe(null);
    setDetailRecipe(null);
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
        title="Recipes"
        description="Define raw ingredient formulas and batch output quantities (pcs) for finished bakery products."
        action={
          canManage ? (
            <button
              type="button"
              disabled={!canCreateNewRecipe}
              title={
                !hasActiveIngredients
                  ? "Add at least one active ingredient first"
                  : availableProductsForCreate.length === 0
                    ? "All active products already have a recipe"
                    : undefined
              }
              onClick={() => {
                setFeedback(null);
                setModalState({ open: true, mode: "create" });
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
              Create Recipe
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
          Production Staff can view recipes and inspect batch ingredient
          requirements. Only the Bakery Owner can create, edit, or deactivate
          recipes.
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

      {/* Summary Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="rounded-xl border border-[var(--color-border)] bg-white p-4 shadow-sm">
          <p className="text-xs font-medium text-[var(--color-text-muted)]">
            Total Recipes
          </p>
          <p className="mt-1 text-2xl font-semibold text-[var(--color-text-primary)]">
            {initialRecipes.length}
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
        title="Recipe Catalog"
        description="Each recipe links a finished bakery product to its batch output (pcs) and required raw ingredients in canonical base units."
      >
        {/* Search & Filter Toolbar */}
        <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="relative flex-1 sm:max-w-sm">
            <label htmlFor="recipe-search" className="sr-only">
              Search recipes by product name or code
            </label>
            <input
              id="recipe-search"
              type="search"
              value={searchQuery}
              onChange={(event) => setSearchQuery(event.target.value)}
              placeholder="Search by product name or code..."
              className="block w-full rounded-lg border border-[var(--color-border)] bg-white py-2 pl-3 pr-8 text-xs text-[var(--color-text-primary)] placeholder:text-[var(--color-text-muted)] focus:border-[var(--color-amber-500)] focus:outline-none"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div>
              <label htmlFor="recipe-status-filter" className="sr-only">
                Filter recipes by status
              </label>
              <select
                id="recipe-status-filter"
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

        {/* Error / Empty / List */}
        {initialError ? (
          <div
            role="alert"
            className="flex flex-col items-center justify-center rounded-lg border border-red-200 bg-[var(--color-danger-bg)] px-6 py-10 text-center"
          >
            <p className="text-sm font-medium text-[var(--color-danger)]">
              Unable to load recipes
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
        ) : initialRecipes.length === 0 ? (
          <EmptyState
            title="No recipes defined yet"
            description={
              canManage
                ? canCreateNewRecipe
                  ? "Create your first bakery recipe to connect a finished product to its raw ingredients and batch output."
                  : "Ensure you have at least one active product and one active ingredient before creating a recipe."
                : "No product recipes have been defined yet."
            }
            action={
              canManage && canCreateNewRecipe ? (
                <button
                  type="button"
                  onClick={() => setModalState({ open: true, mode: "create" })}
                  className="rounded-lg bg-[var(--color-amber-600)] px-4 py-2 text-xs font-medium text-white shadow-sm hover:bg-[var(--color-amber-700)]"
                >
                  Create First Recipe
                </button>
              ) : undefined
            }
          />
        ) : filteredRecipes.length === 0 ? (
          <EmptyState
            title="No matching recipes"
            description="No recipes match your current search or status filter."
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
                    <th className="py-3 pr-4">Product Code</th>
                    <th className="px-4 py-3">Product Name</th>
                    <th className="px-4 py-3 text-right">Batch Output</th>
                    <th className="px-4 py-3 text-right">Ingredients</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3">Last Updated</th>
                    <th className="py-3 pl-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--color-border-subtle)]">
                  {filteredRecipes.map((recipe) => (
                    <tr
                      key={recipe.product_id}
                      className="hover:bg-[var(--color-background)]"
                    >
                      <td className="whitespace-nowrap py-3 pr-4 font-mono text-xs font-medium text-[var(--color-text-primary)]">
                        {recipe.product_code}
                      </td>
                      <td className="px-4 py-3 font-medium text-[var(--color-text-primary)]">
                        <span>{recipe.product_name}</span>
                        {!recipe.product_is_active && (
                          <Badge variant="default" size="sm" className="ml-2">
                            Product Inactive
                          </Badge>
                        )}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-right font-mono text-[var(--color-text-primary)]">
                        {recipe.batch_output_quantity} pcs
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-right text-[var(--color-text-secondary)]">
                        {recipe.ingredient_count} ingredient
                        {recipe.ingredient_count === 1 ? "" : "s"}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3">
                        <Badge
                          variant={recipe.is_active ? "success" : "default"}
                          size="sm"
                        >
                          {recipe.is_active ? "Active" : "Inactive"}
                        </Badge>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-[var(--color-text-muted)]">
                        {formatDate(recipe.updated_at)}
                      </td>
                      <td className="whitespace-nowrap py-3 pl-4 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setDetailRecipe(recipe)}
                            className="rounded-md border border-[var(--color-border)] bg-white px-2.5 py-1 text-xs font-medium text-[var(--color-text-secondary)] hover:bg-[var(--color-surface-secondary)]"
                          >
                            View
                          </button>
                          {canManage && (
                            <>
                              <button
                                type="button"
                                onClick={() => {
                                  setFeedback(null);
                                  setModalState({
                                    open: true,
                                    mode: "edit",
                                    recipe,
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
                                  setStatusDialogRecipe(recipe);
                                }}
                                className={
                                  recipe.is_active
                                    ? "rounded-md border border-red-200 bg-white px-2.5 py-1 text-xs font-medium text-[var(--color-danger)] hover:bg-[var(--color-danger-bg)]"
                                    : "rounded-md border border-green-200 bg-white px-2.5 py-1 text-xs font-medium text-[var(--color-success)] hover:bg-[var(--color-success-bg)]"
                                }
                              >
                                {recipe.is_active ? "Deactivate" : "Reactivate"}
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Mobile Card List */}
            <div className="space-y-3 md:hidden">
              {filteredRecipes.map((recipe) => (
                <div
                  key={recipe.product_id}
                  className="rounded-lg border border-[var(--color-border)] bg-[var(--color-background)] p-4"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-sm font-semibold text-[var(--color-text-primary)]">
                        {recipe.product_name}
                      </p>
                      <p className="mt-0.5 font-mono text-xs text-[var(--color-text-muted)]">
                        {recipe.product_code}
                      </p>
                    </div>
                    <Badge
                      variant={recipe.is_active ? "success" : "default"}
                      size="sm"
                    >
                      {recipe.is_active ? "Active" : "Inactive"}
                    </Badge>
                  </div>

                  <dl className="mt-3 grid grid-cols-3 gap-2 text-xs">
                    <div>
                      <dt className="text-[11px] text-[var(--color-text-muted)]">
                        Batch Output
                      </dt>
                      <dd className="mt-0.5 font-mono font-medium text-[var(--color-text-primary)]">
                        {recipe.batch_output_quantity} pcs
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[11px] text-[var(--color-text-muted)]">
                        Ingredients
                      </dt>
                      <dd className="mt-0.5 text-[var(--color-text-primary)]">
                        {recipe.ingredient_count}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[11px] text-[var(--color-text-muted)]">
                        Updated
                      </dt>
                      <dd className="mt-0.5 text-[var(--color-text-secondary)]">
                        {formatDate(recipe.updated_at)}
                      </dd>
                    </div>
                  </dl>

                  <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-[var(--color-border)] pt-3">
                    <button
                      type="button"
                      onClick={() => setDetailRecipe(recipe)}
                      className="flex-1 rounded-lg border border-[var(--color-border)] bg-white px-3 py-1.5 text-xs font-medium text-[var(--color-text-secondary)] hover:bg-[var(--color-surface-secondary)]"
                    >
                      View
                    </button>
                    {canManage && (
                      <>
                        <button
                          type="button"
                          onClick={() => {
                            setFeedback(null);
                            setModalState({
                              open: true,
                              mode: "edit",
                              recipe,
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
                            setStatusDialogRecipe(recipe);
                          }}
                          className={
                            recipe.is_active
                              ? "flex-1 rounded-lg border border-red-200 bg-white px-3 py-1.5 text-xs font-medium text-[var(--color-danger)] hover:bg-[var(--color-danger-bg)]"
                              : "flex-1 rounded-lg border border-green-200 bg-white px-3 py-1.5 text-xs font-medium text-[var(--color-success)] hover:bg-[var(--color-success-bg)]"
                          }
                        >
                          {recipe.is_active ? "Deactivate" : "Reactivate"}
                        </button>
                      </>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </>
        )}
      </SectionCard>

      {detailRecipe && (
        <RecipeDetailModal
          recipe={detailRecipe}
          canManage={canManage}
          onClose={() => setDetailRecipe(null)}
          onEdit={
            canManage
              ? () => {
                  const target = detailRecipe;
                  setDetailRecipe(null);
                  setModalState({ open: true, mode: "edit", recipe: target });
                }
              : undefined
          }
        />
      )}

      {canManage && modalState.open && (
        <RecipeFormModal
          key={
            modalState.mode === "create"
              ? "create-recipe"
              : `edit-recipe-${modalState.recipe.product_id}`
          }
          mode={modalState.mode}
          recipe={modalState.mode === "edit" ? modalState.recipe : null}
          availableProducts={availableProductsForCreate}
          ingredients={ingredients}
          onClose={() => setModalState({ open: false })}
          onSuccess={handleMutationSuccess}
        />
      )}

      {canManage && statusDialogRecipe && (
        <RecipeStatusDialog
          key={`recipe-status-${statusDialogRecipe.product_id}-${statusDialogRecipe.is_active}`}
          recipe={statusDialogRecipe}
          onClose={() => setStatusDialogRecipe(null)}
          onSuccess={handleMutationSuccess}
        />
      )}
    </div>
  );
}

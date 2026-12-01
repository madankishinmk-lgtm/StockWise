import "server-only";

import { AuthorizationError, assertAllowedRoles } from "@/lib/auth/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import {
  isValidUuid,
  validateRecipeInput,
  type RawRecipeInput,
  type RecipeFieldErrors,
} from "@/lib/validations/recipes";
import type { ServiceResult } from "@/services";
import type { BaseUnit, DecimalString } from "@/types";

export interface RecipeProductOption {
  id: string;
  code: string;
  name: string;
  is_active: boolean;
}

export interface RecipeIngredientOption {
  id: string;
  code: string;
  name: string;
  base_unit: BaseUnit;
  is_active: boolean;
}

export interface RecipeIngredientDetail {
  id: string;
  ingredient_id: string;
  ingredient_code: string;
  ingredient_name: string;
  base_unit: BaseUnit;
  ingredient_is_active: boolean;
  quantity_required: DecimalString;
}

export interface ProductRecipeSummary {
  product_id: string;
  product_code: string;
  product_name: string;
  product_is_active: boolean;
  batch_output_quantity: number;
  is_active: boolean;
  ingredient_count: number;
  items: RecipeIngredientDetail[];
  updated_at: string;
}

export interface RecipeCatalogData {
  recipes: ProductRecipeSummary[];
  products: RecipeProductOption[];
  ingredients: RecipeIngredientOption[];
}

export interface RecipeMutationReceipt {
  product_id: string;
  batch_output_quantity?: number;
  is_active: boolean;
  ingredient_count: number;
  updated_at: string;
}

export interface RecipeMutationResult {
  data: RecipeMutationReceipt | null;
  error: {
    code: string;
    message: string;
    fieldErrors?: RecipeFieldErrors;
  } | null;
}

interface PostgresLikeError {
  code?: string;
  message?: string;
}

function mapRecipeDatabaseError(
  error: PostgresLikeError,
  fallbackMessage: string
): {
  code: string;
  message: string;
  fieldErrors?: RecipeFieldErrors;
} {
  const pgCode = error.code ?? "";
  const msg = (error.message ?? "").toLowerCase();

  if (pgCode === "42501" || msg.includes("forbidden")) {
    return {
      code: "FORBIDDEN",
      message: "Only active owners can create, edit, or change recipe status.",
    };
  }

  if (pgCode === "23505") {
    if (msg.includes("already exists for this product")) {
      return {
        code: "DUPLICATE_RECIPE",
        message:
          "A recipe already exists for this product. Edit the existing recipe instead.",
        fieldErrors: {
          product_id: "This product already has a recipe.",
        },
      };
    }

    if (msg.includes("duplicate ingredient")) {
      return {
        code: "DUPLICATE_INGREDIENT",
        message: "Each ingredient may appear only once within a recipe.",
        fieldErrors: {
          items: "Remove duplicate ingredients before saving.",
        },
      };
    }

    return {
      code: "DUPLICATE_ERROR",
      message: "Duplicate recipe or ingredient entry detected.",
    };
  }

  if (pgCode === "P0002" || msg.includes("not found")) {
    return {
      code: "NOT_FOUND",
      message: error.message ?? "Selected product or recipe was not found.",
    };
  }

  if (pgCode === "22023") {
    if (msg.includes("inactive product")) {
      return {
        code: "INACTIVE_PRODUCT",
        message: "Cannot create a recipe for an inactive product.",
        fieldErrors: {
          product_id: "Select an active product.",
        },
      };
    }

    if (msg.includes("inactive ingredient")) {
      return {
        code: "INACTIVE_INGREDIENT",
        message: "Cannot add an inactive ingredient to a recipe.",
        fieldErrors: {
          items: "All newly added ingredients must be active.",
        },
      };
    }

    return {
      code: "VALIDATION_ERROR",
      message: error.message ?? "Invalid recipe parameters were rejected.",
    };
  }

  return {
    code: "DATABASE_ERROR",
    message: fallbackMessage,
  };
}

/**
 * Lists all product recipes grouped by `product_id`, along with product and
 * ingredient catalogs for Owner creation/editing.
 *
 * - Enforces server-side RBAC (`owner` and `production_staff` only; denies `cashier`
 *   and unauthenticated/inactive accounts).
 * - Uses authenticated Supabase SSR client under PostgreSQL RLS (never `service_role`).
 * - Excludes all financial valuation and cost data.
 */
export async function listRecipes(): Promise<ServiceResult<RecipeCatalogData>> {
  try {
    await assertAllowedRoles(["owner", "production_staff"]);
  } catch (err) {
    if (err instanceof AuthorizationError) {
      return {
        data: null,
        error: { code: err.code, message: err.message },
      };
    }
    return {
      data: null,
      error: {
        code: "FORBIDDEN",
        message: "You do not have permission to view recipes.",
      },
    };
  }

  const supabase = await createSupabaseServerClient();
  if (!supabase) {
    return {
      data: null,
      error: {
        code: "UNCONFIGURED",
        message: "Database service is not configured.",
      },
    };
  }

  const [recipeItemsRes, productsRes, ingredientsRes] = await Promise.all([
    supabase
      .from("recipe_items")
      .select(
        "id, product_id, ingredient_id, quantity_required, batch_output_quantity, is_active, updated_at"
      )
      .order("updated_at", { ascending: false }),
    supabase
      .from("products")
      .select("id, code, name, is_active")
      .order("name", { ascending: true }),
    supabase
      .from("ingredients")
      .select("id, code, name, base_unit, is_active")
      .order("name", { ascending: true }),
  ]);

  if (recipeItemsRes.error || productsRes.error || ingredientsRes.error) {
    const firstErr =
      recipeItemsRes.error ?? productsRes.error ?? ingredientsRes.error ?? {};
    return {
      data: null,
      error: mapRecipeDatabaseError(
        firstErr,
        "Unable to load recipes right now. Please try again."
      ),
    };
  }

  const products: RecipeProductOption[] = (productsRes.data ?? []).map((p) => ({
    id: p.id,
    code: p.code,
    name: p.name,
    is_active: p.is_active,
  }));

  const ingredients: RecipeIngredientOption[] = (ingredientsRes.data ?? []).map(
    (i) => ({
      id: i.id,
      code: i.code,
      name: i.name,
      base_unit: i.base_unit,
      is_active: i.is_active,
    })
  );

  const productMap = new Map(products.map((p) => [p.id, p]));
  const ingredientMap = new Map(ingredients.map((i) => [i.id, i]));

  const grouped = new Map<string, ProductRecipeSummary>();

  for (const row of recipeItemsRes.data ?? []) {
    const product = productMap.get(row.product_id);
    const ingredient = ingredientMap.get(row.ingredient_id);

    const detail: RecipeIngredientDetail = {
      id: row.id,
      ingredient_id: row.ingredient_id,
      ingredient_code: ingredient?.code ?? "UNKNOWN",
      ingredient_name: ingredient?.name ?? "Unknown Ingredient",
      base_unit: ingredient?.base_unit ?? "g",
      ingredient_is_active: ingredient?.is_active ?? false,
      quantity_required: String(row.quantity_required),
    };

    const existing = grouped.get(row.product_id);
    if (!existing) {
      grouped.set(row.product_id, {
        product_id: row.product_id,
        product_code: product?.code ?? "UNKNOWN",
        product_name: product?.name ?? "Unknown Product",
        product_is_active: product?.is_active ?? false,
        batch_output_quantity: row.batch_output_quantity,
        is_active: row.is_active,
        ingredient_count: 1,
        items: [detail],
        updated_at: row.updated_at,
      });
    } else {
      existing.items.push(detail);
      existing.ingredient_count = existing.items.length;
      if (row.updated_at > existing.updated_at) {
        existing.updated_at = row.updated_at;
      }
    }
  }

  const recipes = Array.from(grouped.values())
    .map((recipe) => ({
      ...recipe,
      items: recipe.items.sort((a, b) =>
        a.ingredient_name.localeCompare(b.ingredient_name)
      ),
    }))
    .sort((a, b) => {
      if (a.is_active !== b.is_active) return a.is_active ? -1 : 1;
      return a.product_name.localeCompare(b.product_name);
    });

  return {
    data: {
      recipes,
      products,
      ingredients,
    },
    error: null,
  };
}

/**
 * Atomically creates or edits a product's complete recipe via
 * `public.save_product_recipe`. Active `owner` only.
 */
export async function saveProductRecipe(
  mode: "create" | "edit",
  rawInput: RawRecipeInput
): Promise<RecipeMutationResult> {
  try {
    await assertAllowedRoles(["owner"]);
  } catch (err) {
    if (err instanceof AuthorizationError) {
      return {
        data: null,
        error: { code: err.code, message: err.message },
      };
    }
    return {
      data: null,
      error: {
        code: "FORBIDDEN",
        message: "Only active owners can manage recipes.",
      },
    };
  }

  const validation = validateRecipeInput(rawInput);
  if (!validation.valid) {
    return {
      data: null,
      error: {
        code: "VALIDATION_ERROR",
        message: "Please correct the highlighted recipe fields.",
        fieldErrors: validation.fieldErrors,
      },
    };
  }

  const supabase = await createSupabaseServerClient();
  if (!supabase) {
    return {
      data: null,
      error: {
        code: "UNCONFIGURED",
        message: "Database service is not configured.",
      },
    };
  }

  const rpcItems = validation.data.items.map((item) => ({
    ingredient_id: item.ingredient_id,
    quantity_required: item.quantity_required_decimal,
  }));

  const { data, error } = await supabase.rpc("save_product_recipe", {
    p_product_id: validation.data.product_id,
    p_batch_output_quantity: validation.data.batch_output_quantity,
    p_items: rpcItems,
    p_mode: mode,
  });

  if (error) {
    return {
      data: null,
      error: mapRecipeDatabaseError(
        error,
        mode === "create"
          ? "Unable to create the recipe. Please try again."
          : "Unable to update the recipe. Please try again."
      ),
    };
  }

  const row = Array.isArray(data) ? data[0] : data;
  if (!row) {
    return {
      data: null,
      error: {
        code: "DATABASE_ERROR",
        message: "Recipe save completed without returning a summary.",
      },
    };
  }

  return {
    data: {
      product_id: row.product_id,
      batch_output_quantity: row.batch_output_quantity,
      is_active: row.is_active,
      ingredient_count: row.ingredient_count,
      updated_at: row.updated_at,
    },
    error: null,
  };
}

/**
 * Atomically soft-deactivates or reactivates a product recipe via
 * `public.set_product_recipe_active_status`. Active `owner` only.
 */
export async function setRecipeActiveStatus(
  rawProductId: unknown,
  nextIsActive: unknown
): Promise<RecipeMutationResult> {
  try {
    await assertAllowedRoles(["owner"]);
  } catch (err) {
    if (err instanceof AuthorizationError) {
      return {
        data: null,
        error: { code: err.code, message: err.message },
      };
    }
    return {
      data: null,
      error: {
        code: "FORBIDDEN",
        message: "Only active owners can change recipe status.",
      },
    };
  }

  if (!isValidUuid(rawProductId)) {
    return {
      data: null,
      error: {
        code: "INVALID_ID",
        message: "Invalid product identifier.",
      },
    };
  }

  if (typeof nextIsActive !== "boolean") {
    return {
      data: null,
      error: {
        code: "VALIDATION_ERROR",
        message: "Invalid target recipe status.",
      },
    };
  }

  const supabase = await createSupabaseServerClient();
  if (!supabase) {
    return {
      data: null,
      error: {
        code: "UNCONFIGURED",
        message: "Database service is not configured.",
      },
    };
  }

  const { data, error } = await supabase.rpc(
    "set_product_recipe_active_status",
    {
      p_product_id: rawProductId.trim(),
      p_is_active: nextIsActive,
    }
  );

  if (error) {
    return {
      data: null,
      error: mapRecipeDatabaseError(
        error,
        "Unable to update recipe status. Please try again."
      ),
    };
  }

  const row = Array.isArray(data) ? data[0] : data;
  if (!row) {
    return {
      data: null,
      error: {
        code: "NOT_FOUND",
        message: "Recipe not found.",
      },
    };
  }

  return {
    data: {
      product_id: row.product_id,
      is_active: row.is_active,
      ingredient_count: row.ingredient_count,
      updated_at: row.updated_at,
    },
    error: null,
  };
}

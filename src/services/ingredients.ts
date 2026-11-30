import "server-only";

import {
  AuthorizationError,
  assertAllowedRoles,
} from "@/lib/auth/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import {
  isValidUuid,
  validateIngredientInput,
  type IngredientFieldErrors,
  type RawIngredientInput,
} from "@/lib/validations/ingredients";
import type { ServiceResult } from "@/services";
import type { Database } from "@/types/database";
import type { DecimalString, Ingredient } from "@/types";

export interface IngredientWithStock extends Ingredient {
  quantity_on_hand: DecimalString;
  balance_updated_at: string | null;
}

export interface IngredientMutationResult {
  data: Ingredient | null;
  error: {
    code: string;
    message: string;
    fieldErrors?: IngredientFieldErrors;
  } | null;
}

type IngredientRow = Database["public"]["Tables"]["ingredients"]["Row"];

function toIngredientDomain(row: IngredientRow): Ingredient {
  return {
    id: row.id,
    code: row.code,
    name: row.name,
    base_unit: row.base_unit,
    min_stock_threshold: String(row.min_stock_threshold),
    is_active: row.is_active,
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

interface PostgresLikeError {
  code?: string;
  message?: string;
  details?: string;
  constraint?: string;
}

function mapIngredientDatabaseError(
  error: PostgresLikeError,
  fallbackMessage: string
): {
  code: string;
  message: string;
  fieldErrors?: IngredientFieldErrors;
} {
  const pgCode = error.code ?? "";
  const msg = (error.message ?? "").toLowerCase();

  if (pgCode === "23505" || msg.includes("uq_ingredients_code")) {
    return {
      code: "DUPLICATE_CODE",
      message: "An ingredient with this code already exists.",
      fieldErrors: {
        code: "This ingredient code is already in use. Please enter a unique code.",
      },
    };
  }

  if (pgCode === "23000" || msg.includes("base_unit")) {
    return {
      code: "BASE_UNIT_LOCKED",
      message:
        "The base unit cannot be changed because this ingredient already has stock, recipe items, or historical inventory records.",
      fieldErrors: {
        base_unit:
          "Base unit is locked while stock, recipes, or movement history reference this ingredient.",
      },
    };
  }

  if (pgCode === "42501" || msg.includes("row-level security")) {
    return {
      code: "FORBIDDEN",
      message: "You do not have permission to modify ingredients.",
    };
  }

  if (pgCode === "23514") {
    return {
      code: "VALIDATION_ERROR",
      message: "One or more ingredient fields violate database constraints.",
    };
  }

  return {
    code: "DATABASE_ERROR",
    message: fallbackMessage,
  };
}

function mapAuthorizationError(error: AuthorizationError): {
  code: string;
  message: string;
} {
  return {
    code: error.code,
    message: error.message,
  };
}

/**
 * Lists all ingredients with their operational stock quantity on hand.
 *
 * - Enforces server-side RBAC (`owner` and `production_staff` only).
 * - Uses the authenticated user's Supabase SSR client under PostgreSQL RLS.
 * - Reads current quantity from `v_ingredient_stock_quantities` (operational
 *   view only — never exposes `total_value` or financial cost data).
 */
export async function listIngredients(): Promise<
  ServiceResult<IngredientWithStock[]>
> {
  try {
    await assertAllowedRoles(["owner", "production_staff"]);
  } catch (err) {
    if (err instanceof AuthorizationError) {
      return { data: null, error: mapAuthorizationError(err) };
    }
    return {
      data: null,
      error: {
        code: "UNAUTHORIZED",
        message: "Unable to verify permissions for ingredient access.",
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

  const [ingredientsResponse, balancesResponse] = await Promise.all([
    supabase
      .from("ingredients")
      .select(
        "id, code, name, base_unit, min_stock_threshold, is_active, created_at, updated_at"
      )
      .order("is_active", { ascending: false })
      .order("name", { ascending: true }),
    supabase
      .from("v_ingredient_stock_quantities")
      .select("ingredient_id, quantity_on_hand, updated_at"),
  ]);

  if (ingredientsResponse.error) {
    return {
      data: null,
      error: mapIngredientDatabaseError(
        ingredientsResponse.error,
        "Unable to load ingredients right now. Please try again."
      ),
    };
  }

  const balanceMap = new Map<
    string,
    { quantity_on_hand: DecimalString; updated_at: string }
  >();

  if (!balancesResponse.error && balancesResponse.data) {
    for (const row of balancesResponse.data) {
      balanceMap.set(row.ingredient_id, {
        quantity_on_hand: String(row.quantity_on_hand),
        updated_at: row.updated_at,
      });
    }
  }

  const items: IngredientWithStock[] = (ingredientsResponse.data ?? []).map(
    (row) => {
      const balance = balanceMap.get(row.id);
      return {
        ...toIngredientDomain(row),
        quantity_on_hand: balance ? balance.quantity_on_hand : "0",
        balance_updated_at: balance ? balance.updated_at : null,
      };
    }
  );

  return { data: items, error: null };
}

/**
 * Creates a new ingredient record in `public.ingredients`.
 * Active `owner` only (enforced both server-side and by RLS).
 * Database trigger `trg_ingredients_init_balance` automatically initializes
 * the zero-balance row in `public.ingredient_stock_balances`.
 */
export async function createIngredient(
  rawInput: RawIngredientInput
): Promise<IngredientMutationResult> {
  try {
    await assertAllowedRoles(["owner"]);
  } catch (err) {
    if (err instanceof AuthorizationError) {
      return { data: null, error: mapAuthorizationError(err) };
    }
    return {
      data: null,
      error: {
        code: "FORBIDDEN",
        message: "Only active owners can create ingredients.",
      },
    };
  }

  const validation = validateIngredientInput(rawInput);
  if (!validation.valid) {
    return {
      data: null,
      error: {
        code: "VALIDATION_ERROR",
        message: "Please correct the highlighted ingredient fields.",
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

  const { data, error } = await supabase
    .from("ingredients")
    .insert({
      code: validation.data.code,
      name: validation.data.name,
      base_unit: validation.data.base_unit,
      min_stock_threshold: validation.data.min_stock_threshold,
      is_active: true,
    })
    .select(
      "id, code, name, base_unit, min_stock_threshold, is_active, created_at, updated_at"
    )
    .single();

  if (error || !data) {
    return {
      data: null,
      error: mapIngredientDatabaseError(
        error ?? {},
        "Unable to create the ingredient. Please try again."
      ),
    };
  }

  return { data: toIngredientDomain(data), error: null };
}

/**
 * Updates an existing ingredient record in `public.ingredients`.
 * Active `owner` only (enforced both server-side and by RLS).
 * Respects `trg_ingredients_guard_base_unit` when base_unit is locked.
 */
export async function updateIngredient(
  rawId: unknown,
  rawInput: RawIngredientInput
): Promise<IngredientMutationResult> {
  try {
    await assertAllowedRoles(["owner"]);
  } catch (err) {
    if (err instanceof AuthorizationError) {
      return { data: null, error: mapAuthorizationError(err) };
    }
    return {
      data: null,
      error: {
        code: "FORBIDDEN",
        message: "Only active owners can update ingredients.",
      },
    };
  }

  if (!isValidUuid(rawId)) {
    return {
      data: null,
      error: {
        code: "INVALID_ID",
        message: "Invalid ingredient identifier.",
      },
    };
  }

  const validation = validateIngredientInput(rawInput);
  if (!validation.valid) {
    return {
      data: null,
      error: {
        code: "VALIDATION_ERROR",
        message: "Please correct the highlighted ingredient fields.",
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

  const { data, error } = await supabase
    .from("ingredients")
    .update({
      code: validation.data.code,
      name: validation.data.name,
      base_unit: validation.data.base_unit,
      min_stock_threshold: validation.data.min_stock_threshold,
    })
    .eq("id", rawId.trim())
    .select(
      "id, code, name, base_unit, min_stock_threshold, is_active, created_at, updated_at"
    )
    .maybeSingle();

  if (error) {
    return {
      data: null,
      error: mapIngredientDatabaseError(
        error,
        "Unable to update the ingredient. Please try again."
      ),
    };
  }

  if (!data) {
    return {
      data: null,
      error: {
        code: "NOT_FOUND",
        message: "Ingredient not found or no longer accessible.",
      },
    };
  }

  return { data: toIngredientDomain(data), error: null };
}

/**
 * Soft-deactivates or reactivates an ingredient (`is_active`).
 *
 * Hard deletion is intentionally prohibited by PostgreSQL grants and
 * `ON DELETE RESTRICT` foreign keys to protect historical balances, recipes,
 * movements, and production consumption records.
 */
export async function setIngredientActiveStatus(
  rawId: unknown,
  nextIsActive: unknown
): Promise<IngredientMutationResult> {
  try {
    await assertAllowedRoles(["owner"]);
  } catch (err) {
    if (err instanceof AuthorizationError) {
      return { data: null, error: mapAuthorizationError(err) };
    }
    return {
      data: null,
      error: {
        code: "FORBIDDEN",
        message: "Only active owners can change ingredient status.",
      },
    };
  }

  if (!isValidUuid(rawId)) {
    return {
      data: null,
      error: {
        code: "INVALID_ID",
        message: "Invalid ingredient identifier.",
      },
    };
  }

  if (typeof nextIsActive !== "boolean") {
    return {
      data: null,
      error: {
        code: "VALIDATION_ERROR",
        message: "Invalid target status.",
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

  const { data, error } = await supabase
    .from("ingredients")
    .update({ is_active: nextIsActive })
    .eq("id", rawId.trim())
    .select(
      "id, code, name, base_unit, min_stock_threshold, is_active, created_at, updated_at"
    )
    .maybeSingle();

  if (error) {
    return {
      data: null,
      error: mapIngredientDatabaseError(
        error,
        "Unable to update ingredient status. Please try again."
      ),
    };
  }

  if (!data) {
    return {
      data: null,
      error: {
        code: "NOT_FOUND",
        message: "Ingredient not found or no longer accessible.",
      },
    };
  }

  return { data: toIngredientDomain(data), error: null };
}

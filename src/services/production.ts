import "server-only";

import { AuthorizationError, assertAllowedRoles } from "@/lib/auth/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import {
  isValidUuid,
  validateProductionHistoryFilters,
  validateProductionInput,
  type ProductionFieldErrors,
  type ProductionPreviewIngredientInput,
  type RawProductionHistoryFilters,
  type RawProductionInput,
} from "@/lib/validations/production";
import type { ServiceResult } from "@/services";
import type { BaseUnit, DecimalString } from "@/types";

export interface ProducibleProduct {
  product_id: string;
  product_code: string;
  product_name: string;
  current_product_stock: number;
  batch_output_quantity: number;
  ingredients: ProductionPreviewIngredientInput[];
}

export interface ProductionConsumptionDetail {
  id: string;
  ingredient_id: string;
  ingredient_code: string;
  ingredient_name: string;
  base_unit: BaseUnit;
  consumed_quantity: DecimalString;
}

export interface ProductionBatchOperationalRecord {
  id: string;
  reference_code: string;
  product_id: string;
  product_code: string;
  product_name: string;
  quantity_produced: number;
  produced_by: string;
  produced_by_name: string;
  notes: string | null;
  produced_at: string;
  consumptions: ProductionConsumptionDetail[];
}

export interface ProductionHistoryPagination {
  page: number;
  pageSize: number;
  totalCount: number;
  totalPages: number;
  hasPreviousPage: boolean;
  hasNextPage: boolean;
}

export interface ProductionHistoryData {
  batches: ProductionBatchOperationalRecord[];
  pagination: ProductionHistoryPagination;
}

export interface ProductionBatchReceipt {
  batch_id: string;
  reference_code: string;
  product_id: string;
  quantity_produced: number;
  produced_by: string;
  notes: string | null;
  produced_at: string;
  was_duplicate: boolean;
}

export interface RecordProductionServiceResult {
  data: ProductionBatchReceipt | null;
  error: {
    code: string;
    message: string;
    fieldErrors?: ProductionFieldErrors;
  } | null;
}

interface PostgresLikeError {
  code?: string;
  message?: string;
}

function mapProductionDatabaseError(
  error: PostgresLikeError,
  fallbackMessage: string
): {
  code: string;
  message: string;
  fieldErrors?: ProductionFieldErrors;
} {
  const pgCode = error.code ?? "";
  const msg = (error.message ?? "").toLowerCase();

  if (pgCode === "42501" || msg.includes("forbidden")) {
    return {
      code: "FORBIDDEN",
      message:
        "Only active owners and production staff can perform production operations.",
    };
  }

  if (pgCode === "23505" || msg.includes("idempotency")) {
    return {
      code: "IDEMPOTENCY_CONFLICT",
      message:
        "This submission token was already used for a different production request. Please reopen the form and try again.",
    };
  }

  if (pgCode === "P0002" || msg.includes("not found") || msg.includes("no recipe")) {
    return {
      code: "NOT_FOUND",
      message:
        error.message ??
        "The selected product or its active recipe could not be found.",
    };
  }

  if (pgCode === "22023") {
    if (msg.includes("insufficient stock")) {
      return {
        code: "INSUFFICIENT_STOCK",
        message:
          error.message ??
          "Insufficient ingredient stock to complete this production batch.",
        fieldErrors: {
          batch_count:
            "Insufficient ingredient stock for the requested batch count.",
        },
      };
    }

    if (msg.includes("inactive product")) {
      return {
        code: "INACTIVE_PRODUCT",
        message: "Cannot record production for an inactive product.",
        fieldErrors: { product_id: "Selected product is inactive." },
      };
    }

    if (msg.includes("inactive recipe")) {
      return {
        code: "INACTIVE_RECIPE",
        message: "Cannot record production using an inactive recipe.",
        fieldErrors: { product_id: "Selected product recipe is inactive." },
      };
    }

    if (msg.includes("inactive")) {
      return {
        code: "INACTIVE_INGREDIENT",
        message:
          error.message ??
          "One or more recipe ingredients are inactive and cannot be consumed.",
      };
    }

    return {
      code: "VALIDATION_ERROR",
      message: error.message ?? "Invalid production parameters were rejected.",
    };
  }

  return {
    code: "DATABASE_ERROR",
    message: fallbackMessage,
  };
}

/**
 * Retrieves active finished products that have a valid active recipe with all
 * active ingredients, along with operational ingredient & product stock counts.
 *
 * - Enforces `owner` or `production_staff` role.
 * - Strictly operational: never queries or exposes financial cost/valuation fields.
 */
export async function listProducibleProducts(): Promise<
  ServiceResult<ProducibleProduct[]>
> {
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
        message: "You do not have permission to view producible products.",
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

  const [productsRes, recipesRes, ingredientsRes, ingBalancesRes, prodBalancesRes] =
    await Promise.all([
      supabase
        .from("products")
        .select("id, code, name, is_active")
        .eq("is_active", true)
        .order("name", { ascending: true }),
      supabase
        .from("recipe_items")
        .select(
          "product_id, ingredient_id, quantity_required, batch_output_quantity, is_active"
        ),
      supabase
        .from("ingredients")
        .select("id, code, name, base_unit, is_active"),
      supabase
        .from("v_ingredient_stock_quantities")
        .select("ingredient_id, quantity_on_hand"),
      supabase
        .from("v_product_stock_quantities")
        .select("product_id, quantity_on_hand"),
    ]);

  const firstError =
    productsRes.error ??
    recipesRes.error ??
    ingredientsRes.error ??
    ingBalancesRes.error ??
    prodBalancesRes.error;

  if (firstError) {
    return {
      data: null,
      error: mapProductionDatabaseError(
        firstError,
        "Unable to load producible products right now."
      ),
    };
  }

  const ingredientMap = new Map(
    (ingredientsRes.data ?? []).map((i) => [i.id, i])
  );
  const ingBalanceMap = new Map(
    (ingBalancesRes.data ?? []).map((b) => [
      b.ingredient_id,
      String(b.quantity_on_hand),
    ])
  );
  const prodBalanceMap = new Map(
    (prodBalancesRes.data ?? []).map((b) => [b.product_id, b.quantity_on_hand])
  );

  // Group recipe items by product_id
  const recipeByProduct = new Map<
    string,
    Array<{
      ingredient_id: string;
      quantity_required: number;
      batch_output_quantity: number;
      is_active: boolean;
    }>
  >();

  for (const row of recipesRes.data ?? []) {
    const list = recipeByProduct.get(row.product_id) ?? [];
    list.push(row);
    recipeByProduct.set(row.product_id, list);
  }

  const producible: ProducibleProduct[] = [];

  for (const product of productsRes.data ?? []) {
    const lines = recipeByProduct.get(product.id);
    if (!lines || lines.length === 0) continue;

    // Require active recipe with consistent positive batch_output_quantity
    const allLinesActive = lines.every((l) => l.is_active);
    if (!allLinesActive) continue;

    const batchOutput = lines[0].batch_output_quantity;
    if (
      batchOutput <= 0 ||
      !lines.every((l) => l.batch_output_quantity === batchOutput)
    ) {
      continue;
    }

    // Require all recipe ingredients to exist and be active
    let allIngredientsValid = true;
    const ingredientPreviews: ProductionPreviewIngredientInput[] = [];

    for (const line of lines) {
      const ing = ingredientMap.get(line.ingredient_id);
      if (!ing || !ing.is_active) {
        allIngredientsValid = false;
        break;
      }

      ingredientPreviews.push({
        ingredient_id: ing.id,
        ingredient_code: ing.code,
        ingredient_name: ing.name,
        base_unit: ing.base_unit,
        quantity_per_batch: String(line.quantity_required),
        available_stock: ingBalanceMap.get(ing.id) ?? "0",
      });
    }

    if (!allIngredientsValid) continue;

    ingredientPreviews.sort((a, b) =>
      a.ingredient_name.localeCompare(b.ingredient_name)
    );

    producible.push({
      product_id: product.id,
      product_code: product.code,
      product_name: product.name,
      current_product_stock: prodBalanceMap.get(product.id) ?? 0,
      batch_output_quantity: batchOutput,
      ingredients: ingredientPreviews,
    });
  }

  return { data: producible, error: null };
}

/**
 * Lists operational production batch history with bounded pagination and
 * stable sorting (`produced_at DESC, id DESC`).
 *
 * - Reads strictly from `v_production_batches_operational` and
 *   `v_production_consumptions_operational` (zero financial columns).
 */
export async function listProductionHistory(
  rawFilters: RawProductionHistoryFilters = {}
): Promise<ServiceResult<ProductionHistoryData>> {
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
        message: "You do not have permission to view production history.",
      },
    };
  }

  const filterCheck = validateProductionHistoryFilters(rawFilters);
  if (!filterCheck.valid) {
    return {
      data: null,
      error: { code: "INVALID_FILTERS", message: filterCheck.error },
    };
  }

  const { page, pageSize } = filterCheck.filters;
  const offset = (page - 1) * pageSize;
  const rangeEnd = offset + pageSize - 1;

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

  const {
    data: batchRows,
    error: batchError,
    count,
  } = await supabase
    .from("v_production_batches_operational")
    .select(
      "id, reference_code, product_id, quantity_produced, produced_by, notes, produced_at",
      { count: "exact" }
    )
    .order("produced_at", { ascending: false })
    .order("id", { ascending: false })
    .range(offset, rangeEnd);

  if (batchError) {
    return {
      data: null,
      error: mapProductionDatabaseError(
        batchError,
        "Unable to load production history right now."
      ),
    };
  }

  const rows = batchRows ?? [];
  const totalCount = typeof count === "number" ? count : rows.length;
  const totalPages = Math.max(1, Math.ceil(totalCount / pageSize));

  if (rows.length === 0) {
    return {
      data: {
        batches: [],
        pagination: {
          page,
          pageSize,
          totalCount,
          totalPages,
          hasPreviousPage: page > 1,
          hasNextPage: page < totalPages,
        },
      },
      error: null,
    };
  }

  const batchIds = rows.map((r) => r.id);
  const productIds = Array.from(new Set(rows.map((r) => r.product_id)));
  const actorIds = Array.from(new Set(rows.map((r) => r.produced_by)));

  const [productsRes, consumptionsRes, ingredientsRes, profilesRes] =
    await Promise.all([
      supabase
        .from("products")
        .select("id, code, name")
        .in("id", productIds),
      supabase
        .from("v_production_consumptions_operational")
        .select("id, production_batch_id, ingredient_id, consumed_quantity")
        .in("production_batch_id", batchIds),
      supabase
        .from("ingredients")
        .select("id, code, name, base_unit"),
      supabase
        .from("profiles")
        .select("id, full_name")
        .in("id", actorIds),
    ]);

  const productMap = new Map(
    (productsRes.data ?? []).map((p) => [p.id, p])
  );
  const ingredientMap = new Map(
    (ingredientsRes.data ?? []).map((i) => [i.id, i])
  );
  const profileMap = new Map(
    (!profilesRes.error ? (profilesRes.data ?? []) : []).map((p) => [
      p.id,
      p.full_name,
    ])
  );

  const consumptionsByBatch = new Map<string, ProductionConsumptionDetail[]>();
  if (!consumptionsRes.error && consumptionsRes.data) {
    for (const c of consumptionsRes.data) {
      const ing = ingredientMap.get(c.ingredient_id);
      const list = consumptionsByBatch.get(c.production_batch_id) ?? [];
      list.push({
        id: c.id,
        ingredient_id: c.ingredient_id,
        ingredient_code: ing?.code ?? "UNKNOWN",
        ingredient_name: ing?.name ?? "Unknown Ingredient",
        base_unit: ing?.base_unit ?? "g",
        consumed_quantity: String(c.consumed_quantity),
      });
      consumptionsByBatch.set(c.production_batch_id, list);
    }
  }

  const batches: ProductionBatchOperationalRecord[] = rows.map((row) => {
    const prod = productMap.get(row.product_id);
    const consumptions = (consumptionsByBatch.get(row.id) ?? []).sort((a, b) =>
      a.ingredient_name.localeCompare(b.ingredient_name)
    );

    return {
      id: row.id,
      reference_code: row.reference_code,
      product_id: row.product_id,
      product_code: prod?.code ?? "UNKNOWN",
      product_name: prod?.name ?? "Unknown Product",
      quantity_produced: row.quantity_produced,
      produced_by: row.produced_by,
      produced_by_name: profileMap.get(row.produced_by) ?? "Authorized Staff",
      notes: row.notes,
      produced_at: row.produced_at,
      consumptions,
    };
  });

  return {
    data: {
      batches,
      pagination: {
        page,
        pageSize,
        totalCount,
        totalPages,
        hasPreviousPage: page > 1,
        hasNextPage: page < totalPages,
      },
    },
    error: null,
  };
}

/**
 * Retrieves a single operational production batch and its consumption lines.
 * Strictly operational — never exposes financial cost snapshots.
 */
export async function getProductionBatchDetail(
  rawBatchId: unknown
): Promise<ServiceResult<ProductionBatchOperationalRecord>> {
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
        message: "You do not have permission to view production details.",
      },
    };
  }

  if (!isValidUuid(rawBatchId)) {
    return {
      data: null,
      error: { code: "INVALID_ID", message: "Invalid production batch ID." },
    };
  }

  const batchId = rawBatchId.trim();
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

  const { data: batch, error: batchError } = await supabase
    .from("v_production_batches_operational")
    .select(
      "id, reference_code, product_id, quantity_produced, produced_by, notes, produced_at"
    )
    .eq("id", batchId)
    .maybeSingle();

  if (batchError) {
    return {
      data: null,
      error: mapProductionDatabaseError(
        batchError,
        "Unable to load production batch details."
      ),
    };
  }

  if (!batch) {
    return {
      data: null,
      error: { code: "NOT_FOUND", message: "Production batch not found." },
    };
  }

  const [productRes, consumptionsRes, ingredientsRes, profileRes] =
    await Promise.all([
      supabase
        .from("products")
        .select("id, code, name")
        .eq("id", batch.product_id)
        .maybeSingle(),
      supabase
        .from("v_production_consumptions_operational")
        .select("id, ingredient_id, consumed_quantity")
        .eq("production_batch_id", batch.id),
      supabase
        .from("ingredients")
        .select("id, code, name, base_unit"),
      supabase
        .from("profiles")
        .select("id, full_name")
        .eq("id", batch.produced_by)
        .maybeSingle(),
    ]);

  const ingredientMap = new Map(
    (ingredientsRes.data ?? []).map((i) => [i.id, i])
  );

  const consumptions: ProductionConsumptionDetail[] = (
    consumptionsRes.data ?? []
  )
    .map((c) => {
      const ing = ingredientMap.get(c.ingredient_id);
      return {
        id: c.id,
        ingredient_id: c.ingredient_id,
        ingredient_code: ing?.code ?? "UNKNOWN",
        ingredient_name: ing?.name ?? "Unknown Ingredient",
        base_unit: ing?.base_unit ?? "g",
        consumed_quantity: String(c.consumed_quantity),
      };
    })
    .sort((a, b) => a.ingredient_name.localeCompare(b.ingredient_name));

  return {
    data: {
      id: batch.id,
      reference_code: batch.reference_code,
      product_id: batch.product_id,
      product_code: productRes.data?.code ?? "UNKNOWN",
      product_name: productRes.data?.name ?? "Unknown Product",
      quantity_produced: batch.quantity_produced,
      produced_by: batch.produced_by,
      produced_by_name: profileRes.data?.full_name ?? "Authorized Staff",
      notes: batch.notes,
      produced_at: batch.produced_at,
      consumptions,
    },
    error: null,
  };
}

/**
 * Executes `public.confirm_production(...)` atomically for active `owner` or
 * `production_staff`. Returns operational receipt ONLY (zero financial fields).
 */
export async function recordProductionBatch(
  rawInput: RawProductionInput
): Promise<RecordProductionServiceResult> {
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
        message: "Only active owners and production staff can record production.",
      },
    };
  }

  const validation = validateProductionInput(rawInput);
  if (!validation.valid) {
    return {
      data: null,
      error: {
        code: "VALIDATION_ERROR",
        message: "Please correct the highlighted production fields.",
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

  const { data, error } = await supabase.rpc("confirm_production", {
    p_product_id: validation.data.product_id,
    p_batch_count: validation.data.batch_count,
    p_idempotency_key: validation.data.idempotency_key,
    p_notes: validation.data.notes,
  });

  if (error) {
    return {
      data: null,
      error: mapProductionDatabaseError(
        error,
        "Unable to record production batch right now. Please try again."
      ),
    };
  }

  const row = Array.isArray(data) ? data[0] : data;
  if (!row) {
    return {
      data: null,
      error: {
        code: "DATABASE_ERROR",
        message: "Production completed without returning a batch receipt.",
      },
    };
  }

  return {
    data: {
      batch_id: row.batch_id,
      reference_code: row.reference_code,
      product_id: row.product_id,
      quantity_produced: row.quantity_produced,
      produced_by: row.produced_by,
      notes: row.notes,
      produced_at: row.produced_at,
      was_duplicate: row.was_duplicate,
    },
    error: null,
  };
}

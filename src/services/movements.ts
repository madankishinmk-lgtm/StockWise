import "server-only";

import { AuthorizationError, assertAllowedRoles } from "@/lib/auth/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import {
  parseMovementNotes,
  validateMovementHistoryFilters,
  type RawMovementHistoryFilters,
  type ValidatedMovementHistoryFilters,
} from "@/lib/validations/movements";
import type { ServiceResult } from "@/services";
import type { BaseUnit, DecimalString, IngredientMovementType } from "@/types";

export interface MovementIngredientOption {
  id: string;
  code: string;
  name: string;
  base_unit: BaseUnit;
  is_active: boolean;
}

export interface IngredientMovementHistoryItem {
  id: string;
  ingredient_id: string;
  ingredient_code: string;
  ingredient_name: string;
  base_unit: BaseUnit;
  movement_type: IngredientMovementType;
  quantity_change: DecimalString;
  quantity_before: DecimalString;
  quantity_after: DecimalString;
  reference_type: string | null;
  reference_id: string | null;
  performed_by: string;
  supplier: string | null;
  reason: string | null;
  notes: string | null;
  raw_notes: string | null;
  moved_at: string;
}

export interface MovementHistoryPagination {
  page: number;
  pageSize: number;
  totalCount: number;
  totalPages: number;
  hasPreviousPage: boolean;
  hasNextPage: boolean;
}

export interface MovementHistoryResult {
  items: IngredientMovementHistoryItem[];
  ingredients: MovementIngredientOption[];
  pagination: MovementHistoryPagination;
  filters: ValidatedMovementHistoryFilters;
}

/**
 * Lists historical raw ingredient stock movements in a strictly read-only,
 * bounded, and stably sorted manner.
 *
 * - Enforces server-side RBAC (`owner` and `production_staff` only; denies `cashier`
 *   and unauthenticated/inactive accounts).
 * - Reads strictly from `public.v_ingredient_movements_operational`
 *   (`security_invoker = true`), which excludes all financial cost/valuation
 *   columns and preserves PostgreSQL RLS.
 * - Uses authenticated Supabase SSR client (never `service_role`).
 * - Stable ordering: `moved_at DESC, id DESC`.
 */
export async function listIngredientMovements(
  rawFilters: RawMovementHistoryFilters = {}
): Promise<ServiceResult<MovementHistoryResult>> {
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
        message: "You do not have permission to view ingredient movement history.",
      },
    };
  }

  const filterCheck = validateMovementHistoryFilters(rawFilters);
  if (!filterCheck.valid) {
    return {
      data: null,
      error: {
        code: "INVALID_FILTERS",
        message: filterCheck.error,
      },
    };
  }

  const filters = filterCheck.filters;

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

  // 1. Load ingredients catalog under RLS for display metadata, filter options,
  //    and safe search-by-name/code resolution.
  const { data: ingredientRows, error: ingredientError } = await supabase
    .from("ingredients")
    .select("id, code, name, base_unit, is_active")
    .order("name", { ascending: true });

  if (ingredientError) {
    return {
      data: null,
      error: {
        code: "DATABASE_ERROR",
        message: "Unable to load ingredients for movement history.",
      },
    };
  }

  const ingredients: MovementIngredientOption[] = (ingredientRows ?? []).map(
    (row) => ({
      id: row.id,
      code: row.code,
      name: row.name,
      base_unit: row.base_unit,
      is_active: row.is_active,
    })
  );

  const ingredientMap = new Map<string, MovementIngredientOption>();
  for (const ing of ingredients) {
    ingredientMap.set(ing.id, ing);
  }

  // 2. Resolve combined ingredient filter + text search safely in memory
  let constrainedIngredientIds: string[] | null = null;

  if (filters.q.length > 0) {
    const queryLower = filters.q.toLowerCase();
    const matched = ingredients
      .filter(
        (ing) =>
          ing.name.toLowerCase().includes(queryLower) ||
          ing.code.toLowerCase().includes(queryLower)
      )
      .map((ing) => ing.id);

    if (filters.ingredientId) {
      constrainedIngredientIds = matched.includes(filters.ingredientId)
        ? [filters.ingredientId]
        : [];
    } else {
      constrainedIngredientIds = matched;
    }
  } else if (filters.ingredientId) {
    constrainedIngredientIds = [filters.ingredientId];
  }

  // Short-circuit cleanly when search matches zero ingredients
  if (constrainedIngredientIds !== null && constrainedIngredientIds.length === 0) {
    return {
      data: {
        items: [],
        ingredients,
        pagination: {
          page: filters.page,
          pageSize: filters.pageSize,
          totalCount: 0,
          totalPages: 1,
          hasPreviousPage: filters.page > 1,
          hasNextPage: false,
        },
        filters,
      },
      error: null,
    };
  }

  // 3. Query operational movement view with bounded range & stable sort
  const offset = (filters.page - 1) * filters.pageSize;
  const rangeEnd = offset + filters.pageSize - 1;

  let query = supabase
    .from("v_ingredient_movements_operational")
    .select(
      "id, ingredient_id, movement_type, quantity_change, quantity_before, quantity_after, reference_type, reference_id, performed_by, notes, moved_at",
      { count: "exact" }
    );

  if (constrainedIngredientIds !== null) {
    if (constrainedIngredientIds.length === 1) {
      query = query.eq("ingredient_id", constrainedIngredientIds[0]);
    } else {
      query = query.in("ingredient_id", constrainedIngredientIds);
    }
  }

  if (filters.movementType) {
    query = query.eq("movement_type", filters.movementType);
  }

  if (filters.dateFrom) {
    query = query.gte("moved_at", `${filters.dateFrom}T00:00:00.000Z`);
  }

  if (filters.dateTo) {
    query = query.lte("moved_at", `${filters.dateTo}T23:59:59.999Z`);
  }

  const {
    data: movementRows,
    error: movementError,
    count,
  } = await query
    .order("moved_at", { ascending: false })
    .order("id", { ascending: false })
    .range(offset, rangeEnd);

  if (movementError) {
    const pgCode = movementError.code ?? "";
    if (pgCode === "42501") {
      return {
        data: null,
        error: {
          code: "FORBIDDEN",
          message:
            "You do not have permission to view ingredient movement history.",
        },
      };
    }

    return {
      data: null,
      error: {
        code: "DATABASE_ERROR",
        message: "Unable to load ingredient movement history right now.",
      },
    };
  }

  const totalCount = typeof count === "number" ? count : (movementRows?.length ?? 0);
  const totalPages = Math.max(1, Math.ceil(totalCount / filters.pageSize));

  const items: IngredientMovementHistoryItem[] = (movementRows ?? []).map(
    (row) => {
      const ing = ingredientMap.get(row.ingredient_id);
      const parsedNotes = parseMovementNotes(row.movement_type, row.notes);

      return {
        id: row.id,
        ingredient_id: row.ingredient_id,
        ingredient_code: ing?.code ?? "UNKNOWN",
        ingredient_name: ing?.name ?? "Unknown Ingredient",
        base_unit: ing?.base_unit ?? "g",
        movement_type: row.movement_type,
        quantity_change: String(row.quantity_change),
        quantity_before: String(row.quantity_before),
        quantity_after: String(row.quantity_after),
        reference_type: row.reference_type,
        reference_id: row.reference_id,
        performed_by: row.performed_by,
        supplier: parsedNotes.supplier,
        reason: parsedNotes.reason,
        notes: parsedNotes.notes,
        raw_notes: row.notes,
        moved_at: row.moved_at,
      };
    }
  );

  return {
    data: {
      items,
      ingredients,
      pagination: {
        page: filters.page,
        pageSize: filters.pageSize,
        totalCount,
        totalPages,
        hasPreviousPage: filters.page > 1,
        hasNextPage: filters.page < totalPages,
      },
      filters,
    },
    error: null,
  };
}

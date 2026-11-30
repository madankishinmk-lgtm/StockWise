import "server-only";

import { AuthorizationError, assertAllowedRoles } from "@/lib/auth/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import {
  validateStockAdjustmentInput,
  validateStockIntakeInput,
  type RawStockAdjustmentInput,
  type RawStockIntakeInput,
  type StockAdjustmentFieldErrors,
  type StockIntakeFieldErrors,
} from "@/lib/validations/stock";
import type { DecimalString, IngredientMovementType } from "@/types";

export interface StockOperationReceipt {
  movement_id: string;
  ingredient_id: string;
  movement_type: IngredientMovementType;
  quantity_change: DecimalString;
  unit_cost_snapshot: DecimalString;
  value_change: DecimalString;
  quantity_before: DecimalString;
  quantity_after: DecimalString;
  value_before: DecimalString;
  value_after: DecimalString;
  weighted_avg_unit_cost: DecimalString;
  notes: string | null;
  moved_at: string;
  was_duplicate: boolean;
}

export interface StockIntakeServiceResult {
  data: StockOperationReceipt | null;
  error: {
    code: string;
    message: string;
    fieldErrors?: StockIntakeFieldErrors;
  } | null;
}

export interface StockAdjustmentServiceResult {
  data: StockOperationReceipt | null;
  error: {
    code: string;
    message: string;
    fieldErrors?: StockAdjustmentFieldErrors;
  } | null;
}

interface PostgresLikeError {
  code?: string;
  message?: string;
}

function toReceipt(row: {
  movement_id: string;
  ingredient_id: string;
  movement_type: IngredientMovementType;
  quantity_change: number;
  unit_cost_snapshot: number;
  value_change: number;
  quantity_before: number;
  quantity_after: number;
  value_before: number;
  value_after: number;
  weighted_avg_unit_cost: number;
  notes: string | null;
  moved_at: string;
  was_duplicate: boolean;
}): StockOperationReceipt {
  return {
    movement_id: row.movement_id,
    ingredient_id: row.ingredient_id,
    movement_type: row.movement_type,
    quantity_change: String(row.quantity_change),
    unit_cost_snapshot: String(row.unit_cost_snapshot),
    value_change: String(row.value_change),
    quantity_before: String(row.quantity_before),
    quantity_after: String(row.quantity_after),
    value_before: String(row.value_before),
    value_after: String(row.value_after),
    weighted_avg_unit_cost: String(row.weighted_avg_unit_cost),
    notes: row.notes,
    moved_at: row.moved_at,
    was_duplicate: row.was_duplicate,
  };
}

function mapStockDatabaseError(
  error: PostgresLikeError,
  fallbackMessage: string
): { code: string; message: string; quantityError?: string } {
  const pgCode = error.code ?? "";
  const msg = (error.message ?? "").toLowerCase();

  if (pgCode === "42501" || msg.includes("forbidden")) {
    return {
      code: "FORBIDDEN",
      message: "Only active owners can perform ingredient stock operations.",
    };
  }

  if (pgCode === "P0002" || msg.includes("not found")) {
    return {
      code: "NOT_FOUND",
      message: "Selected ingredient was not found.",
    };
  }

  if (pgCode === "23505" || msg.includes("idempotency")) {
    return {
      code: "DUPLICATE_SUBMISSION",
      message:
        "This submission token was already used for another operation. Please close and reopen the form.",
    };
  }

  if (pgCode === "22023") {
    if (msg.includes("insufficient stock")) {
      return {
        code: "INSUFFICIENT_STOCK",
        message:
          "Cannot decrease stock below zero. The requested decrease exceeds the current quantity on hand.",
        quantityError:
          "Decrease quantity exceeds available stock on hand.",
      };
    }

    if (msg.includes("inactive ingredient")) {
      return {
        code: "INACTIVE_INGREDIENT",
        message:
          "Cannot record stock changes for an inactive ingredient. Reactivate the ingredient first.",
      };
    }

    return {
      code: "VALIDATION_ERROR",
      message:
        error.message ?? "Invalid stock operation parameters were rejected.",
    };
  }

  return {
    code: "DATABASE_ERROR",
    message: fallbackMessage,
  };
}

/**
 * Records raw ingredient stock intake atomically via PostgreSQL RPC
 * `public.record_ingredient_stock_intake`.
 *
 * - Enforces active `owner` role server-side and inside PostgreSQL.
 * - Uses authenticated user's Supabase SSR client (never `service_role`).
 * - Weighted-average valuation and total intake cost are calculated in PostgreSQL.
 */
export async function recordIngredientStockIntake(
  rawInput: RawStockIntakeInput
): Promise<StockIntakeServiceResult> {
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
        message: "Only active owners can record stock intake.",
      },
    };
  }

  const validation = validateStockIntakeInput(rawInput);
  if (!validation.valid) {
    return {
      data: null,
      error: {
        code: "VALIDATION_ERROR",
        message: "Please correct the highlighted stock intake fields.",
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

  const { data, error } = await supabase.rpc("record_ingredient_stock_intake", {
    p_ingredient_id: validation.data.ingredient_id,
    p_quantity: validation.data.quantity,
    p_unit_cost: validation.data.unit_cost,
    p_idempotency_key: validation.data.idempotency_key,
    p_supplier_name: validation.data.supplier_name,
    p_notes: validation.data.notes,
  });

  if (error) {
    const mapped = mapStockDatabaseError(
      error,
      "Unable to record stock intake right now. Please try again."
    );
    return {
      data: null,
      error: {
        code: mapped.code,
        message: mapped.message,
      },
    };
  }

  const row = Array.isArray(data) ? data[0] : data;
  if (!row) {
    return {
      data: null,
      error: {
        code: "DATABASE_ERROR",
        message: "Stock intake completed without returning a movement receipt.",
      },
    };
  }

  return { data: toReceipt(row), error: null };
}

/**
 * Records raw ingredient stock adjustment atomically via PostgreSQL RPC
 * `public.record_ingredient_stock_adjustment`.
 *
 * - Enforces active `owner` role server-side and inside PostgreSQL.
 * - Prevents negative stock at the database level independently of the UI.
 * - Uses authenticated user's Supabase SSR client (never `service_role`).
 */
export async function recordIngredientStockAdjustment(
  rawInput: RawStockAdjustmentInput
): Promise<StockAdjustmentServiceResult> {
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
        message: "Only active owners can record stock adjustments.",
      },
    };
  }

  const validation = validateStockAdjustmentInput(rawInput);
  if (!validation.valid) {
    return {
      data: null,
      error: {
        code: "VALIDATION_ERROR",
        message: "Please correct the highlighted stock adjustment fields.",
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

  const { data, error } = await supabase.rpc(
    "record_ingredient_stock_adjustment",
    {
      p_ingredient_id: validation.data.ingredient_id,
      p_direction: validation.data.direction,
      p_quantity: validation.data.quantity,
      p_reason: validation.data.reason,
      p_idempotency_key: validation.data.idempotency_key,
      p_notes: validation.data.notes,
    }
  );

  if (error) {
    const mapped = mapStockDatabaseError(
      error,
      "Unable to record stock adjustment right now. Please try again."
    );
    return {
      data: null,
      error: {
        code: mapped.code,
        message: mapped.message,
        fieldErrors: mapped.quantityError
          ? { quantity: mapped.quantityError }
          : undefined,
      },
    };
  }

  const row = Array.isArray(data) ? data[0] : data;
  if (!row) {
    return {
      data: null,
      error: {
        code: "DATABASE_ERROR",
        message:
          "Stock adjustment completed without returning a movement receipt.",
      },
    };
  }

  return { data: toReceipt(row), error: null };
}

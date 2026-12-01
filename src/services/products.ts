import "server-only";

import { AuthorizationError, assertAllowedRoles } from "@/lib/auth/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import {
  isValidUuid,
  validateProductInput,
  type ProductFieldErrors,
  type RawProductInput,
} from "@/lib/validations/products";
import type { ServiceResult } from "@/services";
import type { Database } from "@/types/database";
import type { Product } from "@/types";

export interface ProductWithStock extends Product {
  quantity_on_hand: number;
  balance_updated_at: string | null;
}

export interface ProductMutationResult {
  data: Product | null;
  error: {
    code: string;
    message: string;
    fieldErrors?: ProductFieldErrors;
  } | null;
}

type ProductRow = Database["public"]["Tables"]["products"]["Row"];

function toProductDomain(row: ProductRow): Product {
  return {
    id: row.id,
    code: row.code,
    name: row.name,
    description: row.description,
    selling_price: String(row.selling_price),
    min_stock_threshold: row.min_stock_threshold,
    is_active: row.is_active,
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

interface PostgresLikeError {
  code?: string;
  message?: string;
}

function mapProductDatabaseError(
  error: PostgresLikeError,
  fallbackMessage: string
): {
  code: string;
  message: string;
  fieldErrors?: ProductFieldErrors;
} {
  const pgCode = error.code ?? "";
  const msg = (error.message ?? "").toLowerCase();

  if (pgCode === "23505" || msg.includes("uq_products_code")) {
    return {
      code: "DUPLICATE_CODE",
      message: "A product with this code already exists.",
      fieldErrors: {
        code: "This product code is already in use. Please enter a unique code.",
      },
    };
  }

  if (pgCode === "42501" || msg.includes("row-level security")) {
    return {
      code: "FORBIDDEN",
      message: "You do not have permission to modify products.",
    };
  }

  if (pgCode === "23514") {
    return {
      code: "VALIDATION_ERROR",
      message: "One or more product fields violate database constraints.",
    };
  }

  return {
    code: "DATABASE_ERROR",
    message: fallbackMessage,
  };
}

/**
 * Lists bakery products joined with their operational finished-stock quantities.
 *
 * - Enforces server-side RBAC (`owner`, `production_staff`, and `cashier`).
 * - Uses authenticated Supabase SSR client under PostgreSQL RLS:
 *   - `owner` and `production_staff` see active and inactive products.
 *   - `cashier` sees active products only (enforced by `products_select_by_role`).
 * - Reads finished stock from `v_product_stock_quantities` (operational view only;
 *   never exposes inventory cost valuation `total_value`).
 */
export async function listProducts(): Promise<
  ServiceResult<ProductWithStock[]>
> {
  try {
    await assertAllowedRoles(["owner", "production_staff", "cashier"]);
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
        code: "UNAUTHORIZED",
        message: "Unable to verify permissions for product access.",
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

  const [productsResponse, balancesResponse] = await Promise.all([
    supabase
      .from("products")
      .select(
        "id, code, name, description, selling_price, min_stock_threshold, is_active, created_at, updated_at"
      )
      .order("is_active", { ascending: false })
      .order("name", { ascending: true }),
    supabase
      .from("v_product_stock_quantities")
      .select("product_id, quantity_on_hand, updated_at"),
  ]);

  if (productsResponse.error) {
    return {
      data: null,
      error: mapProductDatabaseError(
        productsResponse.error,
        "Unable to load products right now. Please try again."
      ),
    };
  }

  const balanceMap = new Map<
    string,
    { quantity_on_hand: number; updated_at: string }
  >();

  if (!balancesResponse.error && balancesResponse.data) {
    for (const row of balancesResponse.data) {
      balanceMap.set(row.product_id, {
        quantity_on_hand: row.quantity_on_hand,
        updated_at: row.updated_at,
      });
    }
  }

  const items: ProductWithStock[] = (productsResponse.data ?? []).map((row) => {
    const balance = balanceMap.get(row.id);
    return {
      ...toProductDomain(row),
      quantity_on_hand: balance ? balance.quantity_on_hand : 0,
      balance_updated_at: balance ? balance.updated_at : null,
    };
  });

  return { data: items, error: null };
}

/**
 * Creates a new product record in `public.products`.
 * Active `owner` only (enforced both server-side and by RLS).
 * Database trigger `trg_products_init_balance` automatically initializes
 * the zero-balance row in `public.product_stock_balances`.
 */
export async function createProduct(
  rawInput: RawProductInput
): Promise<ProductMutationResult> {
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
        message: "Only active owners can create products.",
      },
    };
  }

  const validation = validateProductInput(rawInput);
  if (!validation.valid) {
    return {
      data: null,
      error: {
        code: "VALIDATION_ERROR",
        message: "Please correct the highlighted product fields.",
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
    .from("products")
    .insert({
      code: validation.data.code,
      name: validation.data.name,
      description: validation.data.description,
      selling_price: validation.data.selling_price,
      min_stock_threshold: validation.data.min_stock_threshold,
      is_active: true,
    })
    .select(
      "id, code, name, description, selling_price, min_stock_threshold, is_active, created_at, updated_at"
    )
    .single();

  if (error || !data) {
    return {
      data: null,
      error: mapProductDatabaseError(
        error ?? {},
        "Unable to create the product. Please try again."
      ),
    };
  }

  return { data: toProductDomain(data), error: null };
}

/**
 * Updates an existing product record in `public.products`.
 * Active `owner` only (enforced both server-side and by RLS).
 * Historical sales and production batches store immutable snapshots, so updating
 * current catalog details never alters historical transaction records.
 */
export async function updateProduct(
  rawId: unknown,
  rawInput: RawProductInput
): Promise<ProductMutationResult> {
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
        message: "Only active owners can update products.",
      },
    };
  }

  if (!isValidUuid(rawId)) {
    return {
      data: null,
      error: {
        code: "INVALID_ID",
        message: "Invalid product identifier.",
      },
    };
  }

  const validation = validateProductInput(rawInput);
  if (!validation.valid) {
    return {
      data: null,
      error: {
        code: "VALIDATION_ERROR",
        message: "Please correct the highlighted product fields.",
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
    .from("products")
    .update({
      code: validation.data.code,
      name: validation.data.name,
      description: validation.data.description,
      selling_price: validation.data.selling_price,
      min_stock_threshold: validation.data.min_stock_threshold,
    })
    .eq("id", rawId.trim())
    .select(
      "id, code, name, description, selling_price, min_stock_threshold, is_active, created_at, updated_at"
    )
    .maybeSingle();

  if (error) {
    return {
      data: null,
      error: mapProductDatabaseError(
        error,
        "Unable to update the product. Please try again."
      ),
    };
  }

  if (!data) {
    return {
      data: null,
      error: {
        code: "NOT_FOUND",
        message: "Product not found or no longer accessible.",
      },
    };
  }

  return { data: toProductDomain(data), error: null };
}

/**
 * Soft-deactivates or reactivates a product (`is_active`).
 * Hard deletion is intentionally prohibited by PostgreSQL grants and
 * `ON DELETE RESTRICT` foreign keys to protect historical recipes,
 * production batches, movements, and sales records.
 */
export async function setProductActiveStatus(
  rawId: unknown,
  nextIsActive: unknown
): Promise<ProductMutationResult> {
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
        message: "Only active owners can change product status.",
      },
    };
  }

  if (!isValidUuid(rawId)) {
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
    .from("products")
    .update({ is_active: nextIsActive })
    .eq("id", rawId.trim())
    .select(
      "id, code, name, description, selling_price, min_stock_threshold, is_active, created_at, updated_at"
    )
    .maybeSingle();

  if (error) {
    return {
      data: null,
      error: mapProductDatabaseError(
        error,
        "Unable to update product status. Please try again."
      ),
    };
  }

  if (!data) {
    return {
      data: null,
      error: {
        code: "NOT_FOUND",
        message: "Product not found or no longer accessible.",
      },
    };
  }

  return { data: toProductDomain(data), error: null };
}

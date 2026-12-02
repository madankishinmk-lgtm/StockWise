import "server-only";

import { AuthorizationError, assertAllowedRoles } from "@/lib/auth/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import {
  isValidUuid,
  validateSaleInput,
  validateSalesHistoryFilters,
  type RawSaleInput,
  type RawSalesHistoryFilters,
  type SaleFieldErrors,
} from "@/lib/validations/sales";
import type { ServiceResult } from "@/services";
import type { DecimalString } from "@/types";

export interface SellableProduct {
  id: string;
  code: string;
  name: string;
  selling_price: DecimalString;
  quantity_on_hand: number;
  is_active: boolean;
}

export interface SaleItemOperationalRecord {
  id: string;
  product_id: string;
  product_code: string;
  product_name: string;
  quantity_sold: number;
  unit_price_snapshot: DecimalString;
  line_revenue: DecimalString;
}

export interface SaleOperationalRecord {
  id: string;
  reference_code: string;
  sold_by: string;
  sold_by_name: string;
  total_revenue: DecimalString;
  notes: string | null;
  sold_at: string;
  item_count: number;
  items: SaleItemOperationalRecord[];
}

export interface SalesHistoryPagination {
  page: number;
  pageSize: number;
  totalCount: number;
  totalPages: number;
  hasPreviousPage: boolean;
  hasNextPage: boolean;
}

export interface SalesHistoryData {
  sales: SaleOperationalRecord[];
  pagination: SalesHistoryPagination;
}

export interface SaleReceipt {
  sale_id: string;
  reference_code: string;
  sold_by: string;
  total_revenue: DecimalString;
  notes: string | null;
  sold_at: string;
  was_duplicate: boolean;
}

export interface CompleteSaleServiceResult {
  data: SaleReceipt | null;
  error: {
    code: string;
    message: string;
    fieldErrors?: SaleFieldErrors;
  } | null;
}

interface PostgresLikeError {
  code?: string;
  message?: string;
}

function mapSaleDatabaseError(
  error: PostgresLikeError,
  fallbackMessage: string
): {
  code: string;
  message: string;
  fieldErrors?: SaleFieldErrors;
} {
  const pgCode = error.code ?? "";
  const msg = (error.message ?? "").toLowerCase();

  if (pgCode === "42501" || msg.includes("forbidden")) {
    return {
      code: "FORBIDDEN",
      message: "Only active owners and cashiers can access Sales / POS.",
    };
  }

  if (pgCode === "23505") {
    if (msg.includes("idempotency")) {
      return {
        code: "IDEMPOTENCY_CONFLICT",
        message:
          "This checkout token was already used for a different cart. Please review your cart and try again.",
      };
    }

    if (msg.includes("duplicate product")) {
      return {
        code: "DUPLICATE_ITEM",
        message: "Duplicate product in cart. Combine quantities into one line.",
        fieldErrors: { items: "Remove duplicate product lines in the cart." },
      };
    }

    return {
      code: "CONFLICT",
      message: "Duplicate sale submission conflict detected.",
    };
  }

  if (pgCode === "P0002" || msg.includes("not found")) {
    return {
      code: "NOT_FOUND",
      message: error.message ?? "One or more selected products were not found.",
    };
  }

  if (pgCode === "22023") {
    if (msg.includes("insufficient stock")) {
      return {
        code: "INSUFFICIENT_STOCK",
        message:
          error.message ??
          "Insufficient finished-product stock to complete this sale.",
        fieldErrors: {
          items:
            "One or more cart items exceed currently available finished stock.",
        },
      };
    }

    if (msg.includes("inactive product")) {
      return {
        code: "INACTIVE_PRODUCT",
        message:
          error.message ??
          "One or more products in the cart are inactive and cannot be sold.",
      };
    }

    return {
      code: "VALIDATION_ERROR",
      message: error.message ?? "Invalid sale parameters were rejected.",
    };
  }

  return {
    code: "DATABASE_ERROR",
    message: fallbackMessage,
  };
}

/**
 * Lists active finished bakery products eligible for POS checkout along with
 * operational finished-stock quantities from `v_product_stock_quantities`.
 *
 * - Enforces `owner` or `cashier` role (`production_staff` denied).
 * - Strictly operational: zero COGS or inventory valuation fields exposed.
 */
export async function listSellableProducts(): Promise<
  ServiceResult<SellableProduct[]>
> {
  try {
    await assertAllowedRoles(["owner", "cashier"]);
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
        message: "Only active owners and cashiers can view POS products.",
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

  const [productsRes, balancesRes] = await Promise.all([
    supabase
      .from("products")
      .select("id, code, name, selling_price, is_active")
      .eq("is_active", true)
      .order("name", { ascending: true }),
    supabase
      .from("v_product_stock_quantities")
      .select("product_id, quantity_on_hand"),
  ]);

  const firstError = productsRes.error ?? balancesRes.error;
  if (firstError) {
    return {
      data: null,
      error: mapSaleDatabaseError(
        firstError,
        "Unable to load sellable products right now."
      ),
    };
  }

  const balanceMap = new Map(
    (balancesRes.data ?? []).map((b) => [b.product_id, b.quantity_on_hand])
  );

  const items: SellableProduct[] = (productsRes.data ?? []).map((p) => ({
    id: p.id,
    code: p.code,
    name: p.name,
    selling_price: String(p.selling_price),
    quantity_on_hand: balanceMap.get(p.id) ?? 0,
    is_active: p.is_active,
  }));

  return { data: items, error: null };
}

/**
 * Lists operational sales history with bounded pagination and stable sorting
 * (`sold_at DESC, id DESC`).
 *
 * - Reads strictly from `v_sales_operational` and `v_sale_items_operational`
 *   (zero COGS or unit cost columns).
 * - Under PostgreSQL RLS: Owner sees all sales; Cashier sees own sales only.
 */
export async function listSalesHistory(
  rawFilters: RawSalesHistoryFilters = {}
): Promise<ServiceResult<SalesHistoryData>> {
  try {
    await assertAllowedRoles(["owner", "cashier"]);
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
        message: "Only active owners and cashiers can view sales history.",
      },
    };
  }

  const filterCheck = validateSalesHistoryFilters(rawFilters);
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
    data: saleRows,
    error: saleError,
    count,
  } = await supabase
    .from("v_sales_operational")
    .select("id, reference_code, sold_by, total_revenue, notes, sold_at", {
      count: "exact",
    })
    .order("sold_at", { ascending: false })
    .order("id", { ascending: false })
    .range(offset, rangeEnd);

  if (saleError) {
    return {
      data: null,
      error: mapSaleDatabaseError(
        saleError,
        "Unable to load sales history right now."
      ),
    };
  }

  const rows = saleRows ?? [];
  const totalCount = typeof count === "number" ? count : rows.length;
  const totalPages = Math.max(1, Math.ceil(totalCount / pageSize));

  if (rows.length === 0) {
    return {
      data: {
        sales: [],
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

  const saleIds = rows.map((r) => r.id);
  const sellerIds = Array.from(new Set(rows.map((r) => r.sold_by)));

  const [itemsRes, productsRes, profilesRes] = await Promise.all([
    supabase
      .from("v_sale_items_operational")
      .select(
        "id, sale_id, product_id, quantity_sold, unit_price_snapshot, line_revenue"
      )
      .in("sale_id", saleIds),
    supabase.from("products").select("id, code, name"),
    supabase.from("profiles").select("id, full_name").in("id", sellerIds),
  ]);

  const productMap = new Map(
    (productsRes.data ?? []).map((p) => [p.id, p])
  );
  const profileMap = new Map(
    (!profilesRes.error ? (profilesRes.data ?? []) : []).map((p) => [
      p.id,
      p.full_name,
    ])
  );

  const itemsBySale = new Map<string, SaleItemOperationalRecord[]>();
  if (!itemsRes.error && itemsRes.data) {
    for (const row of itemsRes.data) {
      const prod = productMap.get(row.product_id);
      const list = itemsBySale.get(row.sale_id) ?? [];
      list.push({
        id: row.id,
        product_id: row.product_id,
        product_code: prod?.code ?? "UNKNOWN",
        product_name: prod?.name ?? "Bakery Product",
        quantity_sold: row.quantity_sold,
        unit_price_snapshot: String(row.unit_price_snapshot),
        line_revenue: String(row.line_revenue),
      });
      itemsBySale.set(row.sale_id, list);
    }
  }

  const sales: SaleOperationalRecord[] = rows.map((row) => {
    const items = (itemsBySale.get(row.id) ?? []).sort((a, b) =>
      a.product_name.localeCompare(b.product_name)
    );
    const itemCount = items.reduce((sum, item) => sum + item.quantity_sold, 0);

    return {
      id: row.id,
      reference_code: row.reference_code,
      sold_by: row.sold_by,
      sold_by_name: profileMap.get(row.sold_by) ?? "Authorized Staff",
      total_revenue: String(row.total_revenue),
      notes: row.notes,
      sold_at: row.sold_at,
      item_count: itemCount,
      items,
    };
  });

  return {
    data: {
      sales,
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
 * Retrieves a single operational sale and its itemized lines (zero COGS).
 */
export async function getSaleDetail(
  rawSaleId: unknown
): Promise<ServiceResult<SaleOperationalRecord>> {
  try {
    await assertAllowedRoles(["owner", "cashier"]);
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
        message: "Only active owners and cashiers can view sale details.",
      },
    };
  }

  if (!isValidUuid(rawSaleId)) {
    return {
      data: null,
      error: { code: "INVALID_ID", message: "Invalid sale identifier." },
    };
  }

  const saleId = rawSaleId.trim();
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

  const { data: sale, error: saleError } = await supabase
    .from("v_sales_operational")
    .select("id, reference_code, sold_by, total_revenue, notes, sold_at")
    .eq("id", saleId)
    .maybeSingle();

  if (saleError) {
    return {
      data: null,
      error: mapSaleDatabaseError(saleError, "Unable to load sale details."),
    };
  }

  if (!sale) {
    return {
      data: null,
      error: { code: "NOT_FOUND", message: "Sale record not found." },
    };
  }

  const [itemsRes, productsRes, profileRes] = await Promise.all([
    supabase
      .from("v_sale_items_operational")
      .select(
        "id, product_id, quantity_sold, unit_price_snapshot, line_revenue"
      )
      .eq("sale_id", sale.id),
    supabase.from("products").select("id, code, name"),
    supabase
      .from("profiles")
      .select("id, full_name")
      .eq("id", sale.sold_by)
      .maybeSingle(),
  ]);

  const productMap = new Map(
    (productsRes.data ?? []).map((p) => [p.id, p])
  );

  const items: SaleItemOperationalRecord[] = (itemsRes.data ?? [])
    .map((row) => {
      const prod = productMap.get(row.product_id);
      return {
        id: row.id,
        product_id: row.product_id,
        product_code: prod?.code ?? "UNKNOWN",
        product_name: prod?.name ?? "Bakery Product",
        quantity_sold: row.quantity_sold,
        unit_price_snapshot: String(row.unit_price_snapshot),
        line_revenue: String(row.line_revenue),
      };
    })
    .sort((a, b) => a.product_name.localeCompare(b.product_name));

  return {
    data: {
      id: sale.id,
      reference_code: sale.reference_code,
      sold_by: sale.sold_by,
      sold_by_name: profileRes.data?.full_name ?? "Authorized Staff",
      total_revenue: String(sale.total_revenue),
      notes: sale.notes,
      sold_at: sale.sold_at,
      item_count: items.reduce((sum, i) => sum + i.quantity_sold, 0),
      items,
    },
    error: null,
  };
}

/**
 * Executes `public.complete_sale(...)` atomically for active `owner` or
 * `cashier`. Deducts finished-product stock only and returns operational
 * receipt ONLY (zero COGS/costing fields).
 */
export async function recordSale(
  rawInput: RawSaleInput
): Promise<CompleteSaleServiceResult> {
  try {
    await assertAllowedRoles(["owner", "cashier"]);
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
        message: "Only active owners and cashiers can complete sales.",
      },
    };
  }

  const validation = validateSaleInput(rawInput);
  if (!validation.valid) {
    return {
      data: null,
      error: {
        code: "VALIDATION_ERROR",
        message: "Please correct the highlighted cart fields.",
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

  const { data, error } = await supabase.rpc("complete_sale", {
    p_items: validation.data.items.map((item) => ({
      product_id: item.product_id,
      quantity_sold: item.quantity_sold,
    })),
    p_idempotency_key: validation.data.idempotency_key,
    p_notes: validation.data.notes,
  });

  if (error) {
    return {
      data: null,
      error: mapSaleDatabaseError(
        error,
        "Unable to complete the sale right now. Please try again."
      ),
    };
  }

  const row = Array.isArray(data) ? data[0] : data;
  if (!row) {
    return {
      data: null,
      error: {
        code: "DATABASE_ERROR",
        message: "Sale completed without returning a receipt.",
      },
    };
  }

  return {
    data: {
      sale_id: row.sale_id,
      reference_code: row.reference_code,
      sold_by: row.sold_by,
      total_revenue: String(row.total_revenue),
      notes: row.notes,
      sold_at: row.sold_at,
      was_duplicate: row.was_duplicate,
    },
    error: null,
  };
}

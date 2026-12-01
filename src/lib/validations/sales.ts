import { isValidUuid } from "@/lib/validations/ingredients";
import type { DecimalString } from "@/types";

export const SALE_QTY_REGEX = /^\d{1,9}$/;
export const MAX_SALE_QTY = 2_147_483_647;
export const MIN_SALE_IDEMPOTENCY_KEY_LENGTH = 8;
export const MAX_SALE_IDEMPOTENCY_KEY_LENGTH = 128;
export const MAX_SALE_NOTES_LENGTH = 500;

export const DEFAULT_SALES_PAGE_SIZE = 20;
export const MAX_SALES_PAGE_SIZE = 50;

export interface RawSaleCartItem {
  product_id: unknown;
  quantity_sold: unknown;
}

export interface RawSaleInput {
  items: unknown;
  idempotency_key: unknown;
  notes?: unknown;
}

export interface ValidatedSaleCartItem {
  product_id: string;
  quantity_sold: number;
}

export interface ValidatedSaleInput {
  items: ValidatedSaleCartItem[];
  idempotency_key: string;
  notes: string | null;
}

export interface SaleFieldErrors {
  items?: string;
  idempotency_key?: string;
  notes?: string;
  itemErrors?: Record<number, { product_id?: string; quantity_sold?: string }>;
}

export type SaleValidationResult =
  | { valid: true; data: ValidatedSaleInput }
  | { valid: false; fieldErrors: SaleFieldErrors };

export interface RawSalesHistoryFilters {
  page?: string | string[] | number | null;
  pageSize?: string | string[] | number | null;
}

export interface ValidatedSalesHistoryFilters {
  page: number;
  pageSize: number;
}

export type SalesHistoryFilterResult =
  | { valid: true; filters: ValidatedSalesHistoryFilters }
  | { valid: false; error: string };

export interface AdvisoryCartProductInfo {
  id: string;
  code: string;
  name: string;
  selling_price: DecimalString;
  quantity_on_hand: number;
}

export interface AdvisoryCartLine {
  product_id: string;
  product_code: string;
  product_name: string;
  unit_price: number;
  quantity_sold: number;
  available_stock: number;
  line_revenue: number;
  exceeds_stock: boolean;
}

export interface AdvisoryCartSummary {
  lines: AdvisoryCartLine[];
  total_items: number;
  total_revenue: number;
  has_stock_issue: boolean;
}

export { isValidUuid };

/**
 * Validates a POS sale submission payload against `public.complete_sale(...)`
 * and `public.sales` / `public.sale_items` constraints.
 */
export function validateSaleInput(input: RawSaleInput): SaleValidationResult {
  const fieldErrors: SaleFieldErrors = {};

  // 1. Idempotency key (8..128 chars)
  const rawKey =
    typeof input.idempotency_key === "string"
      ? input.idempotency_key.trim()
      : "";
  if (
    rawKey.length < MIN_SALE_IDEMPOTENCY_KEY_LENGTH ||
    rawKey.length > MAX_SALE_IDEMPOTENCY_KEY_LENGTH
  ) {
    fieldErrors.idempotency_key =
      "Missing or invalid checkout token. Please retry checkout.";
  }

  // 2. Optional notes (<= 500 chars)
  let notes: string | null = null;
  if (input.notes !== undefined && input.notes !== null) {
    if (typeof input.notes !== "string") {
      fieldErrors.notes = "Notes must be text.";
    } else {
      const trimmed = input.notes.trim();
      if (trimmed.length > MAX_SALE_NOTES_LENGTH) {
        fieldErrors.notes = `Notes must be ${MAX_SALE_NOTES_LENGTH} characters or fewer.`;
      } else if (trimmed.length > 0) {
        notes = trimmed;
      }
    }
  }

  // 3. Cart items
  if (!Array.isArray(input.items) || input.items.length === 0) {
    fieldErrors.items = "Cart must contain at least one product.";
    return { valid: false, fieldErrors };
  }

  const itemErrors: Record<
    number,
    { product_id?: string; quantity_sold?: string }
  > = {};
  const validatedItems: ValidatedSaleCartItem[] = [];
  const seenProductIds = new Set<string>();

  input.items.forEach((rawLine, index) => {
    const lineError: { product_id?: string; quantity_sold?: string } = {};

    if (!rawLine || typeof rawLine !== "object") {
      lineError.product_id = "Invalid cart item.";
      itemErrors[index] = lineError;
      return;
    }

    const line = rawLine as RawSaleCartItem;
    const prodId = isValidUuid(line.product_id)
      ? line.product_id.trim()
      : null;

    if (!prodId) {
      lineError.product_id = "Invalid product ID.";
    } else if (seenProductIds.has(prodId)) {
      lineError.product_id =
        "Duplicate product in cart. Combine quantities into one line.";
    } else {
      seenProductIds.add(prodId);
    }

    let qty: number | null = null;
    if (typeof line.quantity_sold === "number") {
      if (
        !Number.isInteger(line.quantity_sold) ||
        line.quantity_sold <= 0 ||
        line.quantity_sold > MAX_SALE_QTY
      ) {
        lineError.quantity_sold =
          "Quantity must be a whole number greater than zero.";
      } else {
        qty = line.quantity_sold;
      }
    } else if (typeof line.quantity_sold === "string") {
      const trimmedQty = line.quantity_sold.trim();
      if (!SALE_QTY_REGEX.test(trimmedQty)) {
        lineError.quantity_sold =
          "Quantity must be a whole number greater than zero.";
      } else {
        const parsed = Number.parseInt(trimmedQty, 10);
        if (!Number.isSafeInteger(parsed) || parsed <= 0) {
          lineError.quantity_sold =
            "Quantity must be a whole number greater than zero.";
        } else {
          qty = parsed;
        }
      }
    } else {
      lineError.quantity_sold = "Quantity is required.";
    }

    if (Object.keys(lineError).length > 0) {
      itemErrors[index] = lineError;
    } else if (prodId && qty !== null) {
      validatedItems.push({ product_id: prodId, quantity_sold: qty });
    }
  });

  if (Object.keys(itemErrors).length > 0) {
    fieldErrors.itemErrors = itemErrors;
    fieldErrors.items = "Please fix the highlighted cart items.";
  }

  if (Object.keys(fieldErrors).length > 0) {
    return { valid: false, fieldErrors };
  }

  return {
    valid: true,
    data: {
      items: validatedItems,
      idempotency_key: rawKey,
      notes,
    },
  };
}

function firstParam(
  value: string | string[] | number | null | undefined
): string {
  if (typeof value === "number") {
    return Number.isFinite(value) ? String(value) : "";
  }
  if (Array.isArray(value)) {
    return typeof value[0] === "string" ? value[0] : "";
  }
  return typeof value === "string" ? value : "";
}

export function validateSalesHistoryFilters(
  raw: RawSalesHistoryFilters = {}
): SalesHistoryFilterResult {
  const rawPage = firstParam(raw.page).trim();
  let page = 1;
  if (rawPage.length > 0) {
    if (!/^\d+$/.test(rawPage)) {
      return { valid: false, error: "Page number must be a positive integer." };
    }
    const parsedPage = Number.parseInt(rawPage, 10);
    if (!Number.isSafeInteger(parsedPage) || parsedPage < 1) {
      return { valid: false, error: "Page number must be 1 or greater." };
    }
    page = parsedPage;
  }

  const rawPageSize = firstParam(raw.pageSize).trim();
  let pageSize = DEFAULT_SALES_PAGE_SIZE;
  if (rawPageSize.length > 0) {
    if (!/^\d+$/.test(rawPageSize)) {
      return { valid: false, error: "Page size must be a positive integer." };
    }
    const parsedSize = Number.parseInt(rawPageSize, 10);
    if (
      !Number.isSafeInteger(parsedSize) ||
      parsedSize < 1 ||
      parsedSize > MAX_SALES_PAGE_SIZE
    ) {
      return {
        valid: false,
        error: `Page size must be between 1 and ${MAX_SALES_PAGE_SIZE}.`,
      };
    }
    pageSize = parsedSize;
  }

  return { valid: true, filters: { page, pageSize } };
}

/**
 * Advisory display-only cart total and stock availability summary.
 * Authoritative selling prices, line revenues, and stock checks always run
 * inside PostgreSQL `public.complete_sale(...)`.
 */
export function computeAdvisoryCartSummary(
  cartItems: readonly ValidatedSaleCartItem[],
  productMap: ReadonlyMap<string, AdvisoryCartProductInfo>
): AdvisoryCartSummary {
  let totalItems = 0;
  let totalRevenueCents = 0;
  let hasStockIssue = false;

  const lines: AdvisoryCartLine[] = [];

  for (const item of cartItems) {
    const prod = productMap.get(item.product_id);
    if (!prod) {
      hasStockIssue = true;
      continue;
    }

    const priceNum = Number(prod.selling_price);
    const priceCents = Number.isFinite(priceNum) ? Math.round(priceNum * 100) : 0;
    const lineCents = priceCents * item.quantity_sold;
    const exceedsStock = item.quantity_sold > prod.quantity_on_hand;

    if (exceedsStock) {
      hasStockIssue = true;
    }

    totalItems += item.quantity_sold;
    totalRevenueCents += lineCents;

    lines.push({
      product_id: prod.id,
      product_code: prod.code,
      product_name: prod.name,
      unit_price: priceCents / 100,
      quantity_sold: item.quantity_sold,
      available_stock: prod.quantity_on_hand,
      line_revenue: lineCents / 100,
      exceeds_stock: exceedsStock,
    });
  }

  return {
    lines,
    total_items: totalItems,
    total_revenue: totalRevenueCents / 100,
    has_stock_issue: hasStockIssue,
  };
}

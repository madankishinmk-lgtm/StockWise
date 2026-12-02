import { describe, expect, it } from "vitest";
import {
  computeAdvisoryCartSummary,
  DEFAULT_SALES_PAGE_SIZE,
  MAX_SALES_PAGE_SIZE,
  validateSaleInput,
  validateSalesHistoryFilters,
} from "@/lib/validations/sales";

const CROISSANT_ID = "11111111-1111-4111-8111-111111111111";
const DONUT_ID = "22222222-2222-4222-8222-222222222222";
const VALID_KEY = "sale-33333333-3333-4333-8333-333333333333";

describe("Sales / POS Validation", () => {
  it("accepts a valid multi-item cart with optional notes", () => {
    const result = validateSaleInput({
      items: [
        { product_id: CROISSANT_ID, quantity_sold: 2 },
        { product_id: DONUT_ID, quantity_sold: "3" },
      ],
      idempotency_key: VALID_KEY,
      notes: "  Takeaway box  ",
    });

    expect(result.valid).toBe(true);
    if (result.valid) {
      expect(result.data).toEqual({
        items: [
          { product_id: CROISSANT_ID, quantity_sold: 2 },
          { product_id: DONUT_ID, quantity_sold: 3 },
        ],
        idempotency_key: VALID_KEY,
        notes: "Takeaway box",
      });
    }
  });

  it("rejects empty cart", () => {
    const result = validateSaleInput({
      items: [],
      idempotency_key: VALID_KEY,
    });

    expect(result.valid).toBe(false);
    if (!result.valid) {
      expect(result.fieldErrors.items).toBeDefined();
    }
  });

  it("rejects invalid product IDs and duplicate products in cart", () => {
    const badUuid = validateSaleInput({
      items: [{ product_id: "not-a-uuid", quantity_sold: 1 }],
      idempotency_key: VALID_KEY,
    });
    expect(badUuid.valid).toBe(false);
    if (!badUuid.valid) {
      expect(badUuid.fieldErrors.itemErrors?.[0]?.product_id).toBeDefined();
    }

    const dup = validateSaleInput({
      items: [
        { product_id: CROISSANT_ID, quantity_sold: 1 },
        { product_id: CROISSANT_ID, quantity_sold: 2 },
      ],
      idempotency_key: VALID_KEY,
    });
    expect(dup.valid).toBe(false);
    if (!dup.valid) {
      expect(dup.fieldErrors.itemErrors?.[1]?.product_id).toContain(
        "Duplicate"
      );
    }
  });

  it("rejects zero, negative, fractional, NaN, and Infinity quantities", () => {
    const invalidQuantities: unknown[] = [
      0,
      -1,
      1.5,
      "0",
      "-3",
      "2.5",
      "NaN",
      "Infinity",
      Number.NaN,
      Number.POSITIVE_INFINITY,
    ];

    for (const badQty of invalidQuantities) {
      const result = validateSaleInput({
        items: [{ product_id: CROISSANT_ID, quantity_sold: badQty }],
        idempotency_key: VALID_KEY,
      });
      expect(result.valid).toBe(false);
      if (!result.valid) {
        expect(result.fieldErrors.itemErrors?.[0]?.quantity_sold).toBeDefined();
      }
    }
  });

  it("rejects invalid idempotency keys and notes exceeding 500 chars", () => {
    const res = validateSaleInput({
      items: [{ product_id: CROISSANT_ID, quantity_sold: 1 }],
      idempotency_key: "short",
      notes: "X".repeat(501),
    });

    expect(res.valid).toBe(false);
    if (!res.valid) {
      expect(res.fieldErrors.idempotency_key).toBeDefined();
      expect(res.fieldErrors.notes).toBeDefined();
    }
  });

  it("validates bounded sales history pagination parameters", () => {
    const defaults = validateSalesHistoryFilters({});
    expect(defaults.valid).toBe(true);
    if (defaults.valid) {
      expect(defaults.filters).toEqual({
        page: 1,
        pageSize: DEFAULT_SALES_PAGE_SIZE,
      });
    }

    expect(validateSalesHistoryFilters({ page: "0" }).valid).toBe(false);
    expect(
      validateSalesHistoryFilters({
        pageSize: String(MAX_SALES_PAGE_SIZE + 1),
      }).valid
    ).toBe(false);
  });

  it("computes advisory cart totals and flags stock overruns accurately", () => {
    const productMap = new Map([
      [
        CROISSANT_ID,
        {
          id: CROISSANT_ID,
          code: "PRD-CROIS",
          name: "Butter Croissant",
          selling_price: "18000",
          quantity_on_hand: 5,
        },
      ],
      [
        DONUT_ID,
        {
          id: DONUT_ID,
          code: "PRD-DONUT",
          name: "Glazed Donut",
          selling_price: "12500.50",
          quantity_on_hand: 2,
        },
      ],
    ]);

    const okSummary = computeAdvisoryCartSummary(
      [
        { product_id: CROISSANT_ID, quantity_sold: 2 },
        { product_id: DONUT_ID, quantity_sold: 2 },
      ],
      productMap
    );

    expect(okSummary.total_items).toBe(4);
    expect(okSummary.total_revenue).toBe(61001);
    expect(okSummary.has_stock_issue).toBe(false);

    const overSummary = computeAdvisoryCartSummary(
      [{ product_id: DONUT_ID, quantity_sold: 3 }],
      productMap
    );
    expect(overSummary.has_stock_issue).toBe(true);
    expect(overSummary.lines[0].exceeds_stock).toBe(true);
  });
});

/**
 * StockWise — Service Layer Contracts (Phase 2+)
 *
 * Domain services will encapsulate all database reads/writes and atomic
 * business transactions (ingredients, products, recipes, production, sales, reports).
 *
 * Phase 1 defines shared result contracts only; no live operations are implemented.
 */

export interface ServiceResult<T> {
  data: T | null;
  error: {
    code: string;
    message: string;
  } | null;
}

export type ServiceStatus = "unimplemented" | "available" | "unavailable";

export const PHASE_1_SERVICE_NOTICE =
  "Service layer operations are intentionally not implemented in Phase 1.";

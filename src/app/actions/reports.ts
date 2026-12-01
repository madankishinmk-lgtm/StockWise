"use server";

import {
  getProductionTrend,
  getSalesTrend,
  type ProductionTrendPoint,
  type ReportServiceResult,
  type SalesTrendPoint,
} from "@/services/reports";
import type { RawTrendReportRequest } from "@/lib/validations/reports";

/**
 * Owner-only Server Action for updating the Sales Trend chart granularity
 * without re-fetching unrelated report sections.
 */
export async function fetchSalesTrendAction(
  request: RawTrendReportRequest
): Promise<ReportServiceResult<SalesTrendPoint[]>> {
  return getSalesTrend(request);
}

/**
 * Owner-only Server Action for updating the Production Trend chart granularity
 * without re-fetching unrelated report sections.
 */
export async function fetchProductionTrendAction(
  request: RawTrendReportRequest
): Promise<ReportServiceResult<ProductionTrendPoint[]>> {
  return getProductionTrend(request);
}

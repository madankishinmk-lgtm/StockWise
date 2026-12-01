import { Suspense } from "react";
import type { Metadata } from "next";
import { LoadingState } from "@/components/ui/LoadingState";
import { AccessDeniedState } from "@/components/auth/AccessDeniedState";
import { SalesManager } from "@/components/sales/SalesManager";
import { requireRouteAccess } from "@/lib/auth/server";
import { DEFAULT_SALES_PAGE_SIZE } from "@/lib/validations/sales";
import { listSalesHistory, listSellableProducts } from "@/services/sales";

export const metadata: Metadata = { title: "Sales / POS" };

interface SalesPageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

async function SalesContent({
  searchParamsPromise,
}: {
  searchParamsPromise: Promise<Record<string, string | string[] | undefined>>;
}) {
  const access = await requireRouteAccess("/sales");

  if (!access.authorized) {
    return (
      <AccessDeniedState userRole={access.user.role} resourceName="Sales" />
    );
  }

  const resolvedParams = await searchParamsPromise;
  const initialTab =
    resolvedParams.tab === "history" ||
    (typeof resolvedParams.page === "string" && resolvedParams.page !== "1")
      ? "history"
      : "pos";

  const [productsResult, historyResult] = await Promise.all([
    listSellableProducts(),
    listSalesHistory({ page: resolvedParams.page }),
  ]);

  const combinedError =
    productsResult.error?.message ?? historyResult.error?.message ?? null;

  return (
    <SalesManager
      products={productsResult.data ?? []}
      sales={historyResult.data?.sales ?? []}
      pagination={
        historyResult.data?.pagination ?? {
          page: 1,
          pageSize: DEFAULT_SALES_PAGE_SIZE,
          totalCount: 0,
          totalPages: 1,
          hasPreviousPage: false,
          hasNextPage: false,
        }
      }
      initialTab={initialTab}
      initialError={combinedError}
      currentUserName={access.user.fullName}
      userRole={access.user.role}
    />
  );
}

export default function SalesPage({ searchParams }: SalesPageProps) {
  return (
    <Suspense fallback={<LoadingState />}>
      <SalesContent searchParamsPromise={searchParams} />
    </Suspense>
  );
}

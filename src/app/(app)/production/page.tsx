import { Suspense } from "react";
import type { Metadata } from "next";
import { LoadingState } from "@/components/ui/LoadingState";
import { AccessDeniedState } from "@/components/auth/AccessDeniedState";
import { ProductionManager } from "@/components/production/ProductionManager";
import { requireRouteAccess } from "@/lib/auth/server";
import { DEFAULT_PRODUCTION_PAGE_SIZE } from "@/lib/validations/production";
import {
  listProducibleProducts,
  listProductionHistory,
} from "@/services/production";

export const metadata: Metadata = { title: "Production" };

interface ProductionPageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

async function ProductionContent({
  searchParamsPromise,
}: {
  searchParamsPromise: Promise<Record<string, string | string[] | undefined>>;
}) {
  const access = await requireRouteAccess("/production");

  if (!access.authorized) {
    return (
      <AccessDeniedState
        userRole={access.user.role}
        resourceName="Production"
      />
    );
  }

  const resolvedParams = await searchParamsPromise;

  const [producibleResult, historyResult] = await Promise.all([
    listProducibleProducts(),
    listProductionHistory({ page: resolvedParams.page }),
  ]);

  const combinedError =
    historyResult.error?.message ?? producibleResult.error?.message ?? null;

  return (
    <ProductionManager
      producibleProducts={producibleResult.data ?? []}
      batches={historyResult.data?.batches ?? []}
      pagination={
        historyResult.data?.pagination ?? {
          page: 1,
          pageSize: DEFAULT_PRODUCTION_PAGE_SIZE,
          totalCount: 0,
          totalPages: 1,
          hasPreviousPage: false,
          hasNextPage: false,
        }
      }
      initialError={combinedError}
    />
  );
}

export default function ProductionPage({ searchParams }: ProductionPageProps) {
  return (
    <Suspense fallback={<LoadingState />}>
      <ProductionContent searchParamsPromise={searchParams} />
    </Suspense>
  );
}

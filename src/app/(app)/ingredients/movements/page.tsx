import { Suspense } from "react";
import type { Metadata } from "next";
import { LoadingState } from "@/components/ui/LoadingState";
import { AccessDeniedState } from "@/components/auth/AccessDeniedState";
import { IngredientMovementHistory } from "@/components/ingredients/IngredientMovementHistory";
import { requireRouteAccess } from "@/lib/auth/server";
import {
  DEFAULT_MOVEMENT_PAGE_SIZE,
  type RawMovementHistoryFilters,
} from "@/lib/validations/movements";
import { listIngredientMovements } from "@/services/movements";

export const metadata: Metadata = {
  title: "Ingredient Movement History",
};

interface MovementHistoryPageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

async function MovementHistoryContent({
  searchParamsPromise,
}: {
  searchParamsPromise: Promise<Record<string, string | string[] | undefined>>;
}) {
  const access = await requireRouteAccess("/ingredients");

  if (!access.authorized) {
    return (
      <AccessDeniedState
        userRole={access.user.role}
        resourceName="Ingredient Movement History"
      />
    );
  }

  const resolvedParams = await searchParamsPromise;
  const rawFilters: RawMovementHistoryFilters = {
    q: resolvedParams.q,
    ingredient: resolvedParams.ingredient,
    type: resolvedParams.type,
    from: resolvedParams.from,
    to: resolvedParams.to,
    page: resolvedParams.page,
  };

  const result = await listIngredientMovements(rawFilters);

  const fallbackFilters = {
    q: typeof resolvedParams.q === "string" ? resolvedParams.q : "",
    ingredientId: null,
    movementType: null,
    dateFrom: null,
    dateTo: null,
    page: 1,
    pageSize: DEFAULT_MOVEMENT_PAGE_SIZE,
  };

  return (
    <IngredientMovementHistory
      items={result.data?.items ?? []}
      ingredients={result.data?.ingredients ?? []}
      pagination={
        result.data?.pagination ?? {
          page: 1,
          pageSize: DEFAULT_MOVEMENT_PAGE_SIZE,
          totalCount: 0,
          totalPages: 1,
          hasPreviousPage: false,
          hasNextPage: false,
        }
      }
      filters={result.data?.filters ?? fallbackFilters}
      initialError={result.error?.message ?? null}
    />
  );
}

export default function IngredientMovementsPage({
  searchParams,
}: MovementHistoryPageProps) {
  return (
    <Suspense fallback={<LoadingState />}>
      <MovementHistoryContent searchParamsPromise={searchParams} />
    </Suspense>
  );
}

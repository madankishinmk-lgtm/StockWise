import { Suspense } from "react";
import type { Metadata } from "next";
import { LoadingState } from "@/components/ui/LoadingState";
import { AccessDeniedState } from "@/components/auth/AccessDeniedState";
import { IngredientsManager } from "@/components/ingredients/IngredientsManager";
import { requireRouteAccess } from "@/lib/auth/server";
import { listIngredients } from "@/services/ingredients";

export const metadata: Metadata = { title: "Ingredients" };

async function IngredientsContent() {
  const access = await requireRouteAccess("/ingredients");

  if (!access.authorized) {
    return (
      <AccessDeniedState
        userRole={access.user.role}
        resourceName="Ingredients"
      />
    );
  }

  const result = await listIngredients();

  return (
    <IngredientsManager
      initialIngredients={result.data ?? []}
      initialError={result.error?.message ?? null}
      canManage={access.user.role === "owner"}
    />
  );
}

export default function IngredientsPage() {
  return (
    <Suspense fallback={<LoadingState />}>
      <IngredientsContent />
    </Suspense>
  );
}

import { Suspense } from "react";
import type { Metadata } from "next";
import { LoadingState } from "@/components/ui/LoadingState";
import { AccessDeniedState } from "@/components/auth/AccessDeniedState";
import { RecipesManager } from "@/components/recipes/RecipesManager";
import { requireRouteAccess } from "@/lib/auth/server";
import { listRecipes } from "@/services/recipes";

export const metadata: Metadata = { title: "Recipes" };

async function RecipesContent() {
  const access = await requireRouteAccess("/recipes");

  if (!access.authorized) {
    return (
      <AccessDeniedState userRole={access.user.role} resourceName="Recipes" />
    );
  }

  const result = await listRecipes();

  return (
    <RecipesManager
      initialRecipes={result.data?.recipes ?? []}
      products={result.data?.products ?? []}
      ingredients={result.data?.ingredients ?? []}
      initialError={result.error?.message ?? null}
      canManage={access.user.role === "owner"}
    />
  );
}

export default function RecipesPage() {
  return (
    <Suspense fallback={<LoadingState />}>
      <RecipesContent />
    </Suspense>
  );
}

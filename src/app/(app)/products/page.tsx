import { Suspense } from "react";
import type { Metadata } from "next";
import { LoadingState } from "@/components/ui/LoadingState";
import { AccessDeniedState } from "@/components/auth/AccessDeniedState";
import { ProductsManager } from "@/components/products/ProductsManager";
import { requireRouteAccess } from "@/lib/auth/server";
import { listProducts } from "@/services/products";

export const metadata: Metadata = { title: "Products" };

async function ProductsContent() {
  const access = await requireRouteAccess("/products");

  if (!access.authorized) {
    return (
      <AccessDeniedState userRole={access.user.role} resourceName="Products" />
    );
  }

  const result = await listProducts();

  return (
    <ProductsManager
      initialProducts={result.data ?? []}
      initialError={result.error?.message ?? null}
      canManage={access.user.role === "owner"}
      userRole={access.user.role}
    />
  );
}

export default function ProductsPage() {
  return (
    <Suspense fallback={<LoadingState />}>
      <ProductsContent />
    </Suspense>
  );
}

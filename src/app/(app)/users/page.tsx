import { Suspense } from "react";
import type { Metadata } from "next";
import { PlaceholderBanner } from "@/components/ui/PlaceholderBanner";
import { PageHeader } from "@/components/ui/PageHeader";
import { UnavailableState } from "@/components/ui/UnavailableState";
import { LoadingState } from "@/components/ui/LoadingState";
import { AccessDeniedState } from "@/components/auth/AccessDeniedState";
import { requireRouteAccess } from "@/lib/auth/server";

export const metadata: Metadata = { title: "User Management" };

async function UsersContent() {
  const access = await requireRouteAccess("/users");

  if (!access.authorized) {
    return (
      <AccessDeniedState
        userRole={access.user.role}
        resourceName="User Management"
      />
    );
  }

  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader
        title="User Management"
        description="Manage bakery staff accounts and server-enforced role assignments."
      />
      <PlaceholderBanner message="Server-side RBAC is active (Owner / Administrator only). Full staff CRUD management will be implemented in a later phase; see docs/authentication/ACCOUNT_PROVISIONING.md for administrative provisioning." />
      <UnavailableState
        phaseLabel="Planned — Future Phase"
        title="Staff management interface is not active yet"
        description="This owner-only module will manage bakery staff profiles and activation statuses across Owner / Administrator, Production Staff, and Cashier roles."
      />
    </div>
  );
}

export default function UsersPage() {
  return (
    <Suspense fallback={<LoadingState />}>
      <UsersContent />
    </Suspense>
  );
}

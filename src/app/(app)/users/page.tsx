import { PlaceholderBanner } from "@/components/ui/PlaceholderBanner";
import { PageHeader } from "@/components/ui/PageHeader";
import { UnavailableState } from "@/components/ui/UnavailableState";
import type { Metadata } from "next";

export const metadata: Metadata = { title: "User Management" };

export default function UsersPage() {
  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader
        title="User Management"
        description="Manage bakery staff accounts and server-enforced role assignments."
      />
      <PlaceholderBanner message="User management and Supabase Authentication will be implemented in Phase 2. Restricted to Owner / Administrator role." />
      <UnavailableState
        phaseLabel="Planned — Phase 2"
        title="User management is not active yet"
        description="This module will allow owners to manage staff accounts across Owner / Administrator, Production Staff, and Cashier roles with server-side authorization enforcement."
      />
    </div>
  );
}

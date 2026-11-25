import { redirect } from "next/navigation";

/**
 * Root page — redirects to the dashboard.
 * Authentication will be handled in Phase 2.
 */
export default function RootPage() {
  redirect("/dashboard");
}

/**
 * StockWise — Navigation Configuration
 *
 * Defines the sidebar navigation structure.
 * Role-based filtering will be enforced in Phase 2 (auth).
 */

import type { NavGroup } from "@/types";

export const navigationGroups: NavGroup[] = [
  {
    label: "Overview",
    items: [
      {
        label: "Dashboard",
        href: "/dashboard",
        icon: "dashboard",
        allowedRoles: ["owner", "production_staff", "cashier"],
      },
    ],
  },
  {
    label: "Inventory",
    items: [
      {
        label: "Ingredients",
        href: "/ingredients",
        icon: "ingredients",
        allowedRoles: ["owner", "production_staff"],
      },
      {
        label: "Products",
        href: "/products",
        icon: "products",
        allowedRoles: ["owner", "production_staff", "cashier"],
      },
      {
        label: "Recipes",
        href: "/recipes",
        icon: "recipes",
        allowedRoles: ["owner", "production_staff"],
      },
    ],
  },
  {
    label: "Operations",
    items: [
      {
        label: "Production",
        href: "/production",
        icon: "production",
        allowedRoles: ["owner", "production_staff"],
      },
      {
        label: "Sales",
        href: "/sales",
        icon: "sales",
        allowedRoles: ["owner", "cashier"],
      },
    ],
  },
  {
    label: "Management",
    items: [
      {
        label: "Reports",
        href: "/reports",
        icon: "reports",
        allowedRoles: ["owner"],
      },
      {
        label: "User Management",
        href: "/users",
        icon: "users",
        allowedRoles: ["owner"],
      },
    ],
  },
];

export const allNavItems = navigationGroups.flatMap((g) => g.items);

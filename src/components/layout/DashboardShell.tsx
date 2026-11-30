"use client";

import { useCallback, useRef, useState } from "react";
import { Sidebar } from "./Sidebar";
import { Header } from "./Header";
import { usePathname } from "next/navigation";
import { allNavItems } from "@/lib/navigation";
import type { AuthenticatedUser } from "@/lib/auth/roles";

const SIDEBAR_ID = "stockwise-sidebar";

interface DashboardShellProps {
  user: AuthenticatedUser;
  children: React.ReactNode;
}

export function DashboardShell({ user, children }: DashboardShellProps) {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const pathname = usePathname();

  // Resolve active section title from current route
  const currentNavItem = allNavItems.find(
    (item) => pathname === item.href || pathname.startsWith(item.href + "/")
  );
  const pageTitle = currentNavItem?.label ?? "StockWise";

  const handleCloseSidebar = useCallback((restoreFocus = false) => {
    setSidebarOpen(false);
    if (restoreFocus) {
      requestAnimationFrame(() => {
        menuButtonRef.current?.focus();
      });
    }
  }, []);

  const handleToggleSidebar = useCallback(() => {
    setSidebarOpen((prev) => !prev);
  }, []);

  return (
    <div className="flex h-screen overflow-hidden bg-[var(--color-background)]">
      {/* Skip link for keyboard and screen-reader users */}
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-[var(--color-amber-600)] focus:px-4 focus:py-2 focus:text-sm focus:font-medium focus:text-white focus:shadow-md"
      >
        Skip to main content
      </a>

      <Sidebar
        id={SIDEBAR_ID}
        userRole={user.role}
        isOpen={sidebarOpen}
        onClose={handleCloseSidebar}
      />

      <div className="flex flex-1 flex-col overflow-hidden">
        <Header
          user={user}
          onMenuToggle={handleToggleSidebar}
          isSidebarOpen={sidebarOpen}
          sidebarId={SIDEBAR_ID}
          menuButtonRef={menuButtonRef}
          pageTitle={pageTitle}
        />
        <main
          id="main-content"
          className="flex-1 overflow-y-auto p-4 sm:p-6"
          tabIndex={-1}
        >
          {children}
        </main>
      </div>
    </div>
  );
}

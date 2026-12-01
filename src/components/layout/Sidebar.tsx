"use client";

import { useEffect, useMemo, useRef } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { navigationGroups } from "@/lib/navigation";
import { filterNavigationForRole, getRoleLabel } from "@/lib/auth/roles";
import { cn } from "@/lib/utils";
import { NavIcon } from "@/components/ui/NavIcon";
import type { UserRole } from "@/types";

interface SidebarProps {
  id: string;
  userRole: UserRole;
  isOpen: boolean;
  onClose: (restoreFocus?: boolean) => void;
}

export function Sidebar({ id, userRole, isOpen, onClose }: SidebarProps) {
  const pathname = usePathname();
  const closeButtonRef = useRef<HTMLButtonElement>(null);

  const authorizedGroups = useMemo(
    () => filterNavigationForRole(navigationGroups, userRole),
    [userRole]
  );

  // Close mobile drawer on Escape and move focus into the drawer when opened
  useEffect(() => {
    if (!isOpen) return;

    closeButtonRef.current?.focus();

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        onClose(true);
      }
    };

    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [isOpen, onClose]);

  return (
    <>
      {/* Mobile overlay */}
      {isOpen && (
        <div
          className="fixed inset-0 z-20 bg-black/40 lg:hidden"
          onClick={() => onClose(true)}
          aria-hidden="true"
        />
      )}

      {/* Sidebar panel: hidden from tab order and AT on mobile when closed via invisible/lg:visible */}
      <aside
        id={id}
        className={cn(
          "fixed left-0 top-0 z-30 flex h-full w-[var(--sidebar-width)] flex-col border-r bg-white transition-transform duration-200 ease-in-out",
          "border-[var(--color-border)]",
          isOpen
            ? "visible translate-x-0"
            : "invisible -translate-x-full pointer-events-none",
          "lg:visible lg:pointer-events-auto lg:static lg:z-auto lg:translate-x-0 lg:transition-none"
        )}
        aria-label="Main navigation"
      >
        {/* Logo / Brand */}
        <div className="flex h-[var(--header-height)] items-center gap-2.5 border-b border-[var(--color-border)] px-5">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[var(--color-amber-500)]">
            <span className="text-sm font-bold text-white" aria-hidden="true">
              SW
            </span>
          </div>
          <div>
            <span className="text-sm font-semibold text-[var(--color-text-primary)]">
              StockWise
            </span>
            <p className="text-[10px] leading-none text-[var(--color-text-muted)]">
              Bakery Management
            </p>
          </div>
          {/* Mobile close button */}
          <button
            ref={closeButtonRef}
            type="button"
            onClick={() => onClose(true)}
            className="ml-auto rounded p-1.5 text-[var(--color-text-muted)] hover:bg-[var(--color-surface-secondary)] hover:text-[var(--color-text-primary)] lg:hidden"
            aria-label="Close sidebar navigation"
          >
            <svg
              className="h-4 w-4"
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
              strokeWidth={2}
              aria-hidden="true"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M6 18L18 6M6 6l12 12"
              />
            </svg>
          </button>
        </div>

        {/* Navigation groups filtered to authenticated role */}
        <nav className="flex-1 overflow-y-auto px-3 py-4" aria-label="Sidebar">
          <div className="space-y-5">
            {authorizedGroups.map((group) => (
              <div key={group.label}>
                <p className="mb-1.5 px-2 text-[10px] font-semibold uppercase tracking-wider text-[var(--color-text-muted)]">
                  {group.label}
                </p>
                <ul className="space-y-0.5" role="list">
                  {group.items.map((item) => {
                    const isActive =
                      pathname === item.href ||
                      pathname.startsWith(item.href + "/");
                    return (
                      <li key={item.href}>
                        <Link
                          href={item.href}
                          onClick={() => onClose(false)}
                          className={cn(
                            "group flex items-center gap-2.5 rounded-lg px-2 py-2 text-sm font-medium transition-colors",
                            isActive
                              ? "bg-[var(--color-amber-50)] text-[var(--color-amber-700)]"
                              : "text-[var(--color-text-secondary)] hover:bg-[var(--color-surface-secondary)] hover:text-[var(--color-text-primary)]"
                          )}
                          aria-current={isActive ? "page" : undefined}
                        >
                          <NavIcon
                            name={item.icon}
                            className={cn(
                              "h-4 w-4 shrink-0",
                              isActive
                                ? "text-[var(--color-amber-600)]"
                                : "text-[var(--color-text-muted)] group-hover:text-[var(--color-text-secondary)]"
                            )}
                          />
                          {item.label}
                          {item.badge && (
                            <span className="ml-auto rounded-full bg-[var(--color-amber-100)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--color-amber-700)]">
                              {item.badge}
                            </span>
                          )}
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              </div>
            ))}
          </div>
        </nav>

        {/* Footer */}
        <div className="border-t border-[var(--color-border)] p-4">
          <div className="rounded-lg bg-[var(--color-amber-50)] p-3">
            <p className="text-xs font-medium text-[var(--color-amber-800)]">
              {getRoleLabel(userRole)}
            </p>
            <p className="mt-0.5 text-[10px] text-[var(--color-amber-700)]">
              Authenticated workspace &middot; RBAC active
            </p>
          </div>
        </div>
      </aside>
    </>
  );
}

"use client";

import type { RefObject } from "react";
import {
  getInitials,
  getRoleLabel,
  type AuthenticatedUser,
} from "@/lib/auth/roles";
import { SignOutButton } from "@/components/auth/SignOutButton";

interface HeaderProps {
  user: AuthenticatedUser;
  onMenuToggle: () => void;
  isSidebarOpen: boolean;
  sidebarId: string;
  menuButtonRef: RefObject<HTMLButtonElement | null>;
  pageTitle: string;
}

export function Header({
  user,
  onMenuToggle,
  isSidebarOpen,
  sidebarId,
  menuButtonRef,
  pageTitle,
}: HeaderProps) {
  const initials = getInitials(user.fullName);
  const roleLabel = getRoleLabel(user.role);

  return (
    <header className="sticky top-0 z-10 flex h-[var(--header-height)] items-center gap-4 border-b border-[var(--color-border)] bg-white px-4 sm:px-6">
      {/* Mobile menu toggle */}
      <button
        ref={menuButtonRef}
        type="button"
        onClick={onMenuToggle}
        className="rounded-lg p-2 text-[var(--color-text-muted)] hover:bg-[var(--color-surface-secondary)] hover:text-[var(--color-text-primary)] lg:hidden"
        aria-label={
          isSidebarOpen ? "Close sidebar navigation" : "Open sidebar navigation"
        }
        aria-expanded={isSidebarOpen}
        aria-controls={sidebarId}
      >
        <svg
          className="h-5 w-5"
          fill="none"
          viewBox="0 0 24 24"
          stroke="currentColor"
          strokeWidth={2}
          aria-hidden="true"
        >
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            d="M4 6h16M4 12h16M4 18h16"
          />
        </svg>
      </button>

      {/* Non-heading breadcrumb context (primary <h1> lives in PageHeader inside <main>) */}
      <nav aria-label="Breadcrumb" className="flex items-center text-sm">
        <span className="hidden text-[var(--color-text-muted)] sm:inline">
          StockWise
        </span>
        <span
          className="mx-2 hidden text-[var(--color-text-muted)] sm:inline"
          aria-hidden="true"
        >
          /
        </span>
        <span className="font-medium text-[var(--color-text-primary)]">
          {pageTitle}
        </span>
      </nav>

      {/* Authenticated user info and sign-out control */}
      <div className="ml-auto flex items-center gap-3">
        <div className="hidden text-right sm:block">
          <p className="text-xs font-semibold leading-tight text-[var(--color-text-primary)]">
            {user.fullName}
          </p>
          <p className="text-[11px] leading-tight text-[var(--color-text-muted)]">
            {roleLabel}
          </p>
        </div>

        <div
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[var(--color-amber-500)] text-xs font-semibold text-white"
          title={`${user.fullName} (${roleLabel})`}
          aria-label={`${user.fullName}, ${roleLabel}`}
        >
          {initials}
        </div>

        <SignOutButton />
      </div>
    </header>
  );
}

"use client";

import type { RefObject } from "react";

interface HeaderProps {
  onMenuToggle: () => void;
  isSidebarOpen: boolean;
  sidebarId: string;
  menuButtonRef: RefObject<HTMLButtonElement | null>;
  pageTitle: string;
}

export function Header({
  onMenuToggle,
  isSidebarOpen,
  sidebarId,
  menuButtonRef,
  pageTitle,
}: HeaderProps) {
  return (
    <header className="sticky top-0 z-10 flex h-[var(--header-height)] items-center gap-4 border-b border-[var(--color-border)] bg-white px-4 sm:px-6">
      {/* Mobile menu toggle */}
      <button
        ref={menuButtonRef}
        type="button"
        onClick={onMenuToggle}
        className="rounded-lg p-2 text-[var(--color-text-muted)] hover:bg-[var(--color-surface-secondary)] hover:text-[var(--color-text-primary)] lg:hidden"
        aria-label={isSidebarOpen ? "Close sidebar navigation" : "Open sidebar navigation"}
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

      {/* Right side status */}
      <div className="ml-auto flex items-center gap-2">
        <div className="hidden items-center gap-2 sm:flex">
          <span className="rounded-full bg-[var(--color-amber-100)] px-2.5 py-1 text-xs font-medium text-[var(--color-amber-800)]">
            Demo Mode
          </span>
        </div>

        {/* User avatar placeholder (replaced by server-verified profile in Phase 2) */}
        <div
          className="flex h-8 w-8 items-center justify-center rounded-full bg-[var(--color-amber-500)] text-xs font-semibold text-white"
          title="Demo Preview User"
          aria-label="Demo Preview User"
        >
          OW
        </div>
      </div>
    </header>
  );
}

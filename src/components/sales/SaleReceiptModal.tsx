"use client";

import { useEffect, useId } from "react";
import { formatCurrency, formatDateTime } from "@/lib/utils";
import type { SaleOperationalRecord } from "@/services/sales";

interface SaleReceiptModalProps {
  sale: SaleOperationalRecord;
  wasDuplicate?: boolean;
  onClose: () => void;
}

export function SaleReceiptModal({
  sale,
  wasDuplicate = false,
  onClose,
}: SaleReceiptModalProps) {
  const titleId = useId();

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        onClose();
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-stone-900/50 p-4 print:static print:bg-white print:p-0"
      role="presentation"
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          onClose();
        }
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-xl border border-[var(--color-border)] bg-white shadow-xl print:max-h-none print:border-0 print:shadow-none"
      >
        <div className="flex items-start justify-between border-b border-[var(--color-border)] px-5 py-4 print:border-stone-300">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--color-amber-700)]">
              StockWise Bakery Receipt
            </p>
            <h2
              id={titleId}
              className="mt-0.5 font-mono text-base font-semibold text-[var(--color-text-primary)]"
            >
              {sale.reference_code}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close receipt"
            className="rounded-lg p-1.5 text-[var(--color-text-muted)] hover:bg-[var(--color-surface-secondary)] hover:text-[var(--color-text-primary)] print:hidden"
          >
            <svg
              className="h-4 w-4"
              viewBox="0 0 20 20"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.75"
              aria-hidden="true"
            >
              <path d="M5 5l10 10M15 5L5 15" strokeLinecap="round" />
            </svg>
          </button>
        </div>

        <div className="space-y-4 p-5">
          {wasDuplicate && (
            <div
              role="status"
              className="rounded-lg border border-amber-200 bg-[var(--color-amber-50)] px-3.5 py-2 text-xs text-[var(--color-amber-900)] print:hidden"
            >
              Duplicate checkout prevented — displaying the existing recorded
              receipt.
            </div>
          )}

          <dl className="grid grid-cols-2 gap-3 rounded-lg border border-[var(--color-border-subtle)] bg-[var(--color-background)] p-3 text-xs">
            <div>
              <dt className="text-[11px] text-[var(--color-text-muted)]">
                Date &amp; Time
              </dt>
              <dd className="mt-0.5 font-medium text-[var(--color-text-primary)]">
                {formatDateTime(sale.sold_at)}
              </dd>
            </div>
            <div>
              <dt className="text-[11px] text-[var(--color-text-muted)]">
                Cashier / Staff
              </dt>
              <dd className="mt-0.5 font-medium text-[var(--color-text-primary)]">
                {sale.sold_by_name}
              </dd>
            </div>
          </dl>

          <div className="overflow-x-auto rounded-lg border border-[var(--color-border)]">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-[var(--color-border)] bg-[var(--color-surface-secondary)] text-[11px] font-semibold uppercase tracking-wide text-[var(--color-text-muted)]">
                  <th className="px-3 py-2">Item</th>
                  <th className="px-3 py-2 text-right">Qty</th>
                  <th className="px-3 py-2 text-right">Unit Price</th>
                  <th className="px-3 py-2 text-right">Subtotal</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--color-border-subtle)]">
                {sale.items.map((item) => (
                  <tr key={item.id}>
                    <td className="px-3 py-2">
                      <p className="font-medium text-[var(--color-text-primary)]">
                        {item.product_name}
                      </p>
                      <p className="font-mono text-[10px] text-[var(--color-text-muted)]">
                        {item.product_code}
                      </p>
                    </td>
                    <td className="whitespace-nowrap px-3 py-2 text-right font-mono text-[var(--color-text-primary)]">
                      {item.quantity_sold}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2 text-right font-mono text-[var(--color-text-secondary)]">
                      {formatCurrency(item.unit_price_snapshot)}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2 text-right font-mono font-semibold text-[var(--color-text-primary)]">
                      {formatCurrency(item.line_revenue)}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="border-t-2 border-[var(--color-border)] bg-[var(--color-background)]">
                  <td
                    colSpan={3}
                    className="px-3 py-2.5 text-right text-xs font-semibold text-[var(--color-text-primary)]"
                  >
                    Total ({sale.item_count} pc{sale.item_count === 1 ? "" : "s"})
                  </td>
                  <td className="whitespace-nowrap px-3 py-2.5 text-right font-mono text-sm font-bold text-[var(--color-text-primary)]">
                    {formatCurrency(sale.total_revenue)}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>

          {sale.notes && (
            <div className="rounded-lg border border-[var(--color-border-subtle)] bg-white px-3.5 py-2.5 text-xs">
              <p className="text-[11px] font-medium text-[var(--color-text-muted)]">
                Notes
              </p>
              <p className="mt-0.5 text-[var(--color-text-primary)]">
                {sale.notes}
              </p>
            </div>
          )}

          <div className="flex items-center justify-end gap-2.5 border-t border-[var(--color-border)] pt-4 print:hidden">
            <button
              type="button"
              onClick={() => window.print()}
              className="rounded-lg border border-[var(--color-border)] bg-white px-4 py-2 text-xs font-medium text-[var(--color-text-primary)] hover:bg-[var(--color-surface-secondary)]"
            >
              Print Receipt
            </button>
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg bg-[var(--color-amber-600)] px-4 py-2 text-xs font-medium text-white shadow-sm hover:bg-[var(--color-amber-700)]"
            >
              Done
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

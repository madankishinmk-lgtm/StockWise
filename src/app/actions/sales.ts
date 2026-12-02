"use server";

import { revalidatePath } from "next/cache";
import { recordSale, type SaleReceipt } from "@/services/sales";
import type { SaleFieldErrors } from "@/lib/validations/sales";

export interface CompleteSaleActionState {
  status: "idle" | "success" | "error";
  message: string | null;
  fieldErrors: SaleFieldErrors;
  receipt: SaleReceipt | null;
}

function parseCartItemsJson(raw: FormDataEntryValue | null): unknown {
  if (typeof raw !== "string") return [];
  try {
    return JSON.parse(raw);
  } catch {
    return [];
  }
}

export async function completeSaleAction(
  _prevState: CompleteSaleActionState,
  formData: FormData
): Promise<CompleteSaleActionState> {
  void _prevState;

  const result = await recordSale({
    items: parseCartItemsJson(formData.get("items_json")),
    idempotency_key: formData.get("idempotency_key"),
    notes: formData.get("notes"),
  });

  if (result.error || !result.data) {
    return {
      status: "error",
      message:
        result.error?.message ??
        "Unable to complete the sale. Please try again.",
      fieldErrors: result.error?.fieldErrors ?? {},
      receipt: null,
    };
  }

  revalidatePath("/sales");
  revalidatePath("/products");

  const receipt = result.data;
  return {
    status: "success",
    message: receipt.was_duplicate
      ? `Sale ${receipt.reference_code} was already recorded.`
      : `Sale ${receipt.reference_code} completed successfully.`,
    fieldErrors: {},
    receipt,
  };
}

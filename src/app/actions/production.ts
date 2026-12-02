"use server";

import { revalidatePath } from "next/cache";
import {
  recordProductionBatch,
  type ProductionBatchReceipt,
} from "@/services/production";
import type { ProductionFieldErrors } from "@/lib/validations/production";

export interface ProductionActionState {
  status: "idle" | "success" | "error";
  message: string | null;
  fieldErrors: ProductionFieldErrors;
  receipt: ProductionBatchReceipt | null;
}

export async function recordProductionBatchAction(
  _prevState: ProductionActionState,
  formData: FormData
): Promise<ProductionActionState> {
  void _prevState;

  const result = await recordProductionBatch({
    product_id: formData.get("product_id"),
    batch_count: formData.get("batch_count"),
    idempotency_key: formData.get("idempotency_key"),
    notes: formData.get("notes"),
  });

  if (result.error || !result.data) {
    return {
      status: "error",
      message:
        result.error?.message ??
        "Unable to record production batch. Please try again.",
      fieldErrors: result.error?.fieldErrors ?? {},
      receipt: null,
    };
  }

  revalidatePath("/production");
  revalidatePath("/ingredients");
  revalidatePath("/ingredients/movements");
  revalidatePath("/products");

  const receipt = result.data;
  return {
    status: "success",
    message: receipt.was_duplicate
      ? `Production batch ${receipt.reference_code} was already recorded (${receipt.quantity_produced} pcs).`
      : `Production batch ${receipt.reference_code} recorded (${receipt.quantity_produced} pcs produced).`,
    fieldErrors: {},
    receipt,
  };
}

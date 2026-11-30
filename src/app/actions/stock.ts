"use server";

import { revalidatePath } from "next/cache";
import {
  recordIngredientStockAdjustment,
  recordIngredientStockIntake,
  type StockOperationReceipt,
} from "@/services/stock";
import type {
  StockAdjustmentFieldErrors,
  StockIntakeFieldErrors,
} from "@/lib/validations/stock";

export interface StockIntakeActionState {
  status: "idle" | "success" | "error";
  message: string | null;
  fieldErrors: StockIntakeFieldErrors;
  receipt: StockOperationReceipt | null;
}

export interface StockAdjustmentActionState {
  status: "idle" | "success" | "error";
  message: string | null;
  fieldErrors: StockAdjustmentFieldErrors;
  receipt: StockOperationReceipt | null;
}

export async function recordStockIntakeAction(
  _prevState: StockIntakeActionState,
  formData: FormData
): Promise<StockIntakeActionState> {
  void _prevState;

  const result = await recordIngredientStockIntake({
    ingredient_id: formData.get("ingredient_id"),
    quantity: formData.get("quantity"),
    unit_cost: formData.get("unit_cost"),
    supplier_name: formData.get("supplier_name"),
    notes: formData.get("notes"),
    idempotency_key: formData.get("idempotency_key"),
  });

  if (result.error || !result.data) {
    return {
      status: "error",
      message:
        result.error?.message ??
        "Unable to record stock intake. Please try again.",
      fieldErrors: result.error?.fieldErrors ?? {},
      receipt: null,
    };
  }

  revalidatePath("/ingredients");

  const receipt = result.data;
  return {
    status: "success",
    message: receipt.was_duplicate
      ? `This stock intake was already recorded. Current balance remains ${receipt.quantity_after}.`
      : `Stock intake recorded (+${receipt.quantity_change}). New stock balance: ${receipt.quantity_after}.`,
    fieldErrors: {},
    receipt,
  };
}

export async function recordStockAdjustmentAction(
  _prevState: StockAdjustmentActionState,
  formData: FormData
): Promise<StockAdjustmentActionState> {
  void _prevState;

  const result = await recordIngredientStockAdjustment({
    ingredient_id: formData.get("ingredient_id"),
    direction: formData.get("direction"),
    quantity: formData.get("quantity"),
    reason: formData.get("reason"),
    notes: formData.get("notes"),
    idempotency_key: formData.get("idempotency_key"),
  });

  if (result.error || !result.data) {
    return {
      status: "error",
      message:
        result.error?.message ??
        "Unable to record stock adjustment. Please try again.",
      fieldErrors: result.error?.fieldErrors ?? {},
      receipt: null,
    };
  }

  revalidatePath("/ingredients");

  const receipt = result.data;
  const deltaLabel =
    receipt.movement_type === "adjustment_in"
      ? `+${receipt.quantity_change}`
      : receipt.quantity_change;

  return {
    status: "success",
    message: receipt.was_duplicate
      ? `This stock adjustment was already recorded. Current balance remains ${receipt.quantity_after}.`
      : `Stock adjustment recorded (${deltaLabel}). New stock balance: ${receipt.quantity_after}.`,
    fieldErrors: {},
    receipt,
  };
}

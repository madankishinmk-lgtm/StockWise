"use server";

import { revalidatePath } from "next/cache";
import {
  createIngredient,
  setIngredientActiveStatus,
  updateIngredient,
} from "@/services/ingredients";
import type { IngredientFieldErrors } from "@/lib/validations/ingredients";
import type { Ingredient } from "@/types";

export interface IngredientFormActionState {
  status: "idle" | "success" | "error";
  message: string | null;
  fieldErrors: IngredientFieldErrors;
  ingredient: Ingredient | null;
}

export interface IngredientStatusActionResult {
  success: boolean;
  message: string;
  ingredient: Ingredient | null;
}

export async function createIngredientAction(
  _prevState: IngredientFormActionState,
  formData: FormData
): Promise<IngredientFormActionState> {
  void _prevState;

  const result = await createIngredient({
    code: formData.get("code"),
    name: formData.get("name"),
    base_unit: formData.get("base_unit"),
    min_stock_threshold: formData.get("min_stock_threshold"),
  });

  if (result.error || !result.data) {
    return {
      status: "error",
      message:
        result.error?.message ??
        "Unable to create the ingredient. Please try again.",
      fieldErrors: result.error?.fieldErrors ?? {},
      ingredient: null,
    };
  }

  revalidatePath("/ingredients");

  return {
    status: "success",
    message: `Ingredient "${result.data.name}" (${result.data.code}) was added.`,
    fieldErrors: {},
    ingredient: result.data,
  };
}

export async function updateIngredientAction(
  _prevState: IngredientFormActionState,
  formData: FormData
): Promise<IngredientFormActionState> {
  void _prevState;

  const id = formData.get("id");
  const result = await updateIngredient(id, {
    code: formData.get("code"),
    name: formData.get("name"),
    base_unit: formData.get("base_unit"),
    min_stock_threshold: formData.get("min_stock_threshold"),
  });

  if (result.error || !result.data) {
    return {
      status: "error",
      message:
        result.error?.message ??
        "Unable to update the ingredient. Please try again.",
      fieldErrors: result.error?.fieldErrors ?? {},
      ingredient: null,
    };
  }

  revalidatePath("/ingredients");

  return {
    status: "success",
    message: `Ingredient "${result.data.name}" (${result.data.code}) was updated.`,
    fieldErrors: {},
    ingredient: result.data,
  };
}

export async function toggleIngredientStatusAction(
  ingredientId: string,
  nextIsActive: boolean
): Promise<IngredientStatusActionResult> {
  const result = await setIngredientActiveStatus(ingredientId, nextIsActive);

  if (result.error || !result.data) {
    return {
      success: false,
      message:
        result.error?.message ??
        "Unable to update ingredient status. Please try again.",
      ingredient: null,
    };
  }

  revalidatePath("/ingredients");

  return {
    success: true,
    message: result.data.is_active
      ? `Ingredient "${result.data.name}" (${result.data.code}) was reactivated.`
      : `Ingredient "${result.data.name}" (${result.data.code}) was deactivated.`,
    ingredient: result.data,
  };
}

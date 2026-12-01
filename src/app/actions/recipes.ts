"use server";

import { revalidatePath } from "next/cache";
import {
  saveProductRecipe,
  setRecipeActiveStatus,
  type RecipeMutationReceipt,
} from "@/services/recipes";
import type { RecipeFieldErrors } from "@/lib/validations/recipes";

export interface RecipeFormActionState {
  status: "idle" | "success" | "error";
  message: string | null;
  fieldErrors: RecipeFieldErrors;
  receipt: RecipeMutationReceipt | null;
}

export interface RecipeStatusActionResult {
  success: boolean;
  message: string;
  receipt: RecipeMutationReceipt | null;
}

function parseItemsJson(rawItems: FormDataEntryValue | null): unknown {
  if (typeof rawItems !== "string") return [];
  try {
    return JSON.parse(rawItems);
  } catch {
    return [];
  }
}

export async function createRecipeAction(
  _prevState: RecipeFormActionState,
  formData: FormData
): Promise<RecipeFormActionState> {
  void _prevState;

  const result = await saveProductRecipe("create", {
    product_id: formData.get("product_id"),
    batch_output_quantity: formData.get("batch_output_quantity"),
    items: parseItemsJson(formData.get("items_json")),
  });

  if (result.error || !result.data) {
    return {
      status: "error",
      message:
        result.error?.message ??
        "Unable to create the recipe. Please try again.",
      fieldErrors: result.error?.fieldErrors ?? {},
      receipt: null,
    };
  }

  revalidatePath("/recipes");

  return {
    status: "success",
    message: `Recipe created (${result.data.ingredient_count} ingredient${result.data.ingredient_count === 1 ? "" : "s"}, ${result.data.batch_output_quantity} pcs per batch).`,
    fieldErrors: {},
    receipt: result.data,
  };
}

export async function updateRecipeAction(
  _prevState: RecipeFormActionState,
  formData: FormData
): Promise<RecipeFormActionState> {
  void _prevState;

  const result = await saveProductRecipe("edit", {
    product_id: formData.get("product_id"),
    batch_output_quantity: formData.get("batch_output_quantity"),
    items: parseItemsJson(formData.get("items_json")),
  });

  if (result.error || !result.data) {
    return {
      status: "error",
      message:
        result.error?.message ??
        "Unable to update the recipe. Please try again.",
      fieldErrors: result.error?.fieldErrors ?? {},
      receipt: null,
    };
  }

  revalidatePath("/recipes");

  return {
    status: "success",
    message: `Recipe updated (${result.data.ingredient_count} ingredient${result.data.ingredient_count === 1 ? "" : "s"}, ${result.data.batch_output_quantity} pcs per batch).`,
    fieldErrors: {},
    receipt: result.data,
  };
}

export async function toggleRecipeStatusAction(
  productId: string,
  nextIsActive: boolean
): Promise<RecipeStatusActionResult> {
  const result = await setRecipeActiveStatus(productId, nextIsActive);

  if (result.error || !result.data) {
    return {
      success: false,
      message:
        result.error?.message ??
        "Unable to update recipe status. Please try again.",
      receipt: null,
    };
  }

  revalidatePath("/recipes");

  return {
    success: true,
    message: result.data.is_active
      ? "Recipe was reactivated."
      : "Recipe was deactivated.",
    receipt: result.data,
  };
}

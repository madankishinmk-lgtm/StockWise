"use server";

import { revalidatePath } from "next/cache";
import {
  createProduct,
  setProductActiveStatus,
  updateProduct,
} from "@/services/products";
import type { ProductFieldErrors } from "@/lib/validations/products";
import type { Product } from "@/types";

export interface ProductFormActionState {
  status: "idle" | "success" | "error";
  message: string | null;
  fieldErrors: ProductFieldErrors;
  product: Product | null;
}

export interface ProductStatusActionResult {
  success: boolean;
  message: string;
  product: Product | null;
}

export async function createProductAction(
  _prevState: ProductFormActionState,
  formData: FormData
): Promise<ProductFormActionState> {
  void _prevState;

  const result = await createProduct({
    code: formData.get("code"),
    name: formData.get("name"),
    description: formData.get("description"),
    selling_price: formData.get("selling_price"),
    min_stock_threshold: formData.get("min_stock_threshold"),
  });

  if (result.error || !result.data) {
    return {
      status: "error",
      message:
        result.error?.message ??
        "Unable to create the product. Please try again.",
      fieldErrors: result.error?.fieldErrors ?? {},
      product: null,
    };
  }

  revalidatePath("/products");

  return {
    status: "success",
    message: `Product "${result.data.name}" (${result.data.code}) was added.`,
    fieldErrors: {},
    product: result.data,
  };
}

export async function updateProductAction(
  _prevState: ProductFormActionState,
  formData: FormData
): Promise<ProductFormActionState> {
  void _prevState;

  const id = formData.get("id");
  const result = await updateProduct(id, {
    code: formData.get("code"),
    name: formData.get("name"),
    description: formData.get("description"),
    selling_price: formData.get("selling_price"),
    min_stock_threshold: formData.get("min_stock_threshold"),
  });

  if (result.error || !result.data) {
    return {
      status: "error",
      message:
        result.error?.message ??
        "Unable to update the product. Please try again.",
      fieldErrors: result.error?.fieldErrors ?? {},
      product: null,
    };
  }

  revalidatePath("/products");

  return {
    status: "success",
    message: `Product "${result.data.name}" (${result.data.code}) was updated.`,
    fieldErrors: {},
    product: result.data,
  };
}

export async function toggleProductStatusAction(
  productId: string,
  nextIsActive: boolean
): Promise<ProductStatusActionResult> {
  const result = await setProductActiveStatus(productId, nextIsActive);

  if (result.error || !result.data) {
    return {
      success: false,
      message:
        result.error?.message ??
        "Unable to update product status. Please try again.",
      product: null,
    };
  }

  revalidatePath("/products");

  return {
    success: true,
    message: result.data.is_active
      ? `Product "${result.data.name}" (${result.data.code}) was reactivated.`
      : `Product "${result.data.name}" (${result.data.code}) was deactivated.`,
    product: result.data,
  };
}

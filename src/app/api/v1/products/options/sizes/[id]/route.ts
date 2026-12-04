import { deleteProductSize } from "@/app/api/v1/catalogs/product-options/handlers";

export async function DELETE(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  return deleteProductSize(request, id, "products.update");
}

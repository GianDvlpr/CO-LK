import { deleteProductSize } from "../../handlers";

export async function DELETE(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  return deleteProductSize(request, id, "catalogs.manage");
}

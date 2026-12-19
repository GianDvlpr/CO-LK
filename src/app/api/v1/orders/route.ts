import { Prisma } from "@prisma/client";import{z}from"zod";import{prisma}from"@/lib/database/prisma";import{apiError,apiSuccess}from"@/lib/http/api-response";import{AuthError}from"@/modules/auth/application/auth-errors";import{requirePermission}from"@/modules/auth/application/session-service";import{requireSameOrigin}from"@/modules/auth/application/request-security";import{createSalesOrder,OrderError}from"@/modules/orders/application/order-service";
import { latestOrderSort, orderListWhere } from "@/modules/orders/application/order-list-query";
import { orderListFiltersSchema } from "@/modules/orders/domain/order-list-filters";
const decimal=z.union([z.string().min(1),z.number()]);const schema=z.object({customerId:z.uuid(),customerBrandId:z.uuid().nullable().optional(),requestedAt:z.coerce.date(),promisedAt:z.coerce.date().optional(),notes:z.string().trim().max(500).nullable().optional(),fulfillment:z.enum(["FROM_STOCK","TO_PRODUCE"]).optional(),lines:z.array(z.object({productVariantId:z.uuid(),fenceItemId:z.uuid().nullable().optional(),toeInsertItemId:z.uuid().nullable().optional(),heelInsertItemId:z.uuid().nullable().optional(),quantity:decimal,unitPrice:decimal})).min(1)});
function known(error:unknown){if(error instanceof AuthError)return apiError(error.code,error.message,error.status);if(error instanceof OrderError)return apiError(error.code,error.message,error.code==="ORDER_NOT_FOUND"?404:422);if(error instanceof Prisma.PrismaClientKnownRequestError&&error.code==="P2002")return apiError("ORDER_DUPLICATE","El número de pedido ya existe.",409);return null;}
export async function GET(request: Request) {
  try {
    const user = await requirePermission("orders.read");
    const parsed = orderListFiltersSchema.safeParse(Object.fromEntries(new URL(request.url).searchParams));
    if (!parsed.success) return apiError("VALIDATION_ERROR", "Revisa los filtros del listado de pedidos.", 400);
    const filters = parsed.data;
    const items = await prisma.salesOrder.findMany({
      where: orderListWhere(user.companyId, filters),
      orderBy: filters.limit ? latestOrderSort : { createdAt: "desc" },
      take: filters.limit,
      include: {
        customer: { select: { code: true, name: true } },
        customerBrand: { select: { id: true, name: true, active: true } },
        lines: { include: {
          fenceItem: { select: { id: true, code: true, name: true, active: true } },
          toeInsertItem: { select: { id: true, code: true, name: true, active: true } },
          heelInsertItem: { select: { id: true, code: true, name: true, active: true } },
          productVariant: { include: { product: { select: { code: true, name: true } }, size: { select: { name: true } }, color: { select: { name: true } } } },
        } },
      },
    });
    return apiSuccess({ items });
  } catch (error) {
    const response = known(error);
    if (response) return response;
    throw error;
  }
}
export async function POST(request:Request){try{requireSameOrigin(request);}catch(error){if(error instanceof AuthError)return apiError(error.code,error.message,error.status);throw error;}const parsed=schema.safeParse(await request.json().catch(()=>null));if(!parsed.success)return apiError("VALIDATION_ERROR","El pedido contiene datos inválidos.",400);try{const user=await requirePermission("orders.create");return apiSuccess(await createSalesOrder(prisma,{...parsed.data,companyId:user.companyId,userId:user.id}),201);}catch(error){const response=known(error);if(response)return response;throw error;}}

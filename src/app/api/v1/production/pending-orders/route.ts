import Decimal from "decimal.js";
import { prisma } from "@/lib/database/prisma";
import { apiError, apiSuccess } from "@/lib/http/api-response";
import { AuthError } from "@/modules/auth/application/auth-errors";
import { requirePermission } from "@/modules/auth/application/session-service";

export async function GET() {
  try {
    const user = await requirePermission("production.read");
    const orders = await prisma.salesOrder.findMany({
      where: {
        companyId: user.companyId,
        fulfillment: "TO_PRODUCE",
        status: { in: ["CONFIRMED", "IN_PRODUCTION"] },
        lines: { some: { productionOrderId: null } },
      },
      select: {
        id: true,
        number: true,
        promisedAt: true,
        customer: { select: { id: true, name: true } },
        lines: {
          where: { productionOrderId: null },
          select: {
            quantity: true,
            productVariant: {
              select: {
                product: {
                  select: {
                    recipes: {
                      where: { companyId: user.companyId, status: "ACTIVE", versions: { some: { isActive: true } } },
                      select: { id: true },
                      take: 1,
                    },
                  },
                },
              },
            },
          },
        },
      },
      orderBy: { requestedAt: "desc" },
    });

    const items = orders.map((order) => ({
      id: order.id,
      number: order.number,
      promisedAt: order.promisedAt,
      customer: order.customer,
      pairs: order.lines.reduce((total, line) => total.add(line.quantity), new Decimal(0)).toString(),
      missingRecipe: order.lines.some((line) => line.productVariant.product.recipes.length === 0),
    }));

    return apiSuccess({ items });
  } catch (error) {
    if (error instanceof AuthError) return apiError(error.code, error.message, error.status);
    throw error;
  }
}

import { OrdersWorkspace } from "@/components/orders/orders-workspace";
import { requirePagePermission } from "@/modules/auth/application/page-authorization";
import { orderListFiltersSchema, orderListQuery } from "@/modules/orders/domain/order-list-filters";

export default async function OrdersPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const user = await requirePagePermission("orders.read");
  const parsed = orderListFiltersSchema.safeParse(await searchParams);
  const filters = parsed.success ? parsed.data : {};
  return <OrdersWorkspace key={orderListQuery(filters)} permissions={user.permissions} initialFilters={filters} />;
}

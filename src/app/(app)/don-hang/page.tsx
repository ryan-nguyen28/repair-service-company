import type { Metadata } from "next";
import Link from "next/link";
import { PlusIcon } from "lucide-react";
import { Pagination } from "@/components/pagination";
import { Button } from "@/components/ui/button";
import { db } from "@/db";
import { can } from "@/lib/roles";
import { requireUser } from "@/lib/session";
import { orderFiltersSchema } from "@/lib/validation/order";
import { listAreas } from "@/server/orders/catalog";
import { listOrders, listTechnicians } from "@/server/orders/queries";
import { MyOrders } from "./my-orders";
import { OrderFilters } from "./order-filters";
import { OrdersTable } from "./orders-table";

export const metadata: Metadata = { title: "Đơn dịch vụ" };

export default async function OrdersPage({ searchParams }: PageProps<"/don-hang">) {
  const user = await requireUser();
  const sp = await searchParams;
  const filters = orderFiltersSchema.parse(sp);

  // SA-205: KTV chỉ thấy đơn được giao. Mặc định: đơn đang xử lý.
  if (!can(user.role, "orders.manage")) {
    const showAll = sp.all === "1";
    const data = await listOrders(db, user, {
      page: filters.page,
      status: filters.status,
      open: !filters.status && !showAll ? "1" : undefined,
    });
    return (
      <div className="space-y-4">
        <div>
          <h1 className="text-2xl font-semibold">Việc của tôi</h1>
          <p className="text-sm text-muted-foreground">Các đơn được Sale Admin giao cho bạn.</p>
        </div>
        <MyOrders rows={data.rows} total={data.total} />
        <Pagination page={data.page} pageCount={data.pageCount} />
      </div>
    );
  }

  const [data, areas, technicians] = await Promise.all([listOrders(db, user, filters), listAreas(db), listTechnicians(db)]);
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">Đơn dịch vụ</h1>
          <p className="text-sm text-muted-foreground">
            {data.total} đơn · <span className="font-medium text-red-700 dark:text-red-300">đỏ: quá hạn</span> ·{" "}
            <span className="font-medium text-yellow-700 dark:text-yellow-300">vàng: gấp</span> ·{" "}
            <span className="text-amber-700 dark:text-amber-300">vàng nhạt: hẹn hôm nay</span>
          </p>
        </div>
        <Button asChild>
          <Link href="/don-hang/moi">
            <PlusIcon /> Tạo đơn
          </Link>
        </Button>
      </div>
      <OrderFilters areas={areas} technicians={technicians.map((t) => ({ id: t.id, name: t.name }))} />
      <OrdersTable rows={data.rows} />
      <Pagination page={data.page} pageCount={data.pageCount} />
    </div>
  );
}

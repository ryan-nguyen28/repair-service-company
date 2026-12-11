import type { Metadata } from "next";
import { db } from "@/db";
import { requirePermission } from "@/lib/session";
import { listAreas } from "@/server/orders/catalog";
import { OrderForm } from "../order-form";

export const metadata: Metadata = { title: "Tạo đơn" };

export default async function NewOrderPage() {
  await requirePermission("orders.manage");
  const areas = await listAreas(db);
  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <h1 className="text-2xl font-semibold">Tạo đơn dịch vụ</h1>
      <OrderForm mode="create" areas={areas} />
    </div>
  );
}

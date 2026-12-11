import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { db } from "@/db";
import { dateToVnLocal } from "@/lib/orders";
import { requirePermission } from "@/lib/session";
import { listAreas, lookupCustomer } from "@/server/orders/catalog";
import { getOrderDetail } from "@/server/orders/queries";
import { OrderForm } from "../../order-form";

export const metadata: Metadata = { title: "Sửa đơn" };

export default async function EditOrderPage({ params }: PageProps<"/don-hang/[code]/sua">) {
  const user = await requirePermission("orders.manage");
  const { code } = await params;
  const o = await getOrderDetail(db, user, decodeURIComponent(code));
  if (!o) notFound();
  const [areas, customer] = await Promise.all([listAreas(db), lookupCustomer(db, o.customer.phone)]);

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <h1 className="text-2xl font-semibold">Sửa đơn {o.code}</h1>
      <OrderForm
        mode="edit"
        orderId={o.id}
        code={o.code}
        version={o.version}
        areas={areas}
        customer={customer}
        initial={{
          phone: o.customer.phone,
          customerName: o.customer.name,
          // Đơn cũ chưa có địa chỉ → mở sẵn ô nhập địa chỉ mới (BUG-001)
          addressId: o.addressId ?? "__new__",
          addressText: "",
          area: null,
          deviceId: o.device.id,
          deviceType: "",
          brand: "",
          model: "",
          serviceType: o.serviceType,
          issueDescription: o.issueDescription,
          urgency: o.urgency,
          serviceMode: o.serviceMode,
          appointmentAt: o.appointmentAt ? dateToVnLocal(o.appointmentAt) : "",
          channel: o.channel,
        }}
      />
    </div>
  );
}

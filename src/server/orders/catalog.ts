import { and, asc, eq, sql } from "drizzle-orm";
import type { DB, Tx } from "@/db/client";
import { area, customer, customerAddress, customerDevice } from "@/db/schema";
import { DEVICE_TYPES, type DeviceType } from "@/lib/orders";
import { textKey } from "@/lib/validation/common";
import type { areaRefSchema } from "@/lib/validation/order";
import type { z } from "zod";

type AreaRefParsed = z.output<typeof areaRefSchema>;
import { UserError } from "@/server/errors";

type Db = DB | Tx;

export async function listAreas(db: Db) {
  return db.select({ id: area.id, name: area.name }).from(area).orderBy(asc(area.name));
}

/** SA-201: nhập SĐT → khách cũ + địa chỉ + thiết bị đã lưu */
export async function lookupCustomer(db: Db, phone: string) {
  const [c] = await db
    .select({ id: customer.id, name: customer.name, phone: customer.phone })
    .from(customer)
    .where(eq(customer.phone, phone));
  if (!c) return null;
  const [addresses, devices] = await Promise.all([
    db
      .select({ id: customerAddress.id, address: customerAddress.address, areaId: customerAddress.areaId, areaName: area.name })
      .from(customerAddress)
      .leftJoin(area, eq(area.id, customerAddress.areaId))
      .where(eq(customerAddress.customerId, c.id))
      .orderBy(asc(customerAddress.createdAt)),
    db
      .select({ id: customerDevice.id, deviceType: customerDevice.deviceType, brand: customerDevice.brand, model: customerDevice.model })
      .from(customerDevice)
      .where(eq(customerDevice.customerId, c.id))
      .orderBy(asc(customerDevice.createdAt)),
  ]);
  return { ...c, addresses, devices };
}
export type CustomerLookup = NonNullable<Awaited<ReturnType<typeof lookupCustomer>>>;

export function describeDevice(d: { deviceType: string; brand: string | null; model: string | null }) {
  const type = DEVICE_TYPES[d.deviceType as DeviceType] ?? d.deviceType;
  return [type, d.brand, d.model].filter(Boolean).join(" · ");
}

export async function resolveArea(tx: Tx, ref: AreaRefParsed, actorId: string): Promise<string> {
  if (ref.mode === "saved") {
    const [a] = await tx.select({ id: area.id }).from(area).where(eq(area.id, ref.id));
    if (!a) throw new UserError("Khu vực không tồn tại.", undefined, { "address.area": "Khu vực không tồn tại" });
    return a.id;
  }
  const key = textKey(ref.newName);
  const [row] = await tx
    .insert(area)
    .values({ name: ref.newName, nameKey: key, createdBy: actorId })
    .onConflictDoUpdate({ target: area.nameKey, set: { nameKey: sql`excluded.name_key` } })
    .returning({ id: area.id });
  return row.id;
}

/** Khách theo SĐT: có rồi thì cập nhật tên, chưa có thì tạo (SA-201) */
export async function resolveCustomer(tx: Tx, phone: string, name: string, actorId: string): Promise<string> {
  const [row] = await tx
    .insert(customer)
    .values({ phone, name, createdBy: actorId })
    .onConflictDoUpdate({ target: customer.phone, set: { name, updatedAt: new Date() } })
    .returning({ id: customer.id });
  return row.id;
}

export async function resolveAddress(
  tx: Tx,
  customerId: string,
  ref: { mode: "saved"; id: string } | { mode: "new"; text: string; area: AreaRefParsed | null } | null,
  actorId: string,
): Promise<string | null> {
  if (!ref) return null;
  if (ref.mode === "saved") {
    const [a] = await tx
      .select({ id: customerAddress.id })
      .from(customerAddress)
      .where(and(eq(customerAddress.id, ref.id), eq(customerAddress.customerId, customerId)));
    if (!a) throw new UserError("Địa chỉ không thuộc khách hàng này.", undefined, { address: "Chọn lại địa chỉ" });
    return a.id;
  }
  const areaId = ref.area ? await resolveArea(tx, ref.area, actorId) : null;
  const [row] = await tx
    .insert(customerAddress)
    .values({ customerId, address: ref.text, addressKey: textKey(ref.text), areaId })
    .onConflictDoUpdate({
      target: [customerAddress.customerId, customerAddress.addressKey],
      set: { areaId: sql`coalesce(excluded.area_id, ${customerAddress.areaId})` },
    })
    .returning({ id: customerAddress.id });
  return row.id;
}

export async function resolveDevice(
  tx: Tx,
  customerId: string,
  ref: { mode: "saved"; id: string } | { mode: "new"; deviceType: string; brand: string | null; model: string | null },
): Promise<string> {
  if (ref.mode === "saved") {
    const [d] = await tx
      .select({ id: customerDevice.id })
      .from(customerDevice)
      .where(and(eq(customerDevice.id, ref.id), eq(customerDevice.customerId, customerId)));
    if (!d) throw new UserError("Thiết bị không thuộc khách hàng này.", undefined, { device: "Chọn lại thiết bị" });
    return d.id;
  }
  const key = textKey(`${ref.deviceType}|${ref.brand ?? ""}|${ref.model ?? ""}`);
  const [row] = await tx
    .insert(customerDevice)
    .values({ customerId, deviceType: ref.deviceType, brand: ref.brand, model: ref.model, deviceKey: key })
    .onConflictDoUpdate({
      target: [customerDevice.customerId, customerDevice.deviceKey],
      set: { deviceKey: sql`excluded.device_key` },
    })
    .returning({ id: customerDevice.id });
  return row.id;
}

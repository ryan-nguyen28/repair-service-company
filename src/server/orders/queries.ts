import { aliasedTable, and, asc, desc, eq, gte, ilike, lt, notInArray, or, sql, type SQL } from "drizzle-orm";
import type { DB } from "@/db/client";
import {
  area,
  customer,
  customerAddress,
  customerDevice,
  moneyLine,
  orderAssignee,
  orderEvent,
  orderNote,
  remittance,
  remittanceLine,
  serviceOrder,
  user,
} from "@/db/schema";
import { orderFlags, vnDayStart, type MoneyKind, type OrderStatus, type PaymentMethod } from "@/lib/orders";
import { can } from "@/lib/roles";
import type { OrderFilters } from "@/lib/validation/order";
import type { Actor } from "@/server/actor";

export const PAGE_SIZE = 30;

const nextDay = (iso: string) => new Date(vnDayStart(iso).getTime() + 86_400_000);

const assigneesJson = sql<{ id: string; name: string }[]>`(
  select coalesce(json_agg(json_build_object('id', u.id, 'name', u.name) order by u.name), '[]'::json)
  from ${orderAssignee} oa join ${user} u on u.id = oa.user_id
  where oa.order_id = ${serviceOrder.id}
)`;

const netAmount = sql<number>`(
  select coalesce(sum(case when ml.kind = 'income' then ml.amount else -ml.amount end), 0)::bigint
  from ${moneyLine} ml where ml.order_id = ${serviceOrder.id}
)`.mapWith(Number);

const assignedTo = (userId: string) =>
  sql`exists (select 1 from ${orderAssignee} where ${orderAssignee.orderId} = ${serviceOrder.id} and ${orderAssignee.userId} = ${userId})`;

function filterWhere(actor: Actor, f: OrderFilters): SQL | undefined {
  const conds: (SQL | undefined)[] = [];
  // KTV chỉ thấy đơn được giao (SA-205)
  if (!can(actor.role, "orders.manage")) {
    conds.push(assignedTo(actor.id));
  }
  if (f.q) {
    const like = `%${f.q.replace(/[%_\\]/g, "\\$&")}%`;
    const digits = f.q.replace(/\D/g, "");
    conds.push(
      or(
        ilike(serviceOrder.code, like),
        ilike(customer.name, like),
        ...(digits.length >= 3 ? [ilike(customer.phone, `%${digits}%`)] : []),
      ),
    );
  }
  if (f.status) conds.push(eq(serviceOrder.status, f.status));
  if (f.open) conds.push(notInArray(serviceOrder.status, ["done", "cancelled"]));
  if (f.createdFrom) conds.push(gte(serviceOrder.createdAt, vnDayStart(f.createdFrom)));
  if (f.createdTo) conds.push(lt(serviceOrder.createdAt, nextDay(f.createdTo)));
  if (f.apptFrom) conds.push(gte(serviceOrder.appointmentAt, vnDayStart(f.apptFrom)));
  if (f.apptTo) conds.push(lt(serviceOrder.appointmentAt, nextDay(f.apptTo)));
  if (f.assignee) {
    conds.push(assignedTo(f.assignee));
  }
  if (f.area) conds.push(eq(customerAddress.areaId, f.area));
  if (f.serviceType) conds.push(eq(serviceOrder.serviceType, f.serviceType));
  if (f.channel) conds.push(eq(serviceOrder.channel, f.channel));
  if (f.urgency) conds.push(eq(serviceOrder.urgency, f.urgency));
  return and(...conds);
}

/** SA-202 (Sale Admin: mọi đơn) / SA-205 (KTV: đơn được giao) */
export async function listOrders(db: DB, actor: Actor, f: OrderFilters, now = new Date()) {
  const where = filterWhere(actor, f);
  const page = f.page ?? 1;
  const base = db
    .select({
      id: serviceOrder.id,
      code: serviceOrder.code,
      status: serviceOrder.status,
      statusReason: serviceOrder.statusReason,
      urgency: serviceOrder.urgency,
      serviceType: serviceOrder.serviceType,
      serviceMode: serviceOrder.serviceMode,
      channel: serviceOrder.channel,
      issueDescription: serviceOrder.issueDescription,
      appointmentAt: serviceOrder.appointmentAt,
      createdAt: serviceOrder.createdAt,
      customerName: customer.name,
      customerPhone: customer.phone,
      address: customerAddress.address,
      areaName: area.name,
      deviceType: customerDevice.deviceType,
      brand: customerDevice.brand,
      model: customerDevice.model,
      assignees: assigneesJson,
      net: netAmount,
    })
    .from(serviceOrder)
    .innerJoin(customer, eq(customer.id, serviceOrder.customerId))
    .innerJoin(customerDevice, eq(customerDevice.id, serviceOrder.deviceId))
    .leftJoin(customerAddress, eq(customerAddress.id, serviceOrder.addressId))
    .leftJoin(area, eq(area.id, customerAddress.areaId))
    .where(where);

  const [rows, [{ total }]] = await Promise.all([
    base.orderBy(desc(serviceOrder.createdAt)).limit(PAGE_SIZE).offset((page - 1) * PAGE_SIZE),
    db
      .select({ total: sql<number>`count(*)::int` })
      .from(serviceOrder)
      .innerJoin(customer, eq(customer.id, serviceOrder.customerId))
      .leftJoin(customerAddress, eq(customerAddress.id, serviceOrder.addressId))
      .where(where),
  ]);

  return {
    rows: rows.map((r) => {
      const status = r.status as OrderStatus;
      return { ...r, status, flags: orderFlags({ ...r, status }, now) };
    }),
    total,
    page,
    pageCount: Math.max(1, Math.ceil(total / PAGE_SIZE)),
  };
}
export type OrderListRow = Awaited<ReturnType<typeof listOrders>>["rows"][number];

/** SA-203 / SA-205: chi tiết 1 đơn. KTV không được giao → null (404, không lộ đơn tồn tại). */
export async function getOrderDetail(db: DB, actor: Actor, code: string) {
  const creator = aliasedTable(user, "creator");
  const [o] = await db
    .select({
      id: serviceOrder.id,
      code: serviceOrder.code,
      status: serviceOrder.status,
      statusReason: serviceOrder.statusReason,
      version: serviceOrder.version,
      urgency: serviceOrder.urgency,
      serviceType: serviceOrder.serviceType,
      serviceMode: serviceOrder.serviceMode,
      channel: serviceOrder.channel,
      issueDescription: serviceOrder.issueDescription,
      appointmentAt: serviceOrder.appointmentAt,
      createdAt: serviceOrder.createdAt,
      createdByName: creator.name,
      customer: { id: customer.id, name: customer.name, phone: customer.phone },
      addressId: serviceOrder.addressId,
      address: customerAddress.address,
      areaId: customerAddress.areaId,
      areaName: area.name,
      device: {
        id: customerDevice.id,
        deviceType: customerDevice.deviceType,
        brand: customerDevice.brand,
        model: customerDevice.model,
      },
    })
    .from(serviceOrder)
    .innerJoin(customer, eq(customer.id, serviceOrder.customerId))
    .innerJoin(customerDevice, eq(customerDevice.id, serviceOrder.deviceId))
    .innerJoin(creator, eq(creator.id, serviceOrder.createdBy))
    .leftJoin(customerAddress, eq(customerAddress.id, serviceOrder.addressId))
    .leftJoin(area, eq(area.id, customerAddress.areaId))
    .where(eq(serviceOrder.code, code));
  if (!o) return null;

  const assignees = await db
    .select({ id: user.id, name: user.name, phone: user.username, banned: user.banned })
    .from(orderAssignee)
    .innerJoin(user, eq(user.id, orderAssignee.userId))
    .where(eq(orderAssignee.orderId, o.id))
    .orderBy(asc(user.name));
  if (!can(actor.role, "orders.manage") && !assignees.some((a) => a.id === actor.id)) return null;

  const [lines, notes, events] = await Promise.all([
    db
      .select({
        id: moneyLine.id,
        kind: moneyLine.kind,
        amount: moneyLine.amount,
        note: moneyLine.note,
        paymentMethod: moneyLine.paymentMethod,
        holderId: moneyLine.holderId,
        holderName: sql<string | null>`(select u.name from ${user} u where u.id = ${moneyLine.holderId})`,
        /** EPIC 4: mã phiếu nộp đang hiệu lực (null = chưa nộp) */
        remittanceCode: sql<string | null>`(
          select r.code from ${remittanceLine} rl join ${remittance} r on r.id = rl.remittance_id
          where rl.money_line_id = ${moneyLine.id} and rl.active limit 1
        )`,
        createdById: moneyLine.createdBy,
        createdByName: user.name,
        createdAt: moneyLine.createdAt,
      })
      .from(moneyLine)
      .innerJoin(user, eq(user.id, moneyLine.createdBy))

      .where(eq(moneyLine.orderId, o.id))
      .orderBy(asc(moneyLine.createdAt), asc(moneyLine.id)),
    db
      .select({ id: orderNote.id, body: orderNote.body, createdByName: user.name, createdAt: orderNote.createdAt })
      .from(orderNote)
      .innerJoin(user, eq(user.id, orderNote.createdBy))
      .where(eq(orderNote.orderId, o.id))
      .orderBy(desc(orderNote.createdAt)),
    db
      .select({
        id: orderEvent.id,
        kind: orderEvent.kind,
        changes: orderEvent.changes,
        reason: orderEvent.reason,
        actorName: user.name,
        createdAt: orderEvent.createdAt,
      })
      .from(orderEvent)
      .innerJoin(user, eq(user.id, orderEvent.actorId))
      .where(eq(orderEvent.orderId, o.id))
      .orderBy(desc(orderEvent.createdAt), desc(orderEvent.id)),
  ]);

  const status = o.status as OrderStatus;
  return {
    ...o,
    status,
    flags: orderFlags({ ...o, status }, new Date()),
    assignees,
    lines: lines.map((l) => ({ ...l, kind: l.kind as MoneyKind, paymentMethod: l.paymentMethod as PaymentMethod | null })),
    notes,
    events,
  };
}
export type OrderDetail = NonNullable<Awaited<ReturnType<typeof getOrderDetail>>>;

/** KTV có thể giao việc: vai trò KTV, chưa bị khoá. Kèm trạng thái vắng mặt để cảnh báo. */
export async function listTechnicians(db: DB) {
  return db
    .select({
      id: user.id,
      name: user.name,
      phone: user.username,
      workStatus: user.workStatus,
      absentFrom: user.absentFrom,
      absentTo: user.absentTo,
    })
    .from(user)
    .where(and(eq(user.role, "technician"), eq(user.banned, false)))
    .orderBy(asc(user.name));
}

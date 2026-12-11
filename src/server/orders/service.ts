import { and, asc, eq, inArray, sql } from "drizzle-orm";
import { z } from "zod";
import type { DB, Tx } from "@/db/client";
import {
  area,
  customer,
  customerAddress,
  customerDevice,
  moneyLine,
  orderAssignee,
  orderCounter,
  orderEvent,
  orderNote,
  remittance,
  remittanceLine,
  serviceOrder,
  user,
} from "@/db/schema";
import { formatDateTime, formatVnd } from "@/lib/format";
import {
  CHANNELS,
  MONEY_KIND_LABEL,
  ORDER_STATUS_LABEL,
  PAYMENT_METHODS,
  SERVICE_MODES,
  SERVICE_TYPES,
  URGENCY,
  checkLineNotes,
  checkStatusChange,
  isCashLine,
  isClosed,
  vnDate,
  vnLocalToDate,
  type Channel,
  type MoneyKind,
  type OrderStatus,
  type PaymentMethod,
  type ServiceMode,
  type ServiceType,
  type Urgency,
} from "@/lib/orders";
import { formatPhone } from "@/lib/phone";
import { can } from "@/lib/roles";
import {
  assignSchema,
  changeStatusSchema,
  moneyLineSchema,
  noteSchema,
  orderInfoSchema,
  saveMoneySchema,
  updateOrderInfoSchema,
} from "@/lib/validation/order";
import { assertCan, type Actor } from "@/server/actor";
import { CONFLICT_MESSAGE, parseInput, UserError } from "@/server/errors";
import { describeDevice, resolveAddress, resolveCustomer, resolveDevice } from "./catalog";

type Change = { label: string; from: string | null; to: string | null };

const NOT_FOUND = () => new UserError("Không tìm thấy đơn.", "NOT_FOUND");

async function logEvent(
  tx: Tx,
  orderId: string,
  actorId: string,
  kind: string,
  changes: Change[] | null,
  reason: string | null = null,
) {
  await tx.insert(orderEvent).values({ orderId, actorId, kind, changes, reason: reason || null });
}

/** SA-201: DV-YYMMDD-XXXX, đếm lại mỗi ngày (giờ VN). Atomic nhờ upsert. */
export async function nextOrderCode(tx: Tx, now: Date): Promise<string> {
  const d = vnDate(now);
  const day = d.slice(2, 4) + d.slice(5, 7) + d.slice(8, 10);
  const [row] = await tx
    .insert(orderCounter)
    .values({ day, last: 1 })
    .onConflictDoUpdate({ target: orderCounter.day, set: { last: sql`${orderCounter.last} + 1` } })
    .returning({ last: orderCounter.last });
  return `DV-${day}-${String(row.last).padStart(4, "0")}`;
}

/** Khoá dòng đơn để thao tác tuần tự (tránh 2 người sửa cùng lúc ghi đè nhau) */
async function lockOrder(tx: Tx, orderId: string) {
  const [o] = await tx.select().from(serviceOrder).where(eq(serviceOrder.id, orderId)).for("update");
  if (!o) throw NOT_FOUND();
  return { ...o, status: o.status as OrderStatus };
}

function assertVersion(current: number, sent: number) {
  if (current !== sent) throw new UserError(CONFLICT_MESSAGE, "CONFLICT");
}

async function isAssigned(tx: Tx | DB, orderId: string, userId: string) {
  const [row] = await tx
    .select({ userId: orderAssignee.userId })
    .from(orderAssignee)
    .where(and(eq(orderAssignee.orderId, orderId), eq(orderAssignee.userId, userId)));
  return Boolean(row);
}

/** Thông tin đơn dạng chữ — để so sánh trước/sau và ghi dòng thời gian */
async function describeOrder(tx: Tx, orderId: string): Promise<Record<string, string>> {
  const [o] = await tx
    .select({
      customerName: customer.name,
      phone: customer.phone,
      address: customerAddress.address,
      areaName: area.name,
      deviceType: customerDevice.deviceType,
      brand: customerDevice.brand,
      model: customerDevice.model,
      serviceType: serviceOrder.serviceType,
      issue: serviceOrder.issueDescription,
      urgency: serviceOrder.urgency,
      mode: serviceOrder.serviceMode,
      appt: serviceOrder.appointmentAt,
      channel: serviceOrder.channel,
    })
    .from(serviceOrder)
    .innerJoin(customer, eq(customer.id, serviceOrder.customerId))
    .innerJoin(customerDevice, eq(customerDevice.id, serviceOrder.deviceId))
    .leftJoin(customerAddress, eq(customerAddress.id, serviceOrder.addressId))
    .leftJoin(area, eq(area.id, customerAddress.areaId))
    .where(eq(serviceOrder.id, orderId));
  return {
    "Khách hàng": o.customerName,
    SĐT: formatPhone(o.phone),
    "Địa chỉ": o.address ? `${o.address}${o.areaName ? ` (${o.areaName})` : ""}` : "—",
    "Thiết bị": describeDevice(o),
    "Loại dịch vụ": SERVICE_TYPES[o.serviceType as ServiceType] ?? o.serviceType,
    "Mô tả lỗi": o.issue,
    "Mức độ": URGENCY[o.urgency as Urgency] ?? o.urgency,
    "Hình thức": SERVICE_MODES[o.mode as ServiceMode] ?? o.mode,
    "Ngày hẹn": o.appt ? formatDateTime(o.appt) : "—",
    "Kênh tiếp nhận": CHANNELS[o.channel as Channel] ?? o.channel,
  };
}

function diff(before: Record<string, string>, after: Record<string, string>): Change[] {
  return Object.keys(after)
    .filter((k) => before[k] !== after[k])
    .map((k) => ({ label: k, from: before[k] ?? null, to: after[k] }));
}

/* ======================= SA-201 Tạo đơn ======================= */

export async function createOrder(db: DB, actor: Actor, input: unknown) {
  assertCan(actor, "orders.manage");
  const v = parseInput(orderInfoSchema, input);
  return db.transaction(async (tx) => {
    const customerId = await resolveCustomer(tx, v.phone, v.customerName, actor.id);
    const addressId = await resolveAddress(tx, customerId, v.address, actor.id);
    const deviceId = await resolveDevice(tx, customerId, v.device);
    const code = await nextOrderCode(tx, new Date());
    const [o] = await tx
      .insert(serviceOrder)
      .values({
        code,
        customerId,
        addressId,
        deviceId,
        serviceType: v.serviceType,
        issueDescription: v.issueDescription,
        urgency: v.urgency,
        serviceMode: v.serviceMode,
        appointmentAt: v.appointmentAt ? vnLocalToDate(v.appointmentAt) : null,
        channel: v.channel,
        status: "new",
        createdBy: actor.id,
      })
      .returning({ id: serviceOrder.id, code: serviceOrder.code });
    await logEvent(tx, o.id, actor.id, "created", [{ label: "Trạng thái", from: null, to: ORDER_STATUS_LABEL.new }]);
    return o;
  });
}

/* ======================= SA-203 Sửa đơn (bắt buộc lý do) ======================= */

export async function updateOrderInfo(db: DB, actor: Actor, orderId: string, input: unknown) {
  assertCan(actor, "orders.manage");
  const v = parseInput(updateOrderInfoSchema, input);
  return db.transaction(async (tx) => {
    const o = await lockOrder(tx, orderId);
    assertVersion(o.version, v.version);
    const before = await describeOrder(tx, orderId);
    const customerId = await resolveCustomer(tx, v.phone, v.customerName, actor.id);
    const addressId = await resolveAddress(tx, customerId, v.address, actor.id);
    const deviceId = await resolveDevice(tx, customerId, v.device);
    await tx
      .update(serviceOrder)
      .set({
        customerId,
        addressId,
        deviceId,
        serviceType: v.serviceType,
        issueDescription: v.issueDescription,
        urgency: v.urgency,
        serviceMode: v.serviceMode,
        appointmentAt: v.appointmentAt ? vnLocalToDate(v.appointmentAt) : null,
        channel: v.channel,
        version: o.version + 1,
        updatedBy: actor.id,
        updatedAt: new Date(),
      })
      .where(eq(serviceOrder.id, orderId));
    const changes = diff(before, await describeOrder(tx, orderId));
    if (changes.length === 0) throw new UserError("Không có thông tin nào thay đổi.");
    await logEvent(tx, orderId, actor.id, "info_updated", changes, v.reason);
  });
}

/* ======================= SA-203/206 Đổi trạng thái (chỉ Sale Admin) ======================= */

export async function changeStatus(db: DB, actor: Actor, orderId: string, input: unknown) {
  assertCan(actor, "orders.manage");
  const v = parseInput(changeStatusSchema, input);
  return db.transaction(async (tx) => {
    const o = await lockOrder(tx, orderId);
    assertVersion(o.version, v.version);
    // BUG-001: chuyển sang "Đã giao việc" kèm chọn KTV trong cùng 1 thao tác
    let assigneeCount: number;
    if (v.status === "assigned" && v.userIds) {
      if (v.userIds.length === 0) {
        throw new UserError("Chọn ít nhất 1 KTV", undefined, { userIds: "Chọn ít nhất 1 KTV" });
      }
      assigneeCount = (await replaceAssignees(tx, actor.id, orderId, v.userIds)).count;
    } else {
      [{ assigneeCount }] = await tx
        .select({ assigneeCount: sql<number>`count(*)::int` })
        .from(orderAssignee)
        .where(eq(orderAssignee.orderId, orderId));
    }
    const [{ incomeCount }] = await tx
      .select({ incomeCount: sql<number>`count(*)::int` })
      .from(moneyLine)
      .where(and(eq(moneyLine.orderId, orderId), eq(moneyLine.kind, "income")));
    const err = checkStatusChange(o.status, v.status, { assigneeCount, incomeCount, reason: v.reason });
    if (err) throw new UserError(err.message, undefined, { [err.field]: err.message });
    const keepReason = v.status === "postponed" || v.status === "cancelled";
    await tx
      .update(serviceOrder)
      .set({
        status: v.status,
        statusReason: keepReason ? v.reason : null,
        version: o.version + 1,
        updatedBy: actor.id,
        updatedAt: new Date(),
      })
      .where(eq(serviceOrder.id, orderId));
    await logEvent(
      tx,
      orderId,
      actor.id,
      "status_changed",
      [{ label: "Trạng thái", from: ORDER_STATUS_LABEL[o.status], to: ORDER_STATUS_LABEL[v.status] }],
      v.reason,
    );
  });
}

/* ======================= SA-204 Giao việc (1–2 KTV) ======================= */

/**
 * Thay danh sách KTV của đơn (đã khoá dòng). Ghi dòng thời gian nếu có thay đổi.
 * Trả số KTV sau khi đổi; `changed=false` nếu danh sách giữ nguyên.
 */
async function replaceAssignees(tx: Tx, actorId: string, orderId: string, userIds: string[]) {
  const current = await tx
    .select({ id: user.id, name: user.name })
    .from(orderAssignee)
    .innerJoin(user, eq(user.id, orderAssignee.userId))
    .where(eq(orderAssignee.orderId, orderId))
    .orderBy(asc(user.name));
  const currentIds = new Set(current.map((u) => u.id));
  const added = userIds.filter((id) => !currentIds.has(id));
  const removed = current.filter((u) => !userIds.includes(u.id)).map((u) => u.id);
  if (added.length === 0 && removed.length === 0) return { changed: false, count: userIds.length };

  // KTV mới phải là kỹ thuật viên đang hoạt động (không bị khoá)
  const valid = added.length
    ? await tx
        .select({ id: user.id, name: user.name })
        .from(user)
        .where(and(inArray(user.id, added), eq(user.role, "technician"), eq(user.banned, false)))
    : [];
  if (valid.length !== added.length) {
    throw new UserError("KTV được chọn không hợp lệ hoặc đã bị khoá.", undefined, { userIds: "Chọn lại KTV" });
  }

  if (removed.length) {
    await tx.delete(orderAssignee).where(and(eq(orderAssignee.orderId, orderId), inArray(orderAssignee.userId, removed)));
  }
  if (added.length) {
    await tx.insert(orderAssignee).values(added.map((userId) => ({ orderId, userId, assignedBy: actorId })));
  }
  const nameOf = new Map([...current, ...valid].map((u) => [u.id, u.name]));
  const names = (ids: string[]) => ids.map((id) => nameOf.get(id)).sort().join(", ") || null;
  await logEvent(tx, orderId, actorId, "assignees_changed", [{ label: "KTV", from: names([...currentIds]), to: names(userIds) }]);
  return { changed: true, count: userIds.length };
}

export async function setAssignees(db: DB, actor: Actor, orderId: string, input: unknown) {
  assertCan(actor, "orders.manage");
  const v = parseInput(assignSchema, input);
  return db.transaction(async (tx) => {
    const o = await lockOrder(tx, orderId);
    assertVersion(o.version, v.version);
    if (isClosed(o.status)) {
      throw new UserError(`Không thể giao việc cho đơn đang "${ORDER_STATUS_LABEL[o.status]}".`);
    }
    if (o.status === "assigned" && v.userIds.length === 0) {
      throw new UserError('Đơn "Đã giao việc" phải có ít nhất 1 KTV.', undefined, {
        userIds: "Chọn ít nhất 1 KTV",
      });
    }
    const { changed } = await replaceAssignees(tx, actor.id, orderId, v.userIds);
    if (!changed) throw new UserError("Danh sách KTV không thay đổi.");

    // Đơn "Mới" được giao KTV → tự chuyển "Đã giao việc"
    const autoAssign = o.status === "new" && v.userIds.length > 0;
    await tx
      .update(serviceOrder)
      .set({
        status: autoAssign ? "assigned" : o.status,
        version: o.version + 1,
        updatedBy: actor.id,
        updatedAt: new Date(),
      })
      .where(eq(serviceOrder.id, orderId));
    if (autoAssign) {
      await logEvent(
        tx,
        orderId,
        actor.id,
        "status_changed",
        [{ label: "Trạng thái", from: ORDER_STATUS_LABEL.new, to: ORDER_STATUS_LABEL.assigned }],
        "Tự động khi giao việc",
      );
    }
  });
}

/* ======================= SA-206 Thu/Chi (+ SA-207 hình thức, SA-208 từng khoản, EPIC 4 người cầm tiền) ======================= */

type MoneyRow = typeof moneyLine.$inferSelect;
type LineInput = ReturnType<typeof moneyLineSchema.parse>;

/** Ngữ cảnh 1 giao dịch Thu/Chi: đơn đã khoá, mọi khoản của đơn, khoản đã nộp (khoá sửa) */
type MoneyCtx = {
  tx: Tx;
  actor: Actor;
  manager: boolean;
  orderId: string;
  existing: MoneyRow[];
  /** id khoản → mã phiếu nộp đang hiệu lực */
  remitted: Map<string, string>;
  nameOf: (id: string | null) => Promise<string>;
};

/** Mở giao dịch Thu/Chi: khoá đơn, kiểm tra quyền + trạng thái, nạp khoản + phiếu nộp */
async function openMoneyCtx(tx: Tx, actor: Actor, orderId: string): Promise<MoneyCtx> {
  const manager = can(actor.role, "orders.manage");
  const o = await lockOrder(tx, orderId);
  if (!manager && !(await isAssigned(tx, orderId, actor.id))) throw NOT_FOUND();
  if (isClosed(o.status)) {
    throw new UserError(`Đơn đang "${ORDER_STATUS_LABEL[o.status]}", không thể sửa Thu/Chi.`);
  }
  const existing = await tx
    .select()
    .from(moneyLine)
    .where(eq(moneyLine.orderId, orderId))
    .orderBy(asc(moneyLine.createdAt), asc(moneyLine.id));
  const rem = await tx
    .select({ lineId: remittanceLine.moneyLineId, code: remittance.code })
    .from(remittanceLine)
    .innerJoin(remittance, eq(remittance.id, remittanceLine.remittanceId))
    .where(and(eq(remittanceLine.orderId, orderId), eq(remittanceLine.active, true)));
  const names = new Map<string, string>();
  const nameOf = async (id: string | null) => {
    if (!id) return "Công ty";
    if (!names.has(id)) {
      const [u] = await tx.select({ name: user.name }).from(user).where(eq(user.id, id));
      names.set(id, u?.name ?? "?");
    }
    return names.get(id)!;
  };
  return { tx, actor, manager, orderId, existing, remitted: new Map(rem.flatMap((r) => (r.lineId ? [[r.lineId, r.code]] : []))), nameOf };
}

/** Khoản trong phạm vi được sửa: Sale Admin mọi khoản, KTV khoản mình nhập; khoản đã nộp bị khoá */
function editableLine(c: MoneyCtx, id: string): MoneyRow {
  const l = c.existing.find((e) => e.id === id);
  if (!l) throw new UserError("Khoản Thu/Chi không còn tồn tại — tải lại trang.", "CONFLICT");
  if (!c.manager && l.createdBy !== c.actor.id) throw new UserError("Bạn chỉ được sửa khoản Thu/Chi do chính mình nhập.", "FORBIDDEN");
  const code = c.remitted.get(id);
  if (code) throw new UserError(`Khoản này đã nộp trong phiếu ${code}. Muốn sửa phải huỷ phiếu nộp tiền trước (ghi rõ lý do).`);
  return l;
}

async function lineText(c: MoneyCtx, l: { kind: string; amount: number; note: string | null; paymentMethod: string | null; holderId: string | null }) {
  const method = l.paymentMethod ? ` (${PAYMENT_METHODS[l.paymentMethod as PaymentMethod]})` : "";
  const holder = isCashLine(l) ? ` · ${l.kind === "expense" ? "người chi" : "người thu"}: ${await c.nameOf(l.holderId)}` : "";
  return `${formatVnd(l.amount)}${method}${holder}${l.note ? ` — ${l.note}` : ""}`;
}

/**
 * EPIC 4: người cầm tiền. Không phải khoản tiền mặt → null.
 * KTV nhập → chính KTV. Sale Admin: null = Công ty; id = KTV đang hoạt động (giữ nguyên người cũ thì không kiểm tra lại).
 */
async function resolveHolder(c: MoneyCtx, l: LineInput, old?: MoneyRow): Promise<string | null> {
  if (!isCashLine(l)) return null;
  if (!c.manager) return c.actor.id;
  const err = (msg: string) => new UserError(msg, undefined, { holderId: msg });
  if (l.holderId === undefined) {
    if (old && isCashLine(old)) return old.holderId;
    throw err(l.kind === "expense" ? "Chọn người chi (KTV hoặc Công ty)" : "Chọn người thu tiền (KTV hoặc Công ty)");
  }
  if (l.holderId === null || l.holderId === old?.holderId) return l.holderId;
  const [u] = await c.tx.select({ role: user.role, banned: user.banned }).from(user).where(eq(user.id, l.holderId));
  if (!u || u.role !== "technician" || u.banned) throw err("Người cầm tiền phải là KTV đang hoạt động");
  return l.holderId;
}

/** Thêm / sửa 1 khoản (đã qua kiểm tra luật ghi chú). Trả thay đổi để ghi dòng thời gian, null nếu không đổi. */
async function writeLine(c: MoneyCtx, l: LineInput, createdAt?: Date): Promise<Change | null> {
  const old = l.id ? editableLine(c, l.id) : undefined;
  const holderId = await resolveHolder(c, l, old);
  const next = { kind: l.kind, amount: l.amount, note: l.note, paymentMethod: l.paymentMethod, holderId };
  if (old) {
    if (old.kind === l.kind && old.amount === l.amount && (old.note ?? null) === l.note && old.paymentMethod === l.paymentMethod && old.holderId === holderId) {
      return null;
    }
    await c.tx
      .update(moneyLine)
      .set({ ...next, updatedBy: c.actor.id, updatedAt: new Date() })
      .where(eq(moneyLine.id, old.id));
    return {
      label: `Sửa ${MONEY_KIND_LABEL[l.kind]}`,
      from: `${MONEY_KIND_LABEL[old.kind as MoneyKind]} ${await lineText(c, old)}`,
      to: `${MONEY_KIND_LABEL[l.kind]} ${await lineText(c, next)}`,
    };
  }
  await c.tx.insert(moneyLine).values({ orderId: c.orderId, ...next, createdBy: c.actor.id, ...(createdAt ? { createdAt } : {}) });
  return { label: `Thêm ${MONEY_KIND_LABEL[l.kind]}`, from: null, to: await lineText(c, next) };
}

async function removeLine(c: MoneyCtx, id: string): Promise<Change> {
  const old = editableLine(c, id);
  await c.tx.delete(moneyLine).where(eq(moneyLine.id, id));
  return { label: `Xoá ${MONEY_KIND_LABEL[old.kind as MoneyKind]}`, from: await lineText(c, old), to: null };
}

/**
 * Lưu danh sách Thu/Chi trong phạm vi được phép (giao diện hiện dùng saveMoneyLine / deleteMoneyLine):
 *  - Sale Admin: mọi khoản của đơn
 *  - KTV được giao: chỉ khoản do chính mình nhập (khoản người khác giữ nguyên)
 * Khoản trong phạm vi mà không gửi lên = xoá.
 */
export async function saveMoneyLines(db: DB, actor: Actor, orderId: string, input: unknown) {
  assertCan(actor, "orders.manage", "orders.work");
  const v = parseInput(saveMoneySchema, input);
  return db.transaction(async (tx) => {
    const c = await openMoneyCtx(tx, actor, orderId);
    const inScope = new Map(c.existing.filter((l) => c.manager || l.createdBy === actor.id).map((l) => [l.id, l]));
    for (const l of v.lines) {
      if (l.id && !inScope.has(l.id)) {
        throw new UserError("Bạn chỉ được sửa khoản Thu/Chi do chính mình nhập.", "FORBIDDEN");
      }
    }

    // Kiểm tra luật ghi chú TRƯỚC khi ghi: trên toàn bộ khoản của đơn sau khi lưu
    // (khoản cũ giữ thứ tự nhập, khoản mới nối cuối) — gồm cả khoản của người khác
    const sentById = new Map(v.lines.flatMap((l, i) => (l.id ? [[l.id, { l, i }] as const] : [])));
    const finalLines = [
      ...c.existing.flatMap((e) => {
        if (!inScope.has(e.id)) return [{ kind: e.kind as MoneyKind, note: e.note, inputIndex: -1 }];
        const sent = sentById.get(e.id);
        return sent ? [{ kind: sent.l.kind, note: sent.l.note, inputIndex: sent.i }] : [];
      }),
      ...v.lines.flatMap((l, i) => (l.id ? [] : [{ kind: l.kind, note: l.note, inputIndex: i }])),
    ];
    const noteErrors = checkLineNotes(finalLines);
    if (noteErrors.size) {
      const fieldErrors: Record<string, string> = {};
      let first = "";
      for (const [idx, msg] of noteErrors) {
        first ||= msg;
        const i = finalLines[idx].inputIndex;
        if (i >= 0) fieldErrors[`lines.${i}.note`] = msg;
      }
      throw new UserError(first, undefined, fieldErrors);
    }

    const changes: Change[] = [];
    for (const l of inScope.values()) if (!sentById.has(l.id)) changes.push(await removeLine(c, l.id));
    const now = new Date();
    let newSeq = 0;
    for (const [i, l] of v.lines.entries()) {
      try {
        // Giữ đúng thứ tự nhập: mỗi khoản mới lệch 1ms
        const ch = await writeLine(c, l, l.id ? undefined : new Date(now.getTime() + newSeq++));
        if (ch) changes.push(ch);
      } catch (e) {
        if (e instanceof UserError && e.fieldErrors) {
          throw new UserError(e.message, e.code, Object.fromEntries(Object.entries(e.fieldErrors).map(([k, m]) => [`lines.${i}.${k}`, m])));
        }
        throw e;
      }
    }
    if (changes.length === 0) return { changed: 0 };

    await logEvent(tx, orderId, actor.id, "money_changed", changes);
    return { changed: changes.length };
  });
}

/** Luật ghi chú trên toàn bộ khoản của đơn sau thay đổi; lỗi rơi vào khoản đang sửa thì gắn vào field note */
function assertLineNotes(final: { kind: MoneyKind; note: string | null; target?: boolean }[]) {
  const errs = checkLineNotes(final);
  if (!errs.size) return;
  const own = [...errs].find(([i]) => final[i].target);
  const msg = own?.[1] ?? [...errs.values()][0];
  throw new UserError(own ? msg : `Khoản khác của đơn chưa hợp lệ: ${msg}`, undefined, own ? { note: msg } : undefined);
}

/**
 * SA-208: thêm (không có id) hoặc sửa đúng 1 khoản — các khoản khác giữ nguyên,
 * không bị ghi đè dù người khác vừa sửa.
 */
export async function saveMoneyLine(db: DB, actor: Actor, orderId: string, input: unknown) {
  assertCan(actor, "orders.manage", "orders.work");
  const l = parseInput(moneyLineSchema, input);
  return db.transaction(async (tx) => {
    const c = await openMoneyCtx(tx, actor, orderId);
    if (l.id) editableLine(c, l.id); // quyền / đã nộp — trước luật ghi chú
    assertLineNotes([
      ...c.existing.map((e) => (e.id === l.id ? { kind: l.kind, note: l.note, target: true } : { kind: e.kind as MoneyKind, note: e.note })),
      ...(l.id ? [] : [{ kind: l.kind, note: l.note, target: true }]),
    ]);
    const ch = await writeLine(c, l);
    if (!ch) return { changed: 0 };
    await logEvent(tx, orderId, actor.id, "money_changed", [ch]);
    return { changed: 1 };
  });
}

/** SA-208: xoá đúng 1 khoản (vẫn ghi vào dòng thời gian). Khoản đã nộp: phải huỷ phiếu trước. */
export async function deleteMoneyLine(db: DB, actor: Actor, orderId: string, lineId: unknown) {
  assertCan(actor, "orders.manage", "orders.work");
  const id = parseInput(z.uuid(), lineId);
  return db.transaction(async (tx) => {
    const c = await openMoneyCtx(tx, actor, orderId);
    editableLine(c, id);
    assertLineNotes(c.existing.filter((e) => e.id !== id).map((e) => ({ kind: e.kind as MoneyKind, note: e.note })));
    await logEvent(tx, orderId, actor.id, "money_changed", [await removeLine(c, id)]);
    return { changed: 1 };
  });
}

/* ======================= SA-203 Ghi chú nội bộ ======================= */

export async function addNote(db: DB, actor: Actor, orderId: string, input: unknown) {
  assertCan(actor, "orders.manage", "orders.work");
  const v = parseInput(noteSchema, input);
  const manager = can(actor.role, "orders.manage");
  return db.transaction(async (tx) => {
    await lockOrder(tx, orderId);
    if (!manager && !(await isAssigned(tx, orderId, actor.id))) throw NOT_FOUND();
    await tx.insert(orderNote).values({ orderId, body: v.body, createdBy: actor.id });
    await logEvent(tx, orderId, actor.id, "note_added", null);
  });
}

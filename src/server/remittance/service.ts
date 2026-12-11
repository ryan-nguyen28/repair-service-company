import { and, asc, eq, inArray, notExists, or, sql } from "drizzle-orm";
import { z } from "zod";
import type { DB, Tx } from "@/db/client";
import { moneyLine, orderEvent, remittance, remittanceCounter, remittanceLine, serviceOrder, user } from "@/db/schema";
import { formatVnd } from "@/lib/format";
import { CASH_METHODS, REMIT_METHODS, vnDate } from "@/lib/orders";
import { cancelRemittanceSchema, createRemittanceSchema } from "@/lib/validation/remittance";
import { assertCan, type Actor } from "@/server/actor";
import { parseInput, UserError } from "@/server/errors";

/** NT-YYMMDD-XX, đếm lại mỗi ngày (giờ VN). Atomic nhờ upsert. */
async function nextRemittanceCode(tx: Tx, now: Date): Promise<string> {
  const d = vnDate(now);
  const day = d.slice(2, 4) + d.slice(5, 7) + d.slice(8, 10);
  const [row] = await tx
    .insert(remittanceCounter)
    .values({ day, last: 1 })
    .onConflictDoUpdate({ target: remittanceCounter.day, set: { last: sql`${remittanceCounter.last} + 1` } })
    .returning({ last: remittanceCounter.last });
  return `NT-${day}-${String(row.last).padStart(2, "0")}`;
}

/** Khoản có người cầm tiền (Chi hoặc Thu qua tay KTV) — cùng luật với isCashLine */
export const cashLineCond = or(eq(moneyLine.kind, "expense"), and(eq(moneyLine.kind, "income"), inArray(moneyLine.paymentMethod, CASH_METHODS)))!;

/** Khoản chưa nằm trong phiếu nộp đang hiệu lực */
export const notRemittedCond = notExists(
  sql`(select 1 from ${remittanceLine} where ${remittanceLine.moneyLineId} = ${moneyLine.id} and ${remittanceLine.active})`,
);

/** Mọi khoản KTV đang giữ (chưa nộp), theo thứ tự ghi nhận */
export async function pendingLines(db: DB | Tx, holderIds: string[]) {
  if (holderIds.length === 0) return [];
  return db
    .select({
      id: moneyLine.id,
      orderId: moneyLine.orderId,
      holderId: moneyLine.holderId,
      kind: moneyLine.kind,
      amount: moneyLine.amount,
      createdAt: moneyLine.createdAt,
    })
    .from(moneyLine)
    .where(and(inArray(moneyLine.holderId, holderIds), cashLineCond, notRemittedCond))
    .orderBy(asc(moneyLine.createdAt), asc(moneyLine.id));
}

const remittanceIdSchema = z.uuid("Phiếu không hợp lệ");

const signed = (l: { kind: string; amount: number }) => (l.kind === "income" ? l.amount : -l.amount);

async function logOrders(tx: Tx, actorId: string, orderIds: string[], kind: string, mk: (orderId: string) => { label: string; from: string | null; to: string | null }, reason: string | null = null) {
  if (orderIds.length === 0) return;
  await tx.insert(orderEvent).values(orderIds.map((orderId) => ({ orderId, actorId, kind, changes: [mk(orderId)], reason })));
}

/**
 * SA-402: Sale Admin xác nhận đã nhận đủ tiền của 1 hoặc nhiều KTV — mỗi KTV 1 phiếu.
 * Phiếu gom TOÀN BỘ khoản KTV đang giữ tính đến lúc nộp; danh sách / số tiền phải khớp đúng cái Sale Admin đang thấy.
 */
export async function createRemittances(db: DB, actor: Actor, input: unknown) {
  assertCan(actor, "remit.manage");
  const v = parseInput(createRemittanceSchema, input);
  const holderIds = v.items.map((i) => i.holderId);
  if (new Set(holderIds).size !== holderIds.length) throw new UserError("Mỗi KTV chỉ chọn 1 lần.");

  return db.transaction(async (tx) => {
    const people = await tx
      .select({ id: user.id, name: user.name, role: user.role, banned: user.banned })
      .from(user)
      .where(inArray(user.id, [...holderIds, v.deliveredBy]));
    const byId = new Map(people.map((p) => [p.id, p]));
    for (const h of holderIds) {
      if (byId.get(h)?.role !== "technician") throw new UserError("Người nộp tiền phải là KTV.");
    }
    const deliverer = byId.get(v.deliveredBy);
    if (!deliverer || deliverer.role !== "technician" || deliverer.banned) {
      throw new UserError("Người mang tiền đến phải là KTV đang hoạt động.", undefined, { deliveredBy: "Chọn KTV mang tiền đến" });
    }

    // Khoá các đơn liên quan (thứ tự cố định, tránh deadlock) → KTV không sửa / thêm khoản trên các đơn này cho tới khi xong
    const before = await pendingLines(tx, holderIds);
    const orderIds = [...new Set(before.map((l) => l.orderId))].sort();
    if (orderIds.length) {
      await tx.select({ id: serviceOrder.id }).from(serviceOrder).where(inArray(serviceOrder.id, orderIds)).orderBy(asc(serviceOrder.id)).for("update");
    }
    const pending = await pendingLines(tx, holderIds);

    const now = new Date();
    const created: { id: string; code: string; holderId: string; amount: number }[] = [];
    for (const item of v.items) {
      const name = byId.get(item.holderId)!.name;
      const lines = pending.filter((l) => l.holderId === item.holderId);
      const sent = new Set(item.lineIds);
      const net = lines.reduce((s, l) => s + signed(l), 0);
      if (lines.length === 0) throw new UserError(`${name} không còn khoản nào chưa nộp — tải lại trang.`, "CONFLICT");
      if (lines.length !== sent.size || lines.some((l) => !sent.has(l.id)) || net !== item.amount) {
        throw new UserError(`Tiền ${name} đang giữ vừa thay đổi (có khoản mới / khoản bị sửa). Tải lại trang rồi đếm lại.`, "CONFLICT");
      }
      const incomeTotal = lines.filter((l) => l.kind === "income").reduce((s, l) => s + l.amount, 0);
      const expenseTotal = lines.filter((l) => l.kind === "expense").reduce((s, l) => s + l.amount, 0);
      const code = await nextRemittanceCode(tx, now);
      const [r] = await tx
        .insert(remittance)
        .values({
          code,
          holderId: item.holderId,
          deliveredBy: v.deliveredBy,
          receivedBy: actor.id,
          method: v.method,
          incomeTotal,
          expenseTotal,
          amount: incomeTotal - expenseTotal,
          lineCount: lines.length,
          note: v.note,
          createdAt: now,
        })
        .returning({ id: remittance.id });
      await tx.insert(remittanceLine).values(lines.map((l) => ({ remittanceId: r.id, moneyLineId: l.id, orderId: l.orderId, kind: l.kind, amount: l.amount })));

      const perOrder = new Map<string, { n: number; net: number }>();
      for (const l of lines) {
        const x = perOrder.get(l.orderId) ?? { n: 0, net: 0 };
        perOrder.set(l.orderId, { n: x.n + 1, net: x.net + signed(l) });
      }
      const via = v.deliveredBy !== item.holderId ? ` · ${deliverer.name} mang đến` : "";
      await logOrders(tx, actor.id, [...perOrder.keys()], "remitted", (oid) => ({
        label: `Nộp tiền (${name})`,
        from: null,
        to: `${code}: ${perOrder.get(oid)!.n} khoản, ${formatVnd(perOrder.get(oid)!.net)} · ${REMIT_METHODS[v.method]}${via}`,
      }));
      created.push({ id: r.id, code, holderId: item.holderId, amount: incomeTotal - expenseTotal });
    }
    return created;
  });
}

/** SA-402: huỷ phiếu (bắt buộc lý do) — khoản trở lại "chưa nộp", sửa được. Phiếu vẫn giữ để đối chiếu. */
export async function cancelRemittance(db: DB, actor: Actor, id: unknown, input: unknown) {
  assertCan(actor, "remit.manage");
  const rid = parseInput(remittanceIdSchema, id);
  const v = parseInput(cancelRemittanceSchema, input);
  return db.transaction(async (tx) => {
    const [r] = await tx.select().from(remittance).where(eq(remittance.id, rid)).for("update");
    if (!r) throw new UserError("Không tìm thấy phiếu nộp tiền.", "NOT_FOUND");
    if (r.cancelledAt) throw new UserError(`Phiếu ${r.code} đã huỷ trước đó.`, "CONFLICT");
    await tx.update(remittance).set({ cancelledAt: new Date(), cancelledBy: actor.id, cancelReason: v.reason }).where(eq(remittance.id, rid));
    const lines = await tx
      .update(remittanceLine)
      .set({ active: false })
      .where(and(eq(remittanceLine.remittanceId, rid), eq(remittanceLine.active, true)))
      .returning({ orderId: remittanceLine.orderId });
    await logOrders(
      tx,
      actor.id,
      [...new Set(lines.map((l) => l.orderId))],
      "remittance_cancelled",
      () => ({ label: "Huỷ phiếu nộp tiền", from: r.code, to: null }),
      v.reason,
    );
    return { code: r.code };
  });
}

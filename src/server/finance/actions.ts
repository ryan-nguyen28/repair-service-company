"use server";

import { z } from "zod";
import { db } from "@/db";
import { assertPermission } from "@/lib/session";
import { fail, type ActionResult } from "@/server/action-result";
import { describeDevice } from "@/server/orders/catalog";
import { getOrderDetail } from "@/server/orders/queries";
import { UserError } from "@/server/errors";

const codeSchema = z.string().trim().min(1).max(40);

/** SA-301: dữ liệu popup chi tiết đơn trên dashboard tài chính (chỉ đọc) */
export async function getOrderQuickViewAction(code: string) {
  try {
    const actor = await assertPermission("finance.view");
    const parsed = codeSchema.safeParse(code);
    const o = parsed.success ? await getOrderDetail(db, actor, parsed.data) : null;
    if (!o) throw new UserError("Không tìm thấy đơn.", "NOT_FOUND");
    const data = {
      code: o.code,
      status: o.status,
      statusReason: o.statusReason,
      flags: o.flags,
      createdAt: o.createdAt.toISOString(),
      createdByName: o.createdByName,
      customer: o.customer,
      address: o.address ? `${o.address}${o.areaName ? ` (${o.areaName})` : ""}` : null,
      device: describeDevice(o.device),
      serviceType: o.serviceType,
      issueDescription: o.issueDescription,
      urgency: o.urgency,
      appointmentAt: o.appointmentAt?.toISOString() ?? null,
      channel: o.channel,
      assignees: o.assignees.map((a) => ({ id: a.id, name: a.name, phone: a.phone })),
      lines: o.lines.map((l) => ({
        id: l.id,
        kind: l.kind,
        amount: l.amount,
        note: l.note,
        paymentMethod: l.paymentMethod,
        createdByName: l.createdByName,
        createdAt: l.createdAt.toISOString(),
      })),
      notes: o.notes.slice(0, 5).map((n) => ({ id: n.id, body: n.body, createdByName: n.createdByName, createdAt: n.createdAt.toISOString() })),
    };
    return { ok: true, data } satisfies ActionResult<typeof data>;
  } catch (e) {
    return fail(e);
  }
}
export type OrderQuickView = Extract<Awaited<ReturnType<typeof getOrderQuickViewAction>>, { ok: true }>["data"];

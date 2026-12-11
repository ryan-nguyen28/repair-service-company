"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/db";
import { can } from "@/lib/roles";
import { assertPermission } from "@/lib/session";
import { fail, type ActionResult } from "@/server/action-result";
import { UserError } from "@/server/errors";
import { getRemittanceDetail, type RemittanceDetail } from "./queries";
import * as svc from "./service";

function revalidate() {
  revalidatePath("/nop-tien");
  revalidatePath("/so-tien");
  revalidatePath("/tai-chinh");
  revalidatePath("/don-hang", "layout");
}

/** SA-402: xác nhận đã nhận đủ tiền của 1 hoặc nhiều KTV */
export async function createRemittancesAction(input: unknown) {
  try {
    const actor = await assertPermission("remit.manage");
    const data = await svc.createRemittances(db, actor, input);
    revalidate();
    return { ok: true, data } as const;
  } catch (e) {
    return fail(e);
  }
}

/** SA-402: huỷ phiếu (bắt buộc lý do) */
export async function cancelRemittanceAction(id: string, input: unknown) {
  try {
    const actor = await assertPermission("remit.manage");
    const data = await svc.cancelRemittance(db, actor, id, input);
    revalidate();
    return { ok: true, data } as const;
  } catch (e) {
    return fail(e);
  }
}

/** Chi tiết phiếu: Sale Admin / Super Admin mọi phiếu; KTV chỉ phiếu của mình (giữ tiền hoặc mang tiền đến) */
export async function getRemittanceDetailAction(id: string): Promise<ActionResult<RemittanceDetail>> {
  try {
    const actor = await assertPermission("remit.manage", "remit.view_own");
    const parsed = z.uuid().safeParse(id);
    const r = parsed.success ? await getRemittanceDetail(db, parsed.data) : null;
    if (!r || (!can(actor.role, "remit.manage") && r.holderId !== actor.id && r.deliveredBy !== actor.id)) {
      throw new UserError("Không tìm thấy phiếu nộp tiền.", "NOT_FOUND");
    }
    return { ok: true, data: r };
  } catch (e) {
    return fail(e);
  }
}

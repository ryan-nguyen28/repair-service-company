"use server";

import { and, eq, inArray, notInArray } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/db";
import { moneyLine, request, requestAssignee } from "@/db/schema";
import { EMPLOYEE_EDITABLE, JOB_STATUS_LABEL, type JobStatus, requestCode } from "@/lib/constants";
import { AuthError, assertAdmin, assertUser } from "@/lib/session";
import {
  DONE_NEEDS_LINES,
  adminUpdateSchema,
  createRequestSchema,
  employeeUpdateSchema,
  fieldErrors,
  type MoneyLineInput,
} from "@/lib/validation";
import { resolveCustomerId } from "./customers";
import { areActiveEmployees } from "./users";

export type ActionResult<T = undefined> =
  | { ok: true; data: T }
  | { ok: false; error: string; fieldErrors?: Record<string, string> };

/** Lỗi nghiệp vụ — message an toàn để hiện cho người dùng */
class UserError extends Error {}

function fail(e: unknown): { ok: false; error: string; fieldErrors?: Record<string, string> } {
  if (e instanceof AuthError || e instanceof UserError) return { ok: false, error: e.message };
  if (e instanceof z.ZodError) {
    return {
      ok: false,
      error: e.issues[0]?.message ?? "Dữ liệu không hợp lệ",
      fieldErrors: fieldErrors(e),
    };
  }
  // Không lộ chi tiết lỗi nội bộ ra client
  console.error("[request-actions]", e);
  return { ok: false, error: "Có lỗi xảy ra, vui lòng thử lại." };
}

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

const CONFLICT = "Yêu cầu vừa được người khác cập nhật. Vui lòng tải lại trang rồi thử lại.";

type SyncMode =
  /** Admin: toàn quyền trên mọi khoản (thêm/sửa/xoá) */
  | { kind: "admin" }
  /** Employee: chỉ thêm/sửa/xoá khoản của chính mình */
  | { kind: "employee" };

/** Đồng bộ thu/chi. Trả về tổng số khoản của yêu cầu sau khi lưu. */
async function syncLines(
  tx: Tx,
  requestId: string,
  lines: MoneyLineInput[],
  userId: string,
  mode: SyncMode,
): Promise<number> {
  const all = await tx
    .select({
      id: moneyLine.id,
      kind: moneyLine.kind,
      amount: moneyLine.amount,
      note: moneyLine.note,
      source: moneyLine.source,
      createdBy: moneyLine.createdBy,
    })
    .from(moneyLine)
    .where(eq(moneyLine.requestId, requestId));

  // Phạm vi được phép đụng tới
  const scope = mode.kind === "admin" ? all : all.filter((l) => l.createdBy === userId);
  const byId = new Map(scope.map((l) => [l.id, l]));

  const keepIds = lines.flatMap((l) => (l.id ? [l.id] : []));
  if (new Set(keepIds).size !== keepIds.length) throw new UserError(CONFLICT);
  if (keepIds.some((id) => !byId.has(id))) {
    throw new UserError(
      mode.kind === "employee" && keepIds.some((id) => all.some((l) => l.id === id))
        ? "Bạn chỉ được sửa khoản thu/chi do chính mình nhập."
        : CONFLICT,
    );
  }

  // Admin: xoá được mọi khoản. Employee: chỉ khoản của chính mình (scope đã lọc),
  // và hàm gọi đã chặn khi yêu cầu không ở trạng thái Đợi/Đang làm.
  const removed = scope.filter((l) => !keepIds.includes(l.id));
  if (removed.length) {
    await tx.delete(moneyLine).where(
      and(
        eq(moneyLine.requestId, requestId),
        inArray(
          moneyLine.id,
          removed.map((l) => l.id),
        ),
      ),
    );
  }

  const now = new Date();
  for (const l of lines) {
    if (!l.id) continue;
    const old = byId.get(l.id)!;
    if (old.kind !== l.kind || old.amount !== l.amount || old.note !== l.note || old.source !== l.source) {
      await tx
        .update(moneyLine)
        .set({ kind: l.kind, amount: l.amount, note: l.note, source: l.source, updatedBy: userId, updatedAt: now })
        .where(eq(moneyLine.id, l.id));
    }
  }

  const fresh = lines.filter((l) => !l.id);
  if (fresh.length) {
    await tx.insert(moneyLine).values(
      fresh.map((l) => ({
        requestId,
        kind: l.kind,
        amount: l.amount,
        note: l.note,
        source: l.source,
        createdBy: userId,
        updatedBy: userId,
      })),
    );
  }

  return all.length - removed.length + fresh.length;
}

async function syncAssignees(tx: Tx, requestId: string, ids: string[], adminId: string) {
  await tx
    .delete(requestAssignee)
    .where(and(eq(requestAssignee.requestId, requestId), notInArray(requestAssignee.userId, ids)));
  await tx
    .insert(requestAssignee)
    .values(ids.map((userId) => ({ requestId, userId, assignedBy: adminId })))
    .onConflictDoNothing();
}

function revalidateAll() {
  revalidatePath("/", "layout");
}

/* ---------------- Admin ---------------- */

export async function createRequest(input: unknown): Promise<ActionResult<{ code: string }>> {
  try {
    const admin = await assertAdmin();
    const data = createRequestSchema.parse(input);
    if (!(await areActiveEmployees(data.assigneeIds))) {
      throw new UserError("Danh sách nhân viên được giao không hợp lệ");
    }

    const code = await db.transaction(async (tx) => {
      const customerId = await resolveCustomerId(tx, data.customer, admin.id, new Map());
      const [row] = await tx
        .insert(request)
        .values({
          workDate: data.workDate,
          customerId,
          location: data.location,
          description: data.description,
          status: data.status,
          cancelReason: data.status === "cancelled" ? data.cancelReason : null,
          createdBy: admin.id,
          updatedBy: admin.id,
        })
        .returning({ id: request.id, code: request.code });
      await syncAssignees(tx, row.id, data.assigneeIds, admin.id);
      return row.code;
    });

    revalidateAll();
    return { ok: true, data: { code: requestCode(code) } };
  } catch (e) {
    return fail(e);
  }
}

export async function adminUpdateRequest(id: unknown, input: unknown): Promise<ActionResult> {
  try {
    const admin = await assertAdmin();
    const requestId = z.uuid().parse(id);
    const data = adminUpdateSchema.parse(input);
    // Nhân viên giữ nguyên được phép (kể cả đã bị khoá); nhân viên mới thêm phải đang hoạt động
    const current = await db
      .select({ userId: requestAssignee.userId })
      .from(requestAssignee)
      .where(eq(requestAssignee.requestId, requestId));
    const added = data.assigneeIds.filter((uid) => !current.some((c) => c.userId === uid));
    if (added.length && !(await areActiveEmployees(added))) {
      throw new UserError("Danh sách nhân viên được giao không hợp lệ");
    }

    await db.transaction(async (tx) => {
      const customerId = await resolveCustomerId(tx, data.customer, admin.id, new Map());
      const updated = await tx
        .update(request)
        .set({
          workDate: data.workDate,
          customerId,
          location: data.location,
          description: data.description,
          status: data.status,
          cancelReason: data.status === "cancelled" ? data.cancelReason : null,
          version: data.version + 1,
          updatedBy: admin.id,
          updatedAt: new Date(),
        })
        .where(and(eq(request.id, requestId), eq(request.version, data.version)))
        .returning({ id: request.id });
      if (!updated.length) throw new UserError(CONFLICT);
      await syncAssignees(tx, requestId, data.assigneeIds, admin.id);
      await syncLines(tx, requestId, data.lines, admin.id, { kind: "admin" });
    });

    revalidateAll();
    return { ok: true, data: undefined };
  } catch (e) {
    return fail(e);
  }
}

/* ---------------- Employee ---------------- */

export async function employeeUpdateRequest(id: unknown, input: unknown): Promise<ActionResult> {
  try {
    const me = await assertUser();
    if (me.role !== "employee") throw new AuthError("Chỉ nhân viên được giao mới cập nhật được.");
    const requestId = z.uuid().parse(id);
    const data = employeeUpdateSchema.parse(input);

    await db.transaction(async (tx) => {
      const [current] = await tx
        .select({ status: request.status, version: request.version })
        .from(request)
        .innerJoin(
          requestAssignee,
          and(eq(requestAssignee.requestId, request.id), eq(requestAssignee.userId, me.id)),
        )
        .where(eq(request.id, requestId))
        .for("update", { of: request });
      if (!current) throw new UserError("Không tìm thấy yêu cầu");
      if (current.version !== data.version) throw new UserError(CONFLICT);
      if (!EMPLOYEE_EDITABLE.includes(current.status as JobStatus)) {
        throw new UserError(
          `Yêu cầu đang ở trạng thái "${JOB_STATUS_LABEL[current.status as JobStatus]}", không thể sửa.`,
        );
      }

      const total = await syncLines(tx, requestId, data.lines, me.id, { kind: "employee" });
      if (data.status === "done" && total === 0) throw new UserError(DONE_NEEDS_LINES);
      await tx
        .update(request)
        .set({
          status: data.status,
          cancelReason: data.status === "cancelled" ? data.cancelReason : null,
          version: data.version + 1,
          updatedBy: me.id,
          updatedAt: new Date(),
        })
        .where(eq(request.id, requestId));
    });

    revalidateAll();
    return { ok: true, data: undefined };
  } catch (e) {
    return fail(e);
  }
}


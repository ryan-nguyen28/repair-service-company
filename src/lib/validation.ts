import { z } from "zod";
import { JOB_STATUSES } from "./constants";

/** Giới hạn trên cho 1 khoản tiền: 1.000 tỷ VND */
export const MAX_AMOUNT = 1_000_000_000_000;
export const MAX_LINES = 100;
export const DONE_NEEDS_LINES = "Cần ít nhất 1 khoản thu/chi trước khi chuyển sang Hoàn thành";
export const MAX_ASSIGNEES = 20;

export const isoDateSchema = z
  .string({ error: "Chọn ngày" })
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Ngày không hợp lệ")
  .refine((s) => {
    const d = new Date(`${s}T00:00:00Z`);
    return !Number.isNaN(d.getTime()) && d.toISOString().startsWith(s);
  }, "Ngày không hợp lệ")
  .refine((s) => s >= "2000-01-01" && s <= "2100-12-31", "Ngày ngoài phạm vi cho phép");

export const customerRefSchema = z.union([
  z.object({ id: z.uuid() }),
  z.object({
    newName: z.string().trim().min(1, "Nhập tên khách hàng").max(120, "Tên khách hàng quá dài"),
  }),
], { error: "Chọn khách hàng" });
export type CustomerRef = z.infer<typeof customerRefSchema>;

const optionalText = (max: number, label: string) =>
  z
    .string()
    .trim()
    .max(max, `${label} quá dài`)
    .nullish()
    .transform((v) => (v ? v : null));

/** Một khoản thu/chi. id có = sửa khoản cũ; không có = khoản mới. */
export const moneyLineSchema = z
  .object({
    id: z.uuid().optional(),
    kind: z.enum(["income", "expense"], { error: "Chọn Thu hoặc Chi" }),
    amount: z
      .number({ error: "Nhập số tiền" })
      .int("Số tiền phải là số nguyên")
      .min(1, "Số tiền phải lớn hơn 0")
      .max(MAX_AMOUNT, "Số tiền vượt giới hạn"),
    note: optionalText(500, "Chú thích"),
    source: optionalText(200, "Nguồn chi"),
  })
  .superRefine((l, ctx) => {
    if (l.kind === "expense" && !l.source) {
      ctx.addIssue({ code: "custom", path: ["source"], message: "Khoản chi phải ghi rõ nguồn chi" });
    }
  })
  .transform((l) => (l.kind === "income" ? { ...l, source: null } : l));
export type MoneyLineInput = z.infer<typeof moneyLineSchema>;

const statusPart = {
  status: z.enum(JOB_STATUSES, { error: "Trạng thái không hợp lệ" }),
  cancelReason: optionalText(500, "Lý do hủy"),
};

function checkStatusRules(
  v: { status: string; cancelReason: string | null; lines?: unknown[] },
  ctx: z.RefinementCtx,
) {
  if (v.status === "cancelled" && !v.cancelReason) {
    ctx.addIssue({ code: "custom", path: ["cancelReason"], message: "Nhập lý do hủy" });
  }
  if (v.status === "done" && v.lines && v.lines.length === 0) {
    ctx.addIssue({
      code: "custom",
      path: ["lines"],
      message: DONE_NEEDS_LINES,
    });
  }
}

/** Thông tin yêu cầu (Admin tạo/sửa) — không gồm thu/chi */
export const requestInfoSchema = z.object({
  workDate: isoDateSchema,
  customer: customerRefSchema,
  location: z.string().trim().min(1, "Nhập địa điểm").max(200, "Địa điểm quá dài"),
  description: z.string().trim().min(1, "Nhập nội dung công việc").max(2000, "Nội dung quá dài"),
  assigneeIds: z
    .array(z.string().min(1).max(64))
    .min(1, "Chọn ít nhất 1 nhân viên")
    .max(MAX_ASSIGNEES, `Tối đa ${MAX_ASSIGNEES} nhân viên`)
    .transform((ids) => [...new Set(ids)]),
});

export const createRequestSchema = requestInfoSchema
  .extend(statusPart)
  .superRefine((v, ctx) => {
    checkStatusRules(v, ctx);
    if (v.status === "done") {
      ctx.addIssue({ code: "custom", path: ["status"], message: "Yêu cầu mới chưa thể Hoàn thành" });
    }
  });
export type CreateRequestInput = z.infer<typeof createRequestSchema>;

const linesPart = {
  lines: z.array(moneyLineSchema).max(MAX_LINES, `Tối đa ${MAX_LINES} khoản`),
  version: z.number().int().min(1),
};

/** Employee cập nhật: trạng thái + thu/chi */
/**
 * Employee cập nhật: trạng thái + thu/chi CỦA CHÍNH MÌNH.
 * Rule "Hoàn thành cần ≥ 1 khoản" tính trên toàn bộ khoản của yêu cầu → kiểm ở server.
 */
export const employeeUpdateSchema = z
  .object({ ...statusPart, ...linesPart })
  .superRefine((v, ctx) => checkStatusRules({ ...v, lines: undefined }, ctx));
export type EmployeeUpdateInput = z.infer<typeof employeeUpdateSchema>;

/** Admin cập nhật: toàn bộ */
export const adminUpdateSchema = requestInfoSchema
  .extend({ ...statusPart, ...linesPart })
  .superRefine(checkStatusRules);
export type AdminUpdateInput = z.infer<typeof adminUpdateSchema>;

/** Chuẩn hoá tên khách hàng để chống trùng: "  Anh  Ba " → "anh ba" */
export function customerKey(name: string): string {
  return name.normalize("NFC").trim().replace(/\s+/g, " ").toLowerCase();
}

export function cleanName(name: string): string {
  return name.normalize("NFC").trim().replace(/\s+/g, " ");
}

/** Lỗi đầu tiên theo từng field (path[0]) — để hiển thị dưới ô nhập */
export function fieldErrors(error: z.ZodError): Record<string, string> {
  const out: Record<string, string> = {};
  for (const i of error.issues) {
    const key = i.path.map(String).join(".");
    if (key && !out[key]) out[key] = i.message;
  }
  return out;
}

import { z } from "zod";
import { ASSIGNABLE_ROLES } from "@/lib/roles";
import { isoDateSchema, nameSchema, passwordSchema, phoneSchema } from "./common";

export const WORK_STATUS = ["active", "absent"] as const;
export type WorkStatus = (typeof WORK_STATUS)[number];
export const WORK_STATUS_LABEL: Record<WorkStatus, string> = {
  active: "Đang hoạt động",
  absent: "Đang vắng mặt",
};

const profileFields = {
  name: nameSchema("họ tên"),
  phone: phoneSchema,
  email: z
    .string()
    .trim()
    .toLowerCase()
    .max(254)
    .transform((v) => v || null)
    .pipe(z.email("Email không hợp lệ").nullable()),
  joinedAt: isoDateSchema.nullable(),
  workStatus: z.enum(WORK_STATUS),
  absentFrom: isoDateSchema.nullable(),
  absentTo: isoDateSchema.nullable(),
};

function absenceRule<T extends { workStatus: WorkStatus; absentFrom: string | null; absentTo: string | null }>(
  v: T,
  ctx: z.RefinementCtx,
) {
  if (v.workStatus !== "absent") return;
  if (!v.absentFrom) ctx.addIssue({ code: "custom", path: ["absentFrom"], message: "Chọn ngày bắt đầu vắng mặt" });
  if (!v.absentTo) ctx.addIssue({ code: "custom", path: ["absentTo"], message: "Chọn ngày kết thúc vắng mặt" });
  if (v.absentFrom && v.absentTo && v.absentFrom > v.absentTo) {
    ctx.addIssue({ code: "custom", path: ["absentTo"], message: "Ngày kết thúc phải sau ngày bắt đầu" });
  }
}

function normalizeAbsence<T extends { workStatus: WorkStatus; absentFrom: string | null; absentTo: string | null }>(v: T): T {
  return v.workStatus === "active" ? { ...v, absentFrom: null, absentTo: null } : v;
}

export const createUserSchema = z
  .object({ ...profileFields, role: z.enum(ASSIGNABLE_ROLES, "Chọn vai trò"), password: passwordSchema })
  .superRefine(absenceRule)
  .transform(normalizeAbsence);
export type CreateUserInput = z.input<typeof createUserSchema>;

export const updateUserSchema = z
  .object({ ...profileFields, role: z.enum(ASSIGNABLE_ROLES, "Chọn vai trò").nullable() })
  .superRefine(absenceRule)
  .transform(normalizeAbsence);
export type UpdateUserInput = z.input<typeof updateUserSchema>;

export const resetPasswordSchema = z.object({ password: passwordSchema });

export const userFiltersSchema = z.object({
  q: z.string().trim().max(100).optional().catch(undefined),
  status: z.enum(["active", "absent", "locked"]).optional().catch(undefined),
  role: z.enum(["super_admin", "sale_admin", "technician"]).optional().catch(undefined),
});
export type UserFilters = z.infer<typeof userFiltersSchema>;

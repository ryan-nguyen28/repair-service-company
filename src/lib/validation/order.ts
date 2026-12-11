import { z } from "zod";
import {
  CHANNELS,
  DEVICE_TYPES,
  MAX_AMOUNT,
  MAX_ASSIGNEES,
  ORDER_STATUSES,
  PAYMENT_METHODS,
  SERVICE_MODES,
  SERVICE_TYPES,
  URGENCY,
  keysOf,
} from "@/lib/orders";
import { cleanText, isoDateSchema, nameSchema, optText, phoneSchema } from "./common";


const uuid = z.uuid("Giá trị không hợp lệ");

/** Khu vực: chọn có sẵn hoặc tạo mới ngay trong form */
export const areaRefSchema = z.discriminatedUnion("mode", [
  z.object({ mode: z.literal("saved"), id: uuid }),
  z.object({ mode: z.literal("new"), newName: nameSchema("tên khu vực", 80) }),
]);
export type AreaRef = z.input<typeof areaRefSchema>;

/** Địa chỉ: chọn địa chỉ đã lưu của khách hoặc nhập mới */
export const addressRefSchema = z.discriminatedUnion("mode", [
  z.object({ mode: z.literal("saved"), id: uuid }),
  z.object({
    mode: z.literal("new"),
    text: nameSchema("địa chỉ", 300),
    area: areaRefSchema.nullable(),
  }),
]);

/** Thiết bị: chọn thiết bị đã lưu của khách hoặc nhập mới */
export const deviceRefSchema = z.discriminatedUnion("mode", [
  z.object({ mode: z.literal("saved"), id: uuid }),
  z.object({
    mode: z.literal("new"),
    deviceType: z.enum(keysOf(DEVICE_TYPES), "Chọn loại thiết bị"),
    brand: optText(60, "Hãng"),
    model: optText(80, "Model"),
  }),
]);

/** "2026-12-09T14:30" giờ VN */
const localDateTime = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/, "Thời gian không hợp lệ");

export const orderInfoSchema = z.object({
  phone: phoneSchema,
  customerName: nameSchema("tên khách", 120),
  /** BUG-001: địa chỉ luôn bắt buộc */
  address: addressRefSchema.nullish().refine((v) => v != null, "Nhập địa chỉ").transform((v) => v!),
  device: deviceRefSchema,
  serviceType: z.enum(keysOf(SERVICE_TYPES), "Chọn loại dịch vụ"),
  issueDescription: nameSchema("mô tả lỗi", 2000),
  urgency: z.enum(keysOf(URGENCY), "Chọn mức độ"),
  serviceMode: z.enum(keysOf(SERVICE_MODES), "Chọn hình thức"),
  appointmentAt: localDateTime.nullable(),
  channel: z.enum(keysOf(CHANNELS), "Chọn kênh tiếp nhận"),
});
export type OrderInfoInput = z.input<typeof orderInfoSchema>;

const reasonSchema = z.string().transform(cleanText).pipe(z.string().max(500, "Tối đa 500 ký tự"));

export const updateOrderInfoSchema = orderInfoSchema.extend({
  version: z.number().int(),
  reason: reasonSchema.pipe(z.string().min(1, "Nhập lý do sửa đơn")),
});

const userIdsSchema = z
  .array(z.string().min(1).max(64))
  .max(MAX_ASSIGNEES, `Tối đa ${MAX_ASSIGNEES} KTV cho 1 đơn`)
  .transform((ids) => [...new Set(ids)]);

export const changeStatusSchema = z.object({
  status: z.enum(ORDER_STATUSES, "Chọn trạng thái"),
  reason: reasonSchema,
  version: z.number().int(),
  /** BUG-001: chọn KTV ngay khi chuyển sang "Đã giao việc" (chỉ dùng với status = assigned) */
  userIds: userIdsSchema.optional(),
});

export const assignSchema = z.object({
  userIds: userIdsSchema,
  version: z.number().int(),
});

export const moneyLineSchema = z
  .object({
    id: uuid.optional(),
    kind: z.enum(["income", "expense"], "Chọn Thu hoặc Chi"),
    amount: z
      .number("Nhập số tiền")
      .int("Số tiền phải là số nguyên")
      .positive("Số tiền phải lớn hơn 0")
      .max(MAX_AMOUNT, "Số tiền quá lớn"),
    note: optText(300, "Ghi chú"),
    /** SA-207: bắt buộc với Thu, không có mặc định; Chi luôn null */
    paymentMethod: z.enum(keysOf(PAYMENT_METHODS), "Chọn hình thức Thu").nullish(),
    /**
     * EPIC 4: người cầm tiền (chỉ Sale Admin chọn; KTV nhập luôn là chính mình).
     * null = Công ty; không gửi = giữ người cũ khi sửa.
     */
    holderId: z.string().min(1).max(64).nullable().optional(),
  })
  .superRefine((l, ctx) => {
    if (l.kind === "income" && !l.paymentMethod) {
      ctx.addIssue({ code: "custom", path: ["paymentMethod"], message: "Chọn hình thức Thu" });
    }
  })
  .transform((l) => ({ ...l, paymentMethod: l.kind === "income" ? l.paymentMethod! : null }));
export const saveMoneySchema = z.object({
  lines: z.array(moneyLineSchema).max(100, "Tối đa 100 khoản"),
});
export type MoneyLineInput = z.input<typeof moneyLineSchema>;

export const noteSchema = z.object({
  body: z.string().trim().min(1, "Nhập nội dung ghi chú").max(2000, "Tối đa 2000 ký tự"),
});

export const orderFiltersSchema = z.object({
  q: z.string().trim().max(100).optional().catch(undefined),
  status: z.enum(ORDER_STATUSES).optional().catch(undefined),
  /** Lọc nhanh: đơn đang mở (chưa Hoàn thành/Hủy) */
  open: z.literal("1").optional().catch(undefined),
  createdFrom: isoDateSchema.optional().catch(undefined),
  createdTo: isoDateSchema.optional().catch(undefined),
  apptFrom: isoDateSchema.optional().catch(undefined),
  apptTo: isoDateSchema.optional().catch(undefined),
  assignee: z.string().max(64).optional().catch(undefined),
  area: z.uuid().optional().catch(undefined),
  serviceType: z.enum(keysOf(SERVICE_TYPES)).optional().catch(undefined),
  channel: z.enum(keysOf(CHANNELS)).optional().catch(undefined),
  urgency: z.enum(keysOf(URGENCY)).optional().catch(undefined),
  page: z.coerce.number().int().min(1).max(10_000).optional().catch(undefined),
});
export type OrderFilters = z.infer<typeof orderFiltersSchema>;

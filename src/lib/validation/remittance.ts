import { z } from "zod";
import { REMIT_METHODS, keysOf } from "@/lib/orders";
import { isoDateSchema, optText } from "./common";

const userId = z.string().min(1).max(64);

/**
 * SA-402: nhận tiền KTV. Mỗi item = 1 KTV giữ tiền, kèm đúng danh sách khoản + số tiền mà Sale Admin đang thấy
 * → server từ chối nếu đã có khoản mới / khoản bị sửa (không xác nhận số khác số đang đếm).
 */
export const createRemittanceSchema = z.object({
  items: z
    .array(
      z.object({
        holderId: userId,
        lineIds: z.array(z.uuid()).min(1).max(5000),
        amount: z.number().int(),
      }),
    )
    .min(1, "Chọn ít nhất 1 KTV")
    .max(50),
  deliveredBy: z.string("Chọn người mang tiền đến").min(1, "Chọn người mang tiền đến").max(64),
  method: z.enum(keysOf(REMIT_METHODS), "Chọn hình thức nộp"),
  note: optText(300, "Ghi chú"),
});

export const cancelRemittanceSchema = z.object({
  reason: z.string().trim().min(1, "Nhập lý do huỷ phiếu").max(500, "Lý do tối đa 500 ký tự"),
});

/** Bộ lọc trang Nộp tiền / Sổ tiền KTV (đọc từ URL — giá trị sai thì bỏ qua) */
export const remitFiltersSchema = z.object({
  from: isoDateSchema.optional().catch(undefined),
  to: isoDateSchema.optional().catch(undefined),
  ktv: z.string().max(64).optional().catch(undefined),
  /** Lịch sử phiếu: gồm cả phiếu đã huỷ */
  cancelled: z.literal("1").optional().catch(undefined),
  /** Bảng theo dõi: ngày / tháng / năm */
  view: z.enum(["day", "month", "year"]).optional().catch(undefined),
  page: z.coerce.number().int().min(1).max(10_000).optional().catch(undefined),
});
export type RemitFilters = z.infer<typeof remitFiltersSchema>;

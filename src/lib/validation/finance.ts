import { z } from "zod";
import { PAYMENT_METHODS, keysOf } from "@/lib/orders";
import { isoDateSchema } from "./common";

/** SA-301: bộ lọc dashboard tài chính (đọc từ URL — giá trị sai thì bỏ qua) */
export const financeFiltersSchema = z.object({
  from: isoDateSchema.optional().catch(undefined),
  to: isoDateSchema.optional().catch(undefined),
  /** KTV phụ trách đơn */
  technician: z.string().max(64).optional().catch(undefined),
  /** Tên hoặc SĐT khách */
  customer: z.string().trim().max(100).optional().catch(undefined),
  /** Hình thức Thu — khi lọc thì chỉ tính khoản Thu theo hình thức đó */
  method: z.enum(keysOf(PAYMENT_METHODS)).optional().catch(undefined),
  page: z.coerce.number().int().min(1).max(10_000).optional().catch(undefined),
  /** SA-303: trang của bảng "Theo khách hàng" */
  cpage: z.coerce.number().int().min(1).max(10_000).optional().catch(undefined),
});
export type FinanceFilters = z.infer<typeof financeFiltersSchema>;

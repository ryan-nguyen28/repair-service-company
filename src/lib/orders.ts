/** Hằng số & luật nghiệp vụ đơn dịch vụ (EPIC 2) — dùng chung client + server */

export const ORDER_STATUSES = ["new", "assigned", "postponed", "done", "cancelled"] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];
export const ORDER_STATUS_LABEL: Record<OrderStatus, string> = {
  new: "Mới",
  assigned: "Đã giao việc",
  postponed: "Hoãn",
  done: "Hoàn thành",
  cancelled: "Hủy",
};

/** Danh mục fix cứng — sau này Super Admin cấu hình */
export const SERVICE_TYPES = {
  repair: "Sửa chữa",
  maintenance: "Bảo trì / vệ sinh",
  install: "Lắp đặt",
  inspect: "Kiểm tra / báo giá",
  warranty: "Bảo hành",
} as const;
export const DEVICE_TYPES = {
  air_conditioner: "Máy lạnh",
  fridge: "Tủ lạnh",
  washer: "Máy giặt",
  tv: "Tivi",
  water_heater: "Máy nước nóng",
  microwave: "Lò vi sóng",
  kitchen: "Bếp / nồi điện",
  other: "Khác",
} as const;
export const CHANNELS = {
  hotline: "Hotline",
  zalo: "Zalo",
  facebook: "Facebook",
  website: "Website",
  walk_in: "Khách đến cửa hàng",
  other: "Khác",
} as const;
export const URGENCY = { normal: "Thường", urgent: "Gấp" } as const;
export const SERVICE_MODES = { onsite: "Sửa tại nhà", workshop: "Nhận máy về xưởng" } as const;
export const MONEY_KIND_LABEL = { income: "Thu", expense: "Chi" } as const;

/** SA-207: hình thức Thu — bắt buộc chọn, không có mặc định */
export const PAYMENT_METHODS = { debt: "Công nợ", direct: "Thanh toán trực tiếp" } as const;
export type PaymentMethod = keyof typeof PAYMENT_METHODS;

/* ---------- EPIC 4: đối soát tiền KTV ---------- */

/**
 * Hình thức Thu mà tiền đi qua tay KTV (phải nộp lại công ty).
 * Quy ước hiện tại: "Thanh toán trực tiếp" = tiền mặt / CK vào TK cá nhân KTV.
 * Sau này thêm hình thức không qua tay KTV (vd: CK vào TK công ty) → thêm vào PAYMENT_METHODS với giá trị false.
 * (Nhớ sửa CHECK money_line_holder_check trong DB cho khớp.)
 */
export const CASH_VIA_TECHNICIAN: Record<PaymentMethod, boolean> = { debt: false, direct: true };

/** Khoản có người cầm tiền: Chi (người ứng) hoặc Thu theo hình thức qua tay KTV */
export function isCashLine(l: { kind: string; paymentMethod: string | null }): boolean {
  if (l.kind === "expense") return true;
  return l.kind === "income" && l.paymentMethod !== null && CASH_VIA_TECHNICIAN[l.paymentMethod as PaymentMethod] === true;
}
export const CASH_METHODS = (Object.keys(CASH_VIA_TECHNICIAN) as PaymentMethod[]).filter((m) => CASH_VIA_TECHNICIAN[m]);

/** Hình thức KTV nộp tiền về công ty */
export const REMIT_METHODS = { cash: "Tiền mặt", transfer: "Chuyển khoản" } as const;
export type RemitMethod = keyof typeof REMIT_METHODS;

/**
 * Hạn nộp: hết ngày ghi nhận khoản (giờ VN). Đã build sẵn nhưng TẮT — chưa áp dụng quy định hạn nộp.
 * Bật: đổi thành true → khoản chưa nộp quá hạn hiện nhãn "Quá hạn".
 */
export const REMIT_DEADLINE_ENABLED = false;
export function remitDueAt(recordedAt: Date | string): Date {
  return new Date(vnDayStart(vnDate(recordedAt)).getTime() + 86_400_000);
}
export function isRemitOverdue(recordedAt: Date | string, now = new Date()): boolean {
  return REMIT_DEADLINE_ENABLED && remitDueAt(recordedAt).getTime() <= now.getTime();
}

export type ServiceType = keyof typeof SERVICE_TYPES;
export type DeviceType = keyof typeof DEVICE_TYPES;
export type Channel = keyof typeof CHANNELS;
export type Urgency = keyof typeof URGENCY;
export type ServiceMode = keyof typeof SERVICE_MODES;
export type MoneyKind = keyof typeof MONEY_KIND_LABEL;

export const keysOf = <T extends Record<string, string>>(o: T) => Object.keys(o) as [keyof T & string, ...(keyof T & string)[]];

/** SA-204: tối đa 2 KTV */
export const MAX_ASSIGNEES = 2;
export const MAX_AMOUNT = 1_000_000_000_000;

/** Đơn đã chốt: không giao việc, không sửa Thu/Chi (chỉ Sale Admin mở lại) */
export function isClosed(status: OrderStatus): boolean {
  return status === "done" || status === "cancelled";
}

/** Cần lý do khi đổi trạng thái? (Hoãn/Hủy — SA-203; mở lại đơn Hoàn thành/Hủy — SA-206) */
export function statusNeedsReason(from: OrderStatus, to: OrderStatus): boolean {
  return to === "postponed" || to === "cancelled" || isClosed(from);
}

/** Kiểm tra đổi trạng thái. Trả thông báo lỗi hoặc null. */
export function checkStatusChange(
  from: OrderStatus,
  to: OrderStatus,
  ctx: { assigneeCount: number; incomeCount: number; reason: string },
): { field: "status" | "reason"; message: string } | null {
  if (from === to) return { field: "status", message: "Trạng thái không thay đổi" };
  if (to === "assigned" && ctx.assigneeCount === 0)
    return { field: "status", message: "Cần giao ít nhất 1 KTV trước khi chuyển sang Đã giao việc" };
  if (to === "done" && ctx.incomeCount === 0)
    return { field: "status", message: "Đơn phải có ít nhất 1 khoản Thu mới được Hoàn thành" };
  if (statusNeedsReason(from, to) && !ctx.reason.trim())
    return {
      field: "reason",
      message: isClosed(from)
        ? `Mở lại đơn đang "${ORDER_STATUS_LABEL[from]}" bắt buộc có ghi chú (vd: bảo hành)`
        : `Chuyển sang "${ORDER_STATUS_LABEL[to]}" bắt buộc có lý do`,
    };
  return null;
}

/**
 * SA-206: Chi bắt buộc ghi chú; có > 1 khoản Thu thì từ khoản Thu thứ 2 (theo thứ tự nhập) phải có ghi chú.
 * `lines` theo thứ tự nhập. Trả index các dòng thiếu ghi chú kèm thông báo.
 */
export function checkLineNotes(lines: { kind: MoneyKind; note: string | null }[]): Map<number, string> {
  const errors = new Map<number, string>();
  let incomeSeen = 0;
  lines.forEach((l, i) => {
    const hasNote = Boolean(l.note?.trim());
    if (l.kind === "expense" && !hasNote) errors.set(i, "Khoản Chi bắt buộc có ghi chú");
    if (l.kind === "income") {
      incomeSeen += 1;
      if (incomeSeen >= 2 && !hasNote) errors.set(i, "Từ khoản Thu thứ 2 trở đi bắt buộc có ghi chú");
    }
  });
  return errors;
}

export function sumLines(lines: { kind: MoneyKind; amount: number | null }[]) {
  let income = 0;
  let expense = 0;
  for (const l of lines) {
    if (l.kind === "income") income += l.amount ?? 0;
    else expense += l.amount ?? 0;
  }
  return { income, expense, net: income - expense };
}

/* ---------- Ngày giờ theo giờ VN (UTC+7, không có DST) ---------- */
const VN_OFFSET_MS = 7 * 60 * 60 * 1000;

/** "2026-12-09T14:30" (giờ VN, từ input datetime-local) → Date */
export function vnLocalToDate(local: string): Date {
  return new Date(`${local}:00+07:00`);
}
/** Date → "2026-12-09T14:30" theo giờ VN (cho input datetime-local) */
export function dateToVnLocal(d: Date | string): string {
  return new Date(new Date(d).getTime() + VN_OFFSET_MS).toISOString().slice(0, 16);
}
/** Mốc đầu ngày VN của "2026-12-09" */
export function vnDayStart(isoDate: string): Date {
  return new Date(`${isoDate}T00:00:00+07:00`);
}
/** Ngày VN (yyyy-mm-dd) của 1 thời điểm */
export function vnDate(d: Date | string): string {
  return dateToVnLocal(d).slice(0, 10);
}

/** SA-202: tô màu đơn gấp / hẹn hôm nay / quá hạn */
export function orderFlags(o: { urgency: string; status: OrderStatus; appointmentAt: Date | string | null }, now: Date) {
  const open = !isClosed(o.status);
  const appt = o.appointmentAt ? new Date(o.appointmentAt) : null;
  return {
    urgent: o.urgency === "urgent" && open,
    overdue: Boolean(open && appt && appt < now),
    today: Boolean(open && appt && appt >= now && vnDate(appt) === vnDate(now)),
  };
}

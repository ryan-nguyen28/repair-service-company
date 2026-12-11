/**
 * Chuẩn hoá SĐT Việt Nam: bỏ khoảng trắng/dấu chấm/gạch, +84/84 → 0.
 * Hợp lệ: bắt đầu bằng 0, đủ 10 số. Trả null nếu không hợp lệ.
 */
export function normalizePhone(raw: string): string | null {
  let s = raw.replace(/[\s.\-()]/g, "");
  if (s.startsWith("+84")) s = "0" + s.slice(3);
  else if (/^84\d{9}$/.test(s)) s = "0" + s.slice(2);
  return /^0\d{9}$/.test(s) ? s : null;
}

/** 0901234567 → "0901 234 567" */
export function formatPhone(phone: string): string {
  return /^\d{10}$/.test(phone) ? `${phone.slice(0, 4)} ${phone.slice(4, 7)} ${phone.slice(7)}` : phone;
}

/** Email giả cho nhân viên không có email (Better Auth bắt buộc email). Domain .invalid không gửi được. */
export function placeholderEmail(phone: string): string {
  return `${phone}@users.invalid`;
}

export function isPlaceholderEmail(email: string): boolean {
  return email.endsWith("@users.invalid");
}

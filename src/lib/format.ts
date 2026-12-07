const vnd = new Intl.NumberFormat("vi-VN");

/** 1500000 → "1.500.000 ₫" */
export function formatVnd(n: number): string {
  return `${vnd.format(n)} ₫`;
}

/** 1500000 → "1.500.000" (dùng trong ô nhập) */
export function formatNumber(n: number): string {
  return vnd.format(n);
}

/** "1.500.000" / "1,500,000" / "1500000" → 1500000; rỗng → null */
export function parseAmount(raw: string): number | null {
  const digits = raw.replace(/\D/g, "");
  if (!digits) return null;
  return Number(digits);
}

/** "2026-12-05" → "05/12/2026" */
export function formatDate(iso: string): string {
  const [y, m, d] = iso.split("-");
  return `${d}/${m}/${y}`;
}

export function formatDateTime(d: Date | string): string {
  return new Intl.DateTimeFormat("vi-VN", {
    dateStyle: "short",
    timeStyle: "short",
    timeZone: "Asia/Ho_Chi_Minh",
  }).format(new Date(d));
}

/** Ngày hôm nay theo giờ VN, dạng yyyy-mm-dd */
export function todayIso(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Ho_Chi_Minh" }).format(new Date());
}

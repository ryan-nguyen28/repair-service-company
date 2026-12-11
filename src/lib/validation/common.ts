import { z } from "zod";
import { normalizePhone } from "@/lib/phone";

export const isoDateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Ngày không hợp lệ");

export const phoneSchema = z
  .string()
  .trim()
  .transform((v, ctx) => {
    const p = normalizePhone(v);
    if (!p) {
      ctx.addIssue({ code: "custom", message: "SĐT phải bắt đầu bằng 0 và đủ 10 số" });
      return z.NEVER;
    }
    return p;
  });

export const passwordSchema = z
  .string()
  .min(8, "Mật khẩu tối thiểu 8 ký tự")
  .max(128, "Mật khẩu tối đa 128 ký tự");

/** Gộp khoảng trắng thừa */
export function cleanText(s: string): string {
  return s.trim().replace(/\s+/g, " ");
}

/** Khoá so khớp không phân biệt hoa thường/khoảng trắng (dedupe danh mục) */
export function textKey(s: string): string {
  return cleanText(s).toLocaleLowerCase("vi");
}

export const nameSchema = (label: string, max = 120) =>
  z
    .string()
    .transform(cleanText)
    .pipe(z.string().min(1, `Nhập ${label}`).max(max, `${label} tối đa ${max} ký tự`));

/** Chuỗi tuỳ chọn: gộp khoảng trắng, rỗng → null */
export const optText = (max: number, label: string) =>
  z
    .string()
    .nullish()
    .transform((v) => cleanText(v ?? ""))
    .pipe(z.string().max(max, `${label} tối đa ${max} ký tự`))
    .transform((v) => v || null);

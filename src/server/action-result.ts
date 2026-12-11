import "server-only";
import { AuthError } from "@/lib/session";
import { UserError } from "@/server/errors";

export type ActionResult<T = undefined> =
  | { ok: true; data: T }
  | {
      ok: false;
      error: string;
      code?: "FORBIDDEN" | "UNAUTHENTICATED" | "CONFLICT" | "NOT_FOUND";
      fieldErrors?: Record<string, string>;
    };

/** Chuyển lỗi thành kết quả trả về client. Lỗi hệ thống không lộ chi tiết. */
export function fail(e: unknown): ActionResult<never> {
  if (e instanceof UserError) return { ok: false, error: e.message, code: e.code, fieldErrors: e.fieldErrors };
  if (e instanceof AuthError) return { ok: false, error: e.message, code: e.code };
  console.error(e);
  return { ok: false, error: "Có lỗi xảy ra, vui lòng thử lại." };
}

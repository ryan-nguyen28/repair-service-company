import { eq, sql } from "drizzle-orm";
import type { DB } from "@/db/client";
import { session, user } from "@/db/schema";
import { normalizePhone } from "@/lib/phone";

/** SA-101: sai 5 lần liên tiếp → khoá tạm 15 phút */
export const MAX_FAILED_LOGINS = 5;
export const LOCK_MINUTES = 15;
/** SA-101: không "Ghi nhớ" → hết hạn sau 8h không hoạt động; có → 30 ngày */
export const IDLE_TIMEOUT_MS = 8 * 60 * 60 * 1000;
export const REMEMBER_SECONDS = 30 * 24 * 60 * 60;
/** Không ghi DB mỗi request: chỉ cập nhật "lần hoạt động cuối" khi cách lần trước > 5 phút */
const TOUCH_INTERVAL_MS = 5 * 60 * 1000;

/** identifier = email hoặc SĐT (đã/ chưa chuẩn hoá) → user để tính khoá tạm */
export async function findLoginUser(db: DB, identifier: string) {
  const id = identifier.trim().toLowerCase();
  const where = id.includes("@")
    ? eq(user.email, id)
    : (() => {
        const phone = normalizePhone(id);
        return phone ? eq(user.username, phone) : null;
      })();
  if (!where) return null;
  const [row] = await db
    .select({ id: user.id, lockedUntil: user.lockedUntil })
    .from(user)
    .where(where)
    .limit(1);
  return row ?? null;
}

/** Số phút còn bị khoá; 0 = không khoá */
export function lockMinutesLeft(lockedUntil: Date | null, now: Date): number {
  if (!lockedUntil || lockedUntil <= now) return 0;
  return Math.ceil((lockedUntil.getTime() - now.getTime()) / 60_000);
}

/** Ghi nhận 1 lần sai. Atomic (1 câu UPDATE) nên an toàn khi nhiều request cùng lúc. */
export async function recordLoginFailure(db: DB, userId: string, now: Date) {
  const lockUntil = new Date(now.getTime() + LOCK_MINUTES * 60_000).toISOString();
  const [row] = await db
    .update(user)
    .set({
      failedLoginCount: sql`case when ${user.failedLoginCount} + 1 >= ${MAX_FAILED_LOGINS} then 0 else ${user.failedLoginCount} + 1 end`,
      lockedUntil: sql`case when ${user.failedLoginCount} + 1 >= ${MAX_FAILED_LOGINS} then ${lockUntil}::timestamptz else ${user.lockedUntil} end`,
    })
    .where(eq(user.id, userId))
    .returning({ failedLoginCount: user.failedLoginCount, lockedUntil: user.lockedUntil });
  return row;
}

export async function recordLoginSuccess(db: DB, userId: string) {
  await db
    .update(user)
    .set({ failedLoginCount: 0, lockedUntil: null })
    .where(eq(user.id, userId));
}

/** Gắn chính sách hết hạn cho phiên vừa tạo */
export async function applySessionPolicy(db: DB, sessionId: string, rememberMe: boolean, now: Date) {
  await db
    .update(session)
    .set({
      rememberMe,
      lastActiveAt: now,
      expiresAt: new Date(now.getTime() + (rememberMe ? REMEMBER_SECONDS * 1000 : IDLE_TIMEOUT_MS)),
    })
    .where(eq(session.id, sessionId));
}

/**
 * Gọi mỗi request đã đăng nhập. Phiên không "Ghi nhớ" mà quá 8h không hoạt động → xoá.
 * Trả false nếu phiên không còn hiệu lực.
 */
export async function touchSession(
  db: DB,
  s: { id: string; rememberMe: boolean; lastActiveAt: Date },
  now: Date,
): Promise<boolean> {
  const idle = now.getTime() - s.lastActiveAt.getTime();
  if (!s.rememberMe && idle > IDLE_TIMEOUT_MS) {
    await db.delete(session).where(eq(session.id, s.id));
    return false;
  }
  if (idle > TOUCH_INTERVAL_MS) {
    await db
      .update(session)
      .set(
        s.rememberMe
          ? { lastActiveAt: now }
          : { lastActiveAt: now, expiresAt: new Date(now.getTime() + IDLE_TIMEOUT_MS) },
      )
      .where(eq(session.id, s.id));
  }
  return true;
}

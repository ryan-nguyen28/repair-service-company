import "server-only";
import { eq } from "drizzle-orm";
import { headers } from "next/headers";
import { forbidden, redirect } from "next/navigation";
import { cache } from "react";
import { db } from "@/db";
import { session as sessionTable, user as userTable } from "@/db/schema";
import { auth } from "@/lib/auth";
import { can, isRole, type Permission, type Role } from "@/lib/roles";
import { touchSession } from "@/server/auth/login-policy";

export type CurrentUser = {
  id: string;
  name: string;
  phone: string | null;
  role: Role;
};

/**
 * Phiên thật từ DB (không chỉ dựa vào cookie). Cache trong 1 request.
 * Chặn: tài khoản bị khoá, vai trò lạ, phiên quá 8h không hoạt động.
 */
export const getCurrentUser = cache(async (): Promise<CurrentUser | null> => {
  const s = await auth.api.getSession({ headers: await headers() });
  if (!s) return null;
  const [row] = await db
    .select({
      sessionId: sessionTable.id,
      rememberMe: sessionTable.rememberMe,
      lastActiveAt: sessionTable.lastActiveAt,
      name: userTable.name,
      phone: userTable.username,
      role: userTable.role,
      banned: userTable.banned,
    })
    .from(sessionTable)
    .innerJoin(userTable, eq(userTable.id, sessionTable.userId))
    .where(eq(sessionTable.id, s.session.id));
  if (!row || row.banned || !isRole(row.role)) return null;
  const alive = await touchSession(
    db,
    { id: row.sessionId, rememberMe: row.rememberMe, lastActiveAt: row.lastActiveAt },
    new Date(),
  );
  if (!alive) return null;
  return { id: s.user.id, name: row.name, phone: row.phone, role: row.role };
});

/** Page/layout: chưa đăng nhập → /login */
export async function requireUser(): Promise<CurrentUser> {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  return user;
}

/** Page/layout: không có quyền → trang 403 */
export async function requirePermission(permission: Permission): Promise<CurrentUser> {
  const user = await requireUser();
  if (!can(user.role, permission)) forbidden();
  return user;
}

export class AuthError extends Error {
  constructor(
    message: string,
    readonly code: "UNAUTHENTICATED" | "FORBIDDEN",
  ) {
    super(message);
  }
}

/** Server action: ném lỗi thay vì redirect */
export async function assertUser(): Promise<CurrentUser> {
  const user = await getCurrentUser();
  if (!user) throw new AuthError("Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.", "UNAUTHENTICATED");
  return user;
}

export async function assertPermission(...anyOf: Permission[]): Promise<CurrentUser> {
  const user = await assertUser();
  if (!anyOf.some((p) => can(user.role, p))) {
    throw new AuthError("Bạn không có quyền thực hiện thao tác này.", "FORBIDDEN");
  }
  return user;
}

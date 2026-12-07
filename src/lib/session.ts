import "server-only";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { auth } from "@/lib/auth";

export type Role = "admin" | "employee";

export type CurrentUser = {
  id: string;
  name: string;
  username: string | null;
  role: Role;
};

/** Đọc session thật từ DB (không chỉ dựa vào cookie). Cache trong 1 request. */
export const getCurrentUser = cache(async (): Promise<CurrentUser | null> => {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session || session.user.banned) return null;
  return {
    id: session.user.id,
    name: session.user.name,
    username: session.user.username ?? null,
    role: session.user.role === "admin" ? "admin" : "employee",
  };
});

/** Dùng trong page/layout: chưa login → về /login. */
export async function requireUser(): Promise<CurrentUser> {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  return user;
}

export class AuthError extends Error {}

/** Dùng trong page/layout chỉ dành cho Admin. */
export async function requireAdmin(): Promise<CurrentUser> {
  const user = await requireUser();
  if (user.role !== "admin") redirect("/");
  return user;
}

/** Dùng trong server action: ném lỗi thay vì redirect. */
export async function assertUser(): Promise<CurrentUser> {
  const user = await getCurrentUser();
  if (!user) throw new AuthError("Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.");
  return user;
}

export async function assertAdmin(): Promise<CurrentUser> {
  const user = await assertUser();
  if (user.role !== "admin") throw new AuthError("Chỉ Admin mới được thực hiện thao tác này.");
  return user;
}

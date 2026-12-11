import { randomUUID } from "node:crypto";
import { hashPassword } from "better-auth/crypto";
import { and, asc, desc, eq, gt, ilike, ne, or, type SQL } from "drizzle-orm";
import type { DB } from "@/db/client";
import { account, session, user } from "@/db/schema";
import { isPlaceholderEmail, placeholderEmail } from "@/lib/phone";
import {
  createUserSchema,
  resetPasswordSchema,
  updateUserSchema,
  type UserFilters,
} from "@/lib/validation/user";
import { assertCan, type Actor } from "@/server/actor";
import { parseInput, UserError } from "@/server/errors";

export type { Actor };

function assertSuperAdmin(actor: Actor) {
  assertCan(actor, "users.manage");
}

const userColumns = {
  id: user.id,
  name: user.name,
  phone: user.username,
  email: user.email,
  role: user.role,
  banned: user.banned,
  bannedAt: user.bannedAt,
  joinedAt: user.joinedAt,
  workStatus: user.workStatus,
  absentFrom: user.absentFrom,
  absentTo: user.absentTo,
  lockedUntil: user.lockedUntil,
  createdAt: user.createdAt,
};

function present<T extends { email: string }>(row: T) {
  return { ...row, email: isPlaceholderEmail(row.email) ? null : row.email };
}

function selectUsers(db: DB, where?: SQL) {
  return db
    .select(userColumns)
    .from(user)
    .where(where)
    .orderBy(asc(user.banned), desc(user.role), asc(user.name));
}

export async function listUsers(db: DB, f: UserFilters) {
  const conds: SQL[] = [];
  if (f.q) {
    const like = `%${f.q.replace(/[%_\\]/g, "\\$&")}%`;
    const digits = f.q.replace(/\D/g, "");
    conds.push(or(ilike(user.name, like), ...(digits ? [ilike(user.username, `%${digits}%`)] : []))!);
  }
  if (f.status === "locked") conds.push(eq(user.banned, true));
  if (f.status === "active") conds.push(eq(user.banned, false), eq(user.workStatus, "active"));
  if (f.status === "absent") conds.push(eq(user.banned, false), eq(user.workStatus, "absent"));
  if (f.role) conds.push(eq(user.role, f.role));
  const rows = await selectUsers(db, conds.length ? and(...conds) : undefined);
  return rows.map(present);
}

export async function getUserById(db: DB, id: string) {
  const [row] = await selectUsers(db, eq(user.id, id));
  return row ? present(row) : null;
}

export type UserRow = NonNullable<Awaited<ReturnType<typeof getUserById>>>;

async function assertUnique(db: DB, phone: string, email: string | null, exceptId?: string) {
  const conds = [eq(user.username, phone), ...(email ? [eq(user.email, email)] : [])];
  const rows = await db
    .select({ id: user.id, phone: user.username, email: user.email })
    .from(user)
    .where(and(or(...conds), exceptId ? ne(user.id, exceptId) : undefined));
  const errors: Record<string, string> = {};
  for (const r of rows) {
    if (r.phone === phone) errors.phone = "SĐT này đã được dùng cho tài khoản khác";
    if (email && r.email === email) errors.email = "Email này đã được dùng cho tài khoản khác";
  }
  if (Object.keys(errors).length) throw new UserError("Thông tin bị trùng với tài khoản khác.", undefined, errors);
}

export async function createUser(db: DB, actor: Actor, input: unknown) {
  assertSuperAdmin(actor);
  const v = parseInput(createUserSchema, input);
  await assertUnique(db, v.phone, v.email);
  const id = randomUUID();
  const now = new Date();
  const hash = await hashPassword(v.password);
  await db.transaction(async (tx) => {
    await tx.insert(user).values({
      id,
      name: v.name,
      email: v.email ?? placeholderEmail(v.phone),
      emailVerified: true,
      username: v.phone,
      displayUsername: v.phone,
      role: v.role,
      joinedAt: v.joinedAt,
      workStatus: v.workStatus,
      absentFrom: v.absentFrom,
      absentTo: v.absentTo,
      createdBy: actor.id,
      createdAt: now,
      updatedAt: now,
    });
    await tx.insert(account).values({
      id: randomUUID(),
      accountId: id,
      providerId: "credential",
      userId: id,
      password: hash,
      createdAt: now,
      updatedAt: now,
    });
  });
  return { id };
}

export async function updateUser(db: DB, actor: Actor, id: string, input: unknown) {
  assertSuperAdmin(actor);
  const v = parseInput(updateUserSchema, input);
  const target = await getUserById(db, id);
  if (!target) throw new UserError("Không tìm thấy nhân viên.", "NOT_FOUND");
  // Vai trò Super Admin cố định; không ai được nâng lên Super Admin (schema chỉ cho 2 vai trò)
  const role = target.role === "super_admin" ? "super_admin" : v.role;
  if (!role) throw new UserError("Vui lòng kiểm tra lại các ô báo đỏ.", undefined, { role: "Chọn vai trò" });
  await assertUnique(db, v.phone, v.email, id);
  await db
    .update(user)
    .set({
      name: v.name,
      email: v.email ?? placeholderEmail(v.phone),
      username: v.phone,
      displayUsername: v.phone,
      role,
      joinedAt: v.joinedAt,
      workStatus: v.workStatus,
      absentFrom: v.absentFrom,
      absentTo: v.absentTo,
      updatedAt: new Date(),
    })
    .where(eq(user.id, id));
  // Đổi vai trò → đăng xuất để quyền mới áp dụng sạch
  if (role !== target.role) await db.delete(session).where(eq(session.userId, id));
}

/** Khoá / mở khoá (SA-103). Khoá → mọi phiên hết hiệu lực ngay (SA-104). */
export async function setUserLocked(db: DB, actor: Actor, id: string, locked: boolean) {
  assertSuperAdmin(actor);
  const target = await getUserById(db, id);
  if (!target) throw new UserError("Không tìm thấy nhân viên.", "NOT_FOUND");
  if (target.role === "super_admin") throw new UserError("Không thể khoá tài khoản Super Admin.");
  await db.transaction(async (tx) => {
    await tx
      .update(user)
      .set({ banned: locked, bannedAt: locked ? new Date() : null, updatedAt: new Date() })
      .where(eq(user.id, id));
    if (locked) await tx.delete(session).where(eq(session.userId, id));
  });
}

/** Super Admin đặt lại mật khẩu → đăng xuất mọi thiết bị của người đó */
export async function resetUserPassword(db: DB, actor: Actor, id: string, input: unknown) {
  assertSuperAdmin(actor);
  const v = parseInput(resetPasswordSchema, input);
  const target = await getUserById(db, id);
  if (!target) throw new UserError("Không tìm thấy nhân viên.", "NOT_FOUND");
  const hash = await hashPassword(v.password);
  await db.transaction(async (tx) => {
    await tx
      .update(account)
      .set({ password: hash, updatedAt: new Date() })
      .where(and(eq(account.userId, id), eq(account.providerId, "credential")));
    await tx.update(user).set({ failedLoginCount: 0, lockedUntil: null }).where(eq(user.id, id));
    await tx.delete(session).where(eq(session.userId, id));
  });
}

/* ---------------- Phiên đăng nhập (SA-104) ---------------- */

export async function listUserSessions(db: DB, actor: Actor, userId: string) {
  assertSuperAdmin(actor);
  return db
    .select({
      id: session.id,
      ipAddress: session.ipAddress,
      userAgent: session.userAgent,
      createdAt: session.createdAt,
      lastActiveAt: session.lastActiveAt,
      expiresAt: session.expiresAt,
      rememberMe: session.rememberMe,
    })
    .from(session)
    .where(and(eq(session.userId, userId), gt(session.expiresAt, new Date())))
    .orderBy(desc(session.lastActiveAt));
}

export async function revokeUserSessions(db: DB, actor: Actor, userId: string) {
  assertSuperAdmin(actor);
  const rows = await db.delete(session).where(eq(session.userId, userId)).returning({ id: session.id });
  return rows.length;
}

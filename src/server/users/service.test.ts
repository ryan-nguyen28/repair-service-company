import { randomUUID } from "node:crypto";
import { verifyPassword } from "better-auth/crypto";
import { and, eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import type { DB } from "@/db/client";
import { account, session, user } from "@/db/schema";
import { createTestDb, makeUser } from "../../../test/db";
import { UserError } from "../errors";
import * as svc from "./service";

let db: DB;
let sa: svc.Actor;
let saleAdmin: svc.Actor;
beforeAll(async () => {
  db = await createTestDb();
  sa = await makeUser(db, "super_admin");
  saleAdmin = await makeUser(db, "sale_admin");
});

const base = {
  name: "  Nguyễn   Văn A ",
  phone: "0912 345 678",
  email: "",
  role: "technician",
  password: "matkhau123",
  joinedAt: "2026-01-02",
  workStatus: "active",
  absentFrom: null,
  absentTo: null,
};

async function addSession(userId: string) {
  await db.insert(session).values({ id: randomUUID(), token: randomUUID(), userId, expiresAt: new Date(Date.now() + 3600_000) });
}

async function errorOf(p: Promise<unknown>) {
  try {
    await p;
  } catch (e) {
    return e as UserError;
  }
  throw new Error("expected error");
}

describe("SA-102 phân quyền", () => {
  it("chỉ Super Admin được quản lý nhân viên", async () => {
    const e = await errorOf(svc.createUser(db, saleAdmin, { ...base, phone: "0911111111" }));
    expect(e.code).toBe("FORBIDDEN");
    expect((await errorOf(svc.revokeUserSessions(db, saleAdmin, sa.id))).code).toBe("FORBIDDEN");
  });

  it("không thể tạo thêm Super Admin", async () => {
    const e = await errorOf(svc.createUser(db, sa, { ...base, phone: "0911111112", role: "super_admin" }));
    expect(e.fieldErrors?.role).toBeDefined();
    // DB cũng chặn: chỉ 1 super_admin
    await expect(makeUser(db, "super_admin")).rejects.toThrow();
  });

  it("không khoá / đổi vai trò được Super Admin", async () => {
    expect((await errorOf(svc.setUserLocked(db, sa, sa.id, true))).message).toMatch(/Super Admin/);
    await svc.updateUser(db, sa, sa.id, { ...base, phone: "0900000099", role: "technician" });
    const [row] = await db.select().from(user).where(eq(user.id, sa.id));
    expect(row.role).toBe("super_admin");
  });
});

describe("SA-103 tạo / sửa / khoá nhân viên", () => {
  it("tạo nhân viên: chuẩn hoá SĐT, tên; mật khẩu được hash", async () => {
    const { id } = await svc.createUser(db, sa, base);
    const u = await svc.getUserById(db, id);
    expect(u).toMatchObject({ name: "Nguyễn Văn A", phone: "0912345678", email: null, role: "technician" });
    const [acc] = await db.select().from(account).where(eq(account.userId, id));
    expect(acc.password).not.toContain("matkhau123");
    expect(await verifyPassword({ hash: acc.password!, password: "matkhau123" })).toBe(true);
  });

  it("chặn trùng SĐT / email", async () => {
    await svc.createUser(db, sa, { ...base, phone: "0922222222", email: "a@congty.vn" });
    const e = await errorOf(svc.createUser(db, sa, { ...base, phone: "0922222222", email: "A@congty.vn" }));
    expect(e.fieldErrors).toMatchObject({ phone: expect.any(String), email: expect.any(String) });
  });

  it("validate: SĐT phải bắt đầu bằng 0, vắng mặt cần đủ ngày", async () => {
    const e1 = await errorOf(svc.createUser(db, sa, { ...base, phone: "912345678" }));
    expect(e1.fieldErrors?.phone).toBeDefined();
    const e2 = await errorOf(
      svc.createUser(db, sa, { ...base, phone: "0933333333", workStatus: "absent", absentFrom: "2026-02-10", absentTo: "2026-02-01" }),
    );
    expect(e2.fieldErrors?.absentTo).toBeDefined();
  });

  it("tìm theo tên / SĐT, lọc theo trạng thái", async () => {
    const { id } = await svc.createUser(db, sa, {
      ...base,
      name: "Trần Vắng",
      phone: "0944444444",
      workStatus: "absent",
      absentFrom: "2026-03-01",
      absentTo: "2026-03-05",
    });
    expect((await svc.listUsers(db, { q: "vắng" })).map((u) => u.id)).toEqual([id]);
    expect((await svc.listUsers(db, { q: "0944 444" })).map((u) => u.id)).toEqual([id]);
    expect((await svc.listUsers(db, { status: "absent" })).map((u) => u.id)).toContain(id);
    expect((await svc.listUsers(db, { status: "active" })).map((u) => u.id)).not.toContain(id);
  });

  it("khoá → mọi phiên bị xoá ngay (SA-104); mở khoá; không xoá cứng", async () => {
    const { id } = await svc.createUser(db, sa, { ...base, phone: "0955555555" });
    await addSession(id);
    await addSession(id);
    await svc.setUserLocked(db, sa, id, true);
    expect(await db.select().from(session).where(eq(session.userId, id))).toHaveLength(0);
    expect((await svc.listUsers(db, { status: "locked" })).map((u) => u.id)).toContain(id);
    await svc.setUserLocked(db, sa, id, false);
    expect((await svc.getUserById(db, id))?.banned).toBe(false);
  });

  it("đổi vai trò → đăng xuất người đó", async () => {
    const { id } = await svc.createUser(db, sa, { ...base, phone: "0966666666" });
    await addSession(id);
    await svc.updateUser(db, sa, id, { ...base, phone: "0966666666", role: "sale_admin" });
    expect(await db.select().from(session).where(eq(session.userId, id))).toHaveLength(0);
  });

  it("đặt lại mật khẩu: hash mới, gỡ khoá tạm, đăng xuất mọi thiết bị", async () => {
    const { id } = await svc.createUser(db, sa, { ...base, phone: "0977777777" });
    await addSession(id);
    await db.update(user).set({ failedLoginCount: 3, lockedUntil: new Date(Date.now() + 600_000) }).where(eq(user.id, id));
    await svc.resetUserPassword(db, sa, id, { password: "matkhaumoi456" });
    const [acc] = await db.select().from(account).where(and(eq(account.userId, id), eq(account.providerId, "credential")));
    expect(await verifyPassword({ hash: acc.password!, password: "matkhaumoi456" })).toBe(true);
    const [u] = await db.select().from(user).where(eq(user.id, id));
    expect(u.lockedUntil).toBeNull();
    expect(await db.select().from(session).where(eq(session.userId, id))).toHaveLength(0);
  });
});

describe("SA-104 phiên đăng nhập", () => {
  it("liệt kê phiên còn hạn và đăng xuất tất cả", async () => {
    const u = await makeUser(db, "technician");
    await addSession(u.id);
    await addSession(u.id);
    await db.insert(session).values({ id: randomUUID(), token: randomUUID(), userId: u.id, expiresAt: new Date(Date.now() - 1000) });
    expect(await svc.listUserSessions(db, sa, u.id)).toHaveLength(2);
    await svc.revokeUserSessions(db, sa, u.id);
    expect(await svc.listUserSessions(db, sa, u.id)).toHaveLength(0);
  });
});

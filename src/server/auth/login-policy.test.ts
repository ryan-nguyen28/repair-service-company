import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import type { DB } from "@/db/client";
import { session, user } from "@/db/schema";
import { createTestDb, makeUser } from "../../../test/db";
import {
  IDLE_TIMEOUT_MS,
  MAX_FAILED_LOGINS,
  applySessionPolicy,
  findLoginUser,
  lockMinutesLeft,
  recordLoginFailure,
  recordLoginSuccess,
  touchSession,
} from "./login-policy";

let db: DB;
beforeAll(async () => {
  db = await createTestDb();
});

const MIN = 60_000;

async function newSession(userId: string) {
  const id = randomUUID();
  await db.insert(session).values({ id, token: randomUUID(), userId, expiresAt: new Date(Date.now() + 86400_000) });
  return id;
}

describe("SA-101 khoá tạm khi sai mật khẩu", () => {
  it("tìm user theo SĐT (nhiều cách viết) hoặc email", async () => {
    const u = await makeUser(db, "technician", { email: "ktv@congty.vn" });
    const spaced = `${u.phone.slice(0, 4)} ${u.phone.slice(4, 7)} ${u.phone.slice(7)}`;
    expect((await findLoginUser(db, spaced))?.id).toBe(u.id);
    expect((await findLoginUser(db, `+84${u.phone.slice(1)}`))?.id).toBe(u.id);
    expect((await findLoginUser(db, "KTV@congty.vn"))?.id).toBe(u.id);
    expect(await findLoginUser(db, "0999999999")).toBeNull();
    expect(await findLoginUser(db, "abc")).toBeNull();
  });

  it("sai 4 lần chưa khoá, lần thứ 5 khoá 15 phút", async () => {
    const u = await makeUser(db, "technician");
    const now = new Date();
    for (let i = 1; i < MAX_FAILED_LOGINS; i++) {
      const r = await recordLoginFailure(db, u.id, now);
      expect(r.failedLoginCount).toBe(i);
      expect(lockMinutesLeft(r.lockedUntil, now)).toBe(0);
    }
    const r = await recordLoginFailure(db, u.id, now);
    expect(lockMinutesLeft(r.lockedUntil, now)).toBe(15);
    expect(lockMinutesLeft(r.lockedUntil, new Date(now.getTime() + 14 * MIN))).toBe(1);
    expect(lockMinutesLeft(r.lockedUntil, new Date(now.getTime() + 15 * MIN))).toBe(0);
  });

  it("đăng nhập đúng thì reset bộ đếm (chỉ tính sai liên tiếp)", async () => {
    const u = await makeUser(db, "technician");
    const now = new Date();
    for (let i = 0; i < 4; i++) await recordLoginFailure(db, u.id, now);
    await recordLoginSuccess(db, u.id);
    const r = await recordLoginFailure(db, u.id, now);
    expect(r.failedLoginCount).toBe(1);
    expect(lockMinutesLeft(r.lockedUntil, now)).toBe(0);
  });

  it("nhiều request sai cùng lúc vẫn đếm đúng", async () => {
    const u = await makeUser(db, "technician");
    const now = new Date();
    await Promise.all(Array.from({ length: 5 }, () => recordLoginFailure(db, u.id, now)));
    const [row] = await db.select().from(user).where(eq(user.id, u.id));
    expect(lockMinutesLeft(row.lockedUntil, now)).toBe(15);
  });
});

describe("SA-101 ghi nhớ đăng nhập / hết hạn khi không hoạt động", () => {
  it("không ghi nhớ: hết hạn sau 8h, còn hoạt động thì gia hạn", async () => {
    const u = await makeUser(db, "technician");
    const sid = await newSession(u.id);
    const t0 = new Date();
    await applySessionPolicy(db, sid, false, t0);
    let [s] = await db.select().from(session).where(eq(session.id, sid));
    expect(s.rememberMe).toBe(false);
    expect(s.expiresAt.getTime()).toBe(t0.getTime() + IDLE_TIMEOUT_MS);

    // hoạt động sau 7h → còn hiệu lực, gia hạn thêm 8h tính từ lúc đó
    const t1 = new Date(t0.getTime() + 7 * 60 * MIN);
    expect(await touchSession(db, s, t1)).toBe(true);
    [s] = await db.select().from(session).where(eq(session.id, sid));
    expect(s.expiresAt.getTime()).toBe(t1.getTime() + IDLE_TIMEOUT_MS);

    // im lặng hơn 8h → phiên bị xoá
    const t2 = new Date(t1.getTime() + IDLE_TIMEOUT_MS + MIN);
    expect(await touchSession(db, s, t2)).toBe(false);
    expect(await db.select().from(session).where(eq(session.id, sid))).toHaveLength(0);
  });

  it("có ghi nhớ: phiên 30 ngày, không bị cắt vì không hoạt động", async () => {
    const u = await makeUser(db, "technician");
    const sid = await newSession(u.id);
    const t0 = new Date();
    await applySessionPolicy(db, sid, true, t0);
    const [s] = await db.select().from(session).where(eq(session.id, sid));
    expect(s.expiresAt.getTime()).toBe(t0.getTime() + 30 * 24 * 60 * MIN);
    expect(await touchSession(db, s, new Date(t0.getTime() + 3 * 24 * 60 * MIN))).toBe(true);
  });
});

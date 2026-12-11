/**
 * Chạy migration + tạo Super Admin (duy nhất) và account test.
 *   npm run db:setup         (local, .env.local)
 *   npm run db:setup:prod    (.env.production.local)
 * Env: SEED_SUPER_ADMIN_PHONE, SEED_SUPER_ADMIN_PASSWORD, SEED_STAFF_PASSWORD (tuỳ chọn).
 * Idempotent: chạy lại không tạo trùng, không đổi mật khẩu account đã có.
 */
import { randomUUID } from "node:crypto";
import { eq, or } from "drizzle-orm";
import { hashPassword } from "better-auth/crypto";
import { createDb } from "../src/db/client";
import { account, user } from "../src/db/schema";
import { normalizePhone, placeholderEmail } from "../src/lib/phone";
import type { Role } from "../src/lib/roles";
import { migrateDb } from "./migrate";

async function ensureUser(
  db: ReturnType<typeof createDb>,
  opts: { phone: string; name: string; role: Role; password?: string },
) {
  const phone = normalizePhone(opts.phone);
  if (!phone) throw new Error(`SĐT không hợp lệ: ${opts.phone}`);
  const existing = await db.query.user.findFirst({
    where: opts.role === "super_admin" ? or(eq(user.username, phone), eq(user.role, "super_admin")) : eq(user.username, phone),
  });
  if (existing) {
    console.log(`= ${phone} (${existing.role}) đã tồn tại, bỏ qua`);
    return;
  }
  if (!opts.password || opts.password.length < 8) {
    throw new Error(`Thiếu password (>= 8 ký tự) cho ${phone} trong file env`);
  }
  const id = randomUUID();
  const now = new Date();
  await db.transaction(async (tx) => {
    await tx.insert(user).values({
      id,
      name: opts.name,
      email: placeholderEmail(phone),
      emailVerified: true,
      username: phone,
      displayUsername: phone,
      role: opts.role,
      createdAt: now,
      updatedAt: now,
    });
    await tx.insert(account).values({
      id: randomUUID(),
      accountId: id,
      providerId: "credential",
      userId: id,
      password: await hashPassword(opts.password!),
      createdAt: now,
      updatedAt: now,
    });
  });
  console.log(`+ Tạo ${opts.role}: ${phone}`);
}

async function main() {
  const db = createDb();
  await migrateDb(db);
  console.log("✓ Migration xong");

  await ensureUser(db, {
    phone: process.env.SEED_SUPER_ADMIN_PHONE ?? "",
    name: "Super Admin",
    role: "super_admin",
    password: process.env.SEED_SUPER_ADMIN_PASSWORD,
  });

  const staffPw = process.env.SEED_STAFF_PASSWORD;
  if (staffPw) {
    await ensureUser(db, { phone: "0900000002", name: "Sale Admin Test", role: "sale_admin", password: staffPw });
    await ensureUser(db, { phone: "0900000003", name: "KTV Test 1", role: "technician", password: staffPw });
    await ensureUser(db, { phone: "0900000004", name: "KTV Test 2", role: "technician", password: staffPw });
  }
  process.exit(0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});

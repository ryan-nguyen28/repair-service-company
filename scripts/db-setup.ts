/**
 * Chạy migration + tạo 2 account test (1 Admin + các Employee).
 *   npm run db:setup
 * Password lấy từ env: SEED_ADMIN_PASSWORD, SEED_EMPLOYEE_PASSWORD.
 * Idempotent: chạy lại không tạo trùng.
 */
import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { hashPassword } from "better-auth/crypto";
import { createDb } from "../src/db/client";
import { account, user } from "../src/db/schema";

async function migrateDb(db: ReturnType<typeof createDb>) {
  const url = process.env.DATABASE_URL ?? "pglite:./.data/pglite";
  if (url.startsWith("pglite:")) {
    const { migrate } = await import("drizzle-orm/pglite/migrator");
    await migrate(db, { migrationsFolder: "./drizzle" });
  } else {
    const { migrate } = await import("drizzle-orm/node-postgres/migrator");
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    await migrate(db as any, { migrationsFolder: "./drizzle" });
  }
}

async function ensureUser(
  db: ReturnType<typeof createDb>,
  opts: { username: string; name: string; role: "admin" | "employee"; password?: string },
) {
  const existing = await db.query.user.findFirst({ where: eq(user.username, opts.username) });
  if (existing) {
    console.log(`= ${opts.username} đã tồn tại, bỏ qua`);
    return;
  }
  if (!opts.password || opts.password.length < 8) {
    throw new Error(`Thiếu password (>= 8 ký tự) cho ${opts.username} trong .env`);
  }
  const id = randomUUID();
  const now = new Date();
  await db.transaction(async (tx) => {
    await tx.insert(user).values({
      id,
      name: opts.name,
      // email bắt buộc trong Better Auth; dùng domain .invalid (không gửi được)
      email: `${opts.username}@users.invalid`,
      emailVerified: true,
      username: opts.username,
      displayUsername: opts.username,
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
  console.log(`+ Tạo ${opts.role}: ${opts.username}`);
}

async function main() {
  const db = createDb();
  await migrateDb(db);
  console.log("✓ Migration xong");
  await ensureUser(db, {
    username: "admin",
    name: "Quản trị viên",
    role: "admin",
    password: process.env.SEED_ADMIN_PASSWORD,
  });
  await ensureUser(db, {
    username: "user01",
    name: "Nhân viên 01",
    role: "employee",
    password: process.env.SEED_EMPLOYEE_PASSWORD,
  });
  await ensureUser(db, {
    username: "user02",
    name: "Nhân viên 02",
    role: "employee",
    password: process.env.SEED_EMPLOYEE_PASSWORD,
  });
  process.exit(0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});

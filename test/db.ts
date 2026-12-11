import { randomUUID } from "node:crypto";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import type { DB } from "@/db/client";
import * as schema from "@/db/schema";
import type { Role } from "@/lib/roles";

/** DB Postgres trong bộ nhớ, đã chạy migration thật — mỗi file test 1 DB riêng */
export async function createTestDb(): Promise<DB> {
  const db = drizzle({ client: new PGlite(), schema });
  await migrate(db, { migrationsFolder: "./drizzle" });
  return db;
}

let seq = 0;
/** Tạo nhanh 1 user (không qua hash mật khẩu) */
export async function makeUser(db: DB, role: Role, extra: Partial<typeof schema.user.$inferInsert> = {}) {
  seq += 1;
  const phone = `09${String(10000000 + seq).slice(-8)}`;
  const id = randomUUID();
  await db.insert(schema.user).values({
    id,
    name: `${role} ${seq}`,
    email: `${phone}@users.invalid`,
    username: phone,
    role,
    ...extra,
  });
  return { id, role, phone };
}

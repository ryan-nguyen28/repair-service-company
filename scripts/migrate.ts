import type { DB } from "../src/db/client";

/** Chạy migration trong ./drizzle cho PGlite hoặc Postgres thật */
export async function migrateDb(db: DB, url = process.env.DATABASE_URL ?? "pglite:./.data/pglite") {
  if (url.startsWith("pglite:")) {
    const { migrate } = await import("drizzle-orm/pglite/migrator");
    await migrate(db, { migrationsFolder: "./drizzle" });
  } else {
    const { migrate } = await import("drizzle-orm/node-postgres/migrator");
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    await migrate(db as any, { migrationsFolder: "./drizzle" });
  }
}

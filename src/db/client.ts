import { mkdirSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { drizzle as drizzlePglite } from "drizzle-orm/pglite";
import { drizzle as drizzlePg } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "./schema";

/**
 * DATABASE_URL:
 *  - "pglite:./.data/pglite"  → Postgres nhúng (dev/demo, không cần cài gì)
 *  - "postgres://..."        → Postgres thật (Neon, Supabase, RDS...)
 */
export function createDb() {
  const url = process.env.DATABASE_URL ?? "pglite:./.data/pglite";
  if (url.startsWith("pglite:")) {
    if (process.env.VERCEL) {
      // Vercel: filesystem read-only + mỗi request có thể ở instance khác → bắt buộc Postgres thật
      throw new Error("DATABASE_URL phải là Postgres (Neon) khi chạy trên Vercel");
    }
    const dir = url.slice("pglite:".length);
    mkdirSync(dir, { recursive: true });
    const client = new PGlite(dir);
    return drizzlePglite({ client, schema });
  }
  const pool = new Pool({ connectionString: url, max: 5 });
  return drizzlePg({ client: pool, schema }) as unknown as ReturnType<
    typeof drizzlePglite<typeof schema>
  >;
}

export type DB = ReturnType<typeof createDb>;
export type Tx = Parameters<Parameters<DB["transaction"]>[0]>[0];

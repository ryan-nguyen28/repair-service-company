import "server-only";
import { createDb, type DB } from "./client";

const globalForDb = globalThis as unknown as { __db?: DB };

/** Khởi tạo khi dùng lần đầu (không mở DB lúc build). Singleton qua hot-reload. */
function getDb(): DB {
  globalForDb.__db ??= createDb();
  return globalForDb.__db;
}

export const db: DB = new Proxy({} as DB, {
  get(_target, prop) {
    const real = getDb();
    const value = Reflect.get(real, prop, real);
    return typeof value === "function" ? value.bind(real) : value;
  },
});

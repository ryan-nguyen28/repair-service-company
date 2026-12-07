import "server-only";
import { asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { customer } from "@/db/schema";
import { cleanName, customerKey, type CustomerRef } from "@/lib/validation";

export type CustomerOption = { id: string; name: string };

export async function listCustomers(): Promise<CustomerOption[]> {
  return db
    .select({ id: customer.id, name: customer.name })
    .from(customer)
    .orderBy(asc(customer.name));
}

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

/**
 * Trả về id khách hàng. Nếu là khách mới: tạo (hoặc dùng lại nếu trùng tên
 * sau khi chuẩn hoá). Gọi trong transaction.
 */
export async function resolveCustomerId(
  tx: Tx,
  ref: CustomerRef,
  userId: string,
  cache: Map<string, string>,
): Promise<string> {
  if ("id" in ref) {
    const found = await tx.query.customer.findFirst({ where: eq(customer.id, ref.id) });
    if (!found) throw new Error("Khách hàng không tồn tại");
    return found.id;
  }
  const key = customerKey(ref.newName);
  const cached = cache.get(key);
  if (cached) return cached;

  await tx
    .insert(customer)
    .values({ name: cleanName(ref.newName), nameKey: key, createdBy: userId })
    .onConflictDoNothing({ target: customer.nameKey });
  const row = await tx.query.customer.findFirst({ where: eq(customer.nameKey, key) });
  if (!row) throw new Error("Không tạo được khách hàng");
  cache.set(key, row.id);
  return row.id;
}

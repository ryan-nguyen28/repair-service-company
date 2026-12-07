import "server-only";
import { and, asc, eq, inArray, or, isNull } from "drizzle-orm";
import { db } from "@/db";
import { user } from "@/db/schema";

export type EmployeeOption = { id: string; name: string; username: string | null };

const activeEmployee = and(eq(user.role, "employee"), or(isNull(user.banned), eq(user.banned, false)));

export async function listEmployees(): Promise<EmployeeOption[]> {
  return db
    .select({ id: user.id, name: user.name, username: user.username })
    .from(user)
    .where(activeEmployee)
    .orderBy(asc(user.name));
}

/** true nếu tất cả id đều là employee đang hoạt động */
export async function areActiveEmployees(ids: string[]): Promise<boolean> {
  if (ids.length === 0) return false;
  const rows = await db
    .select({ id: user.id })
    .from(user)
    .where(and(inArray(user.id, ids), activeEmployee));
  return rows.length === new Set(ids).size;
}

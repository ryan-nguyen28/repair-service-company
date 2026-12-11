"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/db";
import { assertPermission } from "@/lib/session";
import { fail, type ActionResult } from "@/server/action-result";
import * as svc from "./service";

async function run<T>(fn: (actor: svc.Actor) => Promise<T>): Promise<ActionResult<T>> {
  try {
    const actor = await assertPermission("users.manage");
    const data = await fn(actor);
    revalidatePath("/quan-tri", "layout");
    return { ok: true, data };
  } catch (e) {
    return fail(e);
  }
}

export async function createUserAction(input: unknown) {
  return run((a) => svc.createUser(db, a, input));
}

export async function updateUserAction(id: string, input: unknown) {
  return run((a) => svc.updateUser(db, a, String(id), input));
}

export async function setUserLockedAction(id: string, locked: boolean) {
  return run((a) => svc.setUserLocked(db, a, String(id), locked === true));
}

export async function resetUserPasswordAction(id: string, input: unknown) {
  return run((a) => svc.resetUserPassword(db, a, String(id), input));
}

export async function revokeUserSessionsAction(id: string) {
  return run((a) => svc.revokeUserSessions(db, a, String(id)));
}

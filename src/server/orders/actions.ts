"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/db";
import { normalizePhone } from "@/lib/phone";
import { assertPermission } from "@/lib/session";
import type { Permission } from "@/lib/roles";
import { fail, type ActionResult } from "@/server/action-result";
import type { Actor } from "@/server/actor";
import { lookupCustomer, type CustomerLookup } from "./catalog";
import * as svc from "./service";

async function run<T>(perms: Permission[], fn: (actor: Actor) => Promise<T>): Promise<ActionResult<T>> {
  try {
    const actor = await assertPermission(...perms);
    const data = await fn(actor);
    revalidatePath("/don-hang", "layout");
    return { ok: true, data };
  } catch (e) {
    return fail(e);
  }
}

const MANAGE: Permission[] = ["orders.manage"];
const WORK: Permission[] = ["orders.manage", "orders.work"];

/** SA-201: tra khách theo SĐT để tự điền */
export async function lookupCustomerAction(phone: string): Promise<ActionResult<CustomerLookup | null>> {
  try {
    await assertPermission("orders.manage");
    const p = normalizePhone(String(phone));
    return { ok: true, data: p ? await lookupCustomer(db, p) : null };
  } catch (e) {
    return fail(e);
  }
}

export async function createOrderAction(input: unknown) {
  return run(MANAGE, (a) => svc.createOrder(db, a, input));
}

export async function updateOrderInfoAction(orderId: string, input: unknown) {
  return run(MANAGE, (a) => svc.updateOrderInfo(db, a, String(orderId), input));
}

export async function changeStatusAction(orderId: string, input: unknown) {
  return run(MANAGE, (a) => svc.changeStatus(db, a, String(orderId), input));
}

export async function setAssigneesAction(orderId: string, input: unknown) {
  return run(MANAGE, (a) => svc.setAssignees(db, a, String(orderId), input));
}

/** SA-208: thêm / sửa đúng 1 khoản */
export async function saveMoneyLineAction(orderId: string, input: unknown) {
  return run(WORK, (a) => svc.saveMoneyLine(db, a, String(orderId), input));
}

/** SA-208: xoá đúng 1 khoản */
export async function deleteMoneyLineAction(orderId: string, lineId: unknown) {
  return run(WORK, (a) => svc.deleteMoneyLine(db, a, String(orderId), lineId));
}

export async function addNoteAction(orderId: string, input: unknown) {
  return run(WORK, (a) => svc.addNote(db, a, String(orderId), input));
}

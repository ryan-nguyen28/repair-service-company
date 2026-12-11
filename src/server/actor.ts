import { can, type Permission, type Role } from "@/lib/roles";
import { UserError } from "@/server/errors";

/** Người thực hiện thao tác — service nhận actor thay vì tự đọc session (dễ test) */
export type Actor = { id: string; role: Role };

export function assertCan(actor: Actor, ...anyOf: Permission[]) {
  if (!anyOf.some((p) => can(actor.role, p))) {
    throw new UserError("Bạn không có quyền thực hiện thao tác này.", "FORBIDDEN");
  }
}

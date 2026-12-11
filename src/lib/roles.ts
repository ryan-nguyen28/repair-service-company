/** Vai trò & quyền (SA-102). Dùng chung client + server: UI ẩn nút, server chặn thật. */

export const ROLES = ["super_admin", "sale_admin", "technician"] as const;
export type Role = (typeof ROLES)[number];

export const ROLE_LABEL: Record<Role, string> = {
  super_admin: "Super Admin",
  sale_admin: "Sale Admin",
  technician: "Kỹ thuật viên",
};

/** Vai trò Super Admin được phép tạo/gán. Super Admin là duy nhất, không tạo mới. */
export const ASSIGNABLE_ROLES = ["sale_admin", "technician"] as const satisfies readonly Role[];
export type AssignableRole = (typeof ASSIGNABLE_ROLES)[number];

const PERMISSIONS = {
  /** SA-103/104: quản lý nhân viên, phiên đăng nhập */
  "users.manage": ["super_admin"],
  /** SA-201..204: xem tất cả đơn, tạo, sửa, giao việc, đổi trạng thái, sửa mọi Thu/Chi */
  "orders.manage": ["super_admin", "sale_admin"],
  /** SA-205/206: xem đơn được giao, nhập Thu/Chi của chính mình */
  "orders.work": ["technician"],
  /** SA-301: dashboard tài chính — ẩn hoàn toàn với KTV */
  "finance.view": ["super_admin", "sale_admin"],
  /** SA-402/403/405: nhận tiền KTV, lập / huỷ phiếu nộp, xem sổ tiền mọi KTV */
  "remit.manage": ["super_admin", "sale_admin"],
  /** SA-404: KTV xem sổ tiền của chính mình */
  "remit.view_own": ["technician"],
} as const satisfies Record<string, readonly Role[]>;

export type Permission = keyof typeof PERMISSIONS;

export function can(role: Role, permission: Permission): boolean {
  return (PERMISSIONS[permission] as readonly Role[]).includes(role);
}

export function isRole(v: unknown): v is Role {
  return typeof v === "string" && (ROLES as readonly string[]).includes(v);
}

/** Trang chủ theo vai trò */
export function homePath(role: Role): string {
  return role === "super_admin" ? "/quan-tri/nhan-vien" : "/don-hang";
}

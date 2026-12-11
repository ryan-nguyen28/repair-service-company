import { requirePermission } from "@/lib/session";

/** Toàn bộ /quan-tri chỉ dành cho Super Admin (SA-102) — người khác nhận 403 */
export default async function AdminLayout({ children }: LayoutProps<"/quan-tri">) {
  await requirePermission("users.manage");
  return children;
}

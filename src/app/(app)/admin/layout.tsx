import { requireAdmin } from "@/lib/session";

/** Toàn bộ /admin/* chỉ cho Admin. Server action vẫn tự kiểm tra quyền riêng. */
export default async function AdminLayout({ children }: LayoutProps<"/admin">) {
  await requireAdmin();
  return children;
}

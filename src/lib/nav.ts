import { ChartColumnIcon, ClipboardListIcon, HandCoinsIcon, UsersIcon, WalletIcon, WrenchIcon, type LucideIcon } from "lucide-react";
import { can, type Role } from "@/lib/roles";

export type NavItem = { href: string; title: string; icon: LucideIcon };

/** Menu theo quyền — chỉ để ẩn/hiện; quyền thật kiểm tra ở server */
export function navFor(role: Role): NavItem[] {
  const items: NavItem[] = [];
  if (can(role, "orders.manage")) items.push({ href: "/don-hang", title: "Đơn dịch vụ", icon: ClipboardListIcon });
  if (can(role, "orders.work")) items.push({ href: "/don-hang", title: "Việc của tôi", icon: WrenchIcon });
  if (can(role, "finance.view")) items.push({ href: "/tai-chinh", title: "Tài chính", icon: ChartColumnIcon });
  if (can(role, "remit.manage")) items.push({ href: "/nop-tien", title: "Nộp tiền", icon: HandCoinsIcon });
  if (can(role, "remit.view_own")) items.push({ href: "/so-tien", title: "Sổ tiền", icon: WalletIcon });
  if (can(role, "users.manage")) items.push({ href: "/quan-tri/nhan-vien", title: "Nhân viên", icon: UsersIcon });
  return items;
}

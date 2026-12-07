import { ClipboardListIcon, FilePlus2Icon, LayoutDashboardIcon, type LucideIcon } from "lucide-react";
import type { Role } from "@/lib/session";

/** Danh sách tính năng theo role — thêm tính năng mới vào đây. */
export type Feature = {
  href: string;
  title: string;
  description: string;
  icon: LucideIcon;
  roles: Role[];
};

export const FEATURES: Feature[] = [
  {
    href: "/yeu-cau",
    title: "Yêu cầu của tôi",
    description: "Xem việc được giao, nhập thu/chi và cập nhật trạng thái.",
    icon: ClipboardListIcon,
    roles: ["employee"],
  },
  {
    href: "/admin/tao-yeu-cau",
    title: "Tạo yêu cầu",
    description: "Tạo việc mới và giao cho nhân viên.",
    icon: FilePlus2Icon,
    roles: ["admin"],
  },
  {
    href: "/admin/thu-chi",
    title: "Xem Thu/Chi",
    description: "Tổng hợp, lọc, xem và sửa tất cả yêu cầu kèm thu/chi.",
    icon: LayoutDashboardIcon,
    roles: ["admin"],
  },
];

export const featuresFor = (role: Role) => FEATURES.filter((f) => f.roles.includes(role));

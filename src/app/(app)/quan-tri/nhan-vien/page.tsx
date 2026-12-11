import type { Metadata } from "next";
import Link from "next/link";
import { PlusIcon } from "lucide-react";
import { UserStatusBadge } from "@/components/user-status-badge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { db } from "@/db";
import { formatDate } from "@/lib/format";
import { formatPhone } from "@/lib/phone";
import { ROLE_LABEL, isRole } from "@/lib/roles";
import { requirePermission } from "@/lib/session";
import { userFiltersSchema } from "@/lib/validation/user";
import { listUsers } from "@/server/users/service";
import { UserFilters } from "./user-filters";

export const metadata: Metadata = { title: "Nhân viên" };

export default async function UsersPage({ searchParams }: PageProps<"/quan-tri/nhan-vien">) {
  await requirePermission("users.manage");
  const filters = userFiltersSchema.parse(await searchParams);
  const users = await listUsers(db, filters);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">Nhân viên</h1>
          <p className="text-sm text-muted-foreground">Tạo, sửa, khoá tài khoản và quản lý phiên đăng nhập.</p>
        </div>
        <Button asChild>
          <Link href="/quan-tri/nhan-vien/moi">
            <PlusIcon /> Thêm nhân viên
          </Link>
        </Button>
      </div>

      <UserFilters />

      <div className="rounded-xl ring-1 ring-foreground/10">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Họ tên</TableHead>
              <TableHead>SĐT</TableHead>
              <TableHead>Vai trò</TableHead>
              <TableHead>Trạng thái</TableHead>
              <TableHead className="hidden md:table-cell">Ngày gia nhập</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {users.length === 0 && (
              <TableRow>
                <TableCell colSpan={5} className="py-10 text-center text-muted-foreground">
                  Không có nhân viên nào khớp bộ lọc.
                </TableCell>
              </TableRow>
            )}
            {users.map((u) => (
              <TableRow key={u.id} className="relative">
                <TableCell className="font-medium">
                  <Link href={`/quan-tri/nhan-vien/${u.id}`} className="after:absolute after:inset-0 hover:underline">
                    {u.name}
                  </Link>
                </TableCell>
                <TableCell className="tabular-nums">{u.phone ? formatPhone(u.phone) : "—"}</TableCell>
                <TableCell>
                  <Badge variant={u.role === "technician" ? "secondary" : "default"}>
                    {isRole(u.role) ? ROLE_LABEL[u.role] : u.role}
                  </Badge>
                </TableCell>
                <TableCell>
                  <UserStatusBadge {...u} />
                </TableCell>
                <TableCell className="hidden md:table-cell">{u.joinedAt ? formatDate(u.joinedAt) : "—"}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}

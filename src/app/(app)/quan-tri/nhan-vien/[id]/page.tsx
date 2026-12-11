import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronLeftIcon } from "lucide-react";
import { UserStatusBadge } from "@/components/user-status-badge";
import { db } from "@/db";
import { requirePermission } from "@/lib/session";
import { getUserById, listUserSessions } from "@/server/users/service";
import { describeUserAgent } from "@/lib/user-agent";
import { UserForm } from "../user-form";
import { AccountActions } from "./account-actions";
import { SessionsCard } from "./sessions-card";

export const metadata: Metadata = { title: "Chi tiết nhân viên" };

export default async function UserDetailPage({ params }: PageProps<"/quan-tri/nhan-vien/[id]">) {
  const actor = await requirePermission("users.manage");
  const { id } = await params;
  const u = await getUserById(db, id);
  if (!u) notFound();
  const sessions = await listUserSessions(db, actor, id);
  const isSuperAdmin = u.role === "super_admin";

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <Link href="/quan-tri/nhan-vien" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ChevronLeftIcon className="size-4" /> Danh sách nhân viên
      </Link>
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-2xl font-semibold">{u.name}</h1>
        <UserStatusBadge {...u} />
      </div>

      <UserForm
        key={`${u.id}-${u.name}-${u.phone}-${u.role}-${u.workStatus}`}
        mode="edit"
        id={u.id}
        isSuperAdmin={isSuperAdmin}
        initial={{
          name: u.name,
          phone: u.phone ?? "",
          email: u.email ?? "",
          role: u.role,
          joinedAt: u.joinedAt ?? "",
          workStatus: u.workStatus === "absent" ? "absent" : "active",
          absentFrom: u.absentFrom ?? "",
          absentTo: u.absentTo ?? "",
        }}
      />

      <AccountActions id={u.id} name={u.name} banned={u.banned} canLock={!isSuperAdmin} isSelf={u.id === actor.id} />

      <SessionsCard
        userId={u.id}
        name={u.name}
        sessions={sessions.map((s) => ({
          id: s.id,
          ...describeUserAgent(s.userAgent),
          ipAddress: s.ipAddress,
          createdAt: s.createdAt.toISOString(),
          lastActiveAt: s.lastActiveAt.toISOString(),
          rememberMe: s.rememberMe,
        }))}
      />
    </div>
  );
}

import type { Metadata } from "next";
import { requirePermission } from "@/lib/session";
import { UserForm } from "../user-form";

export const metadata: Metadata = { title: "Thêm nhân viên" };

export default async function NewUserPage() {
  await requirePermission("users.manage");
  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <h1 className="text-2xl font-semibold">Thêm nhân viên</h1>
      <UserForm mode="create" />
    </div>
  );
}

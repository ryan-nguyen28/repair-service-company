import type { Metadata } from "next";
import { requireUser } from "@/lib/session";
import { ChangePasswordForm } from "./change-password-form";

export const metadata: Metadata = { title: "Đổi mật khẩu" };

export default async function AccountPage() {
  await requireUser();
  return (
    <div className="mx-auto max-w-md space-y-4">
      <h1 className="text-2xl font-semibold">Đổi mật khẩu</h1>
      <ChangePasswordForm />
    </div>
  );
}

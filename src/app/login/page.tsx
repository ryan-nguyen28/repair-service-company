import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { WalletIcon } from "lucide-react";
import { getCurrentUser } from "@/lib/session";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Đăng nhập" };

export default async function LoginPage() {
  if (await getCurrentUser()) redirect("/");
  return (
    <main className="flex flex-1 items-center justify-center p-4">
      <div className="w-full max-w-sm space-y-6">
        <div className="flex flex-col items-center gap-2 text-center">
          <div className="flex size-12 items-center justify-center rounded-xl bg-primary text-primary-foreground">
            <WalletIcon className="size-6" />
          </div>
          <h1 className="text-2xl font-semibold">Sổ Thu Chi</h1>
          <p className="text-sm text-muted-foreground">Đăng nhập để tiếp tục</p>
        </div>
        <LoginForm />
        <p className="text-center text-xs text-muted-foreground">
          Chưa có tài khoản? Liên hệ Admin để được cấp.
        </p>
      </div>
    </main>
  );
}

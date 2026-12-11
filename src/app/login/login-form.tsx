"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2Icon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { authClient } from "@/lib/auth-client";
import { normalizePhone } from "@/lib/phone";

export function LoginForm() {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const identifier = String(fd.get("identifier") ?? "").trim();
    const password = String(fd.get("password") ?? "");
    const rememberMe = fd.get("rememberMe") === "on";
    setError(null);

    const isEmail = identifier.includes("@");
    const phone = isEmail ? null : normalizePhone(identifier);
    if (!isEmail && !phone) {
      setError("SĐT phải bắt đầu bằng số 0 và đủ 10 số (hoặc nhập email).");
      return;
    }

    setPending(true);
    const { error } = isEmail
      ? await authClient.signIn.email({ email: identifier, password, rememberMe })
      : await authClient.signIn.username({ username: phone!, password, rememberMe });
    if (error) {
      setPending(false);
      setError(
        error.status === 403 && error.message
          ? error.message // tài khoản bị khoá tạm / bị vô hiệu hoá
          : error.status === 429
            ? "Bạn thử quá nhiều lần. Vui lòng đợi 1 phút rồi thử lại."
            : "SĐT/email hoặc mật khẩu không đúng.",
      );
      return;
    }
    router.replace("/");
    router.refresh();
  }

  return (
    <Card>
      <CardContent>
        <form onSubmit={onSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="identifier">Số điện thoại hoặc email</Label>
            <Input
              id="identifier"
              name="identifier"
              autoComplete="username"
              autoCapitalize="none"
              inputMode="email"
              placeholder="0901 234 567"
              required
              className="h-10"
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="password">Mật khẩu</Label>
            <Input
              id="password"
              name="password"
              type="password"
              autoComplete="current-password"
              required
              className="h-10"
            />
          </div>
          <label className="flex items-start gap-2 text-sm">
            <input type="checkbox" name="rememberMe" className="mt-0.5 size-4 accent-primary" />
            <span>
              Ghi nhớ đăng nhập
              <span className="block text-xs text-muted-foreground">
                Giữ đăng nhập 30 ngày. Không chọn: tự đăng xuất sau 8 giờ không dùng.
              </span>
            </span>
          </label>
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
          <Button type="submit" className="h-10 w-full" disabled={pending}>
            {pending && <Loader2Icon className="animate-spin" />} Đăng nhập
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}

"use client";

import { useState } from "react";
import { Loader2Icon } from "lucide-react";
import { toast } from "sonner";
import { FormField, errProps } from "@/components/form-field";
import { useConfirm } from "@/components/use-confirm";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { authClient } from "@/lib/auth-client";

export function ChangePasswordForm() {
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [pending, setPending] = useState(false);
  const { confirm: ask, dialog } = useConfirm();

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const fd = new FormData(form);
    const current = String(fd.get("current") ?? "");
    const next = String(fd.get("next") ?? "");
    const confirm = String(fd.get("confirm") ?? "");
    const errs: Record<string, string> = {};
    if (!current) errs.current = "Nhập mật khẩu hiện tại";
    if (next.length < 8) errs.next = "Mật khẩu mới tối thiểu 8 ký tự";
    else if (next.length > 128) errs.next = "Mật khẩu mới tối đa 128 ký tự";
    else if (next === current) errs.next = "Mật khẩu mới phải khác mật khẩu hiện tại";
    if (confirm !== next) errs.confirm = "Nhập lại không khớp";
    setErrors(errs);
    if (Object.keys(errs).length) return;
    const ok = await ask({
      title: "Đổi mật khẩu?",
      confirmLabel: "Đổi mật khẩu",
      body: <p>Các thiết bị khác đang đăng nhập tài khoản này sẽ bị đăng xuất.</p>,
    });
    if (!ok) return;

    setPending(true);
    const { error } = await authClient.changePassword({
      currentPassword: current,
      newPassword: next,
      revokeOtherSessions: true,
    });
    setPending(false);
    if (error) {
      if (error.status === 429) toast.error("Bạn thử quá nhiều lần. Vui lòng đợi 1 phút.");
      else setErrors({ current: "Mật khẩu hiện tại không đúng" });
      return;
    }
    form.reset();
    toast.success("Đã đổi mật khẩu. Các thiết bị khác đã bị đăng xuất.");
  }

  return (
    <Card>
      <CardContent>
        <form onSubmit={onSubmit} className="space-y-4" noValidate>
          <FormField id="current" label="Mật khẩu hiện tại" error={errors.current}>
            <Input id="current" name="current" type="password" autoComplete="current-password" {...errProps("current", errors.current)} />
          </FormField>
          <FormField id="next" label="Mật khẩu mới" error={errors.next} hint="Tối thiểu 8 ký tự">
            <Input id="next" name="next" type="password" autoComplete="new-password" {...errProps("next", errors.next)} />
          </FormField>
          <FormField id="confirm" label="Nhập lại mật khẩu mới" error={errors.confirm}>
            <Input id="confirm" name="confirm" type="password" autoComplete="new-password" {...errProps("confirm", errors.confirm)} />
          </FormField>
          <Button type="submit" className="w-full" disabled={pending}>
            {pending && <Loader2Icon className="animate-spin" />} Đổi mật khẩu
          </Button>
        </form>
      </CardContent>
      {dialog}
    </Card>
  );
}

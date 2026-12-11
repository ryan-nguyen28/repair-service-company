"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { KeyRoundIcon, LockIcon, UnlockIcon } from "lucide-react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { FormField, errProps } from "@/components/form-field";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { resetUserPasswordAction, setUserLockedAction } from "@/server/users/actions";

type Props = { id: string; name: string; banned: boolean; canLock: boolean; isSelf: boolean };

export function AccountActions({ id, name, banned, canLock, isSelf }: Props) {
  const router = useRouter();
  const [lockOpen, setLockOpen] = useState(false);
  const [pwOpen, setPwOpen] = useState(false);
  const [password, setPassword] = useState("");
  const [pwError, setPwError] = useState<string>();
  const [pending, start] = useTransition();

  function toggleLock() {
    start(async () => {
      const r = await setUserLockedAction(id, !banned);
      setLockOpen(false);
      if (!r.ok) return void toast.error(r.error);
      toast.success(banned ? "Đã mở khoá tài khoản." : "Đã khoá tài khoản và đăng xuất mọi thiết bị.");
      router.refresh();
    });
  }

  function resetPassword() {
    start(async () => {
      const r = await resetUserPasswordAction(id, { password });
      if (!r.ok) {
        setPwError(r.fieldErrors?.password ?? r.error);
        return;
      }
      setPwOpen(false);
      setPassword("");
      setPwError(undefined);
      toast.success("Đã đặt lại mật khẩu. Nhân viên cần đăng nhập lại.");
      router.refresh();
    });
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Tài khoản</CardTitle>
        <CardDescription>Khoá tài khoản thay vì xoá để giữ lịch sử. Khoá thì mọi phiên đăng nhập hết hiệu lực ngay.</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-wrap gap-2">
        {!isSelf && (
          <Button variant="outline" onClick={() => setPwOpen(true)}>
            <KeyRoundIcon /> Đặt lại mật khẩu
          </Button>
        )}
        {canLock &&
          (banned ? (
            <Button variant="outline" onClick={() => setLockOpen(true)}>
              <UnlockIcon /> Mở khoá tài khoản
            </Button>
          ) : (
            <Button variant="destructive" onClick={() => setLockOpen(true)}>
              <LockIcon /> Khoá tài khoản
            </Button>
          ))}
        {isSelf && <p className="text-sm text-muted-foreground">Đổi mật khẩu của bạn ở menu tài khoản → Đổi mật khẩu.</p>}
      </CardContent>

      <ConfirmDialog
        open={lockOpen}
        onOpenChange={setLockOpen}
        title={banned ? `Mở khoá tài khoản ${name}?` : `Khoá tài khoản ${name}?`}
        confirmLabel={banned ? "Mở khoá" : "Khoá tài khoản"}
        destructive={!banned}
        pending={pending}
        onConfirm={toggleLock}
      >
        {banned ? (
          <p>Nhân viên sẽ đăng nhập lại được bằng mật khẩu hiện tại.</p>
        ) : (
          <p>Nhân viên bị đăng xuất khỏi mọi thiết bị ngay và không đăng nhập được cho đến khi mở khoá. Dữ liệu cũ vẫn được giữ.</p>
        )}
      </ConfirmDialog>

      <ConfirmDialog
        open={pwOpen}
        onOpenChange={(o) => {
          setPwOpen(o);
          if (!o) {
            setPassword("");
            setPwError(undefined);
          }
        }}
        title={`Đặt lại mật khẩu cho ${name}`}
        confirmLabel="Đặt lại"
        pending={pending}
        onConfirm={resetPassword}
      >
        <p>Nhân viên bị đăng xuất khỏi mọi thiết bị và phải đăng nhập bằng mật khẩu mới.</p>
        <FormField id="new-password" label="Mật khẩu mới" error={pwError} className="pt-2 text-foreground">
          <Input
            id="new-password"
            type="password"
            autoComplete="new-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            {...errProps("new-password", pwError)}
          />
        </FormField>
      </ConfirmDialog>
    </Card>
  );
}

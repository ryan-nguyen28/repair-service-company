"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { LogOutIcon, MonitorSmartphoneIcon } from "lucide-react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { Button } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { formatDateTime } from "@/lib/format";
import { revokeUserSessionsAction } from "@/server/users/actions";

type SessionView = {
  id: string;
  browser: string;
  os: string;
  ipAddress: string | null;
  createdAt: string;
  lastActiveAt: string;
  rememberMe: boolean;
};

export function SessionsCard({ userId, name, sessions }: { userId: string; name: string; sessions: SessionView[] }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, start] = useTransition();

  function revokeAll() {
    start(async () => {
      const r = await revokeUserSessionsAction(userId);
      setOpen(false);
      if (!r.ok) return void toast.error(r.error);
      toast.success(`Đã đăng xuất ${r.data} thiết bị.`);
      router.refresh();
    });
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Phiên đăng nhập ({sessions.length})</CardTitle>
        <CardDescription>Các thiết bị đang đăng nhập bằng tài khoản này.</CardDescription>
        <CardAction>
          <Button variant="outline" size="sm" disabled={sessions.length === 0} onClick={() => setOpen(true)}>
            <LogOutIcon /> Đăng xuất khỏi tất cả thiết bị
          </Button>
        </CardAction>
      </CardHeader>
      <CardContent>
        {sessions.length === 0 ? (
          <p className="text-sm text-muted-foreground">Không có phiên nào đang hoạt động.</p>
        ) : (
          <ul className="divide-y">
            {sessions.map((s) => (
              <li key={s.id} className="flex items-start gap-3 py-3 text-sm">
                <MonitorSmartphoneIcon className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
                <div className="min-w-0 flex-1">
                  <p className="font-medium">
                    {s.browser} · {s.os}
                  </p>
                  <p className="text-muted-foreground">
                    IP {s.ipAddress || "không rõ"} · Hoạt động gần nhất {formatDateTime(s.lastActiveAt)}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    Đăng nhập lúc {formatDateTime(s.createdAt)} · {s.rememberMe ? "Ghi nhớ 30 ngày" : "Hết hạn sau 8 giờ không dùng"}
                  </p>
                </div>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
      <ConfirmDialog
        open={open}
        onOpenChange={setOpen}
        title={`Đăng xuất ${name} khỏi tất cả thiết bị?`}
        confirmLabel="Đăng xuất tất cả"
        destructive
        pending={pending}
        onConfirm={revokeAll}
      >
        <p>Mọi thiết bị đang đăng nhập bằng tài khoản này sẽ phải đăng nhập lại.</p>
      </ConfirmDialog>
    </Card>
  );
}

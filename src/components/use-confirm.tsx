"use client";

import { useCallback, useRef, useState } from "react";
import { ConfirmDialog } from "@/components/confirm-dialog";

type ConfirmOptions = {
  title: string;
  body?: React.ReactNode;
  confirmLabel?: string;
  destructive?: boolean;
};

/**
 * BUG-001: mọi thao tác ghi dữ liệu (tạo/sửa/xoá) phải qua popup xác nhận.
 * `if (!(await confirm({ title }))) return;` rồi mới gọi action.
 */
export function useConfirm() {
  const [opts, setOpts] = useState<ConfirmOptions | null>(null);
  const resolver = useRef<((ok: boolean) => void) | null>(null);

  const confirm = useCallback((o: ConfirmOptions) => {
    resolver.current?.(false);
    setOpts(o);
    return new Promise<boolean>((resolve) => {
      resolver.current = resolve;
    });
  }, []);

  const finish = (ok: boolean) => {
    resolver.current?.(ok);
    resolver.current = null;
    setOpts(null);
  };

  const dialog = (
    <ConfirmDialog
      open={opts !== null}
      onOpenChange={(o) => !o && finish(false)}
      title={opts?.title ?? ""}
      confirmLabel={opts?.confirmLabel}
      destructive={opts?.destructive}
      onConfirm={() => finish(true)}
    >
      {opts?.body}
    </ConfirmDialog>
  );

  return { confirm, dialog };
}

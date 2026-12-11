"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ArrowRightLeftIcon, Loader2Icon } from "lucide-react";
import { toast } from "sonner";
import { FormField, errProps } from "@/components/form-field";
import { OrderStatusBadge } from "@/components/order-badges";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { ORDER_STATUSES, ORDER_STATUS_LABEL, checkStatusChange, statusNeedsReason, type OrderStatus } from "@/lib/orders";
import { cn } from "@/lib/utils";
import { changeStatusAction } from "@/server/orders/actions";
import { TechnicianPicker, type TechnicianOption } from "./technician-picker";

const HINT: Record<OrderStatus, string> = {
  new: "Đơn vừa tiếp nhận, chưa giao việc",
  assigned: "Chọn 1–2 KTV ngay tại đây",
  postponed: "Bắt buộc lý do",
  done: "Cần ít nhất 1 khoản Thu; khoá Thu/Chi",
  cancelled: "Bắt buộc lý do; đơn không bị xoá",
};

type Props = {
  orderId: string;
  status: OrderStatus;
  version: number;
  assigneeIds: string[];
  technicians: TechnicianOption[];
  incomeCount: number;
};

export function StatusDialog({ orderId, status, version, assigneeIds, technicians, incomeCount }: Props) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [to, setTo] = useState<OrderStatus | null>(null);
  const [reason, setReason] = useState("");
  const [userIds, setUserIds] = useState<string[]>(assigneeIds);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [pending, start] = useTransition();

  const needReason = to ? statusNeedsReason(status, to) : false;

  function submit() {
    if (!to) return setErrors({ status: "Chọn trạng thái mới" });
    const toAssigned = to === "assigned";
    if (toAssigned && userIds.length === 0) return setErrors({ userIds: "Chọn ít nhất 1 KTV" });
    const assigneeCount = toAssigned ? userIds.length : assigneeIds.length;
    const err = checkStatusChange(status, to, { assigneeCount, incomeCount, reason });
    if (err) return setErrors({ [err.field]: err.message });
    start(async () => {
      const r = await changeStatusAction(orderId, { status: to, reason, version, ...(toAssigned ? { userIds } : {}) });
      if (!r.ok) {
        setErrors(r.fieldErrors ?? {});
        toast.error(r.error);
        return;
      }
      toast.success(`Đã chuyển sang "${ORDER_STATUS_LABEL[to]}".`);
      setOpen(false);
      router.refresh();
    });
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        if (pending) return;
        setOpen(o);
        if (!o) {
          setTo(null);
          setReason("");
          setUserIds(assigneeIds);
          setErrors({});
        }
      }}
    >
      <DialogTrigger asChild>
        <Button variant="outline">
          <ArrowRightLeftIcon /> Đổi trạng thái
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Đổi trạng thái đơn</DialogTitle>
          <DialogDescription asChild>
            <div className="flex items-center gap-2">
              Hiện tại: <OrderStatusBadge status={status} />
            </div>
          </DialogDescription>
        </DialogHeader>
        <div role="radiogroup" aria-label="Trạng thái mới" className="grid gap-2">
          {ORDER_STATUSES.filter((s) => s !== status).map((s) => (
            <button
              key={s}
              type="button"
              role="radio"
              aria-checked={to === s}
              onClick={() => {
                setTo(s);
                setErrors({});
              }}
              className={cn(
                "seg-item flex items-center justify-between gap-3 rounded-lg border p-3 text-left text-sm",
                to === s ? "border-primary ring-2 ring-primary/20" : "hover:bg-muted",
              )}
            >
              <OrderStatusBadge status={s} />
              <span className="text-xs text-muted-foreground">{HINT[s]}</span>
            </button>
          ))}
        </div>
        {errors.status && <p className="text-sm text-destructive">{errors.status}</p>}
        {to === "assigned" && (
          <div className="space-y-1.5">
            <p className="text-sm font-medium">
              KTV phụ trách<span className="text-destructive">*</span>
            </p>
            <TechnicianPicker
              technicians={technicians}
              selected={userIds}
              onChange={(ids) => {
                setUserIds(ids);
                setErrors({});
              }}
              invalid={Boolean(errors.userIds)}
            />
            {errors.userIds && <p className="text-xs text-destructive">{errors.userIds}</p>}
          </div>
        )}
        {to && (
          <FormField
            id="status-reason"
            label={statusNeedsReason(status, to) && (status === "done" || status === "cancelled") ? "Ghi chú mở lại đơn" : "Lý do"}
            required={needReason}
            error={errors.reason}
            hint={status === "done" ? "VD: Khách báo lỗi lại — bảo hành" : undefined}
          >
            <Textarea id="status-reason" rows={2} maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} {...errProps("status-reason", errors.reason)} />
          </FormField>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)} disabled={pending}>
            Huỷ
          </Button>
          <Button onClick={submit} disabled={pending || !to}>
            {pending && <Loader2Icon className="animate-spin" />} Xác nhận
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

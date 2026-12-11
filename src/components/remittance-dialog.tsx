"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Loader2Icon } from "lucide-react";
import { toast } from "sonner";
import { FormField } from "@/components/form-field";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { formatDateTime, formatVnd } from "@/lib/format";
import { MONEY_KIND_LABEL, REMIT_METHODS } from "@/lib/orders";
import { cn } from "@/lib/utils";
import { cancelRemittanceAction, getRemittanceDetailAction } from "@/server/remittance/actions";
import type { RemittanceDetail } from "@/server/remittance/queries";

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid grid-cols-[8rem_1fr] gap-2 py-1 text-sm">
      <dt className="text-muted-foreground">{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}

/** Mã phiếu bấm được → popup chi tiết phiếu. canCancel: Sale Admin / Super Admin huỷ được (bắt buộc lý do). */
export function RemittanceCodeButton({ id, code, cancelled, canCancel }: { id: string; code: string; cancelled?: boolean; canCancel: boolean }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [data, setData] = useState<RemittanceDetail | null>(null);
  const [cancelling, setCancelling] = useState(false);
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string>();
  const [loading, startLoad] = useTransition();
  const [pending, start] = useTransition();

  function show() {
    setOpen(true);
    setCancelling(false);
    setReason("");
    setError(undefined);
    startLoad(async () => {
      const r = await getRemittanceDetailAction(id);
      if (!r.ok) {
        toast.error(r.error);
        setOpen(false);
        return;
      }
      setData(r.data);
    });
  }

  function cancel() {
    start(async () => {
      const r = await cancelRemittanceAction(id, { reason });
      if (!r.ok) {
        setError(r.fieldErrors?.reason ?? r.error);
        return;
      }
      toast.success(`Đã huỷ phiếu ${r.data.code}. Các khoản trở lại "chưa nộp".`);
      setOpen(false);
      router.refresh();
    });
  }

  const d = data?.id === id ? data : null;
  return (
    <>
      <button
        type="button"
        onClick={show}
        className={cn(
          "rounded-sm font-medium text-primary tabular-nums hover:underline focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none",
          cancelled && "text-muted-foreground line-through",
        )}
      >
        {code}
      </button>
      <Dialog open={open} onOpenChange={(o) => !pending && setOpen(o)}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Phiếu nộp tiền {code}</DialogTitle>
            <DialogDescription>{d?.cancelledAt ? "Phiếu đã huỷ — các khoản đã trở lại chưa nộp." : "Các khoản trong phiếu đang bị khoá sửa."}</DialogDescription>
          </DialogHeader>
          {loading || !d ? (
            <div className="flex justify-center py-10">
              <Loader2Icon className="size-6 animate-spin text-muted-foreground" aria-label="Đang tải" />
            </div>
          ) : (
            <div className="space-y-4">
              <dl className="divide-y">
                <Row label="KTV giữ tiền">{d.holderName}</Row>
                <Row label="Người mang đến">{d.deliveredByName}</Row>
                <Row label="Người nhận">{d.receivedByName}</Row>
                <Row label="Lúc">{formatDateTime(d.createdAt)}</Row>
                <Row label="Hình thức">{REMIT_METHODS[d.method]}</Row>
                <Row label="Số tiền">
                  <span className="font-semibold tabular-nums">{d.amount < 0 ? `Công ty trả lại ${formatVnd(-d.amount)}` : formatVnd(d.amount)}</span>
                  <span className="ml-1 text-xs text-muted-foreground">
                    (Thu {formatVnd(d.incomeTotal)} − Chi {formatVnd(d.expenseTotal)})
                  </span>
                </Row>
                {d.note && <Row label="Ghi chú">{d.note}</Row>}
                {d.cancelledAt && (
                  <Row label="Đã huỷ">
                    <span className="text-destructive">
                      {d.cancelledByName} · {formatDateTime(d.cancelledAt)}
                    </span>
                    <div className="whitespace-pre-wrap">Lý do: {d.cancelReason}</div>
                  </Row>
                )}
              </dl>
              <div>
                <p className="mb-1 text-sm font-medium">{d.lineCount} khoản</p>
                <ul className="divide-y rounded-lg border text-sm">
                  {d.lines.map((l) => (
                    <li key={l.id} className="flex flex-wrap items-baseline gap-x-3 px-3 py-1.5">
                      <Link href={`/don-hang/${l.orderCode}`} className="font-medium text-primary hover:underline">
                        {l.orderCode}
                      </Link>
                      <span className="text-muted-foreground">{l.customerName}</span>
                      <span className={cn("ml-auto tabular-nums", l.kind === "expense" && "text-rose-700 dark:text-rose-400")}>
                        {MONEY_KIND_LABEL[l.kind]} {l.kind === "expense" ? "−" : ""}
                        {formatVnd(l.amount)}
                      </span>
                      {(l.note || l.recordedAt) && (
                        <span className="basis-full text-xs text-muted-foreground">
                          {l.recordedAt && formatDateTime(l.recordedAt)}
                          {l.note && ` · ${l.note}`}
                        </span>
                      )}
                    </li>
                  ))}
                </ul>
              </div>
              {canCancel && !d.cancelledAt && cancelling && (
                <FormField id="cancel-reason" label="Lý do huỷ phiếu" error={error}>
                  <Textarea
                    id="cancel-reason"
                    rows={2}
                    maxLength={500}
                    autoFocus
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                    placeholder="VD: Đếm nhầm, KTV cần sửa lại khoản Chi"
                    aria-invalid={Boolean(error) || undefined}
                  />
                </FormField>
              )}
            </div>
          )}
          {canCancel && d && !d.cancelledAt && (
            <DialogFooter>
              {cancelling ? (
                <>
                  <Button variant="ghost" disabled={pending} onClick={() => setCancelling(false)}>
                    Thôi
                  </Button>
                  <Button variant="destructive" disabled={pending || !reason.trim()} onClick={cancel}>
                    {pending && <Loader2Icon className="animate-spin" />} Xác nhận huỷ phiếu
                  </Button>
                </>
              ) : (
                <Button variant="outline" className="text-destructive" onClick={() => setCancelling(true)}>
                  Huỷ phiếu…
                </Button>
              )}
            </DialogFooter>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}

"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { ExternalLinkIcon, Loader2Icon } from "lucide-react";
import { toast } from "sonner";
import { OrderFlagBadges, OrderStatusBadge } from "@/components/order-badges";
import { PaymentMethodBadge } from "@/components/payment-method-badge";
import { PhoneLink } from "@/components/phone-link";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { formatDateTime, formatVnd } from "@/lib/format";
import {
  CHANNELS,
  MONEY_KIND_LABEL,
  ORDER_STATUS_LABEL,
  SERVICE_TYPES,
  URGENCY,
  sumLines,
  type Channel,
  type ServiceType,
  type Urgency,
} from "@/lib/orders";
import { cn } from "@/lib/utils";
import { getOrderQuickViewAction, type OrderQuickView } from "@/server/finance/actions";

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid grid-cols-[7.5rem_1fr] gap-2 py-1.5 text-sm">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="min-w-0 break-words">{children}</dd>
    </div>
  );
}

/** SA-301: mã đơn bấm được → popup chi tiết đơn (chỉ xem), có link sang trang đơn đầy đủ */
export function OrderCodeButton({ code }: { code: string }) {
  const [open, setOpen] = useState(false);
  const [data, setData] = useState<OrderQuickView | null>(null);
  const [pending, start] = useTransition();

  function show() {
    setOpen(true);
    start(async () => {
      const r = await getOrderQuickViewAction(code);
      if (!r.ok) {
        toast.error(r.error);
        setOpen(false);
        return;
      }
      setData(r.data);
    });
  }

  const totals = data ? sumLines(data.lines) : null;

  return (
    <>
      <button
        type="button"
        onClick={show}
        className="rounded font-medium whitespace-nowrap text-primary underline-offset-4 outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50"
      >
        {code}
      </button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle className="flex flex-wrap items-center gap-2">
              Đơn {code}
              {data && <OrderStatusBadge status={data.status} />}
              {data && <OrderFlagBadges flags={data.flags} />}
            </DialogTitle>
            <DialogDescription>
              {data ? `Tạo bởi ${data.createdByName} · ${formatDateTime(data.createdAt)}` : "Đang tải…"}
            </DialogDescription>
          </DialogHeader>

          {pending || !data ? (
            <div className="flex justify-center py-10">
              <Loader2Icon className="size-6 animate-spin text-muted-foreground" aria-label="Đang tải" />
            </div>
          ) : (
            <div className="space-y-4">
              {data.statusReason && (
                <p className="text-sm">
                  <span className="text-muted-foreground">Lý do {ORDER_STATUS_LABEL[data.status].toLowerCase()}:</span> {data.statusReason}
                </p>
              )}
              <dl className="divide-y">
                <Row label="Khách hàng">
                  <span className="font-medium">{data.customer.name}</span>{" "}
                  <PhoneLink phone={data.customer.phone} name={data.customer.name} />
                </Row>
                <Row label="Địa chỉ">{data.address ?? "—"}</Row>
                <Row label="Thiết bị">{data.device}</Row>
                <Row label="Dịch vụ">
                  {SERVICE_TYPES[data.serviceType as ServiceType]} — <span className="whitespace-pre-wrap">{data.issueDescription}</span>
                </Row>
                <Row label="Mức độ / kênh">
                  {URGENCY[data.urgency as Urgency]} · {CHANNELS[data.channel as Channel]}
                </Row>
                <Row label="Lịch hẹn">{data.appointmentAt ? formatDateTime(data.appointmentAt) : "—"}</Row>
                <Row label="KTV">{data.assignees.length ? data.assignees.map((a) => a.name).join(", ") : "Chưa giao"}</Row>
              </dl>

              <section aria-labelledby="qv-money" className="space-y-2">
                <h3 id="qv-money" className="text-sm font-semibold">
                  Thu / Chi ({data.lines.length})
                </h3>
                {data.lines.length === 0 && <p className="text-sm text-muted-foreground">Chưa có khoản nào.</p>}
                <ul className="space-y-1.5">
                  {data.lines.map((l) => (
                    <li
                      key={l.id}
                      className={cn(
                        "rounded-lg border border-l-4 p-2.5 text-sm",
                        l.kind === "income" ? "border-l-emerald-500" : "border-l-rose-500",
                      )}
                    >
                      <div className="font-medium">
                        {MONEY_KIND_LABEL[l.kind]} {formatVnd(l.amount)}
                        {l.kind === "income" && <PaymentMethodBadge method={l.paymentMethod} className="ml-2" />}
                      </div>
                      {l.note && <div className="text-muted-foreground">{l.note}</div>}
                      <div className="text-xs text-muted-foreground">
                        {l.createdByName} · {formatDateTime(l.createdAt)}
                      </div>
                    </li>
                  ))}
                </ul>
                {totals && (
                  <p className="text-right text-sm">
                    Thu {formatVnd(totals.income)} · Chi {formatVnd(totals.expense)} ·{" "}
                    <span className="font-semibold">Tiền về {formatVnd(totals.net)}</span>
                  </p>
                )}
              </section>

              {data.notes.length > 0 && (
                <section aria-labelledby="qv-notes" className="space-y-1">
                  <h3 id="qv-notes" className="text-sm font-semibold">
                    Ghi chú gần nhất
                  </h3>
                  <ul className="divide-y text-sm">
                    {data.notes.map((n) => (
                      <li key={n.id} className="py-1.5">
                        <p className="whitespace-pre-wrap">{n.body}</p>
                        <p className="text-xs text-muted-foreground">
                          {n.createdByName} · {formatDateTime(n.createdAt)}
                        </p>
                      </li>
                    ))}
                  </ul>
                </section>
              )}
            </div>
          )}

          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>
              Đóng
            </Button>
            <Button asChild>
              <Link href={`/don-hang/${code}`}>
                <ExternalLinkIcon /> Mở trang đơn
              </Link>
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

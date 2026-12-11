"use client";

import { Fragment, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ChevronDownIcon, HandCoinsIcon, Loader2Icon } from "lucide-react";
import { toast } from "sonner";
import { FormField } from "@/components/form-field";
import { RemitStatusBadge } from "@/components/remit-status-badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatDate, formatDateTime, formatVnd } from "@/lib/format";
import { MONEY_KIND_LABEL, REMIT_METHODS, vnDate, type RemitMethod } from "@/lib/orders";
import { cn } from "@/lib/utils";
import { createRemittancesAction } from "@/server/remittance/actions";
import type { Holding } from "@/server/remittance/queries";

type Tech = { id: string; name: string };

/** Số phải nộp: dương = KTV nộp công ty; âm = công ty trả lại KTV */
function AmountText({ amount, className }: { amount: number; className?: string }) {
  return (
    <span className={cn("tabular-nums", amount < 0 && "text-rose-700 dark:text-rose-400", className)}>
      {amount < 0 ? `Trả lại ${formatVnd(-amount)}` : formatVnd(amount)}
    </span>
  );
}

/** SA-403: KTV đang giữ tiền → chọn → xác nhận đã nhận đủ (mỗi KTV 1 phiếu) */
export function HoldingsPanel({ holdings, technicians }: { holdings: Holding[]; technicians: Tech[] }) {
  const router = useRouter();
  const [selected, setSelected] = useState<string[]>([]);
  const [open, setOpen] = useState<string | null>(null);
  const [dialog, setDialog] = useState(false);
  const [deliveredBy, setDeliveredBy] = useState("");
  const [method, setMethod] = useState<RemitMethod | null>(null);
  const [note, setNote] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [pending, start] = useTransition();

  const chosen = holdings.filter((h) => selected.includes(h.holderId));
  // Chiều tiền: KTV nộp công ty (dương) / công ty trả lại KTV (âm, Chi > Thu)
  const received = chosen.reduce((s, h) => s + Math.max(h.amount, 0), 0);
  const paid = chosen.reduce((s, h) => s + Math.max(-h.amount, 0), 0);
  const confirmLabel =
    received && paid
      ? `Xác nhận: nhận ${formatVnd(received)}, trả lại ${formatVnd(paid)}`
      : paid
        ? `Xác nhận đã trả lại KTV ${formatVnd(paid)}`
        : received
          ? `Xác nhận đã nhận đủ ${formatVnd(received)}`
          : "Xác nhận đối soát (0 ₫)";
  const allChecked = holdings.length > 0 && selected.length === holdings.length;
  const toggle = (id: string) => setSelected((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));

  function openDialog() {
    // 1 KTV đang hoạt động → mặc định chính KTV đó mang tiền đến
    const only = chosen.length === 1 && technicians.some((t) => t.id === chosen[0].holderId) ? chosen[0].holderId : "";
    setDeliveredBy(only);
    setMethod(null);
    setNote("");
    setErrors({});
    setDialog(true);
  }

  function submit() {
    const errs: Record<string, string> = {};
    if (!deliveredBy) errs.deliveredBy = "Chọn người mang tiền đến";
    if (!method) errs.method = "Chọn hình thức nộp";
    setErrors(errs);
    if (Object.keys(errs).length) return;
    start(async () => {
      const r = await createRemittancesAction({
        items: chosen.map((h) => ({ holderId: h.holderId, lineIds: h.lines.map((l) => l.id), amount: h.amount })),
        deliveredBy,
        method,
        note,
      });
      if (!r.ok) {
        setErrors(r.fieldErrors ?? {});
        toast.error(r.error);
        if (r.code === "CONFLICT") {
          setDialog(false);
          setSelected([]);
          router.refresh();
        }
        return;
      }
      toast.success(`Đã lập ${r.data.length} phiếu: ${r.data.map((x) => x.code).join(", ")}`);
      setDialog(false);
      setSelected([]);
      router.refresh();
    });
  }

  if (holdings.length === 0) {
    return <p className="rounded-lg border border-dashed p-8 text-center text-sm text-muted-foreground">Không KTV nào đang giữ tiền — mọi khoản đã nộp đủ.</p>;
  }

  return (
    <div className="space-y-3">
      <div className="rounded-lg ring-1 ring-foreground/10">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-10">
                <input
                  type="checkbox"
                  className="size-4 accent-primary"
                  aria-label="Chọn tất cả KTV"
                  checked={allChecked}
                  onChange={() => setSelected(allChecked ? [] : holdings.map((h) => h.holderId))}
                />
              </TableHead>
              <TableHead>KTV</TableHead>
              <TableHead className="hidden text-right sm:table-cell">Thu trực tiếp</TableHead>
              <TableHead className="hidden text-right sm:table-cell">Chi đã ứng</TableHead>
              <TableHead className="text-right">Phải nộp</TableHead>
              <TableHead className="hidden md:table-cell">Từ ngày</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {holdings.map((h) => {
              const expanded = open === h.holderId;
              const checked = selected.includes(h.holderId);
              return (
                <Fragment key={h.holderId}>
                  <TableRow data-state={checked ? "selected" : undefined}>
                    <TableCell>
                      <input type="checkbox" className="size-4 accent-primary" aria-label={`Chọn ${h.name}`} checked={checked} onChange={() => toggle(h.holderId)} />
                    </TableCell>
                    <TableCell>
                      <button
                        type="button"
                        className="flex items-center gap-1 rounded-sm text-left font-medium hover:underline focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none"
                        aria-expanded={expanded}
                        onClick={() => setOpen(expanded ? null : h.holderId)}
                      >
                        <ChevronDownIcon className={cn("size-4 shrink-0 transition-transform", expanded && "rotate-180")} aria-hidden />
                        {h.name}
                      </button>
                      <div className="ml-5 text-xs text-muted-foreground">
                        {h.lines.length} khoản
                        {h.banned && <span className="ml-1 text-destructive">(đã khoá)</span>}
                        {h.overdueCount > 0 && <RemitStatusBadge status="pending" overdue className="ml-1" />}
                      </div>
                    </TableCell>
                    <TableCell className="hidden text-right tabular-nums sm:table-cell">{formatVnd(h.income)}</TableCell>
                    <TableCell className="hidden text-right tabular-nums sm:table-cell">{h.expense ? formatVnd(h.expense) : "—"}</TableCell>
                    <TableCell className="text-right font-semibold">
                      <AmountText amount={h.amount} />
                    </TableCell>
                    <TableCell className="hidden text-sm text-muted-foreground md:table-cell">{formatDate(vnDate(h.oldestAt))}</TableCell>
                  </TableRow>
                  {expanded && (
                    <TableRow className="bg-muted/30 hover:bg-muted/30">
                      <TableCell />
                      <TableCell colSpan={5} className="py-2">
                        <ul className="divide-y text-sm">
                          {h.lines.map((l) => (
                            <li key={l.id} className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5 py-1.5">
                              <Link href={`/don-hang/${l.orderCode}`} className="font-medium text-primary hover:underline">
                                {l.orderCode}
                              </Link>
                              <span className="text-muted-foreground">{l.customerName}</span>
                              <span className="text-xs text-muted-foreground">{formatDateTime(l.createdAt)}</span>
                              <span className={cn("ml-auto tabular-nums", l.kind === "expense" && "text-rose-700 dark:text-rose-400")}>
                                {MONEY_KIND_LABEL[l.kind]} {l.kind === "expense" ? "−" : ""}
                                {formatVnd(l.amount)}
                              </span>
                              {l.note && <span className="basis-full text-xs text-muted-foreground">{l.note}</span>}
                            </li>
                          ))}
                        </ul>
                      </TableCell>
                    </TableRow>
                  )}
                </Fragment>
              );
            })}
          </TableBody>
        </Table>
      </div>

      <div className="sticky bottom-3 z-10 flex flex-wrap items-center gap-3 rounded-xl border bg-background/95 p-3 shadow-md backdrop-blur">
        <p className="text-sm">
          {chosen.length === 0 ? (
            <span className="text-muted-foreground">Chọn KTV để đối soát (nhận tiền KTV nộp, hoặc trả lại khi Chi nhiều hơn Thu).</span>
          ) : (
            <>
              Đã chọn <b>{chosen.length}</b> KTV
              {received > 0 && (
                <>
                  {" "}
                  · Công ty nhận <b className="tabular-nums">{formatVnd(received)}</b>
                </>
              )}
              {paid > 0 && (
                <>
                  {" "}
                  · Trả lại KTV <b className="text-rose-700 tabular-nums dark:text-rose-400">{formatVnd(paid)}</b>
                </>
              )}
            </>
          )}
        </p>
        <Button className="ml-auto" disabled={chosen.length === 0} onClick={openDialog}>
          <HandCoinsIcon /> Đối soát tiền
        </Button>
      </div>

      <Dialog open={dialog} onOpenChange={(o) => !pending && setDialog(o)}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Đối soát tiền với KTV</DialogTitle>
            <DialogDescription>
              Chốt toàn bộ tiền KTV đang giữ tính đến bây giờ: KTV nộp phần Thu trừ Chi; nếu Chi nhiều hơn Thu thì công ty trả lại KTV. Mỗi KTV 1 phiếu; khoản trong phiếu sẽ bị khoá sửa.
            </DialogDescription>
          </DialogHeader>
          <ul className="divide-y rounded-lg border text-sm">
            {chosen.map((h) => (
              <li key={h.holderId} className="flex items-center justify-between gap-2 px-3 py-2">
                <span>
                  <span className="font-medium">{h.name}</span>
                  <span className="ml-1 text-xs text-muted-foreground">
                    · {h.lines.length} khoản · Thu {formatVnd(h.income)}
                    {h.expense > 0 && ` − Chi ${formatVnd(h.expense)}`}
                  </span>
                </span>
                <span className="text-right">
                  <span className="block text-xs text-muted-foreground">{h.amount < 0 ? "Công ty trả lại" : "KTV nộp"}</span>
                  <span className="font-medium tabular-nums">{formatVnd(Math.abs(h.amount))}</span>
                </span>
              </li>
            ))}
            {received > 0 && (
              <li className="flex items-center justify-between px-3 py-2 font-semibold">
                <span>Công ty nhận</span>
                <span className="tabular-nums">{formatVnd(received)}</span>
              </li>
            )}
            {paid > 0 && (
              <li className="flex items-center justify-between px-3 py-2 font-semibold text-rose-700 dark:text-rose-400">
                <span>Công ty trả lại KTV</span>
                <span className="tabular-nums">{formatVnd(paid)}</span>
              </li>
            )}
          </ul>

          <div className="space-y-3">
            <FormField id="deliveredBy" label={paid && !received ? "KTV nhận tiền" : "Người mang tiền đến"} required error={errors.deliveredBy}>
              <Select value={deliveredBy} onValueChange={setDeliveredBy}>
                <SelectTrigger id="deliveredBy" className="w-full" aria-invalid={Boolean(errors.deliveredBy) || undefined}>
                  <SelectValue placeholder="Chọn KTV" />
                </SelectTrigger>
                <SelectContent>
                  {technicians.map((t) => (
                    <SelectItem key={t.id} value={t.id}>
                      {t.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </FormField>
            <FormField id="method" label={paid && !received ? "Hình thức trả" : "Hình thức nộp"} required error={errors.method}>
              <div id="method" role="radiogroup" aria-label="Hình thức nộp" className="grid grid-cols-2 gap-2">
                {(Object.keys(REMIT_METHODS) as RemitMethod[]).map((m) => (
                  <button
                    key={m}
                    type="button"
                    role="radio"
                    aria-checked={method === m}
                    onClick={() => setMethod(m)}
                    className={cn(
                      "seg-item rounded-lg border px-3 text-sm font-medium",
                      method === m ? "border-primary bg-primary/5 text-foreground ring-2 ring-primary/20" : "text-muted-foreground hover:bg-muted",
                      errors.method && !method && "border-destructive/60",
                    )}
                  >
                    {REMIT_METHODS[m]}
                  </button>
                ))}
              </div>
            </FormField>
            <FormField id="note" label="Ghi chú" required={false} error={errors.note}>
              <Input id="note" maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} placeholder="VD: KTV Một nộp giúp KTV Hai" />
            </FormField>
          </div>

          <DialogFooter>
            <Button variant="ghost" disabled={pending} onClick={() => setDialog(false)}>
              Huỷ
            </Button>
            <Button disabled={pending} onClick={submit}>
              {pending && <Loader2Icon className="animate-spin" />}
              {confirmLabel}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

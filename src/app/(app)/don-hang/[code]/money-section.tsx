"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Loader2Icon, LockIcon, PencilIcon, PlusIcon, Trash2Icon } from "lucide-react";
import { toast } from "sonner";
import { FormField, errProps } from "@/components/form-field";
import { MoneyInput } from "@/components/money-input";
import { PaymentMethodBadge } from "@/components/payment-method-badge";
import { RemitStatusBadge } from "@/components/remit-status-badge";
import { useConfirm } from "@/components/use-confirm";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { formatDateTime, formatVnd } from "@/lib/format";
import { MONEY_KIND_LABEL, PAYMENT_METHODS, checkLineNotes, isCashLine, sumLines, type MoneyKind, type PaymentMethod } from "@/lib/orders";
import { cn } from "@/lib/utils";
import { deleteMoneyLineAction, saveMoneyLineAction } from "@/server/orders/actions";

export type LineView = {
  id: string;
  kind: MoneyKind;
  amount: number;
  note: string | null;
  paymentMethod: PaymentMethod | null;
  /** EPIC 4: người cầm tiền (null = Công ty) + mã phiếu nộp (null = chưa nộp) */
  holderId: string | null;
  holderName: string | null;
  remittanceCode: string | null;
  createdById: string;
  createdByName: string;
  createdAt: string;
};

/** Khoản đang sửa (id có = khoản cũ, không có = khoản mới) */
/** holderId: undefined = chưa chọn (Sale Admin bắt buộc chọn với khoản tiền mặt), null = Công ty */
type Draft = { id?: string; kind: MoneyKind; amount: number | null; note: string; paymentMethod: PaymentMethod | null; holderId?: string | null };

const COMPANY = "__company__";

type Props = {
  orderId: string;
  lines: LineView[];
  userId: string;
  /** Sale Admin: sửa mọi khoản. KTV: chỉ khoản của mình */
  canEditAll: boolean;
  /** Đơn Hoàn thành / Hủy → chỉ xem */
  locked: boolean;
  lockedReason?: string;
  /** Sale Admin chọn người cầm tiền: KTV đang hoạt động, KTV phụ trách đơn lên đầu */
  technicians?: { id: string; name: string }[];
  assigneeIds?: string[];
};

const TONE: Record<MoneyKind, string> = {
  income: "border-l-emerald-500",
  expense: "border-l-rose-500",
};

const sameAsSaved = (d: Draft, l: LineView) =>
  d.kind === l.kind &&
  d.amount === l.amount &&
  d.note === (l.note ?? "") &&
  (d.kind !== "income" || d.paymentMethod === l.paymentMethod) &&
  (d.holderId === undefined || !isCashLine(d) || d.holderId === l.holderId);

const describe = (l: { kind: MoneyKind; amount: number | null }) => `${MONEY_KIND_LABEL[l.kind]} ${formatVnd(l.amount ?? 0)}`;

/**
 * SA-206/207/208: Thu/Chi của đơn. Mặc định chỉ xem; mỗi khoản có nút Sửa / Xoá riêng
 * và chỉ sửa 1 khoản mỗi lần → lưu đúng khoản đó, không lưu nhầm khoản khác.
 */
export function MoneySection({ orderId, lines, userId, canEditAll, locked, lockedReason, technicians = [], assigneeIds = [] }: Props) {
  const router = useRouter();
  // Khoản đã nộp (có mã phiếu) bị khoá — muốn sửa phải huỷ phiếu ở trang Nộp tiền
  const canEdit = (l: LineView) => !locked && !l.remittanceCode && (canEditAll || l.createdById === userId);
  const holderOptions = [...technicians].sort((a, b) => Number(assigneeIds.includes(b.id)) - Number(assigneeIds.includes(a.id)));
  /** Sale Admin thêm khoản: đơn có đúng 1 KTV thì chọn sẵn KTV đó */
  const defaultHolder = canEditAll && assigneeIds.length === 1 && technicians.some((t) => t.id === assigneeIds[0]) ? assigneeIds[0] : undefined;
  /** null = không sửa gì; "new" = đang thêm khoản mới; còn lại = id khoản đang sửa */
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [pending, start] = useTransition();
  const { confirm, dialog } = useConfirm();

  const editingLine = editingId && editingId !== "new" ? lines.find((l) => l.id === editingId) : undefined;
  const dirty = draft !== null && (editingLine ? !sameAsSaved(draft, editingLine) : true);

  // Tổng hiển thị theo bản đang sửa để thấy ngay tiền về
  const totals = sumLines([
    ...lines.map((l) => (draft && l.id === editingId ? { kind: draft.kind, amount: draft.amount } : l)),
    ...(editingId === "new" && draft ? [{ kind: draft.kind, amount: draft.amount }] : []),
  ]);

  const patch = (p: Partial<Draft>) => setDraft((d) => (d ? { ...d, ...p } : d));

  /** Rời khoản đang sửa; có thay đổi chưa lưu thì hỏi trước */
  async function leaveCurrent(): Promise<boolean> {
    if (!dirty) return true;
    return confirm({
      title: "Bỏ thay đổi chưa lưu?",
      confirmLabel: "Bỏ thay đổi",
      destructive: true,
      body: <p>Khoản đang sửa sẽ trở lại như trước.</p>,
    });
  }

  async function begin(id: string, d: Draft) {
    if (editingId === id) return;
    if (!(await leaveCurrent())) return;
    setErrors({});
    setEditingId(id);
    setDraft(d);
  }

  const startEdit = (l: LineView) =>
    begin(l.id, { id: l.id, kind: l.kind, amount: l.amount, note: l.note ?? "", paymentMethod: l.paymentMethod, holderId: isCashLine(l) ? l.holderId : defaultHolder });
  // SA-207: hình thức Thu để trống — người nhập bắt buộc tự chọn
  const startAdd = (kind: MoneyKind) => begin("new", { kind, amount: null, note: "", paymentMethod: null, holderId: defaultHolder });

  async function cancel() {
    if (!(await leaveCurrent())) return;
    setEditingId(null);
    setDraft(null);
    setErrors({});
  }

  /** Server chỉ ghi đúng 1 khoản (thêm / sửa / xoá) — khoản khác giữ nguyên */
  function submit(call: () => ReturnType<typeof saveMoneyLineAction>, onDone: string) {
    start(async () => {
      const r = await call();
      if (!r.ok) {
        setErrors(r.fieldErrors ?? {});
        toast.error(r.error);
        return;
      }
      toast.success(onDone);
      setEditingId(null);
      setDraft(null);
      setErrors({});
      router.refresh();
    });
  }

  async function save() {
    if (!draft || pending) return;
    const errs: Record<string, string> = {};
    if (!draft.amount || draft.amount <= 0) errs.amount = "Nhập số tiền";
    if (draft.kind === "income" && !draft.paymentMethod) errs.paymentMethod = "Chọn hình thức Thu";
    if (canEditAll && isCashLine(draft) && draft.holderId === undefined) errs.holderId = draft.kind === "expense" ? "Chọn người chi" : "Chọn người thu tiền";
    // Luật ghi chú tính trên cả đơn sau khi lưu (khoản cũ theo thứ tự nhập, khoản mới nối cuối)
    const after = [
      ...lines.map((l) => (l.id === editingId ? { kind: draft.kind, note: draft.note } : { kind: l.kind, note: l.note })),
      ...(editingId === "new" ? [{ kind: draft.kind, note: draft.note }] : []),
    ];
    const draftPos = editingId === "new" ? after.length - 1 : lines.findIndex((l) => l.id === editingId);
    const noteErr = checkLineNotes(after).get(draftPos);
    if (noteErr) errs.note = noteErr;
    setErrors(errs);
    if (Object.keys(errs).length) return;

    const isNew = editingId === "new";
    const ok = await confirm({
      title: isNew ? `Thêm khoản ${MONEY_KIND_LABEL[draft.kind]}?` : "Lưu thay đổi khoản này?",
      confirmLabel: isNew ? "Thêm" : "Lưu",
      body: (
        <>
          {editingLine && (
            <p className="text-muted-foreground line-through">
              {describe(editingLine)}
              {editingLine.kind === "income" && editingLine.paymentMethod && ` · ${PAYMENT_METHODS[editingLine.paymentMethod]}`}
            </p>
          )}
          <p className="font-medium">
            {describe(draft)}
            {draft.kind === "income" && draft.paymentMethod && ` · ${PAYMENT_METHODS[draft.paymentMethod]}`}
          </p>
          {canEditAll && isCashLine(draft) && (
            <p>
              {draft.kind === "expense" ? "Người chi" : "Người thu tiền"}: <b>{holderLabel(draft.holderId)}</b>
            </p>
          )}
          {draft.note.trim() && <p className="text-muted-foreground">{draft.note.trim()}</p>}
          <p>
            Tiền về sau khi lưu: <b>{formatVnd(totals.net)}</b>
          </p>
        </>
      ),
    });
    if (!ok) return;

    const d = draft;
    submit(
      () =>
        saveMoneyLineAction(orderId, {
          id: d.id,
          kind: d.kind,
          amount: d.amount,
          note: d.note,
          paymentMethod: d.kind === "income" ? d.paymentMethod : null,
          // KTV nhập: server luôn ghi là chính KTV đó
          ...(canEditAll && isCashLine(d) ? { holderId: d.holderId } : {}),
        }),
      isNew ? "Đã thêm khoản." : "Đã lưu khoản.",
    );
  }

  async function remove(l: LineView) {
    if (pending || !(await leaveCurrent())) return;
    setEditingId(null);
    setDraft(null);
    const after = sumLines(lines.filter((x) => x.id !== l.id));
    const ok = await confirm({
      title: "Xoá khoản này?",
      confirmLabel: "Xoá khoản",
      destructive: true,
      body: (
        <>
          <p className="font-medium">
            {describe(l)}
            {l.note && ` — ${l.note}`}
          </p>
          <p className="text-destructive">Không khôi phục được (vẫn ghi trong dòng thời gian).</p>
          <p>
            Tiền về sau khi xoá: <b>{formatVnd(after.net)}</b>
          </p>
        </>
      ),
    });
    if (!ok) return;
    submit(() => deleteMoneyLineAction(orderId, l.id), "Đã xoá khoản.");
  }

  function holderLabel(id: string | null | undefined) {
    if (id === null) return "Công ty";
    return technicians.find((t) => t.id === id)?.name ?? lines.find((l) => l.holderId === id)?.holderName ?? "?";
  }

  function editor(d: Draft) {
    const id = (f: string) => `line-edit-${f}`;
    const err = (f: string) => errors[f];
    return (
      <div className={cn("rounded-lg border border-l-4 bg-card p-3 ring-2 ring-primary/40", TONE[d.kind])}>
        <div className="mb-2 flex items-center gap-2">
          <div className="inline-flex rounded-md bg-muted p-0.5" role="radiogroup" aria-label="Loại">
            {(["income", "expense"] as const).map((k) => (
              <button
                key={k}
                type="button"
                role="radio"
                aria-checked={d.kind === k}
                onClick={() => patch({ kind: k })}
                className={cn("seg-item rounded px-3 text-sm font-medium", d.kind === k ? "bg-background shadow-sm" : "text-muted-foreground hover:text-foreground")}
              >
                {MONEY_KIND_LABEL[k]}
              </button>
            ))}
          </div>
          <span className="ml-auto rounded-full bg-primary/10 px-2 py-0.5 text-xs font-medium text-primary">
            {editingId === "new" ? "Khoản mới" : "Đang sửa"}
          </span>
        </div>
        {d.kind === "income" && (
          <FormField id={id("paymentMethod")} label="Hình thức Thu" error={err("paymentMethod")} className="mb-3">
            <div id={id("paymentMethod")} role="radiogroup" aria-label="Hình thức Thu" aria-invalid={Boolean(err("paymentMethod")) || undefined} className="grid grid-cols-2 gap-2">
              {(Object.keys(PAYMENT_METHODS) as PaymentMethod[]).map((m) => (
                <button
                  key={m}
                  type="button"
                  role="radio"
                  aria-checked={d.paymentMethod === m}
                  onClick={() => patch({ paymentMethod: m })}
                  className={cn(
                    "seg-item rounded-lg border px-3 text-sm font-medium",
                    d.paymentMethod === m ? "border-primary bg-primary/5 text-foreground ring-2 ring-primary/20" : "text-muted-foreground hover:bg-muted",
                    err("paymentMethod") && !d.paymentMethod && "border-destructive/60",
                  )}
                >
                  {PAYMENT_METHODS[m]}
                </button>
              ))}
            </div>
          </FormField>
        )}
        {canEditAll && isCashLine(d) && (
          <FormField
            id={id("holderId")}
            label={d.kind === "expense" ? "Người chi (ứng tiền)" : "Người thu tiền"}
            error={err("holderId")}
            hint="KTV cầm tiền phải nộp lại công ty. Chọn Công ty nếu khách trả tại cửa hàng / công ty tự chi."
            className="mb-3"
          >
            <Select value={d.holderId === undefined ? "" : (d.holderId ?? COMPANY)} onValueChange={(v) => patch({ holderId: v === COMPANY ? null : v })}>
              <SelectTrigger id={id("holderId")} className="w-full sm:w-72" {...errProps(id("holderId"), err("holderId"))}>
                <SelectValue placeholder="Chọn KTV hoặc Công ty" />
              </SelectTrigger>
              <SelectContent>
                {holderOptions.map((t) => (
                  <SelectItem key={t.id} value={t.id}>
                    {t.name}
                    {assigneeIds.includes(t.id) ? " (phụ trách đơn)" : ""}
                  </SelectItem>
                ))}
                {/* Người cầm tiền cũ đã bị khoá vẫn hiện để giữ nguyên */}
                {d.holderId && !technicians.some((t) => t.id === d.holderId) && <SelectItem value={d.holderId}>{holderLabel(d.holderId)} (đã khoá)</SelectItem>}
                <SelectItem value={COMPANY}>Công ty</SelectItem>
              </SelectContent>
            </Select>
          </FormField>
        )}
        <div className="grid gap-3 sm:grid-cols-[12rem_1fr]">
          <FormField id={id("amount")} label="Số tiền" error={err("amount")}>
            <MoneyInput
              id={id("amount")}
              placeholder="0"
              autoFocus
              value={d.amount}
              onValueChange={(v) => patch({ amount: v })}
              {...errProps(id("amount"), err("amount"))}
            />
          </FormField>
          <FormField id={id("note")} label="Ghi chú" required={d.kind === "expense"} error={err("note")}>
            <Input
              id={id("note")}
              maxLength={300}
              placeholder={d.kind === "expense" ? "VD: Mua tụ điện ở cửa hàng Minh Phát" : "VD: Khách trả tiền mặt"}
              value={d.note}
              onChange={(e) => patch({ note: e.target.value })}
              {...errProps(id("note"), err("note"))}
            />
          </FormField>
        </div>
        <div className="mt-3 flex justify-end gap-2">
          <Button type="button" variant="ghost" size="sm" disabled={pending} onClick={cancel}>
            Huỷ
          </Button>
          <Button type="button" size="sm" disabled={!dirty || pending} onClick={save}>
            {pending && <Loader2Icon className="animate-spin" />} {editingId === "new" ? "Thêm khoản" : "Lưu khoản"}
          </Button>
        </div>
      </div>
    );
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Thu / Chi</CardTitle>
        <CardDescription>
          {locked
            ? lockedReason
            : `${canEditAll ? "Bấm Sửa ở từng khoản để sửa." : "Bạn chỉ sửa được khoản do mình nhập (bấm Sửa ở từng khoản)."} Chi bắt buộc ghi chú; từ khoản Thu thứ 2 bắt buộc ghi chú.`}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        {lines.map((l) =>
          editingId === l.id && draft ? (
            <div key={l.id}>{editor(draft)}</div>
          ) : (
            <div key={l.id} className={cn("flex items-start gap-2 rounded-lg border border-l-4 p-3 text-sm", canEdit(l) ? "bg-card" : "bg-muted/30", TONE[l.kind])}>
              <div className="min-w-0 flex-1">
                <div className="font-medium">
                  {MONEY_KIND_LABEL[l.kind]} {formatVnd(l.amount)}
                  {l.kind === "income" && <PaymentMethodBadge method={l.paymentMethod} className="ml-2" />}
                </div>
                {l.note && <div className="text-muted-foreground">{l.note}</div>}
                {isCashLine(l) && (
                  <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs">
                    <span className="text-muted-foreground">
                      {l.kind === "expense" ? "Người chi" : "Người thu"}: <span className="font-medium text-foreground">{l.holderName ?? "Công ty"}</span>
                    </span>
                    {l.holderId && <RemitStatusBadge status={l.remittanceCode ? "remitted" : "pending"} code={l.remittanceCode} />}
                  </div>
                )}
                <div className="text-xs text-muted-foreground">
                  {l.createdByName} · {formatDateTime(l.createdAt)}
                </div>
              </div>
              {canEdit(l) ? (
                <div className="flex shrink-0 gap-1">
                  <Button type="button" variant="outline" size="sm" disabled={pending} onClick={() => startEdit(l)} aria-label={`Sửa khoản ${describe(l)}`}>
                    <PencilIcon /> Sửa
                  </Button>
                  <Button type="button" variant="ghost" size="icon-sm" disabled={pending} onClick={() => remove(l)} aria-label={`Xoá khoản ${describe(l)}`}>
                    <Trash2Icon className="text-destructive" />
                  </Button>
                </div>
              ) : (
                <LockIcon className="size-4 shrink-0 text-muted-foreground" aria-label={l.remittanceCode ? `Đã nộp trong phiếu ${l.remittanceCode} — huỷ phiếu để sửa` : "Chỉ xem"} />
              )}
            </div>
          ),
        )}

        {editingId === "new" && draft && editor(draft)}

        {lines.length === 0 && editingId !== "new" && (
          <p className="rounded-lg border border-dashed p-4 text-center text-sm text-muted-foreground">Chưa có khoản Thu/Chi nào.</p>
        )}

        {!locked && editingId !== "new" && (
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="outline" size="sm" disabled={pending} onClick={() => startAdd("income")}>
              <PlusIcon /> Thêm Thu
            </Button>
            <Button type="button" variant="outline" size="sm" disabled={pending} onClick={() => startAdd("expense")}>
              <PlusIcon /> Thêm Chi
            </Button>
          </div>
        )}

        <dl className="grid grid-cols-3 gap-2 rounded-lg bg-muted/50 p-3 text-sm">
          <div>
            <dt className="text-muted-foreground">Tổng Thu</dt>
            <dd className="font-medium tabular-nums">{formatVnd(totals.income)}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Tổng Chi</dt>
            <dd className="font-medium tabular-nums">{formatVnd(totals.expense)}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Tiền về</dt>
            <dd
              className={cn(
                "font-semibold tabular-nums",
                totals.net > 0 && "text-emerald-700 dark:text-emerald-400",
                totals.net < 0 && "text-rose-700 dark:text-rose-400",
              )}
            >
              {formatVnd(totals.net)}
            </dd>
          </div>
        </dl>
      </CardContent>
      {dialog}
    </Card>
  );
}

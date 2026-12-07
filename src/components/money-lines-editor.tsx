"use client";

import { MinusCircleIcon, PlusCircleIcon, Trash2Icon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { MoneyInput } from "@/components/money-input";
import { FormField, errProps } from "@/components/form-field";
import { MONEY_KIND_LABEL, type MoneyKind } from "@/lib/constants";
import { formatVnd } from "@/lib/format";
import { cn } from "@/lib/utils";

export type LineDraft = {
  key: string;
  id?: string;
  kind: MoneyKind;
  amount: number | null;
  note: string;
  source: string;
};

export type LineView = {
  id: string;
  kind: MoneyKind;
  amount: number;
  note: string | null;
  source: string | null;
  createdById?: string | null;
  createdByName?: string | null;
};

export function linesToDrafts(lines: LineView[]): LineDraft[] {
  return lines.map((l) => ({
    key: l.id,
    id: l.id,
    kind: l.kind,
    amount: l.amount,
    note: l.note ?? "",
    source: l.source ?? "",
  }));
}

export function draftsToInput(lines: LineDraft[]) {
  return lines.map((l) => ({
    id: l.id,
    kind: l.kind,
    amount: l.amount ?? undefined,
    note: l.note,
    source: l.kind === "expense" ? l.source : null,
  }));
}

export function sumLines(lines: { kind: MoneyKind; amount: number | null }[]) {
  let income = 0;
  let expense = 0;
  for (const l of lines) {
    if (l.kind === "income") income += l.amount ?? 0;
    else expense += l.amount ?? 0;
  }
  return { income, expense, profit: income - expense };
}

const KIND_TONE: Record<MoneyKind, string> = {
  income: "border-l-emerald-500",
  expense: "border-l-rose-500",
};

type Props = {
  idPrefix: string;
  lines: LineDraft[];
  onChange: (lines: LineDraft[]) => void;
  /** key "lines.0.amount" ... */
  errors: Record<string, string>;
  /** Ẩn tổng (khi trang tự hiện tổng gộp) */
  hideTotals?: boolean;
  emptyText?: string;
};

export function MoneyLinesEditor({
  idPrefix,
  lines,
  onChange,
  errors,
  hideTotals,
  emptyText = "Chưa có khoản thu/chi nào.",
}: Props) {
  const add = (kind: MoneyKind) =>
    onChange([...lines, { key: crypto.randomUUID(), kind, amount: null, note: "", source: "" }]);
  const update = (i: number, patch: Partial<LineDraft>) =>
    onChange(lines.map((l, j) => (j === i ? { ...l, ...patch } : l)));
  const remove = (i: number) => onChange(lines.filter((_, j) => j !== i));
  const totals = sumLines(lines);

  return (
    <div className="space-y-3">
      {lines.length === 0 && (
        <p className="rounded-lg border border-dashed p-4 text-center text-sm text-muted-foreground">
          {emptyText}
        </p>
      )}
      {lines.map((l, i) => {
        const id = (f: string) => `${idPrefix}-line-${i}-${f}`;
        const err = (f: string) => errors[`lines.${i}.${f}`];
        return (
          <div key={l.key} className={cn("rounded-lg border border-l-4 bg-card p-3", KIND_TONE[l.kind])}>
            <div className="mb-2 flex items-center justify-between gap-2">
              <div className="inline-flex rounded-md bg-muted p-0.5" role="radiogroup" aria-label="Loại">
                {(["income", "expense"] as const).map((k) => (
                  <button
                    key={k}
                    type="button"
                    role="radio"
                    aria-checked={l.kind === k}
                    onClick={() => update(i, { kind: k })}
                    className={cn(
                      "rounded px-3 py-1 text-xs font-medium",
                      l.kind === k ? "bg-background shadow-sm" : "text-muted-foreground",
                    )}
                  >
                    {MONEY_KIND_LABEL[k]}
                  </button>
                ))}
              </div>
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                aria-label={`Xoá khoản ${i + 1}`}
                onClick={() => remove(i)}
              >
                <Trash2Icon className="text-destructive" />
              </Button>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <FormField id={id("amount")} label="Số tiền" error={err("amount")}>
                <MoneyInput
                  id={id("amount")}
                  className="h-9"
                  placeholder="0"
                  value={l.amount}
                  onValueChange={(v) => update(i, { amount: v })}
                  {...errProps(id("amount"), err("amount"))}
                />
              </FormField>
              {l.kind === "expense" ? (
                <FormField id={id("source")} label="Nguồn chi" error={err("source")}>
                  <Input
                    id={id("source")}
                    className="h-9"
                    maxLength={200}
                    placeholder="VD: Tiền túi, mua ở cửa hàng điện Minh Phát"
                    value={l.source}
                    onChange={(e) => update(i, { source: e.target.value })}
                    {...errProps(id("source"), err("source"))}
                  />
                </FormField>
              ) : (
                <FormField id={id("note")} label="Chú thích" required={false} error={err("note")}>
                  <Input
                    id={id("note")}
                    className="h-9"
                    maxLength={500}
                    placeholder="VD: Khách trả tiền mặt"
                    value={l.note}
                    onChange={(e) => update(i, { note: e.target.value })}
                    {...errProps(id("note"), err("note"))}
                  />
                </FormField>
              )}
              {l.kind === "expense" && (
                <FormField id={id("note")} label="Ghi chú" required={false} error={err("note")} className="sm:col-span-2">
                  <Input
                    id={id("note")}
                    className="h-9"
                    maxLength={500}
                    placeholder="VD: 2 cuộn dây điện"
                    value={l.note}
                    onChange={(e) => update(i, { note: e.target.value })}
                  />
                </FormField>
              )}
            </div>
          </div>
        );
      })}
      {errors.lines && <p className="text-sm text-destructive">{errors.lines}</p>}
      <div className="grid grid-cols-2 gap-2">
        <Button type="button" variant="outline" size="lg" onClick={() => add("income")}>
          <PlusCircleIcon className="text-emerald-600" /> Thêm khoản thu
        </Button>
        <Button type="button" variant="outline" size="lg" onClick={() => add("expense")}>
          <MinusCircleIcon className="text-rose-600" /> Thêm khoản chi
        </Button>
      </div>
      {!hideTotals && <Totals {...totals} />}
    </div>
  );
}

export function Totals({ income, expense, profit }: { income: number; expense: number; profit: number }) {
  return (
    <div className="grid grid-cols-3 gap-2 rounded-lg bg-muted p-3 text-sm">
      <div>
        <p className="text-xs text-muted-foreground">Tổng thu</p>
        <p className="font-medium tabular-nums text-emerald-700 dark:text-emerald-400">{formatVnd(income)}</p>
      </div>
      <div>
        <p className="text-xs text-muted-foreground">Tổng chi</p>
        <p className="font-medium tabular-nums text-rose-700 dark:text-rose-400">{formatVnd(expense)}</p>
      </div>
      <div>
        <p className="text-xs text-muted-foreground">Chênh lệch</p>
        <p className={cn("font-medium tabular-nums", profit < 0 && "text-rose-700 dark:text-rose-400")}>
          {formatVnd(profit)}
        </p>
      </div>
    </div>
  );
}

/** Danh sách thu/chi chỉ xem */
export function MoneyLinesView({
  lines,
  showTotals = true,
  emptyText = "Chưa có khoản thu/chi nào.",
}: {
  lines: LineView[];
  showTotals?: boolean;
  emptyText?: string;
}) {
  if (!lines.length) {
    return <p className="text-sm text-muted-foreground">{emptyText}</p>;
  }
  return (
    <div className="space-y-2">
      <ul className="divide-y rounded-lg border">
        {lines.map((l) => (
          <li key={l.id} className={cn("flex items-start justify-between gap-3 border-l-4 p-3", KIND_TONE[l.kind])}>
            <div className="min-w-0 text-sm">
              <p className="font-medium">
                {MONEY_KIND_LABEL[l.kind]}
                {l.kind === "expense" && l.source && <span className="font-normal"> · {l.source}</span>}
              </p>
              {l.note && <p className="break-words text-muted-foreground">{l.note}</p>}
              {l.createdByName && <p className="text-xs text-muted-foreground">Nhập bởi {l.createdByName}</p>}
            </div>
            <p
              className={cn(
                "shrink-0 text-sm font-medium tabular-nums",
                l.kind === "income" ? "text-emerald-700 dark:text-emerald-400" : "text-rose-700 dark:text-rose-400",
              )}
            >
              {l.kind === "income" ? "+" : "−"} {formatVnd(l.amount)}
            </p>
          </li>
        ))}
      </ul>
      {showTotals && <Totals {...sumLines(lines)} />}
    </div>
  );
}

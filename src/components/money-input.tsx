"use client";

import { Input } from "@/components/ui/input";
import { formatNumber, parseAmount } from "@/lib/format";
import { MAX_AMOUNT } from "@/lib/validation";
import { cn } from "@/lib/utils";

type Props = Omit<React.ComponentProps<typeof Input>, "value" | "onChange" | "type"> & {
  value: number | null;
  onValueChange: (v: number | null) => void;
};

/** Ô nhập tiền VND: tự thêm dấu chấm phân cách hàng nghìn. */
export function MoneyInput({ value, onValueChange, className, ...props }: Props) {
  return (
    <div className="relative">
      <Input
        {...props}
        type="text"
        inputMode="numeric"
        autoComplete="off"
        className={cn("pr-8 text-right tabular-nums", className)}
        value={value === null ? "" : formatNumber(value)}
        onChange={(e) => {
          const n = parseAmount(e.target.value);
          onValueChange(n === null ? null : Math.min(n, MAX_AMOUNT));
        }}
      />
      <span className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-sm text-muted-foreground">
        ₫
      </span>
    </div>
  );
}

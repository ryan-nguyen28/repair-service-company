import { CheckCircle2Icon, CircleDashedIcon, ClockAlertIcon, MinusIcon } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * EPIC 4: trạng thái nộp tiền của 1 khoản — luôn có icon + chữ (không chỉ dựa vào màu).
 * remitted: đã nộp (kèm mã phiếu) · pending: KTV đang giữ · none: không qua tay KTV (Công nợ / Công ty)
 */
export function RemitStatusBadge({
  status,
  code,
  overdue,
  className,
}: {
  status: "remitted" | "pending" | "none";
  code?: string | null;
  overdue?: boolean;
  className?: string;
}) {
  const base = "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium whitespace-nowrap";
  if (status === "remitted") {
    return (
      <span className={cn(base, "bg-emerald-100 text-emerald-900 dark:bg-emerald-950 dark:text-emerald-200", className)}>
        <CheckCircle2Icon className="size-3.5" aria-hidden /> Đã nộp{code ? ` ${code}` : ""}
      </span>
    );
  }
  if (status === "pending") {
    return overdue ? (
      <span className={cn(base, "bg-red-600 text-white", className)}>
        <ClockAlertIcon className="size-3.5" aria-hidden /> Quá hạn nộp
      </span>
    ) : (
      <span className={cn(base, "bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-200", className)}>
        <CircleDashedIcon className="size-3.5" aria-hidden /> Chưa nộp
      </span>
    );
  }
  return (
    <span className={cn(base, "bg-muted text-muted-foreground", className)}>
      <MinusIcon className="size-3.5" aria-hidden /> Không cần nộp
    </span>
  );
}

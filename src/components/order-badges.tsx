import { Badge } from "@/components/ui/badge";
import { ORDER_STATUS_LABEL, type OrderStatus } from "@/lib/orders";
import { cn } from "@/lib/utils";

const STATUS_TONE: Record<OrderStatus, string> = {
  new: "border-sky-300 bg-sky-50 text-sky-800 dark:bg-sky-950 dark:text-sky-200",
  assigned: "border-violet-300 bg-violet-50 text-violet-800 dark:bg-violet-950 dark:text-violet-200",
  postponed: "border-amber-300 bg-amber-50 text-amber-800 dark:bg-amber-950 dark:text-amber-200",
  done: "border-emerald-300 bg-emerald-50 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200",
  cancelled: "border-zinc-300 bg-zinc-100 text-zinc-600 dark:bg-zinc-900 dark:text-zinc-300",
};

export function OrderStatusBadge({ status, className }: { status: OrderStatus; className?: string }) {
  return (
    <Badge variant="outline" className={cn(STATUS_TONE[status], className)}>
      {ORDER_STATUS_LABEL[status]}
    </Badge>
  );
}

/**
 * SA-202 + BUG-001: Quá hạn = đỏ, Gấp = vàng, Hẹn hôm nay = vàng nhạt (viền).
 * Đơn vừa quá hạn vừa gấp → nền dòng theo màu Quá hạn (đỏ).
 */
export function OrderFlagBadges({ flags }: { flags: { urgent: boolean; overdue: boolean; today: boolean } }) {
  return (
    <>
      {flags.overdue && (
        <Badge className="border-transparent bg-red-600 text-white dark:bg-red-500">Quá hạn</Badge>
      )}
      {flags.urgent && (
        <Badge className="border-transparent bg-yellow-400 text-yellow-950 dark:bg-yellow-400 dark:text-yellow-950">Gấp</Badge>
      )}
      {flags.today && (
        <Badge variant="outline" className="border-amber-300 bg-amber-50 text-amber-800 dark:bg-amber-950 dark:text-amber-200">
          Hẹn hôm nay
        </Badge>
      )}
    </>
  );
}

/** Màu nền dòng trong bảng theo mức ưu tiên */
export function rowTone(flags: { urgent: boolean; overdue: boolean; today: boolean }) {
  if (flags.overdue) return "bg-red-50 hover:bg-red-100/80 dark:bg-red-950/40";
  if (flags.urgent) return "bg-yellow-50 hover:bg-yellow-100/80 dark:bg-yellow-950/30";
  if (flags.today) return "bg-amber-50/50 hover:bg-amber-100/50 dark:bg-amber-950/20";
  return "";
}

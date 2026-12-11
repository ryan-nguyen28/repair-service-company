import { PAYMENT_METHODS, type PaymentMethod } from "@/lib/orders";
import { cn } from "@/lib/utils";

/** SA-207: nhãn hình thức Thu */
export function PaymentMethodBadge({ method, className }: { method: PaymentMethod | null; className?: string }) {
  if (!method) return <span className={cn("text-xs font-normal text-amber-700 dark:text-amber-300", className)}>(chưa chọn hình thức)</span>;
  return (
    <span
      className={cn(
        "rounded-md px-1.5 py-0.5 text-xs font-medium",
        method === "debt" ? "bg-orange-100 text-orange-800 dark:bg-orange-950 dark:text-orange-200" : "bg-sky-100 text-sky-800 dark:bg-sky-950 dark:text-sky-200",
        className,
      )}
    >
      {PAYMENT_METHODS[method]}
    </span>
  );
}

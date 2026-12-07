import { Card, CardContent } from "@/components/ui/card";
import { formatVnd } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { Summary } from "@/server/request-queries";

export function SummaryCards({ summary, hasFilter }: { summary: Summary; hasFilter: boolean }) {
  const items = [
    { label: "Tổng thu", value: formatVnd(summary.totalIncome), tone: "text-emerald-700 dark:text-emerald-400" },
    { label: "Tổng chi", value: formatVnd(summary.totalExpense), tone: "text-rose-700 dark:text-rose-400" },
    {
      label: "Lợi nhuận (thu − chi)",
      value: formatVnd(summary.profit),
      tone: summary.profit < 0 ? "text-rose-700 dark:text-rose-400" : "",
    },
    { label: "Số yêu cầu", value: summary.count.toLocaleString("vi-VN"), tone: "" },
  ];
  return (
    <section aria-label="Tổng hợp">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {items.map((it) => (
          <Card key={it.label} size="sm">
            <CardContent>
              <p className="text-xs text-muted-foreground">{it.label}</p>
              <p className={cn("mt-1 text-lg font-semibold tabular-nums sm:text-xl", it.tone)}>{it.value}</p>
            </CardContent>
          </Card>
        ))}
      </div>
      <p className="mt-2 text-xs text-muted-foreground">
        {hasFilter
          ? "Số liệu tính theo bộ lọc đang áp dụng."
          : "Số liệu tính trên toàn bộ dữ liệu đến thời điểm hiện tại."}
      </p>
    </section>
  );
}

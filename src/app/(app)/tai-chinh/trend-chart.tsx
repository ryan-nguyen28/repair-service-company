"use client";

import { useState } from "react";
import { TableIcon, ChartColumnIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatVnd } from "@/lib/format";
import { cn } from "@/lib/utils";

type Point = { bucket: string; income: number; expense: number; net: number };

const compact = new Intl.NumberFormat("vi-VN", { notation: "compact", maximumFractionDigits: 1 });

/** Mốc trục Y tròn: 1/2/2.5/5 × 10^n, 4 khoảng */
function niceTicks(max: number): number[] {
  if (max <= 0) return [0];
  const raw = max / 4;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw)!;
  return Array.from({ length: Math.ceil(max / step) + 1 }, (_, i) => i * step);
}

function bucketLabel(b: string, long = false) {
  if (b.length === 7) {
    const [y, m] = b.split("-");
    return long ? `Tháng ${Number(m)}/${y}` : `T${Number(m)}/${y.slice(2)}`;
  }
  const [y, m, d] = b.split("-");
  return long ? `${d}/${m}/${y}` : d;
}

/** Bề rộng tối thiểu mỗi mốc (px) — nhiều mốc thì cuộn ngang thay vì bóp cột về 0 */
const MIN_SLOT_PX = 12;

/** Chiều cao cột: tỉ lệ thật theo trục Y; khoản khác 0 luôn cao tối thiểu 3px để không biến mất (SA-302) */
function barHeight(v: number, top: number) {
  return v > 0 ? `max(3px, ${(v / top) * 100}%)` : "0";
}

const LEGEND = [
  { key: "income", label: "Thu", className: "bg-chart-income" },
  { key: "expense", label: "Chi", className: "bg-chart-expense" },
] as const;

/** SA-301: Thu / Chi theo ngày hoặc tháng — cột nhóm, 1 trục, có tooltip + bảng thay thế */
export function TrendChart({ data, bucket }: { data: Point[]; bucket: "day" | "month" }) {
  const [view, setView] = useState<"chart" | "table">("chart");
  const [hover, setHover] = useState<number | null>(null);
  const ticks = niceTicks(Math.max(0, ...data.flatMap((d) => [d.income, d.expense])));
  const top = ticks[ticks.length - 1] || 1;
  // Nhãn trục X thưa dần khi nhiều cột để không chồng chữ
  const every = data.length > 20 ? Math.ceil(data.length / 10) : 1;
  const empty = data.every((d) => d.income === 0 && d.expense === 0);
  const h = hover !== null ? data[hover] : null;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <ul className="flex gap-4 text-sm" aria-label="Chú giải">
          {LEGEND.map((l) => (
            <li key={l.key} className="inline-flex items-center gap-1.5">
              <span className={cn("size-3 rounded-sm", l.className)} aria-hidden />
              {l.label}
            </li>
          ))}
        </ul>
        <span className="text-xs text-muted-foreground">{bucket === "day" ? "Theo ngày" : "Theo tháng"}</span>
        <Button variant="ghost" size="sm" className="ml-auto" onClick={() => setView(view === "chart" ? "table" : "chart")}>
          {view === "chart" ? <TableIcon /> : <ChartColumnIcon />}
          {view === "chart" ? "Xem dạng bảng" : "Xem biểu đồ"}
        </Button>
      </div>

      {view === "table" ? (
        <div className="max-h-80 overflow-y-auto rounded-lg ring-1 ring-foreground/10">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{bucket === "day" ? "Ngày" : "Tháng"}</TableHead>
                <TableHead className="text-right">Thu</TableHead>
                <TableHead className="text-right">Chi</TableHead>
                <TableHead className="text-right">Lợi nhuận</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {data.map((d) => (
                <TableRow key={d.bucket}>
                  <TableCell>{bucketLabel(d.bucket, true)}</TableCell>
                  <TableCell className="text-right tabular-nums">{formatVnd(d.income)}</TableCell>
                  <TableCell className="text-right tabular-nums">{formatVnd(d.expense)}</TableCell>
                  <TableCell className="text-right tabular-nums">{formatVnd(d.net)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      ) : (
        <div className="overflow-x-auto pb-1">
        <div className="relative pl-12" style={{ minWidth: `calc(3rem + ${data.length * MIN_SLOT_PX}px)` }} onMouseLeave={() => setHover(null)}>
          {/* Lưới + trục Y */}
          <div className="pointer-events-none absolute inset-y-0 right-0 left-12 h-56" aria-hidden>
            {ticks.map((t) => (
              <div key={t} className="absolute right-0 left-0 border-t border-border" style={{ bottom: `${(t / top) * 100}%` }}>
                <span className="absolute -top-2 -left-12 w-10 text-right text-[11px] text-muted-foreground tabular-nums">{compact.format(t)}</span>
              </div>
            ))}
          </div>

          <div role="list" aria-label="Thu và Chi theo thời gian" className="relative flex h-56 items-end">
            {data.map((d, i) => (
              <div
                key={d.bucket}
                role="listitem"
                tabIndex={0}
                aria-label={`${bucketLabel(d.bucket, true)}: Thu ${formatVnd(d.income)}, Chi ${formatVnd(d.expense)}`}
                onMouseEnter={() => setHover(i)}
                onFocus={() => setHover(i)}
                onBlur={() => setHover(null)}
                className={cn(
                  "flex h-full min-w-0 flex-1 items-end justify-center rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-ring/50",
                  hover === i && "bg-muted/60",
                )}
              >
                {/* Lề theo bề rộng mốc (w-4/5). Không dùng padding %: nó tính theo cả biểu đồ → nhiều mốc thì cột bị bóp về 0 (SA-302) */}
                <div className="flex h-full w-4/5 items-end justify-center gap-0.5">
                  <div className="w-full max-w-6 min-w-px rounded-t-sm bg-chart-income" style={{ height: barHeight(d.income, top) }} />
                  <div className="w-full max-w-6 min-w-px rounded-t-sm bg-chart-expense" style={{ height: barHeight(d.expense, top) }} />
                </div>
              </div>
            ))}
            {empty && (
              <p className="absolute inset-0 flex items-center justify-center text-sm text-muted-foreground">Không có khoản Thu/Chi nào trong khoảng này.</p>
            )}
          </div>

          {/* Trục X */}
          <div className="mt-1 flex border-t border-foreground/20" aria-hidden>
            {data.map((d, i) => (
              <span key={d.bucket} className="min-w-0 flex-1 text-center text-[11px] text-muted-foreground tabular-nums">
                {i % every === 0 ? bucketLabel(d.bucket) : ""}
              </span>
            ))}
          </div>

          {/* Tooltip */}
          {h && hover !== null && (
            <div
              role="status"
              className="pointer-events-none absolute top-0 z-10 w-52 -translate-x-1/2 rounded-lg border bg-popover p-2.5 text-xs shadow-md"
              style={{ left: `clamp(6.5rem, calc(3rem + (100% - 3rem) * ${(hover + 0.5) / data.length}), calc(100% - 6.5rem))` }}
            >
              <p className="mb-1 font-medium">{bucketLabel(h.bucket, true)}</p>
              {LEGEND.map((l) => (
                <p key={l.key} className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5">
                    <span className={cn("size-2.5 rounded-sm", l.className)} aria-hidden />
                    {l.label}
                  </span>
                  <span className="tabular-nums">{formatVnd(h[l.key])}</span>
                </p>
              ))}
              <p className="mt-1 flex justify-between gap-2 border-t pt-1 font-medium">
                <span>Lợi nhuận</span>
                <span className="tabular-nums">{formatVnd(h.net)}</span>
              </p>
            </div>
          )}
        </div>
        </div>
      )}
    </div>
  );
}

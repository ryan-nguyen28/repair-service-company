"use client";

import { useUrlFilters } from "@/components/use-url-filters";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

const iso = (d: Date) => d.toISOString().slice(0, 10);

/** Mốc nhanh, tính theo ngày "hôm nay" giờ VN */
export function datePresets(today: string) {
  const t = new Date(`${today}T00:00:00Z`);
  const y = t.getUTCFullYear();
  const m = t.getUTCMonth();
  const shift = (days: number) => iso(new Date(t.getTime() - days * 86_400_000));
  return [
    { key: "today", label: "Hôm nay", from: today, to: today },
    { key: "7d", label: "7 ngày", from: shift(6), to: today },
    { key: "month", label: "Tháng này", from: iso(new Date(Date.UTC(y, m, 1))), to: today },
    { key: "lastMonth", label: "Tháng trước", from: iso(new Date(Date.UTC(y, m - 1, 1))), to: iso(new Date(Date.UTC(y, m, 0))) },
    { key: "year", label: "Năm nay", from: `${y}-01-01`, to: today },
  ];
}

/** Nút mốc nhanh (ghi from/to vào URL) */
export function DatePresetButtons({ from, to, today }: { from: string; to: string; today: string }) {
  const { apply } = useUrlFilters();
  return (
    <div role="group" aria-label="Khoảng thời gian nhanh" className="flex flex-wrap gap-1">
      {datePresets(today).map((p) => {
        const active = p.from === from && p.to === to;
        return (
          <Button key={p.key} size="sm" variant={active ? "default" : "outline"} aria-pressed={active} onClick={() => apply({ from: p.from, to: p.to })}>
            {p.label}
          </Button>
        );
      })}
    </div>
  );
}

/** 2 ô ngày từ – đến (ghi vào URL) */
export function DateRangeInputs({ from, to, label }: { from: string; to: string; label: string }) {
  const { apply } = useUrlFilters();
  return (
    <div className="space-y-1">
      <Label className="text-xs">{label}</Label>
      <div className="flex items-center gap-1">
        <Input type="date" aria-label="Từ ngày" value={from} max={to} onChange={(e) => e.target.value && apply({ from: e.target.value })} />
        <span className="text-muted-foreground">–</span>
        <Input type="date" aria-label="Đến ngày" value={to} min={from} onChange={(e) => e.target.value && apply({ to: e.target.value })} />
      </div>
    </div>
  );
}

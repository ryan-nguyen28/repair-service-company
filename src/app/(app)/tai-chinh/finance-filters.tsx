"use client";

import { useEffect, useState } from "react";
import { SearchIcon, XIcon } from "lucide-react";
import { DatePresetButtons, DateRangeInputs } from "@/components/date-range-bar";
import { FilterSelect } from "@/components/filter-select";
import { useUrlFilters } from "@/components/use-url-filters";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PAYMENT_METHODS } from "@/lib/orders";
import { cn } from "@/lib/utils";

type Opt = { id: string; name: string };

/** SA-301: lọc theo ngày, KTV, khách hàng, hình thức Thu */
export function FinanceFilters({ technicians, from, to, today }: { technicians: Opt[]; from: string; to: string; today: string }) {
  const { sp, apply, reset, hasAny, pending } = useUrlFilters();
  const urlCustomer = sp.get("customer") ?? "";
  const [q, setQ] = useState(urlCustomer);
  // Bấm tên khách ở bảng "Theo khách hàng" đổi URL → đồng bộ ô tìm
  const [seen, setSeen] = useState(urlCustomer);
  if (seen !== urlCustomer) {
    setSeen(urlCustomer);
    setQ(urlCustomer);
  }

  useEffect(() => {
    if (q === (sp.get("customer") ?? "")) return;
    const t = setTimeout(() => apply({ customer: q.trim() || null }), 300);
    return () => clearTimeout(t);
  }, [q]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="space-y-3 rounded-xl bg-muted/40 p-3 ring-1 ring-foreground/5" aria-busy={pending}>
      <div className="flex flex-wrap items-center gap-2">
        <DatePresetButtons from={from} to={to} today={today} />
        {hasAny && (
          <Button
            variant="ghost"
            size="sm"
            className="ml-auto"
            onClick={() => {
              setQ("");
              reset();
            }}
          >
            <XIcon /> Xoá lọc
          </Button>
        )}
      </div>
      <div className="grid grid-cols-2 gap-2 lg:grid-cols-6">
        <div className="col-span-2">
          <DateRangeInputs from={from} to={to} label="Khoảng ngày (ngày ghi nhận khoản)" />
        </div>
        <FilterSelect label="KTV phụ trách" param="technician" allLabel="Tất cả KTV" options={technicians.map((t) => [t.id, t.name])} />
        <FilterSelect label="Hình thức Thu" param="method" allLabel="Tất cả" options={Object.entries(PAYMENT_METHODS)} />
        <div className="col-span-2 space-y-1">
          <Label htmlFor="f-customer" className="text-xs">
            Khách hàng
          </Label>
          <div className="relative">
            <SearchIcon className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input id="f-customer" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Tên hoặc SĐT khách" className={cn("bg-background pl-8")} />
          </div>
        </div>
      </div>
    </div>
  );
}

"use client";

import { useEffect, useState } from "react";
import { SearchIcon, XIcon } from "lucide-react";
import { FilterSelect } from "@/components/filter-select";
import { useUrlFilters } from "@/components/use-url-filters";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { CHANNELS, ORDER_STATUS_LABEL, SERVICE_TYPES, URGENCY } from "@/lib/orders";

type Opt = { id: string; name: string };

function DateRange({ label, fromKey, toKey }: { label: string; fromKey: string; toKey: string }) {
  const { sp, apply } = useUrlFilters();
  const from = sp.get(fromKey) ?? "";
  const to = sp.get(toKey) ?? "";
  return (
    <div className="space-y-1 sm:col-span-2">
      <Label className="text-xs">{label}</Label>
      <div className="flex items-center gap-1">
        <Input type="date" aria-label={`${label} từ`} value={from} max={to || undefined} onChange={(e) => apply({ [fromKey]: e.target.value || null })} />
        <span className="text-muted-foreground">–</span>
        <Input type="date" aria-label={`${label} đến`} value={to} min={from || undefined} onChange={(e) => apply({ [toKey]: e.target.value || null })} />
      </div>
    </div>
  );
}

/** SA-202: lọc theo trạng thái, ngày tạo, ngày hẹn, KTV, khu vực, loại dịch vụ, kênh, mức độ */
export function OrderFilters({ areas, technicians }: { areas: Opt[]; technicians: Opt[] }) {
  const { sp, apply, reset, hasAny, pending } = useUrlFilters();
  const [q, setQ] = useState(sp.get("q") ?? "");

  useEffect(() => {
    if (q === (sp.get("q") ?? "")) return;
    const t = setTimeout(() => apply({ q: q.trim() || null }), 300);
    return () => clearTimeout(t);
  }, [q]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="space-y-3 rounded-xl bg-muted/40 p-3 ring-1 ring-foreground/5" aria-busy={pending}>
      <div className="flex flex-wrap gap-2">
        <div className="relative min-w-60 flex-1">
          <SearchIcon className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Tìm mã đơn, tên hoặc SĐT khách" className="bg-background pl-8" aria-label="Tìm đơn" />
        </div>
        <Button variant={sp.get("open") === "1" ? "default" : "outline"} onClick={() => apply({ open: sp.get("open") === "1" ? null : "1", status: null })}>
          Chưa xong
        </Button>
        {hasAny && (
          <Button
            variant="ghost"
            onClick={() => {
              setQ("");
              reset();
            }}
          >
            <XIcon /> Xoá lọc
          </Button>
        )}
      </div>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-6">
        <FilterSelect label="Trạng thái" param="status" allLabel="Tất cả" options={Object.entries(ORDER_STATUS_LABEL)} />
        <FilterSelect label="KTV" param="assignee" allLabel="Tất cả KTV" options={technicians.map((t) => [t.id, t.name])} />
        <FilterSelect label="Khu vực" param="area" allLabel="Tất cả khu vực" options={areas.map((a) => [a.id, a.name])} />
        <FilterSelect label="Loại dịch vụ" param="serviceType" allLabel="Tất cả" options={Object.entries(SERVICE_TYPES)} />
        <FilterSelect label="Kênh tiếp nhận" param="channel" allLabel="Tất cả kênh" options={Object.entries(CHANNELS)} />
        <FilterSelect label="Mức độ" param="urgency" allLabel="Tất cả" options={Object.entries(URGENCY)} />
        <DateRange label="Ngày tạo" fromKey="createdFrom" toKey="createdTo" />
        <DateRange label="Ngày hẹn" fromKey="apptFrom" toKey="apptTo" />
      </div>
    </div>
  );
}

"use client";

import { XIcon } from "lucide-react";
import { DatePresetButtons, DateRangeInputs } from "@/components/date-range-bar";
import { FilterSelect } from "@/components/filter-select";
import { useUrlFilters } from "@/components/use-url-filters";
import { Button } from "@/components/ui/button";

/** Bộ lọc trang Nộp tiền / Sổ tiền KTV: khoảng ngày, KTV (tuỳ chọn), gồm phiếu đã huỷ (tuỳ chọn) */
export function RemitFilterBar({
  from,
  to,
  today,
  dateLabel,
  technicians,
  ktvLabel = "KTV",
  allKtvLabel = "Tất cả KTV",
  cancelledToggle,
  presets = true,
}: {
  from: string;
  to: string;
  today: string;
  dateLabel: string;
  technicians?: { id: string; name: string }[];
  ktvLabel?: string;
  allKtvLabel?: string;
  cancelledToggle?: boolean;
  presets?: boolean;
}) {
  const { sp, apply, reset, hasAny, pending } = useUrlFilters();
  return (
    <div className="space-y-3 rounded-xl bg-muted/40 p-3 ring-1 ring-foreground/5" aria-busy={pending}>
      {(presets || hasAny) && (
        <div className="flex flex-wrap items-center gap-2">
          {presets && <DatePresetButtons from={from} to={to} today={today} />}
          {hasAny && (
            <Button variant="ghost" size="sm" className="ml-auto" onClick={() => reset(["tab", "view"])}>
              <XIcon /> Xoá lọc
            </Button>
          )}
        </div>
      )}
      <div className="grid grid-cols-1 items-end gap-2 sm:grid-cols-2 lg:grid-cols-4">
        <div className="sm:col-span-2">
          <DateRangeInputs from={from} to={to} label={dateLabel} />
        </div>
        {technicians && <FilterSelect label={ktvLabel} param="ktv" allLabel={allKtvLabel} options={technicians.map((t) => [t.id, t.name])} />}
        {cancelledToggle && (
          <label className="flex min-h-9 items-center gap-2 text-sm">
            <input
              type="checkbox"
              className="size-4 accent-primary"
              checked={sp.get("cancelled") === "1"}
              onChange={(e) => apply({ cancelled: e.target.checked ? "1" : null })}
            />
            Gồm phiếu đã huỷ
          </label>
        )}
      </div>
    </div>
  );
}

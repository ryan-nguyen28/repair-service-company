"use client";

import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export function DateRangeFilter({
  from,
  to,
  onChange,
}: {
  from: string;
  to: string;
  onChange: (v: { from: string | null; to: string | null }) => void;
}) {
  return (
    <>
      <div className="space-y-1">
        <Label htmlFor="f-from" className="text-xs">Từ ngày</Label>
        <Input
          id="f-from"
          type="date"
          className="h-9"
          value={from}
          max={to || undefined}
          onChange={(e) => onChange({ from: e.target.value || null, to: to || null })}
        />
      </div>
      <div className="space-y-1">
        <Label htmlFor="f-to" className="text-xs">Đến ngày</Label>
        <Input
          id="f-to"
          type="date"
          className="h-9"
          value={to}
          min={from || undefined}
          onChange={(e) => onChange({ from: from || null, to: e.target.value || null })}
        />
      </div>
    </>
  );
}

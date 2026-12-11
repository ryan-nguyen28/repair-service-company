"use client";

import { useUrlFilters } from "@/components/use-url-filters";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

/** Ô chọn bộ lọc ghi thẳng vào URL */
export function FilterSelect({
  label,
  param,
  options,
  allLabel,
}: {
  label: string;
  param: string;
  options: [string, string][];
  allLabel: string;
}) {
  const { sp, apply } = useUrlFilters();
  return (
    <div className="space-y-1">
      <Label className="text-xs">{label}</Label>
      <Select value={sp.get(param) ?? "all"} onValueChange={(v) => apply({ [param]: v === "all" ? null : v })}>
        <SelectTrigger className="w-full" aria-label={label}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="all">{allLabel}</SelectItem>
          {options.map(([k, l]) => (
            <SelectItem key={k} value={k}>
              {l}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

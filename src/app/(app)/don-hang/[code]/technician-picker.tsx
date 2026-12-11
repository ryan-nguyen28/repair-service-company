"use client";

import { Badge } from "@/components/ui/badge";
import { formatDate } from "@/lib/format";
import { MAX_ASSIGNEES } from "@/lib/orders";
import { formatPhone } from "@/lib/phone";
import { cn } from "@/lib/utils";

export type TechnicianOption = {
  id: string;
  name: string;
  phone: string | null;
  workStatus: string;
  absentFrom: string | null;
  absentTo: string | null;
};

/** Chọn 1–2 KTV (dùng trong Giao việc và Đổi trạng thái → Đã giao việc) */
export function TechnicianPicker({
  technicians,
  selected,
  onChange,
  invalid,
}: {
  technicians: TechnicianOption[];
  selected: string[];
  onChange: (ids: string[]) => void;
  invalid?: boolean;
}) {
  function toggle(id: string) {
    onChange(selected.includes(id) ? selected.filter((x) => x !== id) : selected.length >= MAX_ASSIGNEES ? selected : [...selected, id]);
  }

  return (
    <div role="group" aria-label="Chọn KTV" aria-invalid={invalid || undefined} className="max-h-72 space-y-1 overflow-y-auto">
      {technicians.length === 0 && <p className="text-sm text-muted-foreground">Chưa có KTV nào đang hoạt động.</p>}
      {technicians.map((t) => {
        const checked = selected.includes(t.id);
        const disabled = !checked && selected.length >= MAX_ASSIGNEES;
        return (
          <label
            key={t.id}
            className={cn(
              "seg-item flex cursor-pointer items-center gap-3 rounded-lg border p-2.5 text-sm has-focus-visible:ring-3 has-focus-visible:ring-ring/50",
              checked && "border-primary bg-primary/5",
              invalid && !checked && "border-destructive/50",
              disabled && "cursor-not-allowed opacity-50",
            )}
          >
            <input type="checkbox" className="size-4 accent-primary" checked={checked} disabled={disabled} onChange={() => toggle(t.id)} />
            <span className="flex-1">
              <span className="font-medium">{t.name}</span>
              {t.phone && <span className="ml-2 text-muted-foreground tabular-nums">{formatPhone(t.phone)}</span>}
            </span>
            {t.workStatus === "absent" && (
              <Badge variant="outline" className="border-amber-300 bg-amber-50 text-amber-800">
                Vắng{t.absentFrom && t.absentTo ? ` ${formatDate(t.absentFrom).slice(0, 5)}–${formatDate(t.absentTo).slice(0, 5)}` : ""}
              </Badge>
            )}
          </label>
        );
      })}
    </div>
  );
}

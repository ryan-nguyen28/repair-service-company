"use client";

import { useEffect, useRef, useState } from "react";
import { FilterXIcon, Loader2Icon, SearchIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { CustomerCombobox, type CustomerOption } from "@/components/customer-combobox";
import { DateRangeFilter } from "@/components/date-range-filter";
import type { EmployeeOption } from "@/components/employee-multiselect";
import { useUrlFilters } from "@/components/use-url-filters";
import { JOB_STATUSES, JOB_STATUS_LABEL } from "@/lib/constants";

type TextKey = "q" | "location" | "job";

const selectClass =
  "h-9 w-full rounded-lg border border-input bg-transparent px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 dark:bg-input/30";

export function AdminFilters({ customers, employees }: { customers: CustomerOption[]; employees: EmployeeOption[] }) {
  const { sp, apply, reset, pending, hasAny } = useUrlFilters();
  const [text, setText] = useState<Record<TextKey, string>>({
    q: sp.get("q") ?? "",
    location: sp.get("location") ?? "",
    job: sp.get("job") ?? "",
  });
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  function onText(k: TextKey, v: string) {
    setText((t) => ({ ...t, [k]: v }));
    clearTimeout(timer.current);
    timer.current = setTimeout(() => apply({ [k]: v.trim() || null }), 400);
  }

  const customerId = sp.get("customer");
  const selected = customers.find((c) => c.id === customerId);

  return (
    <Card size="sm">
      <CardContent className="space-y-3">
        <div className="relative">
          <SearchIcon className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            aria-label="Tìm kiếm"
            placeholder="Tìm theo mã YC, công việc, khách hàng, địa điểm, nhân viên..."
            className="h-9 pl-9"
            value={text.q}
            maxLength={200}
            onChange={(e) => onText("q", e.target.value)}
          />
          {pending && (
            <Loader2Icon className="absolute top-1/2 right-3 size-4 -translate-y-1/2 animate-spin text-muted-foreground" />
          )}
        </div>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <DateRangeFilter from={sp.get("from") ?? ""} to={sp.get("to") ?? ""} onChange={apply} />
          <div className="space-y-1">
            <Label htmlFor="f-status" className="text-xs">Trạng thái</Label>
            <select
              id="f-status"
              className={selectClass}
              value={sp.get("status") ?? ""}
              onChange={(e) => apply({ status: e.target.value || null })}
            >
              <option value="">Tất cả</option>
              {JOB_STATUSES.map((s) => (
                <option key={s} value={s}>{JOB_STATUS_LABEL[s]}</option>
              ))}
            </select>
          </div>
          <div className="space-y-1">
            <Label htmlFor="f-assignee" className="text-xs">Nhân viên</Label>
            <select
              id="f-assignee"
              className={selectClass}
              value={sp.get("assignee") ?? ""}
              onChange={(e) => apply({ assignee: e.target.value || null })}
            >
              <option value="">Tất cả</option>
              {employees.map((e) => (
                <option key={e.id} value={e.id}>{e.name}</option>
              ))}
            </select>
          </div>
          <div className="col-span-2 space-y-1">
            <Label htmlFor="f-customer" className="text-xs">Khách hàng</Label>
            <CustomerCombobox
              id="f-customer"
              customers={customers}
              placeholder="Tất cả"
              clearable
              value={selected ? { ref: { id: selected.id }, label: selected.name } : null}
              onChange={(v) => apply({ customer: v && "id" in v.ref ? v.ref.id : null })}
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="f-location" className="text-xs">Địa điểm</Label>
            <Input
              id="f-location"
              className="h-9"
              placeholder="Chứa..."
              value={text.location}
              maxLength={200}
              onChange={(e) => onText("location", e.target.value)}
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="f-job" className="text-xs">Công việc</Label>
            <Input
              id="f-job"
              className="h-9"
              placeholder="Chứa..."
              value={text.job}
              maxLength={200}
              onChange={(e) => onText("job", e.target.value)}
            />
          </div>
        </div>
        {hasAny && (
          <div className="flex justify-end">
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                clearTimeout(timer.current);
                setText({ q: "", location: "", job: "" });
                reset();
              }}
            >
              <FilterXIcon /> Xoá bộ lọc
            </Button>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

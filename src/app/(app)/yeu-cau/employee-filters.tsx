"use client";

import { FilterXIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { DateRangeFilter } from "@/components/date-range-filter";
import { useUrlFilters } from "@/components/use-url-filters";

/** Employee chỉ được lọc theo ngày. */
export function EmployeeFilters() {
  const { sp, apply, reset, hasAny } = useUrlFilters();
  return (
    <Card size="sm">
      <CardContent className="flex flex-wrap items-end gap-3">
        <div className="grid flex-1 grid-cols-2 gap-3 sm:max-w-md">
          <DateRangeFilter from={sp.get("from") ?? ""} to={sp.get("to") ?? ""} onChange={apply} />
        </div>
        {hasAny && (
          <Button variant="ghost" size="sm" onClick={reset}>
            <FilterXIcon /> Xoá lọc
          </Button>
        )}
      </CardContent>
    </Card>
  );
}

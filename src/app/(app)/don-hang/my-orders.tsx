"use client";

import Link from "next/link";
import { CalendarIcon, MapPinIcon } from "lucide-react";
import { OrderFlagBadges, OrderStatusBadge, rowTone } from "@/components/order-badges";
import { useUrlFilters } from "@/components/use-url-filters";
import { Card, CardContent } from "@/components/ui/card";
import { formatDateTime } from "@/lib/format";
import { DEVICE_TYPES, SERVICE_MODES, type DeviceType, type ServiceMode } from "@/lib/orders";
import { formatPhone } from "@/lib/phone";
import { cn } from "@/lib/utils";
import type { OrderListRow } from "@/server/orders/queries";

const TABS = [
  { key: "open", label: "Đang xử lý", params: { all: null, status: null } },
  { key: "done", label: "Hoàn thành", params: { all: null, status: "done" } },
  { key: "all", label: "Tất cả", params: { all: "1", status: null } },
] as const;

export function MyOrders({ rows, total }: { rows: OrderListRow[]; total: number }) {
  const { sp, apply } = useUrlFilters();
  const active = sp.get("status") === "done" ? "done" : sp.get("all") === "1" ? "all" : "open";

  return (
    <div className="space-y-3">
      <div role="tablist" aria-label="Lọc đơn" className="inline-flex rounded-lg bg-muted p-0.5">
        {TABS.map((t) => (
          <button
            key={t.key}
            role="tab"
            aria-selected={active === t.key}
            onClick={() => apply(t.params)}
            className={cn(
              "seg-item rounded-md px-3 text-sm font-medium",
              active === t.key ? "bg-background shadow-sm" : "text-muted-foreground hover:text-foreground",
            )}
          >
            {t.label}
          </button>
        ))}
      </div>
      <p className="text-sm text-muted-foreground">{total} đơn</p>
      {rows.length === 0 && (
        <p className="rounded-lg border border-dashed p-8 text-center text-sm text-muted-foreground">Không có đơn nào.</p>
      )}
      <div className="grid gap-3 sm:grid-cols-2">
        {rows.map((o) => (
          <Link key={o.id} href={`/don-hang/${o.code}`} className="rounded-xl outline-none focus-visible:ring-3 focus-visible:ring-ring/50">
            <Card className={cn("h-full transition-shadow hover:ring-primary/40", rowTone(o.flags))}>
              <CardContent className="space-y-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-semibold">{o.code}</span>
                  <OrderStatusBadge status={o.status} />
                  <OrderFlagBadges flags={o.flags} />
                </div>
                <div>
                  <span className="font-medium">{o.customerName}</span>{" "}
                  <span className="text-sm text-muted-foreground tabular-nums">{formatPhone(o.customerPhone)}</span>
                </div>
                <p className="text-sm">
                  {[DEVICE_TYPES[o.deviceType as DeviceType], o.brand, o.model].filter(Boolean).join(" · ")} —{" "}
                  <span className="text-muted-foreground">{o.issueDescription}</span>
                </p>
                <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted-foreground">
                  <span className="inline-flex items-center gap-1">
                    <CalendarIcon className="size-3.5" />
                    {o.appointmentAt ? formatDateTime(o.appointmentAt) : "Chưa hẹn"}
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <MapPinIcon className="size-3.5" />
                    {o.address ? `${o.address}${o.areaName ? ` (${o.areaName})` : ""}` : SERVICE_MODES[o.serviceMode as ServiceMode]}
                  </span>
                </div>
              </CardContent>
            </Card>
          </Link>
        ))}
      </div>
    </div>
  );
}

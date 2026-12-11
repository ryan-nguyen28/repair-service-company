import Link from "next/link";
import { OrderFlagBadges, OrderStatusBadge, rowTone } from "@/components/order-badges";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatDateTime, formatVnd } from "@/lib/format";
import { DEVICE_TYPES, SERVICE_TYPES, type DeviceType, type ServiceType } from "@/lib/orders";
import { formatPhone } from "@/lib/phone";
import { cn } from "@/lib/utils";
import type { OrderListRow } from "@/server/orders/queries";

export function OrdersTable({ rows }: { rows: OrderListRow[] }) {
  return (
    <div className="rounded-xl ring-1 ring-foreground/10">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Mã đơn</TableHead>
            <TableHead>Khách hàng</TableHead>
            <TableHead className="hidden lg:table-cell">Thiết bị / dịch vụ</TableHead>
            <TableHead className="hidden md:table-cell">Khu vực</TableHead>
            <TableHead>Ngày hẹn</TableHead>
            <TableHead className="hidden md:table-cell">KTV</TableHead>
            <TableHead>Trạng thái</TableHead>
            <TableHead className="hidden text-right xl:table-cell">Tiền về</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.length === 0 && (
            <TableRow>
              <TableCell colSpan={8} className="py-10 text-center text-muted-foreground">
                Không có đơn nào khớp bộ lọc.
              </TableCell>
            </TableRow>
          )}
          {rows.map((o) => (
            <TableRow key={o.id} className={cn("relative", rowTone(o.flags))}>
              <TableCell className="font-medium whitespace-nowrap">
                <Link href={`/don-hang/${o.code}`} className="after:absolute after:inset-0 hover:underline">
                  {o.code}
                </Link>
                <div className="mt-1 flex flex-wrap gap-1">
                  <OrderFlagBadges flags={o.flags} />
                </div>
              </TableCell>
              <TableCell>
                <div className="font-medium">{o.customerName}</div>
                <div className="text-xs text-muted-foreground tabular-nums">{formatPhone(o.customerPhone)}</div>
              </TableCell>
              <TableCell className="hidden max-w-64 lg:table-cell">
                <div>{[DEVICE_TYPES[o.deviceType as DeviceType], o.brand].filter(Boolean).join(" · ")}</div>
                <div className="truncate text-xs text-muted-foreground">
                  {SERVICE_TYPES[o.serviceType as ServiceType]} — {o.issueDescription}
                </div>
              </TableCell>
              <TableCell className="hidden md:table-cell">{o.areaName ?? "—"}</TableCell>
              <TableCell className="whitespace-nowrap">{o.appointmentAt ? formatDateTime(o.appointmentAt) : "—"}</TableCell>
              <TableCell className="hidden md:table-cell">
                {o.assignees.length ? o.assignees.map((a) => a.name).join(", ") : <span className="text-muted-foreground">Chưa giao</span>}
              </TableCell>
              <TableCell>
                <OrderStatusBadge status={o.status} />
              </TableCell>
              <TableCell
                className={cn(
                  "hidden text-right tabular-nums xl:table-cell",
                  o.net > 0 && "text-emerald-700 dark:text-emerald-400",
                  o.net < 0 && "text-rose-700 dark:text-rose-400",
                )}
              >
                {o.net ? formatVnd(o.net) : "—"}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}

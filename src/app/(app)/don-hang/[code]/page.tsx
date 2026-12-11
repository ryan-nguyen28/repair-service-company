import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronLeftIcon, PencilIcon, PhoneIcon } from "lucide-react";
import { OrderFlagBadges, OrderStatusBadge } from "@/components/order-badges";
import { PhoneLink } from "@/components/phone-link";
import { Button } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { db } from "@/db";
import { formatDateTime } from "@/lib/format";
import {
  CHANNELS,
  ORDER_STATUS_LABEL,
  SERVICE_MODES,
  SERVICE_TYPES,
  URGENCY,
  isClosed,
  type Channel,
  type ServiceMode,
  type ServiceType,
  type Urgency,
} from "@/lib/orders";
import { formatPhone } from "@/lib/phone";
import { can } from "@/lib/roles";
import { requireUser } from "@/lib/session";
import { describeDevice } from "@/server/orders/catalog";
import { getOrderDetail, listTechnicians } from "@/server/orders/queries";
import { AssignDialog } from "./assign-dialog";
import { MoneySection } from "./money-section";
import { NotesSection } from "./notes-section";
import { StatusDialog } from "./status-dialog";
import { Timeline } from "./timeline";

export async function generateMetadata({ params }: PageProps<"/don-hang/[code]">): Promise<Metadata> {
  return { title: `Đơn ${(await params).code}` };
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid grid-cols-[8.5rem_1fr] gap-2 py-1.5 text-sm">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="min-w-0 break-words">{children}</dd>
    </div>
  );
}

export default async function OrderDetailPage({ params }: PageProps<"/don-hang/[code]">) {
  const user = await requireUser();
  const { code } = await params;
  const o = await getOrderDetail(db, user, decodeURIComponent(code));
  if (!o) notFound(); // KTV không được giao cũng nhận 404
  const manager = can(user.role, "orders.manage");
  const technicians = manager ? await listTechnicians(db) : [];
  const closed = isClosed(o.status);

  return (
    <div className="space-y-4">
      <Link href="/don-hang" className="seg-item inline-flex items-center gap-1 rounded-md text-sm text-muted-foreground hover:text-foreground">
        <ChevronLeftIcon className="size-4" /> {manager ? "Danh sách đơn" : "Việc của tôi"}
      </Link>

      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-semibold">{o.code}</h1>
            <OrderStatusBadge status={o.status} />
            <OrderFlagBadges flags={o.flags} />
          </div>
          <p className="text-sm text-muted-foreground">
            Tạo bởi {o.createdByName} · {formatDateTime(o.createdAt)}
          </p>
          {o.statusReason && (
            <p className="text-sm">
              <span className="text-muted-foreground">Lý do {ORDER_STATUS_LABEL[o.status].toLowerCase()}:</span> {o.statusReason}
            </p>
          )}
        </div>
        {!manager && (
          <Button asChild size="lg" className="w-full sm:w-auto">
            <a href={`tel:${o.customer.phone}`}>
              <PhoneIcon /> Gọi khách {formatPhone(o.customer.phone)}
            </a>
          </Button>
        )}
        {manager && (
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" asChild>
              <Link href={`/don-hang/${o.code}/sua`}>
                <PencilIcon /> Sửa thông tin
              </Link>
            </Button>
            <StatusDialog
              key={o.version}
              orderId={o.id}
              status={o.status}
              version={o.version}
              assigneeIds={o.assignees.map((a) => a.id)}
              technicians={technicians}
              incomeCount={o.lines.filter((l) => l.kind === "income").length}
            />
          </div>
        )}
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          <Card>
            <CardHeader>
              <CardTitle>Thông tin đơn</CardTitle>
            </CardHeader>
            <CardContent>
              <dl className="divide-y">
                <Row label="Khách hàng">
                  <span className="font-medium">{o.customer.name}</span>{" "}
                  <PhoneLink phone={o.customer.phone} name={o.customer.name} />
                </Row>
                <Row label="Địa chỉ">
                  {o.address ? `${o.address}${o.areaName ? ` (${o.areaName})` : ""}` : "—"}
                </Row>
                <Row label="Thiết bị">{describeDevice(o.device)}</Row>
                <Row label="Loại dịch vụ">{SERVICE_TYPES[o.serviceType as ServiceType]}</Row>
                <Row label="Mô tả lỗi">
                  <span className="whitespace-pre-wrap">{o.issueDescription}</span>
                </Row>
                <Row label="Mức độ">{URGENCY[o.urgency as Urgency]}</Row>
                <Row label="Hình thức">{SERVICE_MODES[o.serviceMode as ServiceMode]}</Row>
                <Row label="Lịch hẹn">{o.appointmentAt ? formatDateTime(o.appointmentAt) : "—"}</Row>
                <Row label="Kênh tiếp nhận">{CHANNELS[o.channel as Channel]}</Row>
              </dl>
            </CardContent>
          </Card>

          <MoneySection
            key={o.lines.map((l) => `${l.id}:${l.amount}:${l.kind}:${l.note}:${l.paymentMethod}:${l.holderId}:${l.remittanceCode}`).join("|")}
            orderId={o.id}
            userId={user.id}
            canEditAll={manager}
            locked={closed}
            lockedReason={`Đơn đang "${ORDER_STATUS_LABEL[o.status]}" — Thu/Chi đã khoá.${manager ? " Mở lại đơn để sửa." : ""}`}
            lines={o.lines.map((l) => ({ ...l, createdAt: l.createdAt.toISOString() }))}
            technicians={technicians.map((t) => ({ id: t.id, name: t.name }))}
            assigneeIds={o.assignees.map((a) => a.id)}
          />

          <NotesSection orderId={o.id} notes={o.notes.map((n) => ({ ...n, createdAt: n.createdAt.toISOString() }))} />
        </div>

        <div className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>KTV phụ trách</CardTitle>
              {manager && !closed && (
                <CardAction>
                  <AssignDialog
                    key={o.version}
                    orderId={o.id}
                    version={o.version}
                    current={o.assignees.map((a) => a.id)}
                    technicians={technicians}
                    autoAssign={o.status === "new"}
                  />
                </CardAction>
              )}
            </CardHeader>
            <CardContent>
              {o.assignees.length === 0 ? (
                <p className="text-sm text-muted-foreground">Chưa giao việc.</p>
              ) : (
                <ul className="space-y-2 text-sm">
                  {o.assignees.map((a) => (
                    <li key={a.id}>
                      <span className="font-medium">{a.name}</span>{" "}
                      {a.phone && (
                        <PhoneLink phone={a.phone} name={a.name} />
                      )}
                      {a.banned && <span className="ml-1 text-xs text-destructive">(đã khoá)</span>}
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Báo giá · Thanh toán · Bảo hành</CardTitle>
            </CardHeader>
            <CardContent>
              <p className="text-sm text-muted-foreground">Chưa có — sẽ bổ sung ở ticket sau.</p>
            </CardContent>
          </Card>

          <Timeline events={o.events} />
        </div>
      </div>
    </div>
  );
}

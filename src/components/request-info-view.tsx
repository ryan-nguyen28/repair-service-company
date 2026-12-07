import { StatusBadge } from "@/components/status-badge";
import { formatDate, formatDateTime } from "@/lib/format";
import type { RequestRow } from "@/server/request-queries";

export function RequestInfoView({ request: r }: { request: RequestRow }) {
  return (
    <dl className="grid grid-cols-1 gap-x-6 gap-y-3 text-sm sm:grid-cols-2">
      <Item label="Trạng thái">
        <StatusBadge status={r.status} />
        {r.status === "cancelled" && r.cancelReason && (
          <span className="mt-1 block text-muted-foreground">Lý do: {r.cancelReason}</span>
        )}
      </Item>
      <Item label="Ngày thực hiện">{formatDate(r.workDate)}</Item>
      <Item label="Khách hàng">{r.customerName}</Item>
      <Item label="Nhân viên được giao">{r.assignees.map((a) => a.name).join(", ") || "—"}</Item>
      <Item label="Địa điểm" className="sm:col-span-2">{r.location}</Item>
      <Item label="Nội dung công việc" className="sm:col-span-2">{r.description}</Item>
      <Item label="Lịch sử" className="text-xs text-muted-foreground sm:col-span-2">
        Tạo bởi {r.createdByName ?? "—"} lúc {formatDateTime(r.createdAt)}
        {r.updatedAt.getTime() - r.createdAt.getTime() > 1000 &&
          ` · Cập nhật bởi ${r.updatedByName ?? "—"} lúc ${formatDateTime(r.updatedAt)}`}
      </Item>
    </dl>
  );
}

function Item({ label, children, className }: { label: string; children: React.ReactNode; className?: string }) {
  return (
    <div className={className}>
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="font-medium break-words whitespace-pre-wrap">{children}</dd>
    </div>
  );
}

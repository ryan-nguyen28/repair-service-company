import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { formatDateTime } from "@/lib/format";
import type { OrderDetail } from "@/server/orders/queries";

const KIND_LABEL: Record<string, string> = {
  created: "Tạo đơn",
  info_updated: "Sửa thông tin đơn",
  status_changed: "Đổi trạng thái",
  assignees_changed: "Giao việc",
  money_changed: "Cập nhật Thu/Chi",
  note_added: "Thêm ghi chú nội bộ",
  remitted: "KTV nộp tiền",
  remittance_cancelled: "Huỷ phiếu nộp tiền",
};

/** SA-203: dòng thời gian mọi thay đổi (ai, lúc nào, đổi gì) */
export function Timeline({ events }: { events: OrderDetail["events"] }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Dòng thời gian</CardTitle>
      </CardHeader>
      <CardContent>
        <ol className="relative space-y-4 border-l pl-4">
          {events.map((e) => (
            <li key={e.id} className="relative text-sm">
              <span className="absolute top-1.5 -left-[21px] size-2.5 rounded-full border-2 border-background bg-primary" />
              <p className="font-medium">{KIND_LABEL[e.kind] ?? e.kind}</p>
              <p className="text-xs text-muted-foreground">
                {e.actorName} · {formatDateTime(e.createdAt)}
              </p>
              {e.changes && e.changes.length > 0 && (
                <ul className="mt-1 space-y-0.5 text-xs">
                  {e.changes.map((c, i) => (
                    <li key={i}>
                      <span className="text-muted-foreground">{c.label}:</span>{" "}
                      {c.from && <span className="text-muted-foreground line-through">{c.from}</span>}
                      {c.from && c.to && " → "}
                      {c.to && <span>{c.to}</span>}
                    </li>
                  ))}
                </ul>
              )}
              {e.reason && <p className="mt-1 rounded bg-muted px-2 py-1 text-xs">Lý do: {e.reason}</p>}
            </li>
          ))}
        </ol>
      </CardContent>
    </Card>
  );
}

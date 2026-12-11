import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { HandCoinsIcon, WalletIcon } from "lucide-react";
import { Pagination } from "@/components/pagination";
import { PaymentMethodBadge } from "@/components/payment-method-badge";
import { RemitFilterBar } from "@/components/remit-filter-bar";
import { RemitStatusBadge } from "@/components/remit-status-badge";
import { RemittanceCodeButton } from "@/components/remittance-dialog";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { db } from "@/db";
import { formatDate, formatDateTime, formatVnd, todayIso } from "@/lib/format";
import { MONEY_KIND_LABEL, REMIT_METHODS, vnDate } from "@/lib/orders";
import { can } from "@/lib/roles";
import { getCurrentUser, requireUser } from "@/lib/session";
import { cn } from "@/lib/utils";
import { remitFiltersSchema } from "@/lib/validation/remittance";
import { getLedger, listAllTechnicians } from "@/server/remittance/queries";

export async function generateMetadata(): Promise<Metadata> {
  const me = await getCurrentUser();
  if (!me) return {};
  if (!can(me.role, "remit.manage") && !can(me.role, "remit.view_own")) notFound();
  return { title: "Sổ tiền KTV" };
}

const signedVnd = (n: number) => (n < 0 ? `−${formatVnd(-n)}` : formatVnd(n));

function Kpi({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <Card className="gap-1 py-4">
      <CardContent className="space-y-1 px-4">
        <p className="text-sm text-muted-foreground">{label}</p>
        <p className="text-xl font-semibold tabular-nums">{value}</p>
        {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
      </CardContent>
    </Card>
  );
}

/** SA-404: Sổ tiền KTV — KTV xem của mình; Sale Admin / Super Admin xem mọi KTV */
export default async function LedgerPage({ searchParams }: PageProps<"/so-tien">) {
  const me = await requireUser();
  const manager = can(me.role, "remit.manage");
  if (!manager && !can(me.role, "remit.view_own")) notFound();
  const f = remitFiltersSchema.parse(await searchParams);
  const today = todayIso();

  const technicians = manager ? await listAllTechnicians(db) : [];
  // KTV: luôn là chính mình (bỏ qua tham số ktv trên URL)
  const ktvId = manager ? f.ktv : me.id;
  const ktv = manager ? technicians.find((t) => t.id === ktvId) : { id: me.id, name: me.name, banned: false };

  if (!ktv) {
    return (
      <div className="space-y-4">
        <h1 className="text-2xl font-semibold">Sổ tiền KTV</h1>
        <RemitFilterBar from={today} to={today} today={today} dateLabel="Khoảng ngày" technicians={technicians} allKtvLabel="— Chọn KTV —" presets={false} />
        <p className="rounded-lg border border-dashed p-8 text-center text-sm text-muted-foreground">Chọn KTV để xem số tiền đã thu / chi, đang giữ và đã nộp.</p>
      </div>
    );
  }

  const l = await getLedger(db, ktv.id, f, today);

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-semibold">{manager ? `Sổ tiền — ${ktv.name}` : "Sổ tiền của tôi"}</h1>
        <p className="text-sm text-muted-foreground">
          {formatDate(l.range.from)} – {formatDate(l.range.to)} · theo ngày ghi nhận khoản (giờ VN)
        </p>
      </div>

      <RemitFilterBar from={l.range.from} to={l.range.to} today={today} dateLabel="Khoảng ngày" technicians={manager ? technicians : undefined} allKtvLabel="— Chọn KTV —" />

      <section
        aria-label="Đang giữ"
        className={cn(
          "flex flex-wrap items-center gap-3 rounded-xl border p-4",
          l.holding.count > 0 ? "border-amber-300 bg-amber-50 dark:border-amber-900 dark:bg-amber-950/50" : "border-emerald-200 bg-emerald-50 dark:border-emerald-900 dark:bg-emerald-950/40",
        )}
      >
        <WalletIcon className="size-6 shrink-0" aria-hidden />
        <div>
          <p className="text-sm">Đang giữ (chưa nộp, mọi thời điểm)</p>
          <p className="text-2xl font-semibold tabular-nums">
            {l.holding.amount < 0 ? `Công ty trả lại ${formatVnd(-l.holding.amount)}` : formatVnd(l.holding.amount)}
          </p>
          <p className="text-xs text-muted-foreground">
            {l.holding.count > 0 ? `${l.holding.count} khoản, từ ngày ${formatDate(vnDate(l.holding.oldestAt!))}` : "Đã nộp đủ."}
            {!manager && l.holding.count > 0 && " Nộp đủ cho Sale Admin cuối ngày."}
          </p>
        </div>
        {manager && l.holding.count > 0 && (
          <Button asChild variant="outline" className="ml-auto">
            <Link href="/nop-tien">
              <HandCoinsIcon /> Đối soát tiền
            </Link>
          </Button>
        )}
      </section>

      <section aria-label="Tổng trong kỳ" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label="Thu trực tiếp (KTV cầm)" value={formatVnd(l.kpi.incomeHeld)} />
        <Kpi label="Chi đã ứng" value={formatVnd(l.kpi.expense)} hint={`Phải nộp trong kỳ: ${signedVnd(l.kpi.net)}`} />
        <Kpi label="Đã nộp" value={signedVnd(l.remitted.amount)} hint={`${l.remitted.count} phiếu lập trong kỳ`} />
        <Kpi label="Thu không qua tay KTV" value={formatVnd(l.kpi.incomeOther)} hint="Công nợ / chưa rõ hình thức — không phải nộp" />
      </section>

      <Card>
        <CardHeader>
          <CardTitle>Các khoản</CardTitle>
          <CardDescription>Mới nhất ở trên. Khoản đã nộp bị khoá sửa.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="rounded-lg ring-1 ring-foreground/10">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Đơn</TableHead>
                  <TableHead>Khoản</TableHead>
                  <TableHead className="text-right">Số tiền</TableHead>
                  <TableHead>Trạng thái</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {l.lines.rows.length === 0 && (
                  <TableRow>
                    <TableCell colSpan={4} className="py-8 text-center text-muted-foreground">
                      Không có khoản nào trong khoảng này.
                    </TableCell>
                  </TableRow>
                )}
                {l.lines.rows.map((x) => (
                  <TableRow key={x.id}>
                    <TableCell>
                      <Link href={`/don-hang/${x.orderCode}`} className="font-medium text-primary hover:underline">
                        {x.orderCode}
                      </Link>
                      <div className="text-xs text-muted-foreground">{x.customerName}</div>
                    </TableCell>
                    <TableCell>
                      <div className="flex flex-wrap items-center gap-1">
                        <span className="font-medium">{MONEY_KIND_LABEL[x.kind]}</span>
                        {x.kind === "income" && <PaymentMethodBadge method={x.paymentMethod} />}
                      </div>
                      <div className="text-xs text-muted-foreground">
                        {formatDateTime(x.createdAt)}
                        {x.note && ` · ${x.note}`}
                      </div>
                    </TableCell>
                    <TableCell className={cn("text-right tabular-nums", x.kind === "expense" && "text-rose-700 dark:text-rose-400")}>
                      {x.kind === "expense" ? "−" : ""}
                      {formatVnd(x.amount)}
                    </TableCell>
                    <TableCell>
                      <RemitStatusBadge status={x.status} code={x.remittanceCode} overdue={x.overdue} />
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
          <Pagination page={l.lines.page} pageCount={l.lines.pageCount} label="Phân trang khoản" />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Phiếu nộp tiền</CardTitle>
          <CardDescription>Phiếu lập trong kỳ (KTV giữ tiền hoặc mang tiền đến hộ). Bấm mã để xem chi tiết.</CardDescription>
        </CardHeader>
        <CardContent>
          {l.remittances.length === 0 ? (
            <p className="text-sm text-muted-foreground">Chưa có phiếu nào trong khoảng này.</p>
          ) : (
            <ul className="divide-y text-sm">
              {l.remittances.map((r) => (
                <li key={r.id} className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5 py-2">
                  <RemittanceCodeButton id={r.id} code={r.code} cancelled={Boolean(r.cancelledAt)} canCancel={manager} />
                  <span className="text-xs text-muted-foreground">{formatDateTime(r.createdAt)}</span>
                  <span className="text-xs text-muted-foreground">
                    {r.holderId === ktv.id ? (r.deliveredBy !== ktv.id ? `${r.deliveredByName} mang đến hộ` : "Tự nộp") : `Mang đến hộ ${r.holderName}`} · {REMIT_METHODS[r.method]} · nhận: {r.receivedByName}
                  </span>
                  {r.cancelledAt && <span className="text-xs font-medium text-destructive">Đã huỷ</span>}
                  <span className={cn("ml-auto font-medium tabular-nums", r.cancelledAt && "text-muted-foreground line-through")}>{signedVnd(r.amount)}</span>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

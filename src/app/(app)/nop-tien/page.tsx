import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CheckIcon, CircleDashedIcon } from "lucide-react";
import { Pagination } from "@/components/pagination";
import { RemitFilterBar } from "@/components/remit-filter-bar";
import { RemittanceCodeButton } from "@/components/remittance-dialog";
import { DateRangeInputs } from "@/components/date-range-bar";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { db } from "@/db";
import { formatDate, formatDateTime, formatVnd, todayIso } from "@/lib/format";
import { REMIT_METHODS } from "@/lib/orders";
import { can } from "@/lib/roles";
import { getCurrentUser, requireUser } from "@/lib/session";
import { cn } from "@/lib/utils";
import { remitFiltersSchema, type RemitFilters } from "@/lib/validation/remittance";
import { listTechnicians } from "@/server/orders/queries";
import { getHoldings, getTracking, listAllTechnicians, listRemittances, type TrackView } from "@/server/remittance/queries";
import { HoldingsPanel } from "./holdings-panel";

export async function generateMetadata(): Promise<Metadata> {
  const me = await getCurrentUser();
  if (!me) return {};
  if (!can(me.role, "remit.manage")) notFound();
  return { title: "Nộp tiền" };
}

const TABS = [
  { key: "giu", label: "Đang giữ tiền" },
  { key: "theo-doi", label: "Theo dõi" },
  { key: "lich-su", label: "Lịch sử phiếu" },
] as const;
type Tab = (typeof TABS)[number]["key"];

const VIEWS: { key: TrackView; label: string }[] = [
  { key: "day", label: "Ngày" },
  { key: "month", label: "Tháng" },
  { key: "year", label: "Năm" },
];

const compact = new Intl.NumberFormat("vi-VN", { notation: "compact", maximumFractionDigits: 1 });
const signedVnd = (n: number) => (n < 0 ? `−${formatVnd(-n)}` : formatVnd(n));

/** Khoảng ngày của 1 mốc (ngày / tháng / năm) → mở Sổ tiền đúng kỳ */
function bucketRange(b: string, view: TrackView) {
  if (view === "day") return { from: b, to: b };
  if (view === "year") return { from: `${b}-01-01`, to: `${b}-12-31` };
  const [y, m] = b.split("-").map(Number);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return { from: `${b}-01`, to: `${b}-${String(last).padStart(2, "0")}` };
}
function bucketLabel(b: string, view: TrackView) {
  if (view === "day") return b.slice(8, 10) + "/" + b.slice(5, 7);
  if (view === "month") return `T${Number(b.slice(5, 7))}/${b.slice(2, 4)}`;
  return b;
}

function TabBar({ tab }: { tab: Tab }) {
  return (
    <nav aria-label="Mục Nộp tiền" className="inline-flex flex-wrap rounded-lg bg-muted p-1">
      {TABS.map((t) => (
        <Link
          key={t.key}
          href={t.key === "giu" ? "/nop-tien" : `/nop-tien?tab=${t.key}`}
          aria-current={tab === t.key ? "page" : undefined}
          className={cn(
            "seg-item flex items-center rounded-md px-3 text-sm font-medium",
            tab === t.key ? "bg-background shadow-sm" : "text-muted-foreground hover:text-foreground",
          )}
        >
          {t.label}
        </Link>
      ))}
    </nav>
  );
}

/** SA-403/405: Sale Admin + Super Admin — đối soát tiền KTV, theo dõi, lịch sử phiếu */
export default async function RemitPage({ searchParams }: PageProps<"/nop-tien">) {
  const me = await requireUser();
  if (!can(me.role, "remit.manage")) notFound();
  const sp = await searchParams;
  const tab: Tab = TABS.some((t) => t.key === sp.tab) ? (sp.tab as Tab) : "giu";
  const f = remitFiltersSchema.parse(sp);

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-semibold">Nộp tiền</h1>
        <p className="text-sm text-muted-foreground">Tiền khách trả trực tiếp cho KTV (tiền mặt / CK vào TK cá nhân) trừ Chi KTV đã ứng — KTV nộp đủ cho công ty.</p>
      </div>
      <TabBar tab={tab} />
      {tab === "giu" && <HoldingsTab />}
      {tab === "theo-doi" && <TrackingTab f={f} />}
      {tab === "lich-su" && <HistoryTab f={f} />}
    </div>
  );
}

async function HoldingsTab() {
  const [holdings, technicians] = await Promise.all([getHoldings(db), listTechnicians(db)]);
  const total = holdings.reduce((s, h) => s + h.amount, 0);
  return (
    <Card>
      <CardHeader>
        <CardTitle>KTV đang giữ tiền</CardTitle>
        <CardDescription>
          {holdings.length > 0 ? (
            <>
              {holdings.length} KTV · tổng <b className="text-foreground tabular-nums">{signedVnd(total)}</b>. Bấm tên KTV để xem từng khoản. Chọn KTV → Đối soát tiền.
            </>
          ) : (
            "Cập nhật theo thời gian thực."
          )}
        </CardDescription>
      </CardHeader>
      <CardContent>
        <HoldingsPanel holdings={holdings} technicians={technicians.map((t) => ({ id: t.id, name: t.name }))} />
      </CardContent>
    </Card>
  );
}

async function TrackingTab({ f }: { f: RemitFilters }) {
  const t = await getTracking(db, f, todayIso());
  const qs = (view: TrackView) => `/nop-tien?tab=theo-doi${view === "day" ? "" : `&view=${view}`}`;
  return (
    <Card>
      <CardHeader>
        <CardTitle>Ai đã nộp / chưa nộp</CardTitle>
        <CardDescription>
          Theo ngày ghi nhận khoản (giờ VN). Mỗi ô: tiền phát sinh trong kỳ đã nộp đủ hay chưa. Bấm ô để mở Sổ tiền của KTV.
          {t.view === "day" && " Tối đa 62 ngày."}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="flex flex-wrap items-end gap-3">
          <nav aria-label="Xem theo" className="inline-flex rounded-lg bg-muted p-1">
            {VIEWS.map((v) => (
              <Link
                key={v.key}
                href={qs(v.key)}
                aria-current={t.view === v.key ? "page" : undefined}
                className={cn("seg-item flex items-center rounded-md px-3 text-sm font-medium", t.view === v.key ? "bg-background shadow-sm" : "text-muted-foreground hover:text-foreground")}
              >
                {v.label}
              </Link>
            ))}
          </nav>
          <DateRangeInputs from={t.from} to={t.to} label="Khoảng ngày" />
          <ul className="flex flex-wrap gap-3 text-xs text-muted-foreground" aria-label="Chú giải">
            <li className="inline-flex items-center gap-1">
              <CheckIcon className="size-3.5 text-emerald-700 dark:text-emerald-400" aria-hidden /> Đã nộp đủ
            </li>
            <li className="inline-flex items-center gap-1">
              <CircleDashedIcon className="size-3.5 text-amber-700 dark:text-amber-400" aria-hidden /> Còn giữ (chưa nộp)
            </li>
            <li>— Không phát sinh</li>
          </ul>
        </div>
        <div className="overflow-x-auto rounded-lg ring-1 ring-foreground/10">
          <table className="w-full border-collapse text-sm">
            <thead>
              <tr className="border-b">
                <th scope="col" className="sticky left-0 z-10 min-w-36 bg-background px-3 py-2 text-left font-medium">
                  KTV
                </th>
                <th scope="col" className="px-3 py-2 text-right font-medium whitespace-nowrap">
                  Còn giữ
                </th>
                {t.buckets.map((b) => (
                  <th key={b} scope="col" className="min-w-16 px-1.5 py-2 text-center text-xs font-medium whitespace-nowrap text-muted-foreground tabular-nums">
                    {bucketLabel(b, t.view)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {t.rows.length === 0 && (
                <tr>
                  <td colSpan={t.buckets.length + 2} className="py-8 text-center text-muted-foreground">
                    Chưa có KTV.
                  </td>
                </tr>
              )}
              {t.rows.map((r) => (
                <tr key={r.id} className="border-b last:border-0">
                  <th scope="row" className="sticky left-0 z-10 bg-background px-3 py-1.5 text-left font-medium">
                    <Link href={`/so-tien?ktv=${r.id}&from=${t.from}&to=${t.to}`} className="hover:underline">
                      {r.name}
                    </Link>
                    {r.banned && <span className="ml-1 text-xs text-destructive">(đã khoá)</span>}
                  </th>
                  <td className={cn("px-3 py-1.5 text-right whitespace-nowrap tabular-nums", r.pending !== 0 && "font-semibold text-amber-800 dark:text-amber-300")}>
                    {r.pending !== 0 ? signedVnd(r.pending) : "—"}
                  </td>
                  {r.cells.map((c) => {
                    const range = bucketRange(c.bucket, t.view);
                    const label = `${r.name}, ${bucketLabel(c.bucket, t.view)}: ${c.state === "none" ? "không phát sinh" : c.state === "done" ? `đã nộp đủ ${signedVnd(c.total)}` : `còn giữ ${signedVnd(c.pending)} / ${signedVnd(c.total)}`}`;
                    if (c.state === "none") {
                      return (
                        <td key={c.bucket} className="px-1.5 py-1.5 text-center text-muted-foreground/60" title={label}>
                          <span aria-label={label}>—</span>
                        </td>
                      );
                    }
                    return (
                      <td key={c.bucket} className="p-0.5 text-center">
                        <Link
                          href={`/so-tien?ktv=${r.id}&from=${range.from}&to=${range.to}`}
                          title={label}
                          aria-label={label}
                          className={cn(
                            "flex min-h-9 flex-col items-center justify-center rounded px-1 text-[11px] leading-tight tabular-nums focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none",
                            c.state === "done"
                              ? "bg-emerald-50 text-emerald-800 hover:bg-emerald-100 dark:bg-emerald-950/60 dark:text-emerald-300"
                              : "bg-amber-100 text-amber-900 hover:bg-amber-200 dark:bg-amber-950 dark:text-amber-200",
                          )}
                        >
                          {c.state === "done" ? <CheckIcon className="size-3.5" aria-hidden /> : <CircleDashedIcon className="size-3.5" aria-hidden />}
                          <span>{compact.format(c.state === "done" ? c.total : c.pending)}</span>
                        </Link>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </CardContent>
    </Card>
  );
}

async function HistoryTab({ f }: { f: RemitFilters }) {
  const today = todayIso();
  const [r, technicians] = await Promise.all([listRemittances(db, f, today), listAllTechnicians(db)]);
  return (
    <div className="space-y-4">
      <RemitFilterBar
        from={r.range.from}
        to={r.range.to}
        today={today}
        dateLabel="Ngày lập phiếu"
        technicians={technicians}
        ktvLabel="KTV (giữ tiền / mang đến)"
        cancelledToggle
      />
      <Card>
        <CardHeader>
          <CardTitle>Lịch sử phiếu nộp tiền</CardTitle>
          <CardDescription>
            {formatDate(r.range.from)} – {formatDate(r.range.to)} · tổng đã nhận (phiếu hiệu lực): <b className="text-foreground tabular-nums">{signedVnd(r.total)}</b>. Bấm mã phiếu để xem chi tiết / huỷ.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="rounded-lg ring-1 ring-foreground/10">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Mã phiếu</TableHead>
                  <TableHead>KTV giữ tiền</TableHead>
                  <TableHead className="hidden md:table-cell">Mang đến · Nhận</TableHead>
                  <TableHead className="hidden sm:table-cell">Hình thức</TableHead>
                  <TableHead className="text-right">Số tiền</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {r.rows.length === 0 && (
                  <TableRow>
                    <TableCell colSpan={5} className="py-8 text-center text-muted-foreground">
                      Không có phiếu nào.
                    </TableCell>
                  </TableRow>
                )}
                {r.rows.map((x) => (
                  <TableRow key={x.id}>
                    <TableCell>
                      <RemittanceCodeButton id={x.id} code={x.code} cancelled={Boolean(x.cancelledAt)} canCancel />
                      <div className="text-xs text-muted-foreground">{formatDateTime(x.createdAt)}</div>
                      {x.cancelledAt && <div className="text-xs font-medium text-destructive">Đã huỷ</div>}
                    </TableCell>
                    <TableCell>
                      <div className="font-medium">{x.holderName}</div>
                      <div className="text-xs text-muted-foreground">{x.lineCount} khoản</div>
                    </TableCell>
                    <TableCell className="hidden text-sm md:table-cell">
                      {x.deliveredByName} · {x.receivedByName}
                    </TableCell>
                    <TableCell className="hidden text-sm sm:table-cell">{REMIT_METHODS[x.method]}</TableCell>
                    <TableCell className={cn("text-right font-medium tabular-nums", x.cancelledAt && "text-muted-foreground line-through")}>{signedVnd(x.amount)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
          <Pagination page={r.page} pageCount={r.pageCount} label="Phân trang phiếu" />
        </CardContent>
      </Card>
    </div>
  );
}

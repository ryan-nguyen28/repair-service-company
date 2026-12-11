import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { asc, eq } from "drizzle-orm";
import { HandCoinsIcon, InfoIcon } from "lucide-react";
import { OrderStatusBadge } from "@/components/order-badges";
import { Pagination } from "@/components/pagination";
import { PaymentMethodBadge } from "@/components/payment-method-badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { db } from "@/db";
import { user } from "@/db/schema";
import { formatDate, formatDateTime, formatVnd, todayIso } from "@/lib/format";
import { PAYMENT_METHODS } from "@/lib/orders";
import { formatPhone } from "@/lib/phone";
import { ROLE_LABEL, can, type Role } from "@/lib/roles";
import { getCurrentUser, requireUser } from "@/lib/session";
import { cn } from "@/lib/utils";
import { financeFiltersSchema, type FinanceFilters as Filters } from "@/lib/validation/finance";
import { getFinanceReport } from "@/server/finance/queries";
import { getHoldingTotal } from "@/server/remittance/queries";
import { FinanceFilters } from "./finance-filters";
import { OrderCodeButton } from "./order-quick-view";
import { TrendChart } from "./trend-chart";

/** Không lộ tiêu đề trang với người không có quyền (AC: ẩn hoàn toàn) */
export async function generateMetadata(): Promise<Metadata> {
  const me = await getCurrentUser();
  if (!me) return {}; // chưa đăng nhập → layout chuyển sang trang đăng nhập
  if (!can(me.role, "finance.view")) notFound();
  return { title: "Tài chính" };
}

const pct = new Intl.NumberFormat("vi-VN", { style: "percent", maximumFractionDigits: 1 });

function Kpi({ label, value, children, emphasis }: { label: string; value: string; children?: React.ReactNode; emphasis?: "gain" | "loss" }) {
  return (
    <Card className="gap-1 py-4">
      <CardContent className="space-y-1 px-4">
        <p className="text-sm text-muted-foreground">{label}</p>
        <p
          className={cn(
            "text-xl font-semibold tabular-nums sm:text-2xl",
            emphasis === "gain" && "text-emerald-700 dark:text-emerald-400",
            emphasis === "loss" && "text-rose-700 dark:text-rose-400",
          )}
        >
          {value}
        </p>
        {children && <div className="text-xs text-muted-foreground">{children}</div>}
      </CardContent>
    </Card>
  );
}

/** Link lọc nhanh theo 1 khách (giữ các bộ lọc khác, về trang 1) */
function customerHref(f: Filters, phone: string) {
  const p = new URLSearchParams();
  for (const k of ["from", "to", "technician", "method"] as const) if (f[k]) p.set(k, String(f[k]));
  p.set("customer", phone);
  return `/tai-chinh?${p}`;
}

/** Ô số tiền: "—" khi bằng 0 để bảng dễ quét */
const money = (n: number) => (n ? formatVnd(n) : "—");

/** SA-301: dashboard tài chính — chỉ Sale Admin & Super Admin; người khác thấy như trang không tồn tại */
export default async function FinancePage({ searchParams }: PageProps<"/tai-chinh">) {
  const me = await requireUser();
  if (!can(me.role, "finance.view")) notFound();

  const filters = financeFiltersSchema.parse(await searchParams);
  const today = todayIso();
  const [r, technicians, holding] = await Promise.all([
    getFinanceReport(db, filters, today),
    db.select({ id: user.id, name: user.name }).from(user).where(eq(user.role, "technician")).orderBy(asc(user.name)),
    getHoldingTotal(db),
  ]);
  const t = r.totals;

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-semibold">Tài chính</h1>
        <p className="text-sm text-muted-foreground">
          {formatDate(r.range.from)} – {formatDate(r.range.to)} · {t.orderCount} đơn có phát sinh Thu/Chi
        </p>
      </div>

      <FinanceFilters technicians={technicians} from={r.range.from} to={r.range.to} today={today} />

      {filters.method && (
        <p className="flex items-start gap-2 rounded-lg border border-sky-200 bg-sky-50 p-3 text-sm text-sky-900 dark:border-sky-900 dark:bg-sky-950 dark:text-sky-100">
          <InfoIcon className="mt-0.5 size-4 shrink-0" />
          Đang lọc hình thức Thu &quot;{PAYMENT_METHODS[filters.method]}&quot;: chỉ tính các khoản Thu theo hình thức này, không tính khoản Chi.
        </p>
      )}

      <section aria-label="Tổng quan" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label="Doanh thu (tổng Thu)" value={formatVnd(t.income)}>
          Trực tiếp {formatVnd(t.incomeDirect)} · Công nợ {formatVnd(t.incomeDebt)}
          {t.incomeUnset > 0 && <> · Chưa rõ hình thức {formatVnd(t.incomeUnset)}</>}
        </Kpi>
        <Kpi label="Chi phí (tổng Chi)" value={formatVnd(t.expense)}>
          {t.income > 0 ? `${pct.format(t.expense / t.income)} doanh thu` : "—"}
        </Kpi>
        <Kpi label="Lợi nhuận gộp" value={formatVnd(t.net)} emphasis={t.net > 0 ? "gain" : t.net < 0 ? "loss" : undefined}>
          {t.margin !== null ? `Biên lợi nhuận ${pct.format(t.margin)}` : "Chưa có doanh thu"}
        </Kpi>
        <Kpi label="Công nợ phải thu" value={formatVnd(t.incomeDebt)}>
          {t.income > 0 ? `${pct.format(t.incomeDebt / t.income)} doanh thu chưa thu tiền` : "—"}
        </Kpi>
      </section>

      {/* EPIC 4: tiền KTV đang giữ — toàn thời gian, không theo bộ lọc */}
      <Link
        href="/nop-tien"
        className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl border bg-card p-3 text-sm transition-colors hover:bg-muted/50 focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none"
      >
        <HandCoinsIcon className="size-5 text-muted-foreground" aria-hidden />
        <span>KTV đang giữ (chưa nộp, mọi thời điểm):</span>
        <b className="tabular-nums">{holding.amount < 0 ? `Công ty trả lại ${formatVnd(-holding.amount)}` : formatVnd(holding.amount)}</b>
        <span className="text-muted-foreground">{holding.holders > 0 ? `${holding.holders} KTV` : "đã nộp đủ"}</span>
        <span className="ml-auto font-medium text-primary">Nộp tiền →</span>
      </Link>

      <Card>
        <CardHeader>
          <CardTitle>Xu hướng Thu / Chi</CardTitle>
          <CardDescription>Theo ngày ghi nhận khoản (giờ Việt Nam).</CardDescription>
        </CardHeader>
        <CardContent>
          <TrendChart data={r.trend} bucket={r.range.bucket} />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Theo người ghi nhận</CardTitle>
          <CardDescription>Ai nhập khoản Thu/Chi. Cộng các dòng bằng đúng tổng ở trên.</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="rounded-lg ring-1 ring-foreground/10">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Nhân viên</TableHead>
                  <TableHead className="text-right">Thu trực tiếp</TableHead>
                  <TableHead className="text-right">Công nợ</TableHead>
                  <TableHead className="text-right">Chi</TableHead>
                  <TableHead className="text-right">Lợi nhuận</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {r.byRecorder.length === 0 && (
                  <TableRow>
                    <TableCell colSpan={5} className="py-6 text-center text-muted-foreground">
                      Không có dữ liệu.
                    </TableCell>
                  </TableRow>
                )}
                {r.byRecorder.map((x) => (
                  <TableRow key={x.userId}>
                    <TableCell>
                      <div className="font-medium">{x.name}</div>
                      <div className="text-xs text-muted-foreground">{ROLE_LABEL[x.role as Role] ?? x.role}</div>
                    </TableCell>
                    <TableCell className="text-right tabular-nums">{money(x.incomeDirect)}</TableCell>
                    <TableCell className="text-right tabular-nums">{money(x.incomeDebt)}</TableCell>
                    <TableCell className="text-right tabular-nums">{money(x.expense)}</TableCell>
                    <TableCell className="text-right font-medium tabular-nums">{formatVnd(x.net)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Theo khách hàng</CardTitle>
          <CardDescription>
            {r.byCustomer.total} khách có phát sinh Thu/Chi, Thu nhiều nhất ở trên. Bấm tên khách để lọc cả trang theo khách đó.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="rounded-lg ring-1 ring-foreground/10">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Khách hàng</TableHead>
                  <TableHead className="text-right">Số đơn</TableHead>
                  <TableHead className="text-right">Thu trực tiếp</TableHead>
                  <TableHead className="text-right">Công nợ</TableHead>
                  <TableHead className="text-right">Chi</TableHead>
                  <TableHead className="hidden text-right md:table-cell">Lợi nhuận</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {r.byCustomer.rows.length === 0 && (
                  <TableRow>
                    <TableCell colSpan={6} className="py-6 text-center text-muted-foreground">
                      Không có dữ liệu.
                    </TableCell>
                  </TableRow>
                )}
                {r.byCustomer.rows.map((c) => (
                  <TableRow key={c.customerId}>
                    <TableCell>
                      <Link
                        href={customerHref(filters, c.phone)}
                        scroll={false}
                        className="rounded-sm font-medium text-primary hover:underline focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none"
                        aria-label={`Lọc theo khách ${c.name}`}
                      >
                        {c.name}
                      </Link>
                      <div className="text-xs text-muted-foreground tabular-nums">{formatPhone(c.phone)}</div>
                    </TableCell>
                    <TableCell className="text-right tabular-nums">{c.orderCount}</TableCell>
                    <TableCell className="text-right tabular-nums">{money(c.incomeDirect)}</TableCell>
                    <TableCell className="text-right tabular-nums">
                      {money(c.incomeDebt)}
                      {c.incomeUnset > 0 && <div className="text-xs text-amber-700 dark:text-amber-400">+{formatVnd(c.incomeUnset)} chưa rõ</div>}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">{money(c.expense)}</TableCell>
                    <TableCell className="hidden text-right font-medium tabular-nums md:table-cell">{formatVnd(c.net)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
          <Pagination page={r.byCustomer.page} pageCount={r.byCustomer.pageCount} param="cpage" label="Phân trang khách hàng" />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Chi tiết theo đơn</CardTitle>
          <CardDescription>Bấm mã đơn để xem nhanh. Đơn có khoản ghi nhận gần nhất ở trên.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="rounded-lg ring-1 ring-foreground/10">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Mã đơn</TableHead>
                  <TableHead>Khách hàng</TableHead>
                  <TableHead className="text-right">Thu</TableHead>
                  <TableHead>Hình thức Thu</TableHead>
                  <TableHead className="text-right">Chi</TableHead>
                  <TableHead className="hidden text-right md:table-cell">Lợi nhuận</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {r.orders.rows.length === 0 && (
                  <TableRow>
                    <TableCell colSpan={6} className="py-10 text-center text-muted-foreground">
                      Không có đơn nào khớp bộ lọc.
                    </TableCell>
                  </TableRow>
                )}
                {r.orders.rows.map((o) => (
                  <TableRow key={o.id}>
                    <TableCell>
                      <OrderCodeButton code={o.code} />
                      <div className="mt-1 flex flex-wrap items-center gap-1">
                        <OrderStatusBadge status={o.status} />
                      </div>
                      <div className="mt-0.5 text-xs text-muted-foreground">{formatDateTime(o.lastAt)}</div>
                    </TableCell>
                    <TableCell>
                      <div className="font-medium">{o.customerName}</div>
                      <div className="text-xs text-muted-foreground tabular-nums">{formatPhone(o.customerPhone)}</div>
                    </TableCell>
                    <TableCell className="text-right tabular-nums">{money(o.income)}</TableCell>
                    <TableCell>
                      {o.income === 0 ? (
                        <span className="text-muted-foreground">—</span>
                      ) : (
                        <div className="flex flex-col items-start gap-1 text-xs">
                          {o.incomeDirect > 0 && (
                            <span className="whitespace-nowrap">
                              <PaymentMethodBadge method="direct" />
                              {o.incomeDebt > 0 && <span className="ml-1 tabular-nums">{formatVnd(o.incomeDirect)}</span>}
                            </span>
                          )}
                          {o.incomeDebt > 0 && (
                            <span className="whitespace-nowrap">
                              <PaymentMethodBadge method="debt" />
                              {o.incomeDirect > 0 && <span className="ml-1 tabular-nums">{formatVnd(o.incomeDebt)}</span>}
                            </span>
                          )}
                          {o.incomeUnset > 0 && (
                            <span className="whitespace-nowrap">
                              <PaymentMethodBadge method={null} />
                            </span>
                          )}
                        </div>
                      )}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">{money(o.expense)}</TableCell>
                    <TableCell className="hidden text-right font-medium tabular-nums md:table-cell">{formatVnd(o.net)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
          <Pagination page={r.orders.page} pageCount={r.orders.pageCount} label="Phân trang đơn" />
        </CardContent>
      </Card>
    </div>
  );
}

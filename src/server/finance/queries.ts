import { and, eq, gte, lt, or, sql, type SQL } from "drizzle-orm";
import type { DB } from "@/db/client";
import { customer, moneyLine, orderAssignee, serviceOrder, user } from "@/db/schema";
import { todayIso } from "@/lib/format";
import { vnDayStart, type OrderStatus, type PaymentMethod } from "@/lib/orders";
import type { FinanceFilters } from "@/lib/validation/finance";

export const FINANCE_PAGE_SIZE = 20;
export const CUSTOMER_PAGE_SIZE = 10;
/** Khoảng ≤ 62 ngày → cột theo ngày; dài hơn → theo tháng */
const DAILY_MAX_DAYS = 62;
const DAY_MS = 86_400_000;

export type Bucket = "day" | "month";

export type ResolvedRange = { from: string; to: string; days: number; bucket: Bucket };

/** Mặc định: từ đầu tháng (giờ VN) đến hôm nay. Ngày đảo ngược thì đổi chỗ. */
export function resolveRange(f: Pick<FinanceFilters, "from" | "to">, today = todayIso()): ResolvedRange {
  let from = f.from ?? `${today.slice(0, 8)}01`;
  let to = f.to ?? today;
  if (from > to) [from, to] = [to, from];
  const days = Math.round((vnDayStart(to).getTime() - vnDayStart(from).getTime()) / DAY_MS) + 1;
  return { from, to, days, bucket: days <= DAILY_MAX_DAYS ? "day" : "month" };
}

/** Thời điểm theo giờ VN (timestamp không múi giờ) — không phụ thuộc timezone của DB */
const vnTime = sql`((${moneyLine.createdAt} at time zone 'UTC') + interval '7 hours')`;

const isIncome = sql`${moneyLine.kind} = 'income'`;
const sumWhere = (cond: SQL) => sql<number>`coalesce(sum(case when ${cond} then ${moneyLine.amount} else 0 end), 0)::bigint`.mapWith(Number);

const incomeDirect = sumWhere(sql`${isIncome} and ${moneyLine.paymentMethod} = 'direct'`);
const incomeDebt = sumWhere(sql`${isIncome} and ${moneyLine.paymentMethod} = 'debt'`);
/** Khoản Thu nhập trước SA-207 chưa có hình thức */
const incomeUnset = sumWhere(sql`${isIncome} and ${moneyLine.paymentMethod} is null`);
const income = sumWhere(isIncome);
const expense = sumWhere(sql`${moneyLine.kind} = 'expense'`);

function whereOf(f: FinanceFilters, r: ResolvedRange): SQL {
  const conds: (SQL | undefined)[] = [
    gte(moneyLine.createdAt, vnDayStart(r.from)),
    lt(moneyLine.createdAt, new Date(vnDayStart(r.to).getTime() + DAY_MS)),
  ];
  if (f.technician) {
    conds.push(
      sql`exists (select 1 from ${orderAssignee} where ${orderAssignee.orderId} = ${serviceOrder.id} and ${orderAssignee.userId} = ${f.technician})`,
    );
  }
  if (f.customer) {
    const like = `%${f.customer.replace(/[%_\\]/g, "\\$&")}%`;
    const digits = f.customer.replace(/\D/g, "");
    conds.push(
      or(
        sql`${customer.name} ilike ${like}`,
        ...(digits.length >= 3 ? [sql`${customer.phone} like ${`%${digits}%`}`] : []),
      ),
    );
  }
  // Lọc theo hình thức Thu → chỉ còn khoản Thu của hình thức đó (không tính Chi)
  if (f.method) conds.push(and(isIncome, eq(moneyLine.paymentMethod, f.method)));
  return and(...conds)!;
}

/** SA-301: toàn bộ số liệu cho dashboard tài chính */
export async function getFinanceReport(db: DB, f: FinanceFilters, today = todayIso()) {
  const range = resolveRange(f, today);
  const where = whereOf(f, range);
  const page = f.page ?? 1;
  const cpage = f.cpage ?? 1;
  const bucketExpr =
    range.bucket === "day" ? sql<string>`to_char(${vnTime}, 'YYYY-MM-DD')` : sql<string>`to_char(${vnTime}, 'YYYY-MM')`;

  const [[totals], trendRows, byRecorder, orders, [{ orderCount, customerCount }], byCustomer] = await Promise.all([
    db
      .select({ incomeDirect, incomeDebt, incomeUnset, income, expense, lineCount: sql<number>`count(*)::int` })
      .from(moneyLine)
      .innerJoin(serviceOrder, eq(serviceOrder.id, moneyLine.orderId))
      .innerJoin(customer, eq(customer.id, serviceOrder.customerId))
      .where(where),
    db
      .select({ bucket: bucketExpr, income, expense })
      .from(moneyLine)
      .innerJoin(serviceOrder, eq(serviceOrder.id, moneyLine.orderId))
      .innerJoin(customer, eq(customer.id, serviceOrder.customerId))
      .where(where)
      .groupBy(bucketExpr),
    // Theo người ghi nhận khoản (ai thu / ai chi) — cộng lại đúng bằng tổng, không đếm trùng
    db
      .select({ userId: user.id, name: user.name, role: user.role, incomeDirect, incomeDebt, incomeUnset, expense })
      .from(moneyLine)
      .innerJoin(serviceOrder, eq(serviceOrder.id, moneyLine.orderId))
      .innerJoin(customer, eq(customer.id, serviceOrder.customerId))
      .innerJoin(user, eq(user.id, moneyLine.createdBy))
      .where(where)
      .groupBy(user.id, user.name, user.role)
      .orderBy(sql`sum(case when ${isIncome} then ${moneyLine.amount} else 0 end) desc`, user.name),
    db
      .select({
        id: serviceOrder.id,
        code: serviceOrder.code,
        status: serviceOrder.status,
        customerName: customer.name,
        customerPhone: customer.phone,
        incomeDirect,
        incomeDebt,
        incomeUnset,
        expense,
        lastAt: sql<string>`max(${moneyLine.createdAt})`.mapWith((v) => new Date(v).toISOString()),
      })
      .from(moneyLine)
      .innerJoin(serviceOrder, eq(serviceOrder.id, moneyLine.orderId))
      .innerJoin(customer, eq(customer.id, serviceOrder.customerId))
      .where(where)
      .groupBy(serviceOrder.id, serviceOrder.code, serviceOrder.status, customer.name, customer.phone)
      .orderBy(sql`max(${moneyLine.createdAt}) desc`, serviceOrder.code)
      .limit(FINANCE_PAGE_SIZE)
      .offset((page - 1) * FINANCE_PAGE_SIZE),
    db
      .select({
        orderCount: sql<number>`count(distinct ${serviceOrder.id})::int`,
        customerCount: sql<number>`count(distinct ${customer.id})::int`,
      })
      .from(moneyLine)
      .innerJoin(serviceOrder, eq(serviceOrder.id, moneyLine.orderId))
      .innerJoin(customer, eq(customer.id, serviceOrder.customerId))
      .where(where),
    // SA-303: theo khách hàng — Thu nhiều nhất lên đầu, rồi Chi
    db
      .select({
        customerId: customer.id,
        name: customer.name,
        phone: customer.phone,
        orderCount: sql<number>`count(distinct ${serviceOrder.id})::int`,
        incomeDirect,
        incomeDebt,
        incomeUnset,
        expense,
      })
      .from(moneyLine)
      .innerJoin(serviceOrder, eq(serviceOrder.id, moneyLine.orderId))
      .innerJoin(customer, eq(customer.id, serviceOrder.customerId))
      .where(where)
      .groupBy(customer.id, customer.name, customer.phone)
      .orderBy(
        sql`sum(case when ${isIncome} then ${moneyLine.amount} else 0 end) desc`,
        sql`sum(case when ${isIncome} then 0 else ${moneyLine.amount} end) desc`,
        customer.name,
        customer.id,
      )
      .limit(CUSTOMER_PAGE_SIZE)
      .offset((cpage - 1) * CUSTOMER_PAGE_SIZE),
  ]);

  // Điền đủ các mốc thời gian (kể cả ngày/tháng không phát sinh) để trục thời gian liên tục
  const byBucket = new Map(trendRows.map((r) => [r.bucket, r]));
  const trend = bucketsBetween(range).map((b) => {
    const r = byBucket.get(b);
    const inc = r?.income ?? 0;
    const exp = r?.expense ?? 0;
    return { bucket: b, income: inc, expense: exp, net: inc - exp };
  });

  const withNet = <T extends { incomeDirect: number; incomeDebt: number; incomeUnset: number; expense: number }>(r: T) => {
    const inc = r.incomeDirect + r.incomeDebt + r.incomeUnset;
    return { ...r, income: inc, net: inc - r.expense };
  };

  const net = totals.income - totals.expense;
  return {
    range,
    filters: f,
    totals: {
      ...totals,
      net,
      /** Biên lợi nhuận gộp = (Thu − Chi) / Thu */
      margin: totals.income > 0 ? net / totals.income : null,
      orderCount,
    },
    trend,
    byRecorder: byRecorder.map(withNet),
    byCustomer: {
      rows: byCustomer.map(withNet),
      total: customerCount,
      page: cpage,
      pageCount: Math.max(1, Math.ceil(customerCount / CUSTOMER_PAGE_SIZE)),
    },
    orders: {
      rows: orders.map((o) => {
        const methods: PaymentMethod[] = [];
        if (o.incomeDirect) methods.push("direct");
        if (o.incomeDebt) methods.push("debt");
        return { ...withNet(o), status: o.status as OrderStatus, methods };
      }),
      page,
      pageCount: Math.max(1, Math.ceil(orderCount / FINANCE_PAGE_SIZE)),
    },
  };
}
export type FinanceReport = Awaited<ReturnType<typeof getFinanceReport>>;

/** Danh sách mốc "YYYY-MM-DD" hoặc "YYYY-MM" từ from → to */
export function bucketsBetween(r: Pick<ResolvedRange, "from" | "to" | "bucket">): string[] {
  const out: string[] = [];
  if (r.bucket === "day") {
    for (let t = Date.parse(`${r.from}T00:00:00Z`); t <= Date.parse(`${r.to}T00:00:00Z`); t += DAY_MS) {
      out.push(new Date(t).toISOString().slice(0, 10));
    }
  } else {
    let [y, m] = r.from.split("-").map(Number);
    const [ty, tm] = r.to.split("-").map(Number);
    while (y < ty || (y === ty && m <= tm)) {
      out.push(`${y}-${String(m).padStart(2, "0")}`);
      m += 1;
      if (m > 12) [y, m] = [y + 1, 1];
    }
  }
  return out;
}


import { aliasedTable, and, asc, desc, eq, gte, isNull, lt, notInArray, or, sql, type SQL } from "drizzle-orm";
import type { DB } from "@/db/client";
import { customer, moneyLine, remittance, remittanceLine, serviceOrder, user } from "@/db/schema";
import { todayIso } from "@/lib/format";
import { CASH_METHODS, isRemitOverdue, vnDayStart, type MoneyKind, type PaymentMethod, type RemitMethod } from "@/lib/orders";
import type { RemitFilters } from "@/lib/validation/remittance";
import { bucketsBetween, resolveRange } from "@/server/finance/queries";
import { cashLineCond, notRemittedCond } from "./service";

const DAY_MS = 86_400_000;
export const REMIT_PAGE_SIZE = 20;
export const LEDGER_PAGE_SIZE = 30;

const signed = (l: { kind: string; amount: number }) => (l.kind === "income" ? l.amount : -l.amount);
const rangeCond = (col: typeof moneyLine.createdAt | typeof remittance.createdAt, from: string, to: string) =>
  and(gte(col, vnDayStart(from)), lt(col, new Date(vnDayStart(to).getTime() + DAY_MS)))!;

/** Mã phiếu đang hiệu lực của khoản (null = chưa nộp) */
const activeCode = sql<string | null>`(
  select r.code from ${remittanceLine} rl join ${remittance} r on r.id = rl.remittance_id
  where rl.money_line_id = ${moneyLine.id} and rl.active limit 1
)`;

/* ======================= SA-403: KTV đang giữ tiền ======================= */

/** Mọi KTV đang giữ tiền (chưa nộp), kèm từng khoản — Sale Admin đếm & xác nhận theo đúng danh sách này */
export async function getHoldings(db: DB, now = new Date()) {
  const rows = await db
    .select({
      id: moneyLine.id,
      holderId: user.id,
      holderName: user.name,
      holderBanned: user.banned,
      kind: moneyLine.kind,
      amount: moneyLine.amount,
      note: moneyLine.note,
      createdAt: moneyLine.createdAt,
      orderCode: serviceOrder.code,
      customerName: customer.name,
    })
    .from(moneyLine)
    .innerJoin(user, eq(user.id, moneyLine.holderId))
    .innerJoin(serviceOrder, eq(serviceOrder.id, moneyLine.orderId))
    .innerJoin(customer, eq(customer.id, serviceOrder.customerId))
    .where(and(cashLineCond, notRemittedCond))
    .orderBy(asc(moneyLine.createdAt), asc(moneyLine.id));

  type Holding = {
    holderId: string;
    name: string;
    banned: boolean;
    income: number;
    expense: number;
    amount: number;
    oldestAt: string;
    overdueCount: number;
    lines: { id: string; kind: MoneyKind; amount: number; note: string | null; createdAt: string; orderCode: string; customerName: string; overdue: boolean }[];
  };
  const map = new Map<string, Holding>();
  for (const r of rows) {
    const h =
      map.get(r.holderId) ??
      ({ holderId: r.holderId, name: r.holderName, banned: r.holderBanned, income: 0, expense: 0, amount: 0, oldestAt: r.createdAt.toISOString(), overdueCount: 0, lines: [] } as Holding);
    const overdue = isRemitOverdue(r.createdAt, now);
    if (r.kind === "income") h.income += r.amount;
    else h.expense += r.amount;
    h.amount += signed(r);
    if (overdue) h.overdueCount += 1;
    h.lines.push({ id: r.id, kind: r.kind as MoneyKind, amount: r.amount, note: r.note, createdAt: r.createdAt.toISOString(), orderCode: r.orderCode, customerName: r.customerName, overdue });
    map.set(r.holderId, h);
  }
  return [...map.values()].sort((a, b) => b.amount - a.amount || a.name.localeCompare(b.name, "vi"));
}
export type Holding = Awaited<ReturnType<typeof getHoldings>>[number];

/** Tổng tiền mọi KTV đang giữ (ô KPI ở dashboard tài chính) */
export async function getHoldingTotal(db: DB) {
  const [r] = await db
    .select({
      amount: sql<number>`coalesce(sum(case when ${moneyLine.kind} = 'income' then ${moneyLine.amount} else -${moneyLine.amount} end), 0)::bigint`.mapWith(Number),
      holders: sql<number>`count(distinct ${moneyLine.holderId})::int`,
    })
    .from(moneyLine)
    .where(and(sql`${moneyLine.holderId} is not null`, cashLineCond, notRemittedCond));
  return r;
}

/* ======================= SA-403: lịch sử phiếu ======================= */

const holderU = aliasedTable(user, "holder_u");
const deliverU = aliasedTable(user, "deliver_u");
const receiveU = aliasedTable(user, "receive_u");
const cancelU = aliasedTable(user, "cancel_u");

const remittanceCols = {
  id: remittance.id,
  code: remittance.code,
  holderId: remittance.holderId,
  holderName: holderU.name,
  deliveredBy: remittance.deliveredBy,
  deliveredByName: deliverU.name,
  receivedByName: receiveU.name,
  method: remittance.method,
  incomeTotal: remittance.incomeTotal,
  expenseTotal: remittance.expenseTotal,
  amount: remittance.amount,
  lineCount: remittance.lineCount,
  note: remittance.note,
  createdAt: remittance.createdAt,
  cancelledAt: remittance.cancelledAt,
  cancelledByName: cancelU.name,
  cancelReason: remittance.cancelReason,
};

function remittanceQuery(db: DB) {
  return db
    .select(remittanceCols)
    .from(remittance)
    .innerJoin(holderU, eq(holderU.id, remittance.holderId))
    .innerJoin(deliverU, eq(deliverU.id, remittance.deliveredBy))
    .innerJoin(receiveU, eq(receiveU.id, remittance.receivedBy))
    .leftJoin(cancelU, eq(cancelU.id, remittance.cancelledBy));
}

type RemittanceRow = {
  id: string;
  code: string;
  holderId: string;
  holderName: string;
  deliveredBy: string;
  deliveredByName: string;
  receivedByName: string;
  method: string;
  incomeTotal: number;
  expenseTotal: number;
  amount: number;
  lineCount: number;
  note: string | null;
  createdAt: Date;
  cancelledAt: Date | null;
  cancelledByName: string | null;
  cancelReason: string | null;
};

const toView = (r: RemittanceRow) => ({
  ...r,
  method: r.method as RemitMethod,
  createdAt: r.createdAt.toISOString(),
  cancelledAt: r.cancelledAt?.toISOString() ?? null,
});
export type RemittanceView = ReturnType<typeof toView>;

/** Lịch sử phiếu theo ngày lập (giờ VN), KTV; mặc định ẩn phiếu đã huỷ */
export async function listRemittances(db: DB, f: RemitFilters, today = todayIso()) {
  const range = resolveRange(f, today);
  const conds: (SQL | undefined)[] = [rangeCond(remittance.createdAt, range.from, range.to)];
  if (f.ktv) conds.push(or(eq(remittance.holderId, f.ktv), eq(remittance.deliveredBy, f.ktv)));
  if (!f.cancelled) conds.push(isNull(remittance.cancelledAt));
  const where = and(...conds);
  const page = f.page ?? 1;
  const [rows, [{ n, total }]] = await Promise.all([
    remittanceQuery(db)
      .where(where)
      .orderBy(desc(remittance.createdAt), desc(remittance.code))
      .limit(REMIT_PAGE_SIZE)
      .offset((page - 1) * REMIT_PAGE_SIZE),
    db
      .select({
        n: sql<number>`count(*)::int`,
        total: sql<number>`coalesce(sum(case when ${remittance.cancelledAt} is null then ${remittance.amount} else 0 end), 0)::bigint`.mapWith(Number),
      })
      .from(remittance)
      .where(where),
  ]);
  return { range, rows: rows.map(toView), total, page, pageCount: Math.max(1, Math.ceil(n / REMIT_PAGE_SIZE)) };
}

/** Chi tiết phiếu + từng khoản (số tiền chụp lại lúc nộp) */
export async function getRemittanceDetail(db: DB, id: string) {
  const [r] = await remittanceQuery(db).where(eq(remittance.id, id));
  if (!r) return null;
  const lines = await db
    .select({
      id: remittanceLine.id,
      kind: remittanceLine.kind,
      amount: remittanceLine.amount,
      orderCode: serviceOrder.code,
      customerName: customer.name,
      note: moneyLine.note,
      recordedAt: moneyLine.createdAt,
    })
    .from(remittanceLine)
    .innerJoin(serviceOrder, eq(serviceOrder.id, remittanceLine.orderId))
    .innerJoin(customer, eq(customer.id, serviceOrder.customerId))
    .leftJoin(moneyLine, eq(moneyLine.id, remittanceLine.moneyLineId))
    .where(eq(remittanceLine.remittanceId, id))
    .orderBy(asc(moneyLine.createdAt), asc(serviceOrder.code));
  return {
    ...toView(r),
    lines: lines.map((l) => ({ ...l, kind: l.kind as MoneyKind, recordedAt: l.recordedAt?.toISOString() ?? null })),
  };
}
export type RemittanceDetail = NonNullable<Awaited<ReturnType<typeof getRemittanceDetail>>>;

/* ======================= SA-404: sổ tiền KTV ======================= */

/** Khoản liên quan tới KTV: KTV cầm tiền, hoặc KTV ghi nhận khoản Thu không qua tay (Công nợ) */
const ledgerCond = (ktv: string) =>
  or(
    eq(moneyLine.holderId, ktv),
    and(eq(moneyLine.createdBy, ktv), eq(moneyLine.kind, "income"), or(isNull(moneyLine.paymentMethod), notInArray(moneyLine.paymentMethod, CASH_METHODS))),
  )!;

export async function getLedger(db: DB, ktv: string, f: RemitFilters, today = todayIso(), now = new Date()) {
  const range = resolveRange(f, today);
  const inRange = rangeCond(moneyLine.createdAt, range.from, range.to);
  const where = and(ledgerCond(ktv), inRange);
  const page = f.page ?? 1;
  const isHeld = sql`${moneyLine.holderId} = ${ktv}`;
  const sumIf = (c: SQL) => sql<number>`coalesce(sum(case when ${c} then ${moneyLine.amount} else 0 end), 0)::bigint`.mapWith(Number);

  const [[kpi], [held], [remitted], lines, [{ n }], remits] = await Promise.all([
    db
      .select({
        incomeHeld: sumIf(sql`${isHeld} and ${moneyLine.kind} = 'income'`),
        incomeOther: sumIf(sql`not coalesce(${isHeld}, false) and ${moneyLine.kind} = 'income'`),
        expense: sumIf(sql`${isHeld} and ${moneyLine.kind} = 'expense'`),
      })
      .from(moneyLine)
      .where(where),
    // Đang giữ: toàn thời gian, không theo khoảng ngày
    db
      .select({
        amount: sql<number>`coalesce(sum(case when ${moneyLine.kind} = 'income' then ${moneyLine.amount} else -${moneyLine.amount} end), 0)::bigint`.mapWith(Number),
        count: sql<number>`count(*)::int`,
        oldest: sql<string | null>`min(${moneyLine.createdAt})`,
      })
      .from(moneyLine)
      .where(and(eq(moneyLine.holderId, ktv), cashLineCond, notRemittedCond)),
    db
      .select({ amount: sql<number>`coalesce(sum(${remittance.amount}), 0)::bigint`.mapWith(Number), count: sql<number>`count(*)::int` })
      .from(remittance)
      .where(and(eq(remittance.holderId, ktv), isNull(remittance.cancelledAt), rangeCond(remittance.createdAt, range.from, range.to))),
    db
      .select({
        id: moneyLine.id,
        kind: moneyLine.kind,
        amount: moneyLine.amount,
        note: moneyLine.note,
        paymentMethod: moneyLine.paymentMethod,
        holderId: moneyLine.holderId,
        createdAt: moneyLine.createdAt,
        orderCode: serviceOrder.code,
        customerName: customer.name,
        remittanceCode: activeCode,
      })
      .from(moneyLine)
      .innerJoin(serviceOrder, eq(serviceOrder.id, moneyLine.orderId))
      .innerJoin(customer, eq(customer.id, serviceOrder.customerId))
      .where(where)
      .orderBy(desc(moneyLine.createdAt), desc(moneyLine.id))
      .limit(LEDGER_PAGE_SIZE)
      .offset((page - 1) * LEDGER_PAGE_SIZE),
    db.select({ n: sql<number>`count(*)::int` }).from(moneyLine).where(where),
    remittanceQuery(db)
      .where(and(or(eq(remittance.holderId, ktv), eq(remittance.deliveredBy, ktv)), rangeCond(remittance.createdAt, range.from, range.to)))
      .orderBy(desc(remittance.createdAt))
      .limit(50),
  ]);

  return {
    range,
    kpi: { ...kpi, net: kpi.incomeHeld - kpi.expense },
    holding: { amount: held.amount, count: held.count, oldestAt: held.oldest ? new Date(held.oldest).toISOString() : null },
    remitted,
    lines: {
      rows: lines.map((l) => {
        const cash = l.holderId === ktv;
        return {
          ...l,
          kind: l.kind as MoneyKind,
          paymentMethod: l.paymentMethod as PaymentMethod | null,
          createdAt: l.createdAt.toISOString(),
          /** remitted: đã nộp (mã phiếu) · pending: chưa nộp · none: không qua tay KTV */
          status: !cash ? ("none" as const) : l.remittanceCode ? ("remitted" as const) : ("pending" as const),
          overdue: cash && !l.remittanceCode && isRemitOverdue(l.createdAt, now),
        };
      }),
      page,
      pageCount: Math.max(1, Math.ceil(n / LEDGER_PAGE_SIZE)),
    },
    remittances: remits.map(toView),
  };
}
export type Ledger = Awaited<ReturnType<typeof getLedger>>;

/* ======================= SA-405: bảng theo dõi KTV × thời gian ======================= */

export type TrackView = "day" | "month" | "year";

/** Khoảng mặc định theo kiểu xem; ngày tối đa 62 cột */
export function resolveTrackRange(f: RemitFilters, today = todayIso()) {
  const view: TrackView = f.view ?? "day";
  const y = Number(today.slice(0, 4));
  const defFrom = view === "day" ? `${today.slice(0, 8)}01` : view === "month" ? `${y}-01-01` : `${y - 4}-01-01`;
  let from = f.from ?? defFrom;
  let to = f.to ?? today;
  if (from > to) [from, to] = [to, from];
  if (view === "day") {
    const min = new Date(vnDayStart(to).getTime() - 61 * DAY_MS + 7 * 3600_000).toISOString().slice(0, 10);
    if (from < min) from = min;
  }
  return { view, from, to };
}

function trackBuckets(r: { view: TrackView; from: string; to: string }) {
  if (r.view === "year") {
    const out: string[] = [];
    for (let y = Number(r.from.slice(0, 4)); y <= Number(r.to.slice(0, 4)); y++) out.push(String(y));
    return out;
  }
  return bucketsBetween({ from: r.from, to: r.to, bucket: r.view });
}

export async function getTracking(db: DB, f: RemitFilters, today = todayIso()) {
  const r = resolveTrackRange(f, today);
  const fmt = r.view === "day" ? "YYYY-MM-DD" : r.view === "month" ? "YYYY-MM" : "YYYY";
  const bucket = sql<string>`to_char(((${moneyLine.createdAt} at time zone 'UTC') + interval '7 hours'), ${sql.raw(`'${fmt}'`)})`;
  const net = sql`case when ${moneyLine.kind} = 'income' then ${moneyLine.amount} else -${moneyLine.amount} end`;
  const [cells, techs] = await Promise.all([
    db
      .select({
        holderId: moneyLine.holderId,
        bucket,
        total: sql<number>`coalesce(sum(${net}), 0)::bigint`.mapWith(Number),
        lines: sql<number>`count(*)::int`,
        pendingLines: sql<number>`count(*) filter (where ${activeCode} is null)::int`,
        pending: sql<number>`coalesce(sum(${net}) filter (where ${activeCode} is null), 0)::bigint`.mapWith(Number),
      })
      .from(moneyLine)
      .where(and(sql`${moneyLine.holderId} is not null`, cashLineCond, rangeCond(moneyLine.createdAt, r.from, r.to)))
      .groupBy(moneyLine.holderId, bucket),
    db.select({ id: user.id, name: user.name, banned: user.banned }).from(user).where(eq(user.role, "technician")).orderBy(asc(user.name)),
  ]);
  const byKey = new Map(cells.map((c) => [`${c.holderId}|${c.bucket}`, c]));
  const active = new Set(cells.map((c) => c.holderId));
  const buckets = trackBuckets(r);
  const rows = techs
    .filter((t) => !t.banned || active.has(t.id))
    .map((t) => {
      const row = buckets.map((b) => {
        const c = byKey.get(`${t.id}|${b}`);
        if (!c) return { bucket: b, state: "none" as const, total: 0, pending: 0 };
        return { bucket: b, state: c.pendingLines > 0 ? ("pending" as const) : ("done" as const), total: c.total, pending: c.pending, pendingLines: c.pendingLines };
      });
      return { id: t.id, name: t.name, banned: t.banned, cells: row, pending: row.reduce((s, c) => s + c.pending, 0) };
    });
  return { ...r, buckets, rows };
}
export type Tracking = Awaited<ReturnType<typeof getTracking>>;

/** Dùng cho chọn KTV ở bộ lọc */
export async function listAllTechnicians(db: DB) {
  return db.select({ id: user.id, name: user.name, banned: user.banned }).from(user).where(eq(user.role, "technician")).orderBy(asc(user.name));
}


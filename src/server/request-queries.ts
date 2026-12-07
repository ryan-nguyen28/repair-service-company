import "server-only";
import { and, asc, count, desc, eq, exists, gte, ilike, inArray, lte, or, sql, type SQL } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { z } from "zod";
import { db } from "@/db";
import { customer, moneyLine, request, requestAssignee, user } from "@/db/schema";
import { JOB_STATUSES, type JobStatus, type MoneyKind } from "@/lib/constants";

export const PAGE_SIZE = 50;

/* ---------------- Kiểu dữ liệu trả về ---------------- */

export type Person = { id: string; name: string };

export type MoneyLineRow = {
  id: string;
  kind: MoneyKind;
  amount: number;
  note: string | null;
  source: string | null;
  createdById: string | null;
  createdByName: string | null;
  createdAt: Date;
};

export type RequestRow = {
  id: string;
  code: number;
  workDate: string;
  customerId: string;
  customerName: string;
  location: string;
  description: string;
  status: JobStatus;
  cancelReason: string | null;
  version: number;
  totalIncome: number;
  totalExpense: number;
  assignees: Person[];
  createdByName: string | null;
  createdAt: Date;
  updatedByName: string | null;
  updatedAt: Date;
};

export type RequestDetail = RequestRow & { lines: MoneyLineRow[] };

export type Summary = { totalIncome: number; totalExpense: number; profit: number; count: number };

/* ---------------- Filter ---------------- */

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const text = z.string().trim().min(1).max(200);
const opt = <T extends z.ZodType>(s: T) => s.optional().catch(undefined);

export const adminFiltersSchema = z.object({
  from: opt(isoDate),
  to: opt(isoDate),
  customer: opt(z.uuid()),
  assignee: opt(z.string().min(1).max(64)),
  status: opt(z.enum(JOB_STATUSES)),
  location: opt(text),
  job: opt(text),
  q: opt(text),
  page: opt(z.coerce.number().int().min(1).max(10_000)),
});
export type AdminFilters = z.infer<typeof adminFiltersSchema>;

export const employeeFiltersSchema = adminFiltersSchema.pick({ from: true, to: true, page: true });
export type EmployeeFilters = z.infer<typeof employeeFiltersSchema>;

type SP = Record<string, string | string[] | undefined>;
function flatten(sp: SP) {
  return Object.fromEntries(
    Object.entries(sp).map(([k, v]) => [k, Array.isArray(v) ? v[0] : v || undefined]),
  );
}
export const parseAdminFilters = (sp: SP) => adminFiltersSchema.parse(flatten(sp));
export const parseEmployeeFilters = (sp: SP) => employeeFiltersSchema.parse(flatten(sp));

/** Escape % và _ để người dùng gõ ký tự này không thành wildcard */
function like(term: string) {
  return `%${term.replace(/[\\%_]/g, "\\$&")}%`;
}

const assigneeUser = alias(user, "assignee_user");

function adminWhere(f: AdminFilters): SQL | undefined {
  const c: SQL[] = [];
  if (f.from) c.push(gte(request.workDate, f.from));
  if (f.to) c.push(lte(request.workDate, f.to));
  if (f.customer) c.push(eq(request.customerId, f.customer));
  if (f.status) c.push(eq(request.status, f.status));
  if (f.location) c.push(ilike(request.location, like(f.location)));
  if (f.job) c.push(ilike(request.description, like(f.job)));
  if (f.assignee) {
    c.push(
      exists(
        db
          .select({ x: sql`1` })
          .from(requestAssignee)
          .where(and(eq(requestAssignee.requestId, request.id), eq(requestAssignee.userId, f.assignee))),
      ),
    );
  }
  if (f.q) {
    const p = like(f.q);
    const codeMatch = f.q.match(/^(?:yc-?)?0*(\d{1,9})$/i);
    c.push(
      or(
        ilike(request.description, p),
        ilike(request.location, p),
        ilike(customer.name, p),
        exists(
          db
            .select({ x: sql`1` })
            .from(requestAssignee)
            .innerJoin(assigneeUser, eq(assigneeUser.id, requestAssignee.userId))
            .where(and(eq(requestAssignee.requestId, request.id), ilike(assigneeUser.name, p))),
        ),
        codeMatch ? eq(request.code, Number(codeMatch[1])) : undefined,
      )!,
    );
  }
  return c.length ? and(...c) : undefined;
}

/* ---------------- Query chung ---------------- */

const creator = alias(user, "creator");
const updater = alias(user, "updater");

/**
 * owner: chỉ tính khoản do user này nhập (Employee không được thấy thu/chi của người khác).
 * undefined = tất cả (Admin).
 */
type Owner = string | undefined;

function lineSum(kind: "income" | "expense", owner: Owner) {
  const ownerCond = owner ? sql` and ${moneyLine.createdBy} = ${owner}` : sql``;
  return sql<string>`coalesce((select sum(${moneyLine.amount}) from ${moneyLine} where ${moneyLine.requestId} = ${request.id} and ${moneyLine.kind} = ${kind}${ownerCond}), 0)`;
}

async function selectRequests(where: SQL | undefined, page: number, owner: Owner) {
  const rows = await db
    .select({
      id: request.id,
      code: request.code,
      workDate: request.workDate,
      customerId: request.customerId,
      customerName: customer.name,
      location: request.location,
      description: request.description,
      status: request.status,
      cancelReason: request.cancelReason,
      version: request.version,
      totalIncome: lineSum("income", owner),
      totalExpense: lineSum("expense", owner),
      createdByName: creator.name,
      createdAt: request.createdAt,
      updatedByName: updater.name,
      updatedAt: request.updatedAt,
    })
    .from(request)
    .innerJoin(customer, eq(request.customerId, customer.id))
    .leftJoin(creator, eq(request.createdBy, creator.id))
    .leftJoin(updater, eq(request.updatedBy, updater.id))
    .where(where)
    .orderBy(desc(request.workDate), desc(request.code))
    .limit(PAGE_SIZE)
    .offset((page - 1) * PAGE_SIZE);

  const ids = rows.map((r) => r.id);
  const assignees = ids.length
    ? await db
        .select({ requestId: requestAssignee.requestId, id: user.id, name: user.name })
        .from(requestAssignee)
        .innerJoin(user, eq(user.id, requestAssignee.userId))
        .where(inArray(requestAssignee.requestId, ids))
        .orderBy(asc(user.name))
    : [];

  return rows.map(
    (r): RequestRow => ({
      ...r,
      status: r.status as JobStatus,
      totalIncome: Number(r.totalIncome),
      totalExpense: Number(r.totalExpense),
      assignees: assignees
        .filter((a) => a.requestId === r.id)
        .map((a) => ({ id: a.id, name: a.name })),
    }),
  );
}

async function selectLines(requestIds: string[], owner: Owner) {
  if (!requestIds.length) return [];
  const lineCreator = alias(user, "line_creator");
  const rows = await db
    .select({
      requestId: moneyLine.requestId,
      id: moneyLine.id,
      kind: moneyLine.kind,
      amount: moneyLine.amount,
      note: moneyLine.note,
      source: moneyLine.source,
      createdById: moneyLine.createdBy,
      createdByName: lineCreator.name,
      createdAt: moneyLine.createdAt,
    })
    .from(moneyLine)
    .leftJoin(lineCreator, eq(lineCreator.id, moneyLine.createdBy))
    .where(
      owner
        ? and(inArray(moneyLine.requestId, requestIds), eq(moneyLine.createdBy, owner))
        : inArray(moneyLine.requestId, requestIds),
    )
    .orderBy(asc(moneyLine.createdAt), asc(moneyLine.id));
  return rows.map((l) => ({ ...l, kind: l.kind as MoneyKind }));
}

async function withLines(rows: RequestRow[], owner: Owner): Promise<RequestDetail[]> {
  const lines = await selectLines(
    rows.map((r) => r.id),
    owner,
  );
  return rows.map((r) => ({
    ...r,
    lines: lines
      .filter((l) => l.requestId === r.id)
      .map((l) => ({
        id: l.id,
        kind: l.kind,
        amount: l.amount,
        note: l.note,
        source: l.source,
        createdById: l.createdById,
        createdByName: l.createdByName,
        createdAt: l.createdAt,
      })),
  }));
}

async function summarize(where: SQL | undefined, owner: Owner): Promise<Summary> {
  const [agg] = await db
    .select({
      count: count(),
      totalIncome: sql<string>`coalesce(sum(${lineSum("income", owner)}), 0)`,
      totalExpense: sql<string>`coalesce(sum(${lineSum("expense", owner)}), 0)`,
    })
    .from(request)
    .innerJoin(customer, eq(request.customerId, customer.id))
    .where(where);
  const totalIncome = Number(agg.totalIncome);
  const totalExpense = Number(agg.totalExpense);
  return { totalIncome, totalExpense, profit: totalIncome - totalExpense, count: Number(agg.count) };
}

/* ---------------- Admin ---------------- */

export async function getAdminRequests(f: AdminFilters) {
  const where = adminWhere(f);
  const page = f.page ?? 1;
  const [rows, summary] = await Promise.all([
    selectRequests(where, page, undefined),
    summarize(where, undefined),
  ]);
  return {
    rows: await withLines(rows, undefined),
    summary,
    page,
    pageCount: Math.max(1, Math.ceil(summary.count / PAGE_SIZE)),
  };
}

/* ---------------- Employee ---------------- */

function assignedTo(userId: string) {
  return exists(
    db
      .select({ x: sql`1` })
      .from(requestAssignee)
      .where(and(eq(requestAssignee.requestId, request.id), eq(requestAssignee.userId, userId))),
  );
}

export async function getEmployeeRequests(userId: string, f: EmployeeFilters) {
  const c: SQL[] = [assignedTo(userId)];
  if (f.from) c.push(gte(request.workDate, f.from));
  if (f.to) c.push(lte(request.workDate, f.to));
  const where = and(...c);
  const page = f.page ?? 1;
  // Tổng chỉ tính khoản của chính employee
  const [rows, summary] = await Promise.all([
    selectRequests(where, page, userId),
    summarize(where, userId),
  ]);
  return { rows, summary, page, pageCount: Math.max(1, Math.ceil(summary.count / PAGE_SIZE)) };
}

/**
 * null nếu không tồn tại HOẶC employee không được giao (không lộ sự tồn tại).
 * lines/totals chỉ gồm khoản của chính employee.
 */
export async function getEmployeeRequest(userId: string, id: string): Promise<RequestDetail | null> {
  if (!z.uuid().safeParse(id).success) return null;
  const rows = await selectRequests(and(eq(request.id, id), assignedTo(userId)), 1, userId);
  if (!rows.length) return null;
  // Chỉ trả về khoản thu/chi do chính employee nhập
  return (await withLines(rows, userId))[0];
}

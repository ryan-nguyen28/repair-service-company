import { eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import type { DB } from "@/db/client";
import { moneyLine, remittance } from "@/db/schema";
import type { Actor } from "@/server/actor";
import { UserError } from "@/server/errors";
import { getOrderDetail } from "@/server/orders/queries";
import * as orders from "@/server/orders/service";
import { createTestDb, makeUser } from "../../../test/db";
import { todayIso } from "@/lib/format";
import { getHoldings, getHoldingTotal, getLedger, getRemittanceDetail, getTracking, listRemittances } from "./queries";
import { cancelRemittance, createRemittances, pendingLines } from "./service";

let db: DB;
let sale: Actor;
let ktv1: Actor;
let ktv2: Actor;
let banned: Actor;

const info = (phone: string) => ({
  phone,
  customerName: "Khách",
  address: { mode: "new", text: "1 Lê Lợi", area: null },
  device: { mode: "new", deviceType: "fridge", brand: null, model: null },
  serviceType: "repair",
  issueDescription: "Hỏng",
  urgency: "normal",
  serviceMode: "onsite",
  appointmentAt: null,
  channel: "hotline",
});

async function errorOf(p: Promise<unknown>) {
  try {
    await p;
  } catch (e) {
    return e as UserError;
  }
  throw new Error("expected error");
}

async function newOrder(phone: string, assignees: Actor[]) {
  const o = await orders.createOrder(db, sale, info(phone));
  const d = (await getOrderDetail(db, sale, o.code))!;
  await orders.setAssignees(db, sale, d.id, { userIds: assignees.map((a) => a.id), version: d.version });
  return d;
}

const lineOf = async (note: string) => (await db.query.moneyLine.findFirst({ where: (l, { eq }) => eq(l.note, note) }))!;

/** Snapshot đúng như màn hình Sale Admin đang thấy */
async function snapshot(holder: Actor) {
  const ls = await pendingLines(db, [holder.id]);
  return { holderId: holder.id, lineIds: ls.map((l) => l.id), amount: ls.reduce((s, l) => s + (l.kind === "income" ? l.amount : -l.amount), 0) };
}

beforeAll(async () => {
  db = await createTestDb();
  sale = await makeUser(db, "sale_admin");
  ktv1 = await makeUser(db, "technician", { name: "KTV Một" });
  ktv2 = await makeUser(db, "technician", { name: "KTV Hai" });
  banned = await makeUser(db, "technician", { banned: true });
});

describe("SA-401 người cầm tiền", () => {
  it("KTV nhập → chính KTV; Công nợ không ai cầm; Sale Admin phải chọn KTV hoặc Công ty", async () => {
    const d = await newOrder("0905000001", [ktv1]);
    // KTV gửi holderId người khác cũng bị bỏ qua → luôn là chính mình
    await orders.saveMoneyLine(db, ktv1, d.id, { kind: "income", amount: 500_000, note: "h-thu", paymentMethod: "direct", holderId: ktv2.id });
    await orders.saveMoneyLine(db, ktv1, d.id, { kind: "income", amount: 300_000, note: "h-no", paymentMethod: "debt" });
    await orders.saveMoneyLine(db, ktv1, d.id, { kind: "expense", amount: 50_000, note: "h-chi" });
    expect((await lineOf("h-thu")).holderId).toBe(ktv1.id);
    expect((await lineOf("h-no")).holderId).toBeNull();
    expect((await lineOf("h-chi")).holderId).toBe(ktv1.id);

    const e = await errorOf(orders.saveMoneyLine(db, sale, d.id, { kind: "income", amount: 1, note: "h-x", paymentMethod: "direct" }));
    expect(e.fieldErrors?.holderId).toMatch(/người thu/);
    for (const bad of [sale.id, banned.id, "khong-ton-tai"]) {
      const e2 = await errorOf(orders.saveMoneyLine(db, sale, d.id, { kind: "income", amount: 1, note: "h-x", paymentMethod: "direct", holderId: bad }));
      expect(e2.fieldErrors?.holderId).toMatch(/KTV đang hoạt động/);
    }
    await orders.saveMoneyLine(db, sale, d.id, { kind: "income", amount: 100_000, note: "h-ct", paymentMethod: "direct", holderId: null });
    await orders.saveMoneyLine(db, sale, d.id, { kind: "income", amount: 200_000, note: "h-k2", paymentMethod: "direct", holderId: ktv2.id });
    expect((await lineOf("h-ct")).holderId).toBeNull();
    expect((await lineOf("h-k2")).holderId).toBe(ktv2.id);

    // Đổi sang Công nợ → bỏ người cầm tiền; sửa không gửi holderId → giữ người cũ
    const k2 = await lineOf("h-k2");
    await orders.saveMoneyLine(db, sale, d.id, { id: k2.id, kind: "income", amount: 250_000, note: "h-k2", paymentMethod: "direct" });
    expect((await lineOf("h-k2")).holderId).toBe(ktv2.id);
    const ev = (await getOrderDetail(db, sale, d.code))!.events[0];
    expect(ev.changes?.[0].to).toContain("người thu: KTV Hai");
    await orders.saveMoneyLine(db, sale, d.id, { id: k2.id, kind: "income", amount: 250_000, note: "h-k2", paymentMethod: "debt" });
    expect((await lineOf("h-k2")).holderId).toBeNull();

    // DB chặn Công nợ có người cầm tiền
    await expect(db.update(moneyLine).set({ holderId: ktv1.id }).where(eq(moneyLine.id, k2.id))).rejects.toThrow();

    // Dọn: các khoản trên không ảnh hưởng test sau
    for (const n of ["h-thu", "h-chi"]) await orders.deleteMoneyLine(db, ktv1, d.id, (await lineOf(n)).id);
  });
});

describe("SA-402 phiếu nộp tiền", () => {
  it("gom đủ toàn bộ, chống lệch số, nhiều KTV 1 lần, khoá khoản đã nộp, huỷ có lý do", async () => {
    const a = await newOrder("0905000010", [ktv1, ktv2]);
    const b = await newOrder("0905000011", [ktv1]);
    await orders.saveMoneyLine(db, ktv1, a.id, { kind: "income", amount: 1_000_000, note: "r-a-thu", paymentMethod: "direct" });
    await orders.saveMoneyLine(db, ktv1, a.id, { kind: "expense", amount: 200_000, note: "r-a-chi" });
    await orders.saveMoneyLine(db, ktv1, b.id, { kind: "income", amount: 400_000, note: "r-b-no", paymentMethod: "debt" }); // không phải nộp
    await orders.saveMoneyLine(db, ktv2, a.id, { kind: "income", amount: 300_000, note: "r-a-k2", paymentMethod: "direct" });

    const s1 = await snapshot(ktv1);
    const s2 = await snapshot(ktv2);
    expect(s1).toMatchObject({ amount: 800_000 });
    expect(s1.lineIds).toHaveLength(2);
    expect(s2).toMatchObject({ amount: 300_000 });

    const base = { deliveredBy: ktv1.id, method: "cash", note: "Nộp cuối ngày" };
    // Quyền: KTV không lập phiếu
    expect((await errorOf(createRemittances(db, ktv1, { ...base, items: [s1] }))).code).toBe("FORBIDDEN");
    // Không nộp lẻ / thiếu: thiếu 1 khoản hoặc lệch số tiền → từ chối
    expect((await errorOf(createRemittances(db, sale, { ...base, items: [{ ...s1, lineIds: s1.lineIds.slice(1) }] }))).code).toBe("CONFLICT");
    expect((await errorOf(createRemittances(db, sale, { ...base, items: [{ ...s1, amount: 700_000 }] }))).code).toBe("CONFLICT");
    // Có khoản mới sau khi mở màn hình → từ chối
    await orders.saveMoneyLine(db, ktv1, b.id, { kind: "income", amount: 150_000, note: "r-b-thu", paymentMethod: "direct" });
    expect((await errorOf(createRemittances(db, sale, { ...base, items: [s1] }))).message).toMatch(/vừa thay đổi/);
    // Người mang tiền phải là KTV đang hoạt động; phải chọn hình thức
    const s1b = await snapshot(ktv1);
    expect((await errorOf(createRemittances(db, sale, { ...base, deliveredBy: banned.id, items: [s1b] }))).fieldErrors?.deliveredBy).toBeDefined();
    expect((await errorOf(createRemittances(db, sale, { ...base, method: undefined, items: [s1b] }))).fieldErrors?.method).toBeDefined();
    expect(await db.select().from(remittance)).toHaveLength(0);

    // KTV1 mang tiền về nộp cho cả mình và KTV2 → 2 phiếu
    const created = await createRemittances(db, sale, { ...base, items: [s1b, s2] });
    expect(created.map((c) => c.amount)).toEqual([950_000, 300_000]);
    expect(created[0].code).toMatch(/^NT-\d{6}-01$/);
    expect(created[1].code).toMatch(/^NT-\d{6}-02$/);
    const [r1] = await db.select().from(remittance).where(eq(remittance.id, created[0].id));
    expect(r1).toMatchObject({ holderId: ktv1.id, deliveredBy: ktv1.id, receivedBy: sale.id, incomeTotal: 1_150_000, expenseTotal: 200_000, lineCount: 3 });
    expect(await pendingLines(db, [ktv1.id, ktv2.id])).toEqual([]);
    const evA = (await getOrderDetail(db, sale, a.code))!.events;
    expect(evA.filter((e) => e.kind === "remitted")).toHaveLength(2);

    // Khoản đã nộp bị khoá (KTV + Sale Admin, sửa + xoá)
    const thu = await lineOf("r-a-thu");
    const upd = { id: thu.id, kind: "income", amount: 900_000, note: "r-a-thu", paymentMethod: "direct" };
    expect((await errorOf(orders.saveMoneyLine(db, ktv1, a.id, upd))).message).toContain(created[0].code);
    expect((await errorOf(orders.saveMoneyLine(db, sale, a.id, upd))).message).toMatch(/huỷ phiếu/);
    expect((await errorOf(orders.deleteMoneyLine(db, ktv1, a.id, thu.id))).message).toMatch(/huỷ phiếu/);
    expect((await errorOf(orders.saveMoneyLines(db, ktv1, a.id, { lines: [] }))).message).toMatch(/huỷ phiếu/);
    // Đơn hoàn thành rồi mở lại vẫn khoá
    let ad = (await getOrderDetail(db, sale, a.code))!;
    await orders.changeStatus(db, sale, a.id, { status: "done", version: ad.version, reason: "" });
    ad = (await getOrderDetail(db, sale, a.code))!;
    await orders.changeStatus(db, sale, a.id, { status: "assigned", version: ad.version, reason: "Bảo hành" });
    expect((await errorOf(orders.saveMoneyLine(db, sale, a.id, upd))).message).toMatch(/huỷ phiếu/);

    // Khoản mới sau khi nộp → phiếu sau chỉ gồm khoản mới
    await orders.saveMoneyLine(db, ktv1, b.id, { kind: "expense", amount: 80_000, note: "r-b-chi" });
    const s3 = await snapshot(ktv1);
    expect(s3).toMatchObject({ amount: -80_000 }); // Chi > Thu → công ty trả lại KTV
    const [neg] = await createRemittances(db, sale, { ...base, method: "transfer", items: [s3] });
    expect(neg.amount).toBe(-80_000);

    // Huỷ phiếu: bắt buộc lý do, KTV không huỷ được; sau huỷ khoản sửa được + trở lại chưa nộp
    expect((await errorOf(cancelRemittance(db, sale, created[0].id, { reason: " " }))).fieldErrors?.reason).toBeDefined();
    expect((await errorOf(cancelRemittance(db, ktv1, created[0].id, { reason: "x" }))).code).toBe("FORBIDDEN");
    await cancelRemittance(db, sale, created[0].id, { reason: "Đếm nhầm, KTV nộp lại" });
    expect((await errorOf(cancelRemittance(db, sale, created[0].id, { reason: "lần 2" }))).code).toBe("CONFLICT");
    expect((await pendingLines(db, [ktv1.id])).map((l) => l.amount).sort((x, y) => x - y)).toEqual([150_000, 200_000, 1_000_000]);
    await orders.saveMoneyLine(db, ktv1, a.id, upd);
    expect((await lineOf("r-a-thu")).amount).toBe(900_000);
    const cancelEv = (await getOrderDetail(db, sale, a.code))!.events.find((e) => e.kind === "remittance_cancelled")!;
    expect(cancelEv.reason).toBe("Đếm nhầm, KTV nộp lại");
    // Phiếu KTV2 vẫn hiệu lực
    expect(await pendingLines(db, [ktv2.id])).toEqual([]);
    // Nộp lại được sau khi huỷ
    const again = await createRemittances(db, sale, { ...base, items: [await snapshot(ktv1)] });
    expect(again[0].amount).toBe(850_000);
  });
});

describe("SA-403/404/405 màn hình", () => {
  it("đang giữ, lịch sử phiếu, sổ tiền KTV, bảng theo dõi", async () => {
    const today = todayIso();
    const c = await newOrder("0905000020", [ktv2]);
    await orders.saveMoneyLine(db, ktv2, c.id, { kind: "income", amount: 120_000, note: "q-k2", paymentMethod: "direct" });

    // Đang giữ: chỉ KTV2 (KTV1 đã nộp hết)
    const h = await getHoldings(db);
    expect(h.map((x) => [x.name, x.amount, x.lines.length])).toEqual([["KTV Hai", 120_000, 1]]);
    expect(await getHoldingTotal(db)).toEqual({ amount: 120_000, holders: 1 });

    // Lịch sử: mặc định ẩn phiếu huỷ; lọc KTV gồm cả phiếu KTV đó mang đến hộ
    const all = await listRemittances(db, { from: today, to: today, cancelled: "1" }, today);
    const active = await listRemittances(db, { from: today, to: today }, today);
    expect(all.rows).toHaveLength(4);
    expect(active.rows).toHaveLength(3);
    expect(active.total).toBe(850_000 + 300_000 - 80_000);
    expect((await listRemittances(db, { from: today, to: today, ktv: ktv2.id }, today)).rows).toHaveLength(1);
    const k2Remit = (await listRemittances(db, { from: today, to: today, ktv: ktv2.id }, today)).rows[0];
    expect(k2Remit).toMatchObject({ holderName: "KTV Hai", deliveredByName: "KTV Một", method: "cash" });
    const detail = (await getRemittanceDetail(db, k2Remit.id))!;
    expect(detail.lines.map((l) => [l.kind, l.amount, l.note])).toEqual([["income", 300_000, "r-a-k2"]]);

    // Sổ tiền KTV1 hôm nay
    const l1 = await getLedger(db, ktv1.id, { from: today, to: today }, today);
    expect(l1.holding).toMatchObject({ amount: 0, count: 0 });
    expect(l1.kpi).toMatchObject({ incomeHeld: 1_050_000, expense: 280_000 });
    expect(l1.kpi.incomeOther).toBe(300_000 + 400_000); // Công nợ do KTV1 ghi nhận (h-no, r-b-no)
    expect(l1.remitted).toEqual({ amount: 850_000 - 80_000, count: 2 });
    const st = Object.fromEntries(l1.lines.rows.map((x) => [x.note, x.status]));
    expect(st).toMatchObject({ "r-a-thu": "remitted", "r-b-chi": "remitted", "r-b-no": "none" });
    expect(l1.lines.rows.find((x) => x.note === "r-a-thu")!.remittanceCode).toMatch(/^NT-/);
    // Phiếu: KTV1 giữ tiền + phiếu KTV1 mang hộ KTV2 (+ phiếu đã huỷ)
    expect(l1.remittances).toHaveLength(4);

    // Sổ tiền KTV2: đang giữ 120k
    const l2 = await getLedger(db, ktv2.id, { from: today, to: today }, today);
    expect(l2.holding).toMatchObject({ amount: 120_000, count: 1 });
    expect(l2.lines.rows.find((x) => x.note === "q-k2")!.status).toBe("pending");

    // Bảng theo dõi theo ngày: hôm nay KTV1 đủ, KTV2 còn giữ; KTV đã khoá không phát sinh → ẩn
    const t = await getTracking(db, { view: "day", from: today, to: today }, today);
    expect(t.buckets).toEqual([today]);
    const row = (id: string) => t.rows.find((r) => r.id === id)!;
    expect(row(ktv1.id).cells[0]).toMatchObject({ state: "done", total: 1_050_000 - 280_000, pending: 0 });
    expect(row(ktv2.id).cells[0]).toMatchObject({ state: "pending", total: 420_000, pending: 120_000 });
    expect(t.rows.some((r) => r.id === banned.id)).toBe(false);
    const ty = await getTracking(db, { view: "year" }, today);
    expect(ty.buckets.at(-1)).toBe(today.slice(0, 4));
    expect(ty.buckets).toHaveLength(5);
    // Khoảng ngày quá dài → cắt còn 62 ngày
    expect((await getTracking(db, { view: "day", from: "2020-01-01", to: today }, today)).buckets).toHaveLength(62);
  });
});

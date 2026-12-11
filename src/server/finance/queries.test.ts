import { eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import type { DB } from "@/db/client";
import { moneyLine } from "@/db/schema";
import type { Actor } from "@/server/actor";
import * as svc from "@/server/orders/service";
import { createTestDb, makeUser } from "../../../test/db";
import { bucketsBetween, getFinanceReport, resolveRange } from "./queries";

let db: DB;
let sale: Actor;
let ktvA: Actor;
let ktvB: Actor;
let o1: { id: string; code: string };
let o2: { id: string; code: string };

const info = (phone: string, name: string) => ({
  phone,
  customerName: name,
  address: { mode: "new", text: "1 Lê Lợi", area: null },
  device: { mode: "new", deviceType: "air_conditioner", brand: null, model: null },
  serviceType: "repair",
  issueDescription: "Hỏng",
  urgency: "normal",
  serviceMode: "onsite",
  appointmentAt: null,
  channel: "hotline",
});

/** Đặt thời điểm ghi nhận khoản (giờ VN) để kiểm tra lọc theo ngày */
async function at(lineNote: string, vnLocal: string) {
  await db.update(moneyLine).set({ createdAt: new Date(`${vnLocal}+07:00`) }).where(eq(moneyLine.note, lineNote));
}

beforeAll(async () => {
  db = await createTestDb();
  sale = await makeUser(db, "sale_admin");
  ktvA = await makeUser(db, "technician", { name: "KTV An" });
  ktvB = await makeUser(db, "technician", { name: "KTV Bình" });

  const c1 = await svc.createOrder(db, sale, info("0901000001", "Anh Tuấn"));
  const c2 = await svc.createOrder(db, sale, info("0901000002", "Chị Mai"));
  const d1 = (await db.query.serviceOrder.findFirst({ where: (o, { eq }) => eq(o.code, c1.code) }))!;
  const d2 = (await db.query.serviceOrder.findFirst({ where: (o, { eq }) => eq(o.code, c2.code) }))!;
  o1 = d1;
  o2 = d2;
  await svc.setAssignees(db, sale, d1.id, { userIds: [ktvA.id], version: d1.version });
  await svc.setAssignees(db, sale, d2.id, { userIds: [ktvB.id], version: d2.version });

  // Đơn 1 (KTV An): Thu trực tiếp 500k ngày 03/12, Chi 120k ngày 03/12, Thu công nợ 300k ngày 05/12
  await svc.saveMoneyLines(db, ktvA, d1.id, {
    lines: [
      { kind: "income", amount: 500_000, note: "o1-thu", paymentMethod: "direct" },
      { kind: "expense", amount: 120_000, note: "o1-chi" },
      { kind: "income", amount: 300_000, note: "o1-no", paymentMethod: "debt" },
    ],
  });
  await at("o1-thu", "2026-12-03T23:30:00"); // 23:30 giờ VN vẫn là ngày 03
  await at("o1-chi", "2026-12-03T08:00:00");
  await at("o1-no", "2026-12-05T10:00:00");

  // Đơn 2 (KTV Bình, Sale Admin nhập Chi): Thu trực tiếp 1tr ngày 01/11, Chi 200k ngày 06/12
  await svc.saveMoneyLines(db, ktvB, d2.id, { lines: [{ kind: "income", amount: 1_000_000, note: "o2-thu", paymentMethod: "direct" }] });
  await svc.saveMoneyLines(db, sale, d2.id, {
    lines: [
      { id: (await db.query.moneyLine.findFirst({ where: (l, { eq }) => eq(l.note, "o2-thu") }))!.id, kind: "income", amount: 1_000_000, note: "o2-thu", paymentMethod: "direct" },
      { kind: "expense", amount: 200_000, note: "o2-chi", holderId: null },
    ],
  });
  await at("o2-thu", "2026-11-01T09:00:00");
  await at("o2-chi", "2026-12-06T09:00:00");
});

describe("SA-301 khoảng thời gian", () => {
  it("mặc định đầu tháng → hôm nay; ≤ 62 ngày theo ngày, dài hơn theo tháng; ngày ngược thì đổi chỗ", () => {
    expect(resolveRange({}, "2026-12-08")).toMatchObject({ from: "2026-12-01", to: "2026-12-08", days: 8, bucket: "day" });
    expect(resolveRange({ from: "2026-12-31", to: "2026-01-01" }, "2026-12-08")).toMatchObject({ from: "2026-01-01", bucket: "month" });
    expect(bucketsBetween({ from: "2026-11-30", to: "2026-12-02", bucket: "day" })).toEqual(["2026-11-30", "2026-12-01", "2026-12-02"]);
    expect(bucketsBetween({ from: "2025-11-15", to: "2026-02-01", bucket: "month" })).toEqual(["2025-11", "2025-12", "2026-01", "2026-02"]);
  });
});

describe("SA-301 tổng hợp", () => {
  it("tổng Thu (trực tiếp / công nợ), Chi, lợi nhuận, biên — theo ngày giờ VN", async () => {
    const r = await getFinanceReport(db, { from: "2026-12-01", to: "2026-12-31" }, "2026-12-08");
    expect(r.totals).toMatchObject({ incomeDirect: 500_000, incomeDebt: 300_000, income: 800_000, expense: 320_000, net: 480_000, orderCount: 2 });
    expect(r.totals.margin).toBeCloseTo(0.6);
    const day3 = r.trend.find((t) => t.bucket === "2026-12-03")!;
    expect(day3).toMatchObject({ income: 500_000, expense: 120_000, net: 380_000 });
    expect(r.trend).toHaveLength(31);

    const nov = await getFinanceReport(db, { from: "2026-11-01", to: "2026-11-01" }, "2026-12-08");
    expect(nov.totals.income).toBe(1_000_000);
    expect(nov.orders.rows.map((o) => o.code)).toEqual([o2.code]);
  });

  it("theo tháng khi khoảng dài", async () => {
    const r = await getFinanceReport(db, { from: "2026-10-01", to: "2026-12-31" }, "2026-12-08");
    expect(r.range.bucket).toBe("month");
    expect(r.trend).toEqual([
      { bucket: "2026-10", income: 0, expense: 0, net: 0 },
      { bucket: "2026-11", income: 1_000_000, expense: 0, net: 1_000_000 },
      { bucket: "2026-12", income: 800_000, expense: 320_000, net: 480_000 },
    ]);
  });

  it("lọc theo KTV, khách (tên / SĐT), hình thức Thu", async () => {
    const all = { from: "2026-11-01", to: "2026-12-31" };
    const byKtv = await getFinanceReport(db, { ...all, technician: ktvB.id });
    expect(byKtv.totals).toMatchObject({ income: 1_000_000, expense: 200_000 });

    expect((await getFinanceReport(db, { ...all, customer: "tuấn" })).orders.rows.map((o) => o.code)).toEqual([o1.code]);
    expect((await getFinanceReport(db, { ...all, customer: "0901 000 002" })).orders.rows.map((o) => o.code)).toEqual([o2.code]);
    expect((await getFinanceReport(db, { ...all, customer: "xy%_" })).totals.lineCount).toBe(0);

    // Lọc Công nợ: chỉ còn khoản Thu công nợ, không tính Chi
    const debt = await getFinanceReport(db, { ...all, method: "debt" });
    expect(debt.totals).toMatchObject({ income: 300_000, incomeDirect: 0, expense: 0 });
    expect(debt.orders.rows).toHaveLength(1);
    expect(debt.orders.rows[0]).toMatchObject({ code: o1.code, incomeDebt: 300_000, methods: ["debt"] });
  });

  it("chi tiết theo đơn + theo người ghi nhận cộng lại bằng tổng", async () => {
    const r = await getFinanceReport(db, { from: "2026-11-01", to: "2026-12-31" });
    const row1 = r.orders.rows.find((o) => o.code === o1.code)!;
    expect(row1).toMatchObject({ customerName: "Anh Tuấn", income: 800_000, expense: 120_000, net: 680_000, methods: ["direct", "debt"] });
    // Đơn có khoản mới nhất lên đầu (o2-chi 06/12)
    expect(r.orders.rows[0].code).toBe(o2.code);

    const sum = (k: "income" | "expense") => r.byRecorder.reduce((s, x) => s + x[k], 0);
    expect(sum("income")).toBe(r.totals.income);
    expect(sum("expense")).toBe(r.totals.expense);
    expect(r.byRecorder.find((x) => x.userId === sale.id)).toMatchObject({ income: 0, expense: 200_000 });
    expect(r.byRecorder.find((x) => x.userId === ktvA.id)).toMatchObject({ incomeDirect: 500_000, incomeDebt: 300_000, expense: 120_000 });
  });

  it("SA-303 theo khách hàng: gom nhiều đơn của 1 khách, Thu nhiều nhất lên đầu, cộng lại bằng tổng, theo bộ lọc", async () => {
    // Thêm 1 đơn nữa cho Anh Tuấn (cùng SĐT) → gom chung 1 dòng
    const c3 = await svc.createOrder(db, sale, info("0901000001", "Anh Tuấn"));
    const d3 = (await db.query.serviceOrder.findFirst({ where: (o, { eq }) => eq(o.code, c3.code) }))!;
    await svc.saveMoneyLine(db, sale, d3.id, { kind: "income", amount: 250_000, note: "o3-thu", paymentMethod: "debt" });
    await at("o3-thu", "2026-12-07T09:00:00");

    const r = await getFinanceReport(db, { from: "2026-11-01", to: "2026-12-31" });
    expect(r.byCustomer.total).toBe(2);
    expect(r.byCustomer.rows.map((c) => [c.name, c.orderCount, c.incomeDirect, c.incomeDebt, c.expense, c.net])).toEqual([
      ["Anh Tuấn", 2, 500_000, 550_000, 120_000, 930_000],
      ["Chị Mai", 1, 1_000_000, 0, 200_000, 800_000],
    ]);
    const sum = (k: "income" | "expense") => r.byCustomer.rows.reduce((s, x) => s + x[k], 0);
    expect(sum("income")).toBe(r.totals.income);
    expect(sum("expense")).toBe(r.totals.expense);

    // Theo bộ lọc: chỉ tháng 12 → Chị Mai còn Chi 200k; lọc khách → 1 dòng
    const dec = await getFinanceReport(db, { from: "2026-12-01", to: "2026-12-31" });
    expect(dec.byCustomer.rows.find((c) => c.name === "Chị Mai")).toMatchObject({ income: 0, expense: 200_000 });
    const mai = await getFinanceReport(db, { from: "2026-11-01", to: "2026-12-31", customer: "0901000002" });
    expect(mai.byCustomer.rows.map((c) => c.name)).toEqual(["Chị Mai"]);
    // Trang khách vượt quá → rỗng, không lỗi
    expect((await getFinanceReport(db, { from: "2026-11-01", to: "2026-12-31", cpage: 5 })).byCustomer.rows).toEqual([]);
  });
});

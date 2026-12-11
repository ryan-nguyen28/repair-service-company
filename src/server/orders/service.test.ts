import { eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import type { DB } from "@/db/client";
import { moneyLine, serviceOrder } from "@/db/schema";
import { dateToVnLocal } from "@/lib/orders";
import type { Actor } from "@/server/actor";
import { UserError } from "@/server/errors";
import { createTestDb, makeUser } from "../../../test/db";
import { lookupCustomer } from "./catalog";
import { getOrderDetail, listOrders } from "./queries";
import * as svc from "./service";

let db: DB;
let sale: Actor;
let ktv1: Actor;
let ktv2: Actor;
let ktv3: Actor;
let lockedKtv: Actor;

beforeAll(async () => {
  db = await createTestDb();
  sale = await makeUser(db, "sale_admin");
  ktv1 = await makeUser(db, "technician");
  ktv2 = await makeUser(db, "technician");
  ktv3 = await makeUser(db, "technician");
  lockedKtv = await makeUser(db, "technician", { banned: true });
});

const info = (over: Record<string, unknown> = {}) => ({
  phone: "0903 123 456",
  customerName: "Chị Lan",
  address: { mode: "new", text: "12 Lê Lợi, P. Bến Thành", area: { mode: "new", newName: "Quận 1" } },
  device: { mode: "new", deviceType: "air_conditioner", brand: "Daikin", model: "FTKC25" },
  serviceType: "repair",
  issueDescription: "Máy lạnh chảy nước",
  urgency: "normal",
  serviceMode: "onsite",
  appointmentAt: "2026-12-10T09:30",
  channel: "hotline",
  ...over,
});

async function errorOf(p: Promise<unknown>) {
  try {
    await p;
  } catch (e) {
    return e as UserError;
  }
  throw new Error("expected error");
}

async function detail(actor: Actor, code: string) {
  const d = await getOrderDetail(db, actor, code);
  if (!d) throw new Error("not found");
  return d;
}

async function newOrder(over: Record<string, unknown> = {}) {
  const o = await svc.createOrder(db, sale, info(over));
  return detail(sale, o.code);
}

describe("SA-201 tạo đơn", () => {
  it("sinh mã DV-YYMMDD-XXXX tăng dần, trạng thái Mới", async () => {
    const a = await svc.createOrder(db, sale, info());
    const b = await svc.createOrder(db, sale, info());
    expect(a.code).toMatch(/^DV-\d{6}-\d{4}$/);
    expect(Number(b.code.slice(-4))).toBe(Number(a.code.slice(-4)) + 1);
    const d = await detail(sale, a.code);
    expect(d.status).toBe("new");
    expect(d.events[0]).toMatchObject({ kind: "created" });
    expect(dateToVnLocal(d.appointmentAt!)).toBe("2026-12-10T09:30");
  });

  it("mã đơn theo ngày giờ VN, đếm lại từ 0001 mỗi ngày", async () => {
    const code = await db.transaction((tx) => svc.nextOrderCode(tx, new Date("2030-01-01T17:30:00Z")));
    expect(code).toBe("DV-300102-0001"); // 00:30 ngày 02/01 giờ VN
  });

  it("nhập SĐT → tìm lại khách cũ, địa chỉ và thiết bị đã lưu (không tạo trùng)", async () => {
    await svc.createOrder(db, sale, info({ phone: "0911000111", customerName: "Anh Ba" }));
    await svc.createOrder(
      db,
      sale,
      info({
        phone: "0911000111",
        customerName: "Anh Ba",
        address: { mode: "new", text: "12  LÊ LỢI, p. bến thành", area: { mode: "new", newName: "quận 1" } },
        device: { mode: "new", deviceType: "fridge", brand: "", model: "" },
      }),
    );
    const c = await lookupCustomer(db, "0911000111");
    expect(c?.name).toBe("Anh Ba");
    expect(c?.addresses).toHaveLength(1);
    expect(c?.addresses[0].areaName).toBe("Quận 1");
    expect(c?.devices.map((d) => d.deviceType).sort()).toEqual(["air_conditioner", "fridge"]);
  });

  it("chọn lại địa chỉ/thiết bị đã lưu theo id", async () => {
    const c = (await lookupCustomer(db, "0911000111"))!;
    const o = await svc.createOrder(
      db,
      sale,
      info({ phone: "0911000111", address: { mode: "saved", id: c.addresses[0].id }, device: { mode: "saved", id: c.devices[0].id } }),
    );
    const d = await detail(sale, o.code);
    expect(d.addressId).toBe(c.addresses[0].id);
    expect(d.device.id).toBe(c.devices[0].id);
  });

  it("không cho dùng địa chỉ của khách khác", async () => {
    const other = (await lookupCustomer(db, "0911000111"))!;
    const e = await errorOf(svc.createOrder(db, sale, info({ phone: "0922000222", address: { mode: "saved", id: other.addresses[0].id } })));
    expect(e.fieldErrors?.address).toBeDefined();
  });

  it("validate trường bắt buộc + KTV không được tạo đơn", async () => {
    const e = await errorOf(svc.createOrder(db, sale, info({ issueDescription: " ", channel: "tiktok" })));
    expect(Object.keys(e.fieldErrors ?? {})).toEqual(expect.arrayContaining(["issueDescription", "channel"]));
    expect((await errorOf(svc.createOrder(db, ktv1, info()))).code).toBe("FORBIDDEN");
  });

  it("BUG-001: địa chỉ luôn bắt buộc (tạo và sửa)", async () => {
    for (const address of [null, undefined]) {
      const e = await errorOf(svc.createOrder(db, sale, info({ address })));
      expect(e.fieldErrors?.address).toBe("Nhập địa chỉ");
    }
    const e = await errorOf(svc.createOrder(db, sale, info({ address: { mode: "new", text: "  ", area: null } })));
    expect(e.fieldErrors?.["address.text"]).toBeDefined();

    // Đơn cũ không có địa chỉ (dữ liệu trước BUG-001) → sửa được bằng cách thêm địa chỉ mới
    const d = await newOrder({ phone: "0944000444" });
    await db.update(serviceOrder).set({ addressId: null }).where(eq(serviceOrder.id, d.id));
    const noAddr = await detail(sale, d.code);
    expect(noAddr.address).toBeNull();
    expect((await errorOf(svc.updateOrderInfo(db, sale, d.id, { ...info({ phone: "0944000444", address: null }), version: noAddr.version, reason: "Bổ sung" }))).fieldErrors?.address).toBeDefined();
    await svc.updateOrderInfo(db, sale, d.id, {
      ...info({ phone: "0944000444", address: { mode: "new", text: "5 Nguyễn Huệ", area: null } }),
      version: noAddr.version,
      reason: "Bổ sung địa chỉ",
    });
    expect((await detail(sale, d.code)).address).toBe("5 Nguyễn Huệ");
  });
});

describe("SA-203 sửa đơn kèm lý do + dòng thời gian", () => {
  it("bắt buộc lý do; ghi lại đổi gì", async () => {
    const d = await newOrder();
    const e = await errorOf(svc.updateOrderInfo(db, sale, d.id, { ...info({ appointmentAt: "2026-12-11T08:00" }), version: d.version, reason: "" }));
    expect(e.fieldErrors?.reason).toBeDefined();

    await svc.updateOrderInfo(db, sale, d.id, {
      ...info({ appointmentAt: "2026-12-11T08:00" }),
      version: d.version,
      reason: "Khách hẹn lại",
    });
    const after = await detail(sale, d.code);
    expect(after.events[0]).toMatchObject({ kind: "info_updated", reason: "Khách hẹn lại" });
    expect(after.events[0].changes).toEqual([{ label: "Ngày hẹn", from: expect.stringContaining("10/12"), to: expect.stringContaining("11/12") }]);
  });

  it("chặn ghi đè khi người khác vừa sửa (version)", async () => {
    const d = await newOrder();
    await svc.updateOrderInfo(db, sale, d.id, { ...info({ urgency: "urgent" }), version: d.version, reason: "Khách gấp" });
    const e = await errorOf(svc.updateOrderInfo(db, sale, d.id, { ...info({ urgency: "normal" }), version: d.version, reason: "x" }));
    expect(e.code).toBe("CONFLICT");
  });
});

describe("SA-204 giao việc", () => {
  it("giao 1–2 KTV; đơn Mới tự chuyển Đã giao việc", async () => {
    const d = await newOrder();
    await svc.setAssignees(db, sale, d.id, { userIds: [ktv1.id, ktv2.id], version: d.version });
    const after = await detail(sale, d.code);
    expect(after.status).toBe("assigned");
    expect(after.assignees.map((a) => a.id).sort()).toEqual([ktv1.id, ktv2.id].sort());
  });

  it("tối đa 2 KTV; KTV bị khoá / không phải KTV bị chặn", async () => {
    const d = await newOrder();
    const e = await errorOf(svc.setAssignees(db, sale, d.id, { userIds: [ktv1.id, ktv2.id, ktv3.id], version: d.version }));
    expect(e.fieldErrors?.userIds).toMatch(/Tối đa 2/);
    expect((await errorOf(svc.setAssignees(db, sale, d.id, { userIds: [lockedKtv.id], version: d.version }))).fieldErrors?.userIds).toBeDefined();
    expect((await errorOf(svc.setAssignees(db, sale, d.id, { userIds: [sale.id], version: d.version }))).fieldErrors?.userIds).toBeDefined();
  });

  it("Đã giao việc phải còn ≥ 1 KTV; không giao việc khi đã Hoàn thành", async () => {
    const d = await newOrder();
    await svc.setAssignees(db, sale, d.id, { userIds: [ktv1.id], version: d.version });
    let cur = await detail(sale, d.code);
    expect((await errorOf(svc.setAssignees(db, sale, d.id, { userIds: [], version: cur.version }))).message).toMatch(/ít nhất 1 KTV/);

    await svc.saveMoneyLines(db, ktv1, d.id, { lines: [{ kind: "income", amount: 500_000, note: null, paymentMethod: "direct" }] });
    await svc.changeStatus(db, sale, d.id, { status: "done", reason: "", version: cur.version });
    cur = await detail(sale, d.code);
    expect((await errorOf(svc.setAssignees(db, sale, d.id, { userIds: [ktv2.id], version: cur.version }))).message).toMatch(/Hoàn thành/);
  });
});

describe("Trạng thái (chỉ Sale Admin)", () => {
  it("Hoãn / Hủy bắt buộc lý do", async () => {
    const d = await newOrder();
    expect((await errorOf(svc.changeStatus(db, sale, d.id, { status: "postponed", reason: " ", version: d.version }))).fieldErrors?.reason).toBeDefined();
    await svc.changeStatus(db, sale, d.id, { status: "postponed", reason: "Khách đi vắng", version: d.version });
    const p = await detail(sale, d.code);
    expect(p).toMatchObject({ status: "postponed", statusReason: "Khách đi vắng" });
    await svc.changeStatus(db, sale, d.id, { status: "cancelled", reason: "Khách huỷ", version: p.version });
    expect((await detail(sale, d.code)).statusReason).toBe("Khách huỷ");
  });

  it("Đã giao việc cần có KTV; KTV không đổi được trạng thái", async () => {
    const d = await newOrder();
    expect((await errorOf(svc.changeStatus(db, sale, d.id, { status: "assigned", reason: "", version: d.version }))).message).toMatch(/KTV/);
    expect((await errorOf(svc.changeStatus(db, ktv1, d.id, { status: "postponed", reason: "x", version: d.version }))).code).toBe("FORBIDDEN");
  });

  it("BUG-001: chọn KTV ngay khi chuyển sang Đã giao việc (1 thao tác, 1 version)", async () => {
    const d = await newOrder();
    // Chọn rỗng hoặc KTV bị khoá → chặn, không đổi gì
    expect((await errorOf(svc.changeStatus(db, sale, d.id, { status: "assigned", reason: "", version: d.version, userIds: [] }))).fieldErrors?.userIds).toBeDefined();
    expect((await errorOf(svc.changeStatus(db, sale, d.id, { status: "assigned", reason: "", version: d.version, userIds: [lockedKtv.id] }))).fieldErrors?.userIds).toBeDefined();
    expect((await detail(sale, d.code)).assignees).toHaveLength(0);

    await svc.changeStatus(db, sale, d.id, { status: "assigned", reason: "", version: d.version, userIds: [ktv1.id, ktv2.id] });
    const after = await detail(sale, d.code);
    expect(after.status).toBe("assigned");
    expect(after.version).toBe(d.version + 1);
    expect(after.assignees.map((a) => a.id).sort()).toEqual([ktv1.id, ktv2.id].sort());
    expect(after.events.map((e) => e.kind)).toEqual(expect.arrayContaining(["assignees_changed", "status_changed"]));

    // Hoãn rồi giao lại cho KTV khác
    await svc.changeStatus(db, sale, d.id, { status: "postponed", reason: "Khách đi vắng", version: after.version });
    const p = await detail(sale, d.code);
    const ktv4 = await makeUser(db, "technician");
    await svc.changeStatus(db, sale, d.id, { status: "assigned", reason: "", version: p.version, userIds: [ktv4.id] });
    expect((await detail(sale, d.code)).assignees.map((a) => a.id)).toEqual([ktv4.id]);
  });

  it("BUG-001: lỗi ở bước kiểm tra trạng thái thì không lưu KTV", async () => {
    const d = await newOrder();
    await svc.setAssignees(db, sale, d.id, { userIds: [ktv1.id], version: d.version });
    const a = await detail(sale, d.code);
    await svc.changeStatus(db, sale, d.id, { status: "done", reason: "", version: a.version }).catch(() => {}); // chưa có Thu → bị chặn
    await svc.changeStatus(db, sale, d.id, { status: "cancelled", reason: "Khách huỷ", version: a.version });
    const c = await detail(sale, d.code);
    // Mở lại đơn Hủy sang Đã giao việc thiếu ghi chú → bị chặn, KTV giữ nguyên
    const e = await errorOf(svc.changeStatus(db, sale, d.id, { status: "assigned", reason: "", version: c.version, userIds: [ktv2.id] }));
    expect(e.fieldErrors?.reason).toBeDefined();
    expect((await detail(sale, d.code)).assignees.map((x) => x.id)).toEqual([ktv1.id]);
  });
});

describe("SA-206 Thu/Chi", () => {
  async function assignedOrder() {
    const d = await newOrder();
    await svc.setAssignees(db, sale, d.id, { userIds: [ktv1.id, ktv2.id], version: d.version });
    return detail(sale, d.code);
  }

  it("Chi bắt buộc ghi chú; Thu thứ 2 trở đi bắt buộc ghi chú", async () => {
    const d = await assignedOrder();
    const e1 = await errorOf(svc.saveMoneyLines(db, ktv1, d.id, { lines: [{ kind: "expense", amount: 100_000, note: "" }] }));
    expect(e1.fieldErrors?.["lines.0.note"]).toMatch(/Chi/);
    const e2 = await errorOf(
      svc.saveMoneyLines(db, ktv1, d.id, {
        lines: [
          { kind: "income", amount: 300_000, note: null, paymentMethod: "direct" },
          { kind: "income", amount: 200_000, note: "  ", paymentMethod: "direct" },
        ],
      }),
    );
    expect(e2.fieldErrors?.["lines.1.note"]).toMatch(/thứ 2/);
    // Thu đầu tiên không cần ghi chú
    await svc.saveMoneyLines(db, ktv1, d.id, { lines: [{ kind: "income", amount: 300_000, note: null, paymentMethod: "direct" }] });
    // KTV2 thêm Thu → là khoản Thu thứ 2 của đơn → cần ghi chú
    const e3 = await errorOf(svc.saveMoneyLines(db, ktv2, d.id, { lines: [{ kind: "income", amount: 50_000, note: null, paymentMethod: "direct" }] }));
    expect(e3.fieldErrors?.["lines.0.note"]).toBeDefined();
  });

  it("KTV xem mọi khoản, chỉ sửa/xoá khoản của mình; tổng tính tự động", async () => {
    const d = await assignedOrder();
    await svc.saveMoneyLines(db, ktv1, d.id, { lines: [{ kind: "income", amount: 1_000_000, note: null, paymentMethod: "direct" }] });
    await svc.saveMoneyLines(db, ktv2, d.id, { lines: [{ kind: "expense", amount: 1_200_000, note: "Mua tụ" }] });

    const seenBy2 = await detail(ktv2, d.code);
    expect(seenBy2.lines).toHaveLength(2); // thấy cả khoản của KTV1
    const ktv1Line = seenBy2.lines.find((l) => l.createdById === ktv1.id)!;

    // KTV2 cố sửa khoản của KTV1 → chặn
    const e = await errorOf(
      svc.saveMoneyLines(db, ktv2, d.id, { lines: [{ id: ktv1Line.id, kind: "income", amount: 1, note: "x", paymentMethod: "direct" }] }),
    );
    expect(e.code).toBe("FORBIDDEN");
    // KTV2 gửi danh sách rỗng → chỉ xoá khoản của KTV2
    await svc.saveMoneyLines(db, ktv2, d.id, { lines: [] });
    const after = await detail(sale, d.code);
    expect(after.lines.map((l) => l.createdById)).toEqual([ktv1.id]);

    const { rows } = await listOrders(db, sale, { q: d.code });
    expect(rows[0].net).toBe(1_000_000);
  });

  it("KTV không được giao thì không thấy, không sửa được đơn", async () => {
    const d = await assignedOrder();
    expect(await getOrderDetail(db, ktv3, d.code)).toBeNull();
    expect((await errorOf(svc.saveMoneyLines(db, ktv3, d.id, { lines: [] }))).code).toBe("NOT_FOUND");
    expect((await errorOf(svc.addNote(db, ktv3, d.id, { body: "x" }))).code).toBe("NOT_FOUND");
    const { rows } = await listOrders(db, ktv3, {});
    expect(rows.map((r) => r.id)).not.toContain(d.id);
    expect((await listOrders(db, ktv1, {})).rows.map((r) => r.id)).toContain(d.id);
  });

  it("Hoàn thành bắt buộc có Thu; khoá Thu/Chi; mở lại bắt buộc ghi chú", async () => {
    const d = await assignedOrder();
    await svc.saveMoneyLines(db, ktv1, d.id, { lines: [{ kind: "expense", amount: 50_000, note: "Gửi xe" }] });
    const e = await errorOf(svc.changeStatus(db, sale, d.id, { status: "done", reason: "", version: d.version }));
    expect(e.message).toMatch(/khoản Thu/);

    await svc.saveMoneyLines(db, ktv2, d.id, { lines: [{ kind: "income", amount: 800_000, note: null, paymentMethod: "direct" }] });
    await svc.changeStatus(db, sale, d.id, { status: "done", reason: "", version: d.version });
    const done = await detail(sale, d.code);
    expect(done.status).toBe("done");
    expect((await errorOf(svc.saveMoneyLines(db, ktv1, d.id, { lines: [] }))).message).toMatch(/Hoàn thành/);
    expect((await errorOf(svc.saveMoneyLines(db, sale, d.id, { lines: [] }))).message).toMatch(/Hoàn thành/);

    const e2 = await errorOf(svc.changeStatus(db, sale, d.id, { status: "assigned", reason: "", version: done.version }));
    expect(e2.fieldErrors?.reason).toMatch(/bảo hành/);
    await svc.changeStatus(db, sale, d.id, { status: "assigned", reason: "Khách báo lỗi lại, bảo hành", version: done.version });
    const reopened = await detail(sale, d.code);
    expect(reopened.status).toBe("assigned");
    expect(reopened.events[0]).toMatchObject({ kind: "status_changed", reason: "Khách báo lỗi lại, bảo hành" });
  });

  it("Sale Admin sửa được mọi khoản; DB chặn số tiền âm", async () => {
    const d = await assignedOrder();
    await svc.saveMoneyLines(db, ktv1, d.id, { lines: [{ kind: "income", amount: 400_000, note: null, paymentMethod: "direct" }] });
    const line = (await detail(sale, d.code)).lines[0];
    await svc.saveMoneyLines(db, sale, d.id, { lines: [{ id: line.id, kind: "income", amount: 450_000, note: "Sửa lại theo hoá đơn", paymentMethod: "debt" }] });
    expect((await detail(sale, d.code)).lines[0].amount).toBe(450_000);
    const e = await errorOf(svc.saveMoneyLines(db, sale, d.id, { lines: [{ kind: "income", amount: -5, note: "x", paymentMethod: "direct" }] }));
    expect(e.fieldErrors?.["lines.0.amount"]).toBeDefined();
  });
});

describe("SA-207 hình thức Thu", () => {
  it("Thu bắt buộc chọn Công nợ / Thanh toán trực tiếp, không mặc định; Chi không có hình thức", async () => {
    const d = await newOrder();
    await svc.setAssignees(db, sale, d.id, { userIds: [ktv1.id], version: d.version });
    for (const paymentMethod of [undefined, null, "", "cash"]) {
      const e = await errorOf(svc.saveMoneyLines(db, ktv1, d.id, { lines: [{ kind: "income", amount: 100_000, note: null, paymentMethod }] }));
      expect(e.fieldErrors?.["lines.0.paymentMethod"]).toBeDefined();
    }
    await svc.saveMoneyLines(db, ktv1, d.id, {
      lines: [
        { kind: "income", amount: 300_000, note: null, paymentMethod: "debt" },
        { kind: "expense", amount: 50_000, note: "Mua gas", paymentMethod: "direct" }, // bị bỏ qua với Chi
      ],
    });
    const after = await detail(sale, d.code);
    expect(after.lines.map((l) => [l.kind, l.paymentMethod])).toEqual([
      ["income", "debt"],
      ["expense", null],
    ]);
    expect(after.events[0].changes?.[0].to).toContain("Công nợ");

    // Đổi hình thức → có ghi dòng thời gian
    const inc = after.lines[0];
    await svc.saveMoneyLines(db, ktv1, d.id, {
      lines: [
        { id: inc.id, kind: "income", amount: 300_000, note: null, paymentMethod: "direct" },
        { id: after.lines[1].id, kind: "expense", amount: 50_000, note: "Mua gas" },
      ],
    });
    const ev = (await detail(sale, d.code)).events[0];
    expect(ev.kind).toBe("money_changed");
    expect(ev.changes?.[0]).toMatchObject({ from: expect.stringContaining("Công nợ"), to: expect.stringContaining("Thanh toán trực tiếp") });
  });

  it("DB chặn hình thức Thu gắn vào khoản Chi", async () => {
    const d = await newOrder();
    await expect(
      db.insert(moneyLine).values({ orderId: d.id, kind: "expense", amount: 1, note: "x", paymentMethod: "debt", createdBy: sale.id }),
    ).rejects.toThrow();
  });
});

describe("SA-208 sửa / xoá từng khoản", () => {
  it("chỉ ghi đúng 1 khoản, không đụng khoản khác (kể cả khoản cũ chưa có hình thức)", async () => {
    const d = await newOrder();
    await svc.setAssignees(db, sale, d.id, { userIds: [ktv1.id, ktv2.id], version: d.version });
    // Khoản Thu cũ trước SA-207 (chưa có hình thức) — không chặn thao tác trên khoản khác
    await db.insert(moneyLine).values({ orderId: d.id, kind: "income", amount: 200_000, note: null, paymentMethod: null, createdBy: ktv1.id, createdAt: new Date(Date.now() - 60_000) });
    await svc.saveMoneyLine(db, ktv1, d.id, { kind: "expense", amount: 30_000, note: "Gửi xe" });
    await svc.saveMoneyLine(db, ktv2, d.id, { kind: "income", amount: 500_000, note: "Thu thêm", paymentMethod: "debt" });
    const amounts = async () => (await detail(sale, d.code)).lines.map((l) => l.amount).sort((a, b) => a - b);
    let lines = (await detail(sale, d.code)).lines;
    expect(lines.map((l) => [l.kind, l.amount]).sort()).toEqual([
      ["expense", 30_000],
      ["income", 200_000],
      ["income", 500_000],
    ]);

    const exp = lines.find((l) => l.kind === "expense")!;
    await svc.saveMoneyLine(db, ktv1, d.id, { id: exp.id, kind: "expense", amount: 40_000, note: "Gửi xe + cầu đường" });
    lines = (await detail(sale, d.code)).lines;
    expect(await amounts()).toEqual([40_000, 200_000, 500_000]);
    expect(lines.find((l) => l.amount === 200_000)!.paymentMethod).toBeNull();
    const ev = (await detail(sale, d.code)).events[0];
    expect(ev.changes).toHaveLength(1);
    expect(ev.changes?.[0]).toMatchObject({ label: "Sửa Chi", from: expect.stringContaining("30.000"), to: expect.stringContaining("40.000") });

    await svc.deleteMoneyLine(db, ktv1, d.id, exp.id);
    expect(await amounts()).toEqual([200_000, 500_000]);
    expect((await detail(sale, d.code)).events[0].changes?.[0]).toMatchObject({ label: "Xoá Chi", to: null });
  });

  it("quyền, khoản không tồn tại, luật ghi chú", async () => {
    const d = await newOrder();
    await svc.setAssignees(db, sale, d.id, { userIds: [ktv1.id, ktv2.id], version: d.version });
    await svc.saveMoneyLine(db, ktv1, d.id, { kind: "income", amount: 100_000, note: null, paymentMethod: "direct" });
    const [first] = (await detail(sale, d.code)).lines;

    // KTV khác không sửa / xoá khoản của KTV1; KTV không được giao → 404
    const upd = { id: first.id, kind: "income", amount: 1, note: "x", paymentMethod: "direct" };
    expect((await errorOf(svc.saveMoneyLine(db, ktv2, d.id, upd))).code).toBe("FORBIDDEN");
    expect((await errorOf(svc.deleteMoneyLine(db, ktv2, d.id, first.id))).code).toBe("FORBIDDEN");
    expect((await errorOf(svc.deleteMoneyLine(db, ktv3, d.id, first.id))).code).toBe("NOT_FOUND");
    // id của đơn khác / id rác
    const other = await newOrder();
    expect((await errorOf(svc.saveMoneyLine(db, sale, other.id, upd))).code).toBe("CONFLICT");
    expect((await errorOf(svc.deleteMoneyLine(db, sale, d.id, "not-a-uuid"))).message).toMatch(/kiểm tra/);

    // Khoản Thu thứ 2 thiếu ghi chú → lỗi gắn vào note
    const e = await errorOf(svc.saveMoneyLine(db, ktv2, d.id, { kind: "income", amount: 50_000, note: "", paymentMethod: "debt" }));
    expect(e.fieldErrors?.note).toMatch(/Thu thứ 2/);
    // Sale Admin sửa được khoản của KTV
    await svc.saveMoneyLine(db, sale, d.id, { ...upd, amount: 120_000, note: null });
    expect((await detail(sale, d.code)).lines[0].amount).toBe(120_000);
  });
});

describe("SA-202 danh sách + lọc", () => {
  it("lọc theo trạng thái, KTV, khu vực, kênh, mức độ, ngày hẹn; tô màu gấp/quá hạn/hôm nay", async () => {
    const now = new Date();
    const past = dateToVnLocal(new Date(now.getTime() - 3600_000));
    const soon = dateToVnLocal(new Date(now.getTime() + 60_000));
    const a = await svc.createOrder(db, sale, info({ phone: "0933000333", urgency: "urgent", channel: "zalo", appointmentAt: past, address: { mode: "new", text: "1 Võ Văn Ngân", area: { mode: "new", newName: "Thủ Đức" } } }));
    const b = await svc.createOrder(db, sale, info({ phone: "0933000334", appointmentAt: soon }));
    const ao = await detail(sale, a.code);
    await svc.setAssignees(db, sale, ao.id, { userIds: [ktv3.id], version: ao.version });

    const byCode = async (f: Record<string, unknown>) => (await listOrders(db, sale, f)).rows.map((r) => r.code);
    expect(await byCode({ channel: "zalo" })).toContain(a.code);
    expect(await byCode({ channel: "zalo" })).not.toContain(b.code);
    expect(await byCode({ urgency: "urgent", q: "0933" })).toEqual([a.code]);
    expect(await byCode({ assignee: ktv3.id })).toEqual([a.code]);
    expect(await byCode({ area: ao.areaId! })).toEqual([a.code]);
    expect(await byCode({ status: "assigned", q: "0933" })).toEqual([a.code]);

    const rows = (await listOrders(db, sale, { q: "0933" }, now)).rows;
    const fa = rows.find((r) => r.code === a.code)!.flags;
    const fb = rows.find((r) => r.code === b.code)!.flags;
    expect(fa).toMatchObject({ urgent: true, overdue: true });
    if (soon.slice(0, 10) === dateToVnLocal(now).slice(0, 10)) expect(fb.today).toBe(true);
  });
});

describe("Ghi chú nội bộ", () => {
  it("Sale Admin và KTV được giao thêm ghi chú, ghi vào dòng thời gian", async () => {
    const d = await newOrder();
    await svc.setAssignees(db, sale, d.id, { userIds: [ktv1.id], version: d.version });
    await svc.addNote(db, sale, d.id, { body: "Khách dặn gọi trước 30p" });
    await svc.addNote(db, ktv1, d.id, { body: "Đã kiểm tra, thiếu gas" });
    const after = await detail(ktv1, d.code);
    // 2 ghi chú có thể trùng mili-giây → không khẳng định thứ tự khi bằng giờ
    expect(after.notes.map((n) => n.body).sort()).toEqual(["Khách dặn gọi trước 30p", "Đã kiểm tra, thiếu gas"].sort());
    expect(after.notes[0].createdAt.getTime()).toBeGreaterThanOrEqual(after.notes[1].createdAt.getTime());
    expect(after.events.filter((e) => e.kind === "note_added")).toHaveLength(2);
  });

  it("đơn không bao giờ bị xoá cứng qua service (không có hàm xoá)", async () => {
    // Chỉ cho phép xoá khoản Thu/Chi (SA-208); không có hàm nào xoá đơn
    expect(Object.keys(svc).filter((k) => /delete|remove/i.test(k))).toEqual(["deleteMoneyLine"]);
    const [row] = await db.select({ n: serviceOrder.id }).from(serviceOrder).where(eq(serviceOrder.status, "cancelled")).limit(1);
    expect(row).toBeDefined();
  });
});

import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  check,
  date,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

const ts = (name: string) => timestamp(name, { withTimezone: true });

/* =====================================================================
 * Auth (Better Auth core + username plugin) — mở rộng thêm cột nghiệp vụ
 * ===================================================================== */

export const user = pgTable(
  "user",
  {
    id: text("id").primaryKey(),
    name: text("name").notNull(),
    /** Bắt buộc với Better Auth. Nhân viên không có email → `<sđt>@users.invalid`. */
    email: text("email").notNull().unique(),
    emailVerified: boolean("email_verified").notNull().default(false),
    image: text("image"),
    /** = SĐT đã chuẩn hoá (vd 0901234567). Đăng nhập bằng SĐT qua username plugin. */
    username: text("username").unique(),
    displayUsername: text("display_username"),
    role: text("role").notNull().default("technician"),
    /** Khoá tài khoản (SA-103). Không xoá cứng. */
    banned: boolean("banned").notNull().default(false),
    bannedAt: ts("banned_at"),
    joinedAt: date("joined_at"),
    workStatus: text("work_status").notNull().default("active"),
    absentFrom: date("absent_from"),
    absentTo: date("absent_to"),
    /** Khoá tạm khi sai mật khẩu liên tiếp (SA-101). */
    failedLoginCount: integer("failed_login_count").notNull().default(0),
    lockedUntil: ts("locked_until"),
    createdBy: text("created_by"),
    createdAt: ts("created_at").notNull().defaultNow(),
    updatedAt: ts("updated_at").notNull().defaultNow(),
  },
  (t) => [
    check("user_role_check", sql`${t.role} in ('super_admin','sale_admin','technician')`),
    check("user_work_status_check", sql`${t.workStatus} in ('active','absent')`),
    check(
      "user_absent_range_check",
      sql`${t.workStatus} = 'active' or (${t.absentFrom} is not null and ${t.absentTo} is not null and ${t.absentFrom} <= ${t.absentTo})`,
    ),
    // Chỉ có đúng 1 Super Admin (SA-102)
    uniqueIndex("user_single_super_admin").on(t.role).where(sql`${t.role} = 'super_admin'`),
  ],
);

export const session = pgTable(
  "session",
  {
    id: text("id").primaryKey(),
    expiresAt: ts("expires_at").notNull(),
    token: text("token").notNull().unique(),
    ipAddress: text("ip_address"),
    userAgent: text("user_agent"),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    /** false → hết hạn sau 8h không hoạt động; true → 30 ngày (SA-101) */
    rememberMe: boolean("remember_me").notNull().default(true),
    lastActiveAt: ts("last_active_at").notNull().defaultNow(),
    createdAt: ts("created_at").notNull().defaultNow(),
    updatedAt: ts("updated_at").notNull().defaultNow(),
  },
  (t) => [index("session_user_idx").on(t.userId)],
);

export const account = pgTable("account", {
  id: text("id").primaryKey(),
  accountId: text("account_id").notNull(),
  providerId: text("provider_id").notNull(),
  userId: text("user_id")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" }),
  accessToken: text("access_token"),
  refreshToken: text("refresh_token"),
  idToken: text("id_token"),
  accessTokenExpiresAt: ts("access_token_expires_at"),
  refreshTokenExpiresAt: ts("refresh_token_expires_at"),
  scope: text("scope"),
  password: text("password"),
  createdAt: ts("created_at").notNull().defaultNow(),
  updatedAt: ts("updated_at").notNull().defaultNow(),
});

export const verification = pgTable("verification", {
  id: text("id").primaryKey(),
  identifier: text("identifier").notNull(),
  value: text("value").notNull(),
  expiresAt: ts("expires_at").notNull(),
  createdAt: ts("created_at").notNull().defaultNow(),
  updatedAt: ts("updated_at").notNull().defaultNow(),
});

export const rateLimit = pgTable("rate_limit", {
  id: text("id").primaryKey(),
  key: text("key").notNull().unique(),
  count: bigint("count", { mode: "number" }).notNull(),
  lastRequest: bigint("last_request", { mode: "number" }).notNull(),
});

/* =====================================================================
 * Danh mục & khách hàng
 * ===================================================================== */

/** Khu vực — danh mục tự tạo (vd "Q.7", "Thủ Đức"). */
export const area = pgTable("area", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  nameKey: text("name_key").notNull().unique(),
  createdBy: text("created_by").references(() => user.id),
  createdAt: ts("created_at").notNull().defaultNow(),
});

export const customer = pgTable("customer", {
  id: uuid("id").primaryKey().defaultRandom(),
  /** SĐT đã chuẩn hoá, duy nhất — khoá tra cứu khách cũ (SA-201) */
  phone: text("phone").notNull().unique(),
  name: text("name").notNull(),
  createdBy: text("created_by").references(() => user.id),
  createdAt: ts("created_at").notNull().defaultNow(),
  updatedAt: ts("updated_at").notNull().defaultNow(),
});

export const customerAddress = pgTable(
  "customer_address",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    customerId: uuid("customer_id")
      .notNull()
      .references(() => customer.id, { onDelete: "cascade" }),
    address: text("address").notNull(),
    addressKey: text("address_key").notNull(),
    areaId: uuid("area_id").references(() => area.id),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [uniqueIndex("customer_address_key").on(t.customerId, t.addressKey)],
);

export const customerDevice = pgTable(
  "customer_device",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    customerId: uuid("customer_id")
      .notNull()
      .references(() => customer.id, { onDelete: "cascade" }),
    deviceType: text("device_type").notNull(),
    brand: text("brand"),
    model: text("model"),
    deviceKey: text("device_key").notNull(),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [uniqueIndex("customer_device_key").on(t.customerId, t.deviceKey)],
);

/* =====================================================================
 * Đơn dịch vụ (EPIC 2)
 * ===================================================================== */

/** Bộ đếm sinh mã DV-YYMMDD-XXXX, reset theo ngày (giờ VN). */
export const orderCounter = pgTable("order_counter", {
  day: text("day").primaryKey(), // YYMMDD
  last: integer("last").notNull(),
});

export const serviceOrder = pgTable(
  "service_order",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    code: text("code").notNull().unique(),
    customerId: uuid("customer_id")
      .notNull()
      .references(() => customer.id, { onDelete: "restrict" }),
    addressId: uuid("address_id").references(() => customerAddress.id, { onDelete: "restrict" }),
    deviceId: uuid("device_id")
      .notNull()
      .references(() => customerDevice.id, { onDelete: "restrict" }),
    serviceType: text("service_type").notNull(),
    issueDescription: text("issue_description").notNull(),
    urgency: text("urgency").notNull().default("normal"),
    serviceMode: text("service_mode").notNull(),
    /** Thời gian khách mong muốn = ngày hẹn (dùng lọc + tô quá hạn) */
    appointmentAt: ts("appointment_at"),
    channel: text("channel").notNull(),
    status: text("status").notNull().default("new"),
    /** Lý do Hoãn / Hủy (bắt buộc khi ở 2 trạng thái này) */
    statusReason: text("status_reason"),
    version: integer("version").notNull().default(1),
    createdBy: text("created_by")
      .notNull()
      .references(() => user.id),
    createdAt: ts("created_at").notNull().defaultNow(),
    updatedBy: text("updated_by").references(() => user.id),
    updatedAt: ts("updated_at").notNull().defaultNow(),
  },
  (t) => [
    index("service_order_status_idx").on(t.status),
    index("service_order_created_idx").on(t.createdAt),
    index("service_order_appointment_idx").on(t.appointmentAt),
    index("service_order_customer_idx").on(t.customerId),
    check(
      "service_order_status_check",
      sql`${t.status} in ('new','assigned','postponed','done','cancelled')`,
    ),
    check("service_order_urgency_check", sql`${t.urgency} in ('normal','urgent')`),
    check("service_order_mode_check", sql`${t.serviceMode} in ('onsite','workshop')`),
    check(
      "service_order_reason_check",
      sql`${t.status} not in ('postponed','cancelled') or length(trim(coalesce(${t.statusReason}, ''))) > 0`,
    ),
  ],
);

export const orderAssignee = pgTable(
  "order_assignee",
  {
    orderId: uuid("order_id")
      .notNull()
      .references(() => serviceOrder.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "restrict" }),
    assignedBy: text("assigned_by")
      .notNull()
      .references(() => user.id),
    assignedAt: ts("assigned_at").notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.orderId, t.userId] }), index("order_assignee_user_idx").on(t.userId)],
);

/** Ghi chú nội bộ trong đơn (SA-203) */
export const orderNote = pgTable(
  "order_note",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orderId: uuid("order_id")
      .notNull()
      .references(() => serviceOrder.id, { onDelete: "cascade" }),
    body: text("body").notNull(),
    createdBy: text("created_by")
      .notNull()
      .references(() => user.id),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [index("order_note_order_idx").on(t.orderId)],
);

/** Dòng thời gian mọi thay đổi (ai, lúc nào, đổi gì) — SA-203. Chỉ ghi thêm, không sửa. */
export const orderEvent = pgTable(
  "order_event",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orderId: uuid("order_id")
      .notNull()
      .references(() => serviceOrder.id, { onDelete: "cascade" }),
    actorId: text("actor_id")
      .notNull()
      .references(() => user.id),
    kind: text("kind").notNull(),
    /** [{ field, label, from, to }] */
    changes: jsonb("changes").$type<{ label: string; from: string | null; to: string | null }[]>(),
    reason: text("reason"),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [index("order_event_order_idx").on(t.orderId, t.createdAt)],
);

/** Thu/Chi trong đơn (SA-206). Tiền VND nguyên, lưu bigint. */
export const moneyLine = pgTable(
  "money_line",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orderId: uuid("order_id")
      .notNull()
      .references(() => serviceOrder.id, { onDelete: "cascade" }),
    kind: text("kind").notNull(),
    amount: bigint("amount", { mode: "number" }).notNull(),
    note: text("note"),
    /** SA-207: chỉ cho khoản Thu — 'debt' (Công nợ) | 'direct' (Thanh toán trực tiếp) */
    paymentMethod: text("payment_method"),
    /**
     * EPIC 4: người đang cầm tiền của khoản — Thu trực tiếp: người thu; Chi: người ứng tiền.
     * null = Công ty (không phải nộp). Thu công nợ luôn null.
     */
    holderId: text("holder_id").references(() => user.id),
    createdBy: text("created_by")
      .notNull()
      .references(() => user.id),
    createdAt: ts("created_at").notNull().defaultNow(),
    updatedBy: text("updated_by").references(() => user.id),
    updatedAt: ts("updated_at").notNull().defaultNow(),
  },
  (t) => [
    index("money_line_order_idx").on(t.orderId),
    index("money_line_created_idx").on(t.createdAt),
    index("money_line_holder_idx").on(t.holderId),
    check("money_line_holder_check", sql`${t.holderId} is null or ${t.kind} = 'expense' or ${t.paymentMethod} = 'direct'`),
    // Khoản Chi không có hình thức Thu. Khoản Thu cũ (trước SA-207) có thể null — app bắt chọn khi sửa.
    check(
      "money_line_payment_method_check",
      sql`${t.paymentMethod} is null or (${t.kind} = 'income' and ${t.paymentMethod} in ('debt','direct'))`,
    ),
    check("money_line_kind_check", sql`${t.kind} in ('income','expense')`),
    check("money_line_amount_check", sql`${t.amount} > 0 and ${t.amount} <= 1000000000000`),
    check(
      "money_line_expense_note_check",
      sql`${t.kind} = 'income' or length(trim(coalesce(${t.note}, ''))) > 0`,
    ),
  ],
);

/* =====================================================================
 * Đối soát tiền KTV (EPIC 4)
 * ===================================================================== */

/** Bộ đếm sinh mã phiếu NT-YYMMDD-XX, reset theo ngày (giờ VN). */
export const remittanceCounter = pgTable("remittance_counter", {
  day: text("day").primaryKey(), // YYMMDD
  last: integer("last").notNull(),
});

/** Phiếu nộp tiền: KTV nộp đủ toàn bộ tiền đang giữ tính đến lúc nộp. Không bao giờ xoá — chỉ huỷ kèm lý do. */
export const remittance = pgTable(
  "remittance",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    code: text("code").notNull().unique(),
    /** KTV đang giữ tiền (người phải nộp) */
    holderId: text("holder_id")
      .notNull()
      .references(() => user.id),
    /** Người mang tiền về nộp (có thể là KTV khác nộp giúp) */
    deliveredBy: text("delivered_by")
      .notNull()
      .references(() => user.id),
    /** Sale Admin / Super Admin nhận tiền */
    receivedBy: text("received_by")
      .notNull()
      .references(() => user.id),
    method: text("method").notNull(),
    incomeTotal: bigint("income_total", { mode: "number" }).notNull(),
    expenseTotal: bigint("expense_total", { mode: "number" }).notNull(),
    /** = Thu − Chi. Âm: công ty trả lại KTV */
    amount: bigint("amount", { mode: "number" }).notNull(),
    lineCount: integer("line_count").notNull(),
    note: text("note"),
    createdAt: ts("created_at").notNull().defaultNow(),
    cancelledAt: ts("cancelled_at"),
    cancelledBy: text("cancelled_by").references(() => user.id),
    cancelReason: text("cancel_reason"),
  },
  (t) => [
    index("remittance_holder_idx").on(t.holderId, t.createdAt),
    index("remittance_created_idx").on(t.createdAt),
    check("remittance_method_check", sql`${t.method} in ('cash','transfer')`),
    check("remittance_amount_check", sql`${t.amount} = ${t.incomeTotal} - ${t.expenseTotal} and ${t.incomeTotal} >= 0 and ${t.expenseTotal} >= 0 and ${t.lineCount} > 0`),
    check(
      "remittance_cancel_check",
      sql`(${t.cancelledAt} is null and ${t.cancelledBy} is null and ${t.cancelReason} is null) or (${t.cancelledAt} is not null and ${t.cancelledBy} is not null and length(trim(coalesce(${t.cancelReason}, ''))) > 0)`,
    ),
  ],
);

/** Khoản thuộc phiếu (chụp lại số tiền lúc nộp). active = phiếu chưa huỷ; 1 khoản chỉ nằm trong 1 phiếu đang hiệu lực. */
export const remittanceLine = pgTable(
  "remittance_line",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    remittanceId: uuid("remittance_id")
      .notNull()
      .references(() => remittance.id, { onDelete: "restrict" }),
    /** null khi khoản bị xoá sau khi phiếu đã huỷ — lịch sử vẫn giữ số tiền chụp lại */
    moneyLineId: uuid("money_line_id").references(() => moneyLine.id, { onDelete: "set null" }),
    orderId: uuid("order_id")
      .notNull()
      .references(() => serviceOrder.id, { onDelete: "restrict" }),
    kind: text("kind").notNull(),
    amount: bigint("amount", { mode: "number" }).notNull(),
    active: boolean("active").notNull().default(true),
  },
  (t) => [
    index("remittance_line_remittance_idx").on(t.remittanceId),
    uniqueIndex("remittance_line_active_uq").on(t.moneyLineId).where(sql`${t.active}`),
  ],
);

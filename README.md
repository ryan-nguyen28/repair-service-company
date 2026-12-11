# Web App Quản lý dành cho Công ty dịch vụ sửa chữa

Web app hỗ trợ quản lý đầu việc, quản lý nguồn tiền, etc dành cho Công ty cung cấp dịch vụ (sửa chữa, etc)

## Chạy local

```bash
npm install
cp .env.example .env.local   # điền BETTER_AUTH_SECRET + SĐT/mật khẩu seed (>= 8 ký tự)
npm run db:setup             # migration + tạo Super Admin + account test
npm run dev                  # http://localhost:3000
npm test                     # Vitest (Postgres trong bộ nhớ)
```

> PGlite chỉ cho 1 process mở DB: tắt `npm run dev` trước khi chạy `db:setup` / `user:password`.
>
> Có migration mới (thư mục `drizzle/`) → chạy lại `npm run db:setup` (chỉ áp dụng phần còn thiếu, không xoá dữ liệu).

Đăng nhập bằng **SĐT** (hoặc email nếu có) + mật khẩu:

| Vai trò | SĐT | Mật khẩu (trong `.env.local`) |
|---|---|---|
| Super Admin (duy nhất) | `SEED_SUPER_ADMIN_PHONE` (mặc định 0900000001) | `SEED_SUPER_ADMIN_PASSWORD` |
| Sale Admin (test) | 0900000002 | `SEED_STAFF_PASSWORD` |
| Kỹ thuật viên (test) | 0900000003, 0900000004 | `SEED_STAFF_PASSWORD` |

Nhân viên khác do Super Admin tạo ở menu **Nhân viên**. Mỗi người tự đổi mật khẩu ở menu tài khoản → **Đổi mật khẩu**; Super Admin đặt lại được mật khẩu người khác. Đổi mật khẩu từ terminal (tắt `npm run dev` trước):

```bash
npm run user:password -- 0900000001
```

Tạo xong account thì xoá `SEED_*_PASSWORD` khỏi file env (chỉ dùng lúc tạo lần đầu).

## Techstack

| Lớp | Chọn |
|---|---|
| Framework | Next.js 16 (App Router, Server Actions) + TypeScript |
| UI | Tailwind v4 + shadcn/ui (Radix) |
| Auth | Better Auth — đăng nhập SĐT (username plugin) / email + mật khẩu, không cho đăng ký |
| DB | PostgreSQL qua Drizzle ORM. Local: PGlite (nhúng). Production: Neon |
| Validation | Zod — chung 1 schema cho client và server |
| Test | Vitest + PGlite in-memory (chạy migration thật) |

## Deploy (Vercel + Neon)

1. Tạo DB Neon (region Singapore), lấy connection string.
2. Tạo `.env.production.local` (DATABASE_URL + biến SEED_*), chạy `npm run db:setup:prod`.
3. Vercel: import repo, set env `DATABASE_URL`, `BETTER_AUTH_SECRET` (mới), `BETTER_AUTH_URL` (domain thật). Function chạy ở `sin1` (`vercel.json`).

## Phân quyền (SA-102)

| Quyền | Super Admin | Sale Admin | KTV |
|---|---|---|---|
| Quản lý nhân viên, phiên đăng nhập | ✓ | | |
| Quản lý đơn dịch vụ (tạo/sửa/giao việc/đổi trạng thái/mọi Thu-Chi) | ✓ | ✓ | |
| Xem đơn được giao, nhập Thu/Chi của mình | | | ✓ |
| Dashboard tài chính `/tai-chinh` | ✓ | ✓ | |
| Nộp tiền `/nop-tien`: nhận tiền KTV, lập / huỷ phiếu, theo dõi | ✓ | ✓ | |
| Sổ tiền `/so-tien` | mọi KTV | mọi KTV | của mình |

Định nghĩa ở `src/lib/roles.ts`. Menu ẩn theo quyền; trang không có quyền trả **403** (riêng `/tai-chinh`, `/nop-tien` trả **404** để ẩn hoàn toàn), server action trả lỗi `FORBIDDEN`.

## Đơn dịch vụ (EPIC 2)

- **Tạo đơn (SA-201)** — `/don-hang/moi`: nhập SĐT → tự điền khách cũ, địa chỉ, thiết bị đã lưu; khách mới tạo luôn. Mã `DV-YYMMDD-XXXX` (đếm lại mỗi ngày, giờ VN), trạng thái "Mới". `Ctrl + Enter` để lưu.
- **Danh sách (SA-202)** — `/don-hang`: lọc trạng thái, ngày tạo, ngày hẹn, KTV, khu vực, loại dịch vụ, kênh, mức độ, tìm mã/tên/SĐT. Đỏ: quá hạn (ưu tiên), vàng: gấp, vàng nhạt: hẹn hôm nay.
- **Chi tiết (SA-203)**: sửa mọi trường bắt buộc lý do; ghi chú nội bộ; dòng thời gian (ai, lúc nào, đổi gì).
- Địa chỉ đơn luôn bắt buộc. Mọi thao tác tạo/sửa/xoá dữ liệu đều có popup xác nhận (BUG-001).
- **Trạng thái** (chỉ Sale Admin): Mới · Đã giao việc · Hoãn · Hoàn thành · Hủy. Hoãn/Hủy bắt buộc lý do; chuyển Đã giao việc thì chọn 1–2 KTV ngay trong hộp thoại; Hoàn thành cần ≥ 1 khoản Thu và khoá Thu/Chi; mở lại đơn Hoàn thành/Hủy bắt buộc ghi chú. Đơn không bao giờ bị xoá.
- **Giao việc (SA-204)**: 1–2 KTV, không giao khi đã Hoàn thành/Hủy. Đơn "Mới" được giao → tự chuyển "Đã giao việc".
- **KTV (SA-205)**: chỉ thấy đơn được giao (đơn khác trả 404), xem mọi thông tin + ghi chú.
- **Thu/Chi (SA-206)**: nhiều khoản/đơn; Chi bắt buộc ghi chú; từ khoản Thu thứ 2 bắt buộc ghi chú. KTV thấy mọi khoản của đơn nhưng chỉ sửa/xoá khoản mình nhập; Sale Admin sửa mọi khoản. Tổng tiền về: xanh > 0, đỏ < 0.
- **Hình thức Thu (SA-207)**: mỗi khoản Thu bắt buộc chọn *Công nợ* hoặc *Thanh toán trực tiếp* (không có mặc định). Khoản Thu nhập trước SA-207 hiện "chưa chọn hình thức" và phải chọn khi sửa.
- **UI đơn (SA-208)**: Thu/Chi mặc định chỉ xem; mỗi khoản có nút **Sửa** / **Xoá** riêng, sửa 1 khoản mỗi lần và server chỉ ghi đúng khoản đó (không ghi đè khoản khác). Huỷ khi có thay đổi sẽ hỏi lại. SĐT khách/KTV hiện dạng nút có icon điện thoại.

## Tài chính (EPIC 3)

- **Dashboard (SA-301)** — `/tai-chinh`, chỉ Sale Admin + Super Admin.
- Lọc: khoảng ngày (mặc định đầu tháng → hôm nay, có mốc nhanh), KTV phụ trách đơn, khách (tên/SĐT), hình thức Thu. Ngày = ngày ghi nhận khoản Thu/Chi, giờ VN.
- Lọc theo hình thức Thu → chỉ tính khoản Thu của hình thức đó (không tính Chi).
- Tổng quan: Doanh thu (trực tiếp / công nợ), Chi phí, Lợi nhuận gộp + biên, Công nợ phải thu.
- Xu hướng Thu/Chi theo ngày (≤ 62 ngày) hoặc theo tháng; có xem dạng bảng. Khoản khác 0 luôn có cột (cao tối thiểu 3px); nhiều mốc thì cuộn ngang (SA-302).
- Theo người ghi nhận (ai nhập khoản) — cộng lại đúng bằng tổng.
- Theo khách hàng (SA-303): gom mọi đơn của 1 khách (số đơn, Thu trực tiếp/công nợ, Chi, lợi nhuận), Thu nhiều nhất lên đầu, 10 khách/trang; bấm tên khách để lọc cả trang theo khách đó.
- Chi tiết theo đơn: mã đơn (bấm mở popup chi tiết), khách hàng, Thu, hình thức Thu, Chi, lợi nhuận.
- Danh mục loại dịch vụ / thiết bị / kênh: fix cứng ở `src/lib/orders.ts`. Khu vực: danh mục tự tạo ngay trong form.

## Đối soát tiền KTV (EPIC 4)

- **Người cầm tiền (SA-401)**: khoản Thu "Thanh toán trực tiếp" có *người thu*, khoản Chi có *người chi*. KTV nhập → chính KTV; Sale Admin nhập → chọn KTV hoặc **Công ty** (không phải nộp). Thu Công nợ không ai cầm. Quy ước hình thức nào "qua tay KTV" ở `CASH_VIA_TECHNICIAN` (`src/lib/orders.ts`).
- **Phải nộp = Thu trực tiếp KTV giữ − Chi KTV đã ứng** (âm = công ty trả lại KTV).
- **Phiếu nộp tiền (SA-402)** `NT-YYMMDD-XX`: gom **toàn bộ** khoản chưa nộp tính đến lúc nộp (không nộp lẻ / thiếu); có khoản mới hoặc bị sửa trong lúc mở màn hình → từ chối, tải lại. Ai mang tiền đến cũng được; 1 lần xác nhận cho nhiều KTV (mỗi KTV 1 phiếu). Không phụ thuộc trạng thái đơn.
- Khoản đã nộp bị **khoá sửa / xoá** (kể cả khi mở lại đơn). Muốn sửa: huỷ phiếu kèm lý do → khoản trở lại "chưa nộp". Phiếu không bao giờ bị xoá; tạo / huỷ phiếu ghi vào dòng thời gian đơn.
- **Trang Nộp tiền (SA-403/405)** `/nop-tien`: KTV đang giữ tiền + **Đối soát tiền** (nút xác nhận ghi rõ công ty nhận / trả lại KTV) · bảng theo dõi KTV × ngày / tháng / năm (Đủ / Còn giữ / không phát sinh) · lịch sử phiếu (xem, huỷ).
- **Sổ tiền (SA-404)** `/so-tien`: Thu trực tiếp, Chi đã ứng, Đã nộp, **Đang giữ** (mọi thời điểm), từng khoản kèm trạng thái, phiếu nộp. KTV chỉ xem của mình.
- Trang đơn hiện người cầm tiền + "Đã nộp NT-… / Chưa nộp"; dashboard tài chính có ô "KTV đang giữ" (SA-406).
- **Hạn nộp**: đã build (`remitDueAt` — hết ngày ghi nhận khoản, giờ VN) nhưng **tắt**. Bật: `REMIT_DEADLINE_ENABLED = true` trong `src/lib/orders.ts` → khoản quá hạn hiện "Quá hạn nộp".
- Dữ liệu cũ khi migrate: khoản do KTV nhập → KTV đó đang cầm tiền; do Sale Admin nhập → Công ty.

## Bảo mật

- Mọi trang / server action đọc phiên thật từ DB (không tin cookie), kiểm tra vai trò ở server.
- Chặn đăng ký và các endpoint tự sửa hồ sơ/email/khôi phục mật khẩu của Better Auth (`disabledPaths`).
- Sai mật khẩu 5 lần liên tiếp → khoá tạm 15 phút (theo tài khoản) + giới hạn 10 lần/phút theo IP.
- Tài khoản bị khoá: mọi phiên bị xoá ngay; báo "vô hiệu hoá" chỉ khi nhập đúng mật khẩu (không lộ trạng thái).
- "Ghi nhớ đăng nhập": phiên 30 ngày; không chọn: cookie phiên trình duyệt + hết hạn sau 8 giờ không hoạt động.
- Chỉ đúng 1 Super Admin (unique index trong DB). Mật khẩu hash scrypt; cookie httpOnly.
- Tiền lưu `bigint` VND, validate ở server + CHECK constraint trong DB.
- Security headers (X-Frame-Options, nosniff...). `.env*` và `.data/` không commit.

## Hoãn / làm sau

- Ảnh đại diện nhân viên (SA-103) — chưa chọn kho ảnh (đề xuất Cloudflare R2).
- Test giao diện tự động (Playwright).
- Đăng nhập trên link preview của Vercel (`BETTER_AUTH_URL` chỉ trỏ domain chính).
- Báo giá, thanh toán, bảo hành, nút "Lưu & xếp lịch" (SA-201/203) — chưa có ticket mô tả.
- Màn hình Super Admin cấu hình danh mục (loại dịch vụ, thiết bị, kênh).
- Theo dõi thu hồi công nợ (đánh dấu khoản công nợ đã thu), xuất Excel/CSV báo cáo tài chính (SA-301).
- EPIC 4: bật hạn nộp (`REMIT_DEADLINE_ENABLED`), nhắc KTV chưa nộp, xuất Excel phiếu nộp, thêm hình thức "CK vào TK công ty" (không phải nộp — sửa `CASH_VIA_TECHNICIAN` + CHECK `money_line_holder_check`).

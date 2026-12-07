# Web App Quản lý dành cho Công ty dịch vụ sửa chữa

Web app hỗ trợ quản lý đầu việc, quản lý nguồn tiền, etc dành cho Công ty cung cấp dịch vụ (sửa chữa, etc)

## Chạy local (demo)

```bash
npm install
cp .env.example .env.local   # điền BETTER_AUTH_SECRET + 2 password test
npm run db:setup             # migration + tạo account test (admin / user)
npm run dev                  # http://localhost:3000
```

> PGlite chỉ cho 1 process mở DB: tắt `npm run dev` trước khi chạy `db:setup`.

Account test: `admin` (Admin), `user01`, `user02` (Employee). Password nằm trong `.env.local` (`SEED_ADMIN_PASSWORD`, `SEED_EMPLOYEE_PASSWORD`).

Đổi mật khẩu (chưa có Admin portal), tắt `npm run dev` trước:

```bash
npm run user:password -- admin    # hoặc user01, user02...
```

Nhập mật khẩu mới 2 lần (ẩn, ≥ 8 ký tự). Mọi phiên đăng nhập cũ của account đó bị đăng xuất. Đổi xong nên xoá `SEED_*_PASSWORD` cũ khỏi `.env.local` (chỉ dùng lúc tạo account lần đầu).

## Techstack

| Lớp | Chọn |
|---|---|
| Framework | Next.js 16 (App Router, Server Actions) + TypeScript |
| UI | Tailwind v4 + shadcn/ui (Radix) |
| Auth | Better Auth — username/password, plugin `admin` (role), không cho đăng ký |
| DB | PostgreSQL qua Drizzle ORM. Local: PGlite (nhúng). Production: Neon |
| Validation | Zod — chung 1 schema cho client và server |

## Đổi sang Postgres thật (Neon) / deploy Vercel

1. Tạo DB trên Neon, lấy connection string.
2. `DATABASE_URL=postgres://... npm run db:setup` (kèm env password test).
3. Vercel: import repo, set env `DATABASE_URL`, `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL` (domain thật).

Không cần sửa code.

## Bảo mật

- Mọi server action check session từ DB và role (`admin` / `employee`) ở server. Employee chỉ đọc/sửa yêu cầu được giao (trả 404 cho yêu cầu khác).
- Chặn đăng ký. Login rate-limit 5 lần/phút, lưu trong DB.
- Password hash (scrypt), session cookie httpOnly, hết hạn 12h.
- Tiền lưu `bigint` VND, không dùng số thực. Validate ở server + CHECK constraint trong DB.
- Audit: lưu người tạo/sửa + thời gian cho mỗi bản ghi.
- Security headers (X-Frame-Options, nosniff...). `.env*` và `.data/` không commit.

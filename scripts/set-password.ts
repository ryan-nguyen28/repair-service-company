/**
 * Đổi mật khẩu 1 tài khoản (theo SĐT) từ terminal.
 *   npm run user:password -- <SĐT>   (vd 0900000001)
 * Mật khẩu nhập ẩn (không hiện, không lưu vào shell history).
 * Sau khi đổi: mọi phiên đăng nhập cũ của account đó bị đăng xuất.
 *
 * Lưu ý PGlite: tắt `npm run dev` trước khi chạy (PGlite chỉ cho 1 process mở DB).
 */
import { createInterface } from "node:readline";
import { Writable } from "node:stream";
import { and, eq } from "drizzle-orm";
import { hashPassword } from "better-auth/crypto";
import { createDb } from "../src/db/client";
import { account, session, user } from "../src/db/schema";
import { normalizePhone } from "../src/lib/phone";

const MIN_LEN = 8; // khớp minPasswordLength trong src/lib/auth.ts
const MAX_LEN = 128;

function askHidden(question: string): Promise<string> {
  let muted = false;
  const output = new Writable({
    write(chunk, _enc, cb) {
      if (!muted) process.stdout.write(chunk);
      cb();
    },
  });
  const rl = createInterface({ input: process.stdin, output, terminal: true });
  return new Promise((resolve) => {
    rl.question(question, (answer) => {
      rl.close();
      process.stdout.write("\n");
      resolve(answer);
    });
    muted = true;
  });
}

async function main() {
  const username = normalizePhone(process.argv[2] ?? "");
  if (!username) {
    console.error("Cách dùng: npm run user:password -- <SĐT>");
    process.exit(1);
  }

  const db = createDb();
  const u = await db.query.user.findFirst({ where: eq(user.username, username) });
  if (!u) {
    console.error(`Không tìm thấy account "${username}"`);
    process.exit(1);
  }

  const pw = await askHidden(`Mật khẩu mới cho ${username} (${u.role}): `);
  if (pw.length < MIN_LEN || pw.length > MAX_LEN) {
    console.error(`Mật khẩu phải dài ${MIN_LEN}–${MAX_LEN} ký tự`);
    process.exit(1);
  }
  const again = await askHidden("Nhập lại: ");
  if (pw !== again) {
    console.error("Hai lần nhập không khớp");
    process.exit(1);
  }

  const hash = await hashPassword(pw);
  await db.transaction(async (tx) => {
    const updated = await tx
      .update(account)
      .set({ password: hash, updatedAt: new Date() })
      .where(and(eq(account.userId, u.id), eq(account.providerId, "credential")))
      .returning({ id: account.id });
    if (updated.length === 0) throw new Error("Account không có đăng nhập bằng mật khẩu");
    await tx.update(user).set({ failedLoginCount: 0, lockedUntil: null }).where(eq(user.id, u.id));
    await tx.delete(session).where(eq(session.userId, u.id));
  });

  console.log(`✓ Đã đổi mật khẩu ${username}. Các phiên đăng nhập cũ đã bị đăng xuất.`);
  process.exit(0);
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});

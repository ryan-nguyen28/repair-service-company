import "server-only";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { APIError, createAuthMiddleware, isAPIError } from "better-auth/api";
import { nextCookies } from "better-auth/next-js";
import { username } from "better-auth/plugins";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import * as schema from "@/db/schema";
import {
  REMEMBER_SECONDS,
  applySessionPolicy,
  findLoginUser,
  lockMinutesLeft,
  recordLoginFailure,
  recordLoginSuccess,
} from "@/server/auth/login-policy";

const SIGN_IN_PATHS = new Set(["/sign-in/username", "/sign-in/email"]);

export const AUTH_ERROR = {
  LOCKED: "ACCOUNT_LOCKED",
  DISABLED: "ACCOUNT_DISABLED",
} as const;

function identifierOf(body: unknown): string | null {
  const b = body as { username?: unknown; email?: unknown } | undefined;
  const v = b?.username ?? b?.email;
  return typeof v === "string" ? v : null;
}

export const auth = betterAuth({
  appName: "Quản Lý Công Việc",
  database: drizzleAdapter(db, { provider: "pg", schema }),
  emailAndPassword: {
    enabled: true,
    // Không có đăng ký: tài khoản chỉ do Super Admin tạo (SA-102/103)
    disableSignUp: true,
    minPasswordLength: 8,
    maxPasswordLength: 128,
  },
  session: {
    expiresIn: REMEMBER_SECONDS,
    updateAge: 24 * 60 * 60,
  },
  // Chặn mọi endpoint tự sửa hồ sơ / khôi phục qua email: chỉ Super Admin quản lý tài khoản
  disabledPaths: [
    "/sign-up/email",
    "/update-user",
    "/change-email",
    "/delete-user",
    "/request-password-reset",
    "/reset-password",
    "/verify-email",
    "/send-verification-email",
    "/is-username-available",
    "/link-social",
    "/unlink-account",
    "/list-accounts",
  ],
  rateLimit: {
    enabled: true,
    storage: "database",
    window: 60,
    max: 100,
    customRules: {
      "/sign-in/username": { window: 60, max: 10 },
      "/sign-in/email": { window: 60, max: 10 },
      "/change-password": { window: 60, max: 5 },
    },
  },
  databaseHooks: {
    session: {
      create: {
        // Chạy SAU khi mật khẩu đã đúng → báo "bị vô hiệu hoá" không làm lộ tài khoản tồn tại
        before: async (s) => {
          const [u] = await db
            .select({ banned: schema.user.banned })
            .from(schema.user)
            .where(eq(schema.user.id, s.userId));
          if (!u || u.banned) {
            throw new APIError("FORBIDDEN", {
              code: AUTH_ERROR.DISABLED,
              message: "Tài khoản đã bị vô hiệu hoá. Vui lòng liên hệ quản trị viên.",
            });
          }
        },
      },
    },
  },
  hooks: {
    before: createAuthMiddleware(async (ctx) => {
      if (!SIGN_IN_PATHS.has(ctx.path)) return;
      const identifier = identifierOf(ctx.body);
      if (!identifier) return;
      const u = await findLoginUser(db, identifier);
      const minutes = lockMinutesLeft(u?.lockedUntil ?? null, new Date());
      if (minutes > 0) {
        throw new APIError("FORBIDDEN", {
          code: AUTH_ERROR.LOCKED,
          message: `Đăng nhập tạm khoá do nhập sai nhiều lần. Thử lại sau ${minutes} phút.`,
        });
      }
    }),
    after: createAuthMiddleware(async (ctx) => {
      const returned = ctx.context.returned;
      const failed = isAPIError(returned);

      if (SIGN_IN_PATHS.has(ctx.path)) {
        const identifier = identifierOf(ctx.body);
        const u = identifier ? await findLoginUser(db, identifier) : null;
        if (u && failed && returned.statusCode === 401) await recordLoginFailure(db, u.id, new Date());
        if (u && !failed) await recordLoginSuccess(db, u.id);
      }

      const newSession = ctx.context.newSession;
      if (newSession && !failed) {
        const rememberMe = SIGN_IN_PATHS.has(ctx.path)
          ? (ctx.body as { rememberMe?: boolean })?.rememberMe !== false
          : !(await ctx.getSignedCookie(ctx.context.authCookies.dontRememberToken.name, ctx.context.secret));
        await applySessionPolicy(db, newSession.session.id, rememberMe, new Date());
      }
    }),
  },
  plugins: [
    username({
      // username = SĐT đã chuẩn hoá
      usernameValidator: (u) => /^0\d{9}$/.test(u),
      minUsernameLength: 10,
      maxUsernameLength: 10,
    }),
    nextCookies(), // phải đứng cuối
  ],
});

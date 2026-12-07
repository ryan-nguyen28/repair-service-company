import { NextResponse, type NextRequest } from "next/server";
import { getSessionCookie } from "better-auth/cookies";

/**
 * Kiểm tra nhanh (optimistic) bằng cookie để redirect sớm.
 * Kiểm tra quyền thật nằm ở server (layout + server action).
 */
export function proxy(request: NextRequest) {
  const hasSession = Boolean(getSessionCookie(request));
  const isLogin = request.nextUrl.pathname === "/login";

  // Không redirect /login → / ở đây: cookie có thể đã hết hạn (gây loop).
  // Trang /login tự kiểm tra session thật.
  if (!hasSession && !isLogin) {
    return NextResponse.redirect(new URL("/login", request.url));
  }
  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!api/auth|_next/static|_next/image|favicon.ico|.*\\.(?:png|svg|ico|jpg|webp)$).*)"],
};

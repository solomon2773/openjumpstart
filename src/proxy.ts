import { getSessionCookie } from "better-auth/cookies";
import { type NextRequest, NextResponse } from "next/server";
import { COOKIE_PREFIX } from "@/lib/auth/constants";

/**
 * A quick first check for the admin area: a visitor with no session cookie
 * is sent straight to the sign-in page.
 *
 * This only looks at whether a cookie is present. It is a convenience, not
 * the protection. Every admin page and every action checks the real session
 * and the person's permission level in the database.
 */
export function proxy(request: NextRequest) {
  if (!getSessionCookie(request, { cookiePrefix: COOKIE_PREFIX })) {
    return NextResponse.redirect(new URL("/sign-in", request.url));
  }
  return NextResponse.next();
}

export const config = {
  matcher: ["/admin/:path*"],
};

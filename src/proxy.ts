import { getSessionCookie } from "better-auth/cookies";
import { type NextRequest, NextResponse } from "next/server";
import { COOKIE_PREFIX } from "@/lib/auth/constants";

/**
 * Two small jobs before a request reaches a page. First, addresses ending
 * in ".md" are answered with the plain Markdown version of the page.
 * Second, a quick first check for the admin area: a visitor with no session cookie
 * is sent straight to the sign-in page.
 *
 * This only looks at whether a cookie is present. It is a convenience, not
 * the protection. Every admin page and every action checks the real session
 * and the person's permission level in the database.
 */
export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  // "/about.md" is the plain Markdown version of "/about", for AI assistants.
  if (pathname.endsWith(".md") && !pathname.startsWith("/admin")) {
    const target = new URL("/api/markdown", request.url);
    target.searchParams.set("path", pathname.slice(1, -3));
    return NextResponse.rewrite(target);
  }
  if (!getSessionCookie(request, { cookiePrefix: COOKIE_PREFIX })) {
    return NextResponse.redirect(new URL("/sign-in", request.url));
  }
  return NextResponse.next();
}

export const config = {
  matcher: ["/admin/:path*", "/((?!api/|_next/|media/).*)\\.md"],
};

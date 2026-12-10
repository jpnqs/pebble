import { getSessionCookie } from "better-auth/cookies";
import { NextResponse, type NextRequest } from "next/server";

const AUTH_PAGES = ["/sign-in", "/sign-up", "/forgot-password", "/reset-password"];

/**
 * Optimistic redirect based on the presence of the session cookie only.
 * Real authorization happens server-side via `requireUser()`.
 */
export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const hasSession = Boolean(getSessionCookie(request));
  const isAuthPage = AUTH_PAGES.some((p) => pathname.startsWith(p));

  if (!hasSession && !isAuthPage) {
    const url = new URL("/sign-in", request.url);
    if (pathname !== "/") url.searchParams.set("next", pathname);
    return NextResponse.redirect(url);
  }
  if (hasSession && isAuthPage && !pathname.startsWith("/reset-password")) {
    return NextResponse.redirect(new URL("/today", request.url));
  }
  return NextResponse.next();
}

export const config = {
  // Everything except API routes, Next internals, static files and the public PWA/icon routes
  // (manifest.webmanifest, /icons/*.png, /apple-icon) that browsers fetch without a session.
  matcher: [
    "/((?!api|_next/static|_next/image|favicon.ico|manifest.webmanifest|apple-icon|icons/|.*\\.(?:svg|png|jpg|ico|webmanifest)$).*)",
  ],
};

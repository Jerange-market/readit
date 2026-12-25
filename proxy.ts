import { NextResponse, type NextRequest } from "next/server";

const OPEN_PATHS = [
  "/login",
  "/signup",
  "/forgot-password",
  "/reset-password",
  "/auth/callback",
  "/terms",
  "/privacy",
];

const ASSET_PATTERN = /\.(?:png|jpe?g|webp|svg|ico|gif|txt|xml|json|webmanifest|woff2?)$/i;

export function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  if (
    pathname.startsWith("/api")
    || pathname.startsWith("/_next")
    || ASSET_PATTERN.test(pathname)
    || OPEN_PATHS.some((path) => pathname === path || pathname.startsWith(`${path}/`))
  ) {
    return NextResponse.next();
  }

  if (request.cookies.get("readit-auth")?.value !== "1") {
    const loginUrl = new URL("/login", request.url);
    loginUrl.searchParams.set("next", `${pathname}${search}`);
    return NextResponse.redirect(loginUrl);
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!api|_next/static|_next/image|favicon.ico|.*\\.webmanifest$).*)"],
};

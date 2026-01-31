import { NextResponse, type NextRequest } from "next/server";
import { isAllowed, isPublicPath } from "@/lib/routeAccess";
import { roles, type Role } from "@/lib/roles";

const ROLE_COOKIE = "bemore_role";

function getRoleFromCookie(req: NextRequest): Role | null {
  const raw = req.cookies.get(ROLE_COOKIE)?.value;
  if (!raw) return null;
  return (roles as readonly string[]).includes(raw) ? (raw as Role) : null;
}

export function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;

  // Allow Next internals and static assets.
  if (
    pathname.startsWith("/_next") ||
    pathname.startsWith("/favicon") ||
    pathname.startsWith("/api")
  ) {
    return NextResponse.next();
  }

  if (isPublicPath(pathname)) {
    return NextResponse.next();
  }

  const role = getRoleFromCookie(req);
  if (!role) {
    const url = req.nextUrl.clone();
    url.pathname = "/login";
    url.searchParams.set("next", pathname);
    return NextResponse.redirect(url);
  }

  if (!isAllowed(pathname, role)) {
    const url = req.nextUrl.clone();
    url.pathname = "/forbidden";
    return NextResponse.rewrite(url);
  }

  return NextResponse.next();
}

export function proxy(req: NextRequest) {
  return middleware(req);
}

export default proxy;

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};

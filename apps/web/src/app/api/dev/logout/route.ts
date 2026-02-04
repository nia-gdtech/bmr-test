import { NextResponse, type NextRequest } from "next/server";

const ROLE_COOKIE = "bemore_role";
const BRANCH_COOKIE = "bemore_branch";

export async function GET(req: NextRequest) {
  const url = new URL(req.url);
  const nextParam = url.searchParams.get("next") ?? "/login";

  const redirectUrl = new URL(nextParam, url.origin);
  const res = NextResponse.redirect(redirectUrl);

  res.cookies.set(ROLE_COOKIE, "", {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    expires: new Date(0),
    secure: false,
  });

  res.cookies.set(BRANCH_COOKIE, "", {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    expires: new Date(0),
    secure: false,
  });

  return res;
}

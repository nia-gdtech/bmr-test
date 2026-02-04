import { NextResponse, type NextRequest } from "next/server";
import { prisma } from "@/lib/db";
import { roles, type Role } from "@/lib/roles";

const ROLE_COOKIE = "bemore_role";
const BRANCH_COOKIE = "bemore_branch";

function isValidRole(raw: string | null): raw is Role {
  return !!raw && (roles as readonly string[]).includes(raw);
}

export async function GET(req: NextRequest) {
  if (process.env.NODE_ENV === "production") {
    return NextResponse.json(
      { error: "Not available in production" },
      { status: 404 },
    );
  }

  const url = new URL(req.url);
  const roleParam = url.searchParams.get("role");
  const nextParam = url.searchParams.get("next") ?? "/customers";

  if (!isValidRole(roleParam)) {
    return NextResponse.json(
      { error: "Invalid role", allowed: roles },
      { status: 400 },
    );
  }

  let branchId: string | null = null;
  if (roleParam === "cs" || roleParam === "trainer") {
    const branchIdParam = (url.searchParams.get("branchId") ?? "").trim();
    const branchParam = (url.searchParams.get("branch") ?? "").trim(); // code or name

    if (branchIdParam) {
      const exists = await prisma.branch.findUnique({
        where: { id: branchIdParam },
        select: { id: true },
      });
      branchId = exists?.id ?? null;
    } else if (branchParam) {
      const byCodeOrName = await prisma.branch.findFirst({
        where: {
          status: "active",
          OR: [
            { code: { equals: branchParam, mode: "insensitive" } },
            { name: { equals: branchParam, mode: "insensitive" } },
          ],
        },
        select: { id: true },
      });
      branchId = byCodeOrName?.id ?? null;
    }

    if (!branchId) {
      const fallback = await prisma.branch.findFirst({
        where: { status: "active" },
        orderBy: { name: "asc" },
        select: { id: true },
      });
      branchId = fallback?.id ?? null;
    }

    if (!branchId) {
      return NextResponse.json(
        { error: "No active branch found" },
        { status: 400 },
      );
    }
  }

  const redirectUrl = new URL(nextParam, url.origin);
  const res = NextResponse.redirect(redirectUrl);

  res.cookies.set(ROLE_COOKIE, roleParam, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    secure: false,
  });

  if (branchId) {
    res.cookies.set(BRANCH_COOKIE, branchId, {
      httpOnly: true,
      sameSite: "lax",
      path: "/",
      secure: false,
    });
  } else {
    res.cookies.set(BRANCH_COOKIE, "", {
      httpOnly: true,
      sameSite: "lax",
      path: "/",
      expires: new Date(0),
      secure: false,
    });
  }

  return res;
}

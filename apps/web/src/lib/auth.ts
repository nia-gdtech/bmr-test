import { cookies } from "next/headers";
import type { Role } from "@/lib/roles";
import { roles } from "@/lib/roles";

const ROLE_COOKIE = "bemore_role";
const BRANCH_COOKIE = "bemore_branch";

export async function getRole(): Promise<Role | null> {
  const cookieStore = await cookies();
  const raw = cookieStore.get(ROLE_COOKIE)?.value;
  if (!raw) return null;
  return (roles as readonly string[]).includes(raw) ? (raw as Role) : null;
}

export async function setRole(role: Role) {
  const cookieStore = await cookies();
  cookieStore.set(ROLE_COOKIE, role, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    // NOTE: secure should be enabled in production behind HTTPS.
    secure: false,
  });
}

export async function getBranchId(): Promise<string | null> {
  const cookieStore = await cookies();
  const raw = cookieStore.get(BRANCH_COOKIE)?.value;
  const value = raw ? raw.trim() : "";
  return value ? value : null;
}

export async function setBranchId(branchId: string | null) {
  const cookieStore = await cookies();
  const value = branchId ? branchId.trim() : "";

  if (!value) {
    cookieStore.set(BRANCH_COOKIE, "", {
      httpOnly: true,
      sameSite: "lax",
      path: "/",
      expires: new Date(0),
      secure: false,
    });
    return;
  }

  cookieStore.set(BRANCH_COOKIE, value, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    secure: false,
  });
}

export async function clearRole() {
  const cookieStore = await cookies();
  cookieStore.set(ROLE_COOKIE, "", {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    expires: new Date(0),
    secure: false,
  });
}

export async function clearBranchId() {
  await setBranchId(null);
}

export async function requireRole(): Promise<Role> {
  const role = await getRole();
  if (!role) {
    throw new Error("UNAUTHENTICATED");
  }
  return role;
}

export async function requireBranchId(): Promise<string> {
  const branchId = await getBranchId();
  if (!branchId) throw new Error("BRANCH_NOT_SELECTED");
  return branchId;
}

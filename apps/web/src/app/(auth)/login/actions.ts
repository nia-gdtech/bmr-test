"use server";

import { redirect } from "next/navigation";
import { clearBranchId, clearRole, setBranchId, setRole } from "@/lib/auth";
import type { Role } from "@/lib/roles";
import { roles } from "@/lib/roles";
import { isAllowed } from "@/lib/routeAccess";

export async function loginAction(formData: FormData) {
  const role = String(formData.get("role") ?? "");
  const nextPath = String(formData.get("next") ?? "");
  const branchId = String(formData.get("branchId") ?? "").trim();

  if ((roles as readonly string[]).includes(role)) {
    await setRole(role as Role);

    // Branch is required for CS and Trainer (branch-scoped views).
    if (role === "cs" || role === "trainer") {
      if (!branchId) {
        redirect("/login");
      }
      await setBranchId(branchId);
    } else {
      await setBranchId(null);
    }

    const defaultNext = "/scheduling";
    const candidate = nextPath.startsWith("/") ? nextPath : "";
    const candidatePath = candidate.split("?")[0]?.split("#")[0] ?? "";
    const safeNext =
      candidate && candidatePath && isAllowed(candidatePath, role as Role)
        ? candidate
        : defaultNext;
    redirect(safeNext);
  }

  // fallback
  redirect("/login");
}

export async function logoutAction() {
  await clearRole();
  await clearBranchId();
  redirect("/login");
}

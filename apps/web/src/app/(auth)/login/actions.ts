"use server";

import { redirect } from "next/navigation";
import { clearBranchId, clearRole, setBranchId, setRole } from "@/lib/auth";
import type { Role } from "@/lib/roles";
import { roles } from "@/lib/roles";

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

    redirect(nextPath.startsWith("/") ? nextPath : "/scheduling");
  }

  // fallback
  redirect("/login");
}

export async function logoutAction() {
  await clearRole();
  await clearBranchId();
  redirect("/login");
}

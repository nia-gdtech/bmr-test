"use server";

import { redirect } from "next/navigation";
import { clearRole, setRole } from "@/lib/auth";
import type { Role } from "@/lib/roles";
import { roles } from "@/lib/roles";

export async function loginAction(formData: FormData) {
  const role = String(formData.get("role") ?? "");
  const nextPath = String(formData.get("next") ?? "");

  if ((roles as readonly string[]).includes(role)) {
    await setRole(role as Role);
    redirect(nextPath.startsWith("/") ? nextPath : "/dashboard");
  }

  // fallback
  redirect("/login");
}

export async function logoutAction() {
  await clearRole();
  redirect("/login");
}

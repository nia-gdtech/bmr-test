"use server";

import { prisma } from "@/lib/db";
import { redirect } from "next/navigation";

export async function createBranchAction(formData: FormData) {
  const name = String(formData.get("name") ?? "").trim();
  const codeRaw = String(formData.get("code") ?? "").trim();
  const code = codeRaw ? codeRaw.toUpperCase().replace(/\s+/g, "") : null;
  if (!name) redirect("/settings/branches?error=missing_name");

  await prisma.branch.create({
    data: {
      name,
      code,
      status: "active",
    },
  });

  redirect("/settings/branches");
}

export async function updateBranchCodeAction(branchId: string, formData: FormData) {
  const codeRaw = String(formData.get("code") ?? "").trim();
  const code = codeRaw ? codeRaw.toUpperCase().replace(/\s+/g, "") : null;
  if (!branchId) redirect("/settings/branches?error=missing_branch");

  await prisma.branch.update({
    where: { id: branchId },
    data: { code },
  });

  redirect("/settings/branches");
}

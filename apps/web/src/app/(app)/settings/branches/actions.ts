"use server";

import { prisma } from "@/lib/db";
import { redirect } from "next/navigation";

const ALLOWED_BRANCH_CODES = new Set(["KG", "PI", "PIK"]);

function normalizeBranchCodeFromForm(value: unknown): string | null {
  const raw = String(value ?? "")
    .trim()
    .toUpperCase()
    .replace(/\s+/g, "");
  if (!raw) return null;
  return raw;
}

export async function createBranchAction(formData: FormData) {
  const code =
    normalizeBranchCodeFromForm(formData.get("code")) ??
    normalizeBranchCodeFromForm(formData.get("name"));
  if (!code) redirect("/settings/branches?error=missing_branch_code");
  if (!ALLOWED_BRANCH_CODES.has(code)) {
    redirect("/settings/branches?error=invalid_branch_code");
  }

  await prisma.branch.upsert({
    where: { name: code },
    create: { name: code, code, status: "active" },
    update: { name: code, code, status: "active" },
  });

  redirect("/settings/branches");
}

export async function updateBranchCodeAction(
  branchId: string,
  formData: FormData,
) {
  const code = normalizeBranchCodeFromForm(formData.get("code"));
  if (!branchId) redirect("/settings/branches?error=missing_branch");
  if (!code) redirect("/settings/branches?error=missing_branch_code");
  if (!ALLOWED_BRANCH_CODES.has(code)) {
    redirect("/settings/branches?error=invalid_branch_code");
  }

  await prisma.branch.update({
    where: { id: branchId },
    data: { name: code, code },
  });

  redirect("/settings/branches");
}

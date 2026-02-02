"use server";

import { prisma } from "@/lib/db";
import { getRole } from "@/lib/auth";
import { redirect } from "next/navigation";

function getErrorSlug(err: unknown): string {
  const code =
    typeof err === "object" && err && "code" in err &&
    typeof (err as { code?: unknown }).code === "string"
      ? (err as { code: string }).code
      : null;

  if (code === "P2002") return "duplicate";
  return "unknown";
}

async function requireAdmin() {
  const role = await getRole();
  if (role !== "admin") redirect("/forbidden");
}

function normalizeBranchCodeFromForm(value: unknown): string | null {
  const raw = String(value ?? "")
    .trim()
    .toUpperCase()
    .replace(/\s+/g, "");
  if (!raw) return null;
  return raw;
}

function normalizeBranchNameFromForm(value: unknown): string | null {
  const raw = String(value ?? "").trim();
  if (!raw) return null;
  return raw;
}

function isValidBranchCode(code: string): boolean {
  // Short, human-friendly identifier (e.g. KG, PI, PIK, BSD, etc)
  return /^[A-Z0-9]{1,10}$/.test(code);
}

export async function createBranchAction(formData: FormData) {
  await requireAdmin();

  const name = normalizeBranchNameFromForm(formData.get("name"));
  const code = normalizeBranchCodeFromForm(formData.get("code"));
  const statusRaw = String(formData.get("status") ?? "active").trim();
  const status = statusRaw === "inactive" ? "inactive" : "active";

  if (!name) redirect("/settings/branches?error=missing_branch_name");
  if (name.length > 120) redirect("/settings/branches?error=invalid_branch_name");
  if (code && !isValidBranchCode(code)) {
    redirect("/settings/branches?error=invalid_branch_code");
  }

  try {
    await prisma.branch.upsert({
      where: { name },
      create: { name, code, status },
      update: { code, status },
    });
  } catch (err) {
    redirect(`/settings/branches?error=${encodeURIComponent(getErrorSlug(err))}`);
  }

  redirect("/settings/branches");
}

export async function updateBranchCodeAction(
  branchId: string,
  formData: FormData,
) {
  await requireAdmin();

  const code = normalizeBranchCodeFromForm(formData.get("code"));
  if (!branchId) redirect("/settings/branches?error=missing_branch");

  if (code && !isValidBranchCode(code)) {
    redirect("/settings/branches?error=invalid_branch_code");
  }

  try {
    await prisma.branch.update({
      where: { id: branchId },
      data: { code: code ? code : null },
    });
  } catch (err) {
    redirect(`/settings/branches?error=${encodeURIComponent(getErrorSlug(err))}`);
  }

  redirect("/settings/branches");
}

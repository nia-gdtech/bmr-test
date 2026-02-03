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
  if (code === "P2003") return "in_use";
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

function normalizeBranchColorFromForm(value: unknown): string | null {
  const raw = String(value ?? "").trim();
  if (!raw) return null;
  return raw.toUpperCase();
}

function isValidBranchCode(code: string): boolean {
  // Short, human-friendly identifier (e.g. KG, PI, PIK, BSD, etc)
  return /^[A-Z0-9]{1,10}$/.test(code);
}

function isValidBranchColor(color: string): boolean {
  // CSS hex color like #RRGGBB
  return /^#[0-9A-F]{6}$/.test(color);
}

const DEFAULT_BRANCH_COLOR = "#E5E7EB";

const BRANCH_DEFAULT_COLORS: Record<string, string> = {
  PIK: "#EA9999",
  KG: "#FFD966",
  PI: "#9FC5E8",
};

export async function createBranchAction(formData: FormData) {
  await requireAdmin();

  const name = normalizeBranchNameFromForm(formData.get("name"));
  const code = normalizeBranchCodeFromForm(formData.get("code"));
  const color = normalizeBranchColorFromForm(formData.get("color"));
  const statusRaw = String(formData.get("status") ?? "active").trim();
  const status = statusRaw === "inactive" ? "inactive" : "active";

  if (!name) redirect("/settings/branches?error=missing_branch_name");
  if (name.length > 120) redirect("/settings/branches?error=invalid_branch_name");
  if (code && !isValidBranchCode(code)) {
    redirect("/settings/branches?error=invalid_branch_code");
  }
  if (color && !isValidBranchColor(color)) {
    redirect("/settings/branches?error=invalid_branch_color");
  }

  // Use provided color or default
  const effectiveColor =
    color && isValidBranchColor(color)
      ? color
      : (code && BRANCH_DEFAULT_COLORS[code])
        ? BRANCH_DEFAULT_COLORS[code]
        : DEFAULT_BRANCH_COLOR;

  try {
    await prisma.branch.create({
      data: { name, code, color: effectiveColor, status },
    });
  } catch (err) {
    redirect(`/settings/branches?error=${encodeURIComponent(getErrorSlug(err))}`);
  }

  redirect("/settings/branches?success=created");
}

export async function updateBranchAction(branchId: string, formData: FormData) {
  await requireAdmin();

  const name = normalizeBranchNameFromForm(formData.get("name"));
  const code = normalizeBranchCodeFromForm(formData.get("code"));
  const color = normalizeBranchColorFromForm(formData.get("color"));
  const statusRaw = String(formData.get("status") ?? "active").trim();
  const status = statusRaw === "inactive" ? "inactive" : "active";

  if (!branchId) redirect("/settings/branches?error=missing_branch");
  if (!name) redirect("/settings/branches?error=missing_branch_name");
  if (name.length > 120) redirect("/settings/branches?error=invalid_branch_name");
  if (code && !isValidBranchCode(code)) {
    redirect("/settings/branches?error=invalid_branch_code");
  }
  if (color && !isValidBranchColor(color)) {
    redirect("/settings/branches?error=invalid_branch_color");
  }

  // Use provided color or keep existing (no auto-suggestion)
  const effectiveColor = color && isValidBranchColor(color) ? color : null;

  try {
    await prisma.branch.update({
      where: { id: branchId },
      data: {
        name,
        code: code ? code : null,
        ...(effectiveColor ? { color: effectiveColor } : {}),
        status,
      },
    });
  } catch (err) {
    redirect(`/settings/branches?error=${encodeURIComponent(getErrorSlug(err))}`);
  }

  redirect("/settings/branches?success=updated");
}

export async function deleteBranchAction(branchId: string) {
  await requireAdmin();
  if (!branchId) redirect("/settings/branches?error=missing_branch");

  try {
    await prisma.branch.delete({ where: { id: branchId } });
  } catch (err) {
    redirect(`/settings/branches?error=${encodeURIComponent(getErrorSlug(err))}`);
  }

  redirect("/settings/branches?success=deleted");
}

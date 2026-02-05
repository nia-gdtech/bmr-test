"use server";

import { prisma } from "@/lib/db";
import { recomputeCustomerGlobalStatus } from "@/lib/customerStatus";
import { redirect } from "next/navigation";
import { requireRole } from "@/lib/auth";
import { can } from "@/lib/permissions";

function parseOptionalDate(value: FormDataEntryValue | null): Date | null {
  if (!value) return null;
  const s = String(value).trim();
  if (!s) return null;
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? null : d;
}

export async function createMembershipAction(formData: FormData) {
  const role = await requireRole();
  if (!can(role, "memberships.manage")) {
    redirect("/memberships?error=forbidden");
  }
  const customerId = String(formData.get("customerId") ?? "").trim();
  const branchId = String(formData.get("branchId") ?? "").trim() || null;
  const statusRaw = String(formData.get("status") ?? "active").trim();
  const notes = String(formData.get("notes") ?? "").trim() || null;

  if (!customerId) redirect("/memberships?error=missing_customer");

  const allowed = new Set(["active", "inactive", "withdrawn", "notRenewed"]);
  const status = allowed.has(statusRaw) ? statusRaw : "active";

  const membership = await prisma.membership.create({
    data: {
      customerId,
      branchId,
      status: status as "active" | "inactive" | "withdrawn" | "notRenewed",
      notes,
    },
  });

  // Recompute customer global status after membership change
  await recomputeCustomerGlobalStatus(prisma, membership.customerId);

  redirect("/memberships");
}

export async function updateMembershipAction(
  membershipId: string,
  formData: FormData,
) {
  const role = await requireRole();
  if (!can(role, "memberships.manage")) {
    redirect("/memberships?error=forbidden");
  }
  const statusRaw = String(formData.get("status") ?? "active").trim();
  const endedAt = parseOptionalDate(formData.get("endedAt"));
  const notes = String(formData.get("notes") ?? "").trim() || null;

  const allowed = new Set(["active", "inactive", "withdrawn", "notRenewed"]);
  const status = allowed.has(statusRaw) ? statusRaw : "active";

  const membership = await prisma.membership.update({
    where: { id: membershipId },
    data: {
      status: status as "active" | "inactive" | "withdrawn" | "notRenewed",
      endedAt,
      notes,
    },
  });

  // Recompute customer global status after membership change
  await recomputeCustomerGlobalStatus(prisma, membership.customerId);

  redirect("/memberships");
}

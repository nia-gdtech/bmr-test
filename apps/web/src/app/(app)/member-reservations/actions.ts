"use server";

import { prisma } from "@/lib/db";
import { redirect } from "next/navigation";
import { requireBranchId, requireRole } from "@/lib/auth";
import { recomputeCustomerGlobalStatus } from "@/lib/customerStatus";
import { can } from "@/lib/permissions";

/**
 * Decrements the remaining sessions for a customer's active pass.
 * Uses the earliest expiring active pass first (FIFO).
 * Updates pass status to "exhausted" when remaining = 0.
 * Also recomputes customer globalStatus after deduction.
 */
async function deductSessionFromCustomerPass(
  tx: typeof prisma,
  customerId: string,
): Promise<boolean> {
  // Find the earliest expiring active pass with remaining sessions
  const activePass = await tx.customerPass.findFirst({
    where: {
      customerId,
      status: "active",
      remainingSessions: { gt: 0 },
    },
    orderBy: [{ expiresAt: "asc" }, { createdAt: "asc" }],
    select: { id: true, remainingSessions: true },
  });

  if (!activePass) {
    return false; // No active pass to deduct from
  }

  const newRemaining = activePass.remainingSessions - 1;

  await tx.customerPass.update({
    where: { id: activePass.id },
    data: {
      remainingSessions: newRemaining,
      status: newRemaining === 0 ? "exhausted" : "active",
    },
  });

  // Recompute customer status after session deduction
  await recomputeCustomerGlobalStatus(tx, customerId);

  return true;
}

function parseDateOnly(value: string): Date {
  // Expect YYYY-MM-DD (local date)
  const [y, m, d] = value.split("-").map((part) => Number(part));
  return new Date(y, (m ?? 1) - 1, d ?? 1);
}

function parseRequiredDate(value: FormDataEntryValue | null): Date {
  const s = String(value ?? "").trim();
  if (!s) throw new Error("missing_date");
  const d = parseDateOnly(s);
  if (Number.isNaN(d.getTime())) throw new Error("invalid_date");
  d.setHours(0, 0, 0, 0);
  return d;
}

function parseRequiredTime(value: FormDataEntryValue | null): Date {
  const s = String(value ?? "").trim();
  if (!s) throw new Error("missing_start_time");
  // HH:MM
  const [hh, mm] = s.split(":").map((part) => Number(part));
  if (!Number.isFinite(hh) || !Number.isFinite(mm)) {
    throw new Error("invalid_start_time");
  }
  return new Date(1970, 0, 1, hh || 0, mm || 0, 0, 0);
}

function parseOptionalTime(value: FormDataEntryValue | null): Date | null {
  const s = String(value ?? "").trim();
  if (!s) return null;
  // HH:MM
  const [hh, mm] = s.split(":").map((part) => Number(part));
  if (!Number.isFinite(hh) || !Number.isFinite(mm)) return null;
  return new Date(1970, 0, 1, hh || 0, mm || 0, 0, 0);
}

export async function createMemberReservationAction(formData: FormData) {
  const role = await requireRole();
  if (!can(role, "memberReservations.manage")) {
    redirect("/member-reservations?error=forbidden");
  }
  const scopedBranchId =
    role === "cs" || role === "trainer" ? await requireBranchId() : null;

  const rawBranchId = String(formData.get("branchId") ?? "").trim();
  const branchId = scopedBranchId ?? rawBranchId;
  if (!branchId) redirect("/member-reservations?error=missing_branch");
  if (scopedBranchId && rawBranchId && rawBranchId !== scopedBranchId) {
    redirect("/member-reservations?error=branch_forbidden");
  }

  const customerId = String(formData.get("customerId") ?? "").trim();
  if (!customerId) redirect("/member-reservations?error=missing_customer");

  let date: Date;
  try {
    date = parseRequiredDate(formData.get("date"));
  } catch (e) {
    redirect(
      `/member-reservations?error=${encodeURIComponent(String((e as Error).message ?? "invalid_date"))}`,
    );
  }

  let startTime: Date;
  try {
    startTime = parseRequiredTime(formData.get("startTime"));
  } catch (e) {
    redirect(
      `/member-reservations?error=${encodeURIComponent(String((e as Error).message ?? "invalid_start_time"))}`,
    );
  }
  const endTime = parseOptionalTime(formData.get("endTime"));
  if (startTime && endTime && endTime <= startTime) {
    redirect("/member-reservations?error=end_before_start");
  }

  const notes = String(formData.get("notes") ?? "").trim() || null;

  await prisma.memberReservation.create({
    data: {
      branchId,
      customerId,
      date,
      startTime,
      endTime,
      status: "scheduled",
      notes,
    },
  });

  redirect("/member-reservations");
}

export async function updateMemberReservationStatusAction(
  reservationId: string,
  formData: FormData,
) {
  const role = await requireRole();
  if (!can(role, "memberReservations.manage")) {
    redirect("/member-reservations?error=forbidden");
  }
  const scopedBranchId =
    role === "cs" || role === "trainer" ? await requireBranchId() : null;

  const status = String(formData.get("status") ?? "").trim();
  const allowed = new Set(["scheduled", "done", "noShow", "canceled"]);
  if (!reservationId)
    redirect("/member-reservations?error=missing_reservation");
  if (!allowed.has(status))
    redirect("/member-reservations?error=invalid_status");

  const mr = await prisma.memberReservation.findUnique({
    where: { id: reservationId },
    select: { branchId: true, customerId: true, status: true },
  });

  if (!mr) {
    redirect("/member-reservations?error=reservation_not_found");
  }

  if (scopedBranchId && mr.branchId !== scopedBranchId) {
    redirect("/member-reservations?error=branch_forbidden");
  }

  // Only deduct session if transitioning TO "done" from a non-done status
  const shouldDeductSession = status === "done" && mr.status !== "done";

  await prisma.$transaction(async (tx) => {
    await tx.memberReservation.update({
      where: { id: reservationId },
      data: { status: status as "scheduled" | "done" | "noShow" | "canceled" },
    });

    // Deduct session from customer's pass when marked as done
    if (shouldDeductSession) {
      await deductSessionFromCustomerPass(tx as typeof prisma, mr.customerId);
    }
  });

  redirect("/member-reservations");
}

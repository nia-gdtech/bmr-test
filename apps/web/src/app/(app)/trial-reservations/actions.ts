"use server";

import { prisma } from "@/lib/db";
import { redirect } from "next/navigation";
import { requireBranchId, requireRole } from "@/lib/auth";
import { can } from "@/lib/permissions";

function parseOptionalInt(value: FormDataEntryValue | null): number | null {
  if (!value) return null;
  const s = String(value).trim();
  if (!s) return null;
  const n = Number(s);
  if (!Number.isFinite(n)) return null;
  return Math.trunc(n);
}

function parseOptionalDate(value: FormDataEntryValue | null): Date | null {
  if (!value) return null;
  const s = String(value).trim();
  if (!s) return null;
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? null : d;
}

function parseOptionalDateTime(
  dateValue: FormDataEntryValue | null,
  timeValue: FormDataEntryValue | null,
): Date | null {
  const dateStr = String(dateValue ?? "").trim();
  const timeStr = String(timeValue ?? "").trim();
  if (!dateStr) return null;

  // Accept date only.
  if (!timeStr) {
    const d = new Date(dateStr);
    return Number.isNaN(d.getTime()) ? null : d;
  }

  const d = new Date(`${dateStr}T${timeStr}`);
  return Number.isNaN(d.getTime()) ? null : d;
}

export async function createTrialReservationAction(formData: FormData) {
  const role = await requireRole();
  if (!can(role, "trialReservations.manage")) {
    redirect("/trial-reservations?error=forbidden");
  }
  const scopedBranchId = role === "cs" ? await requireBranchId() : null;

  const fullName = String(formData.get("fullName") ?? "").trim();
  const whatsapp = String(formData.get("whatsapp") ?? "").trim() || null;
  const age = parseOptionalInt(formData.get("age"));
  const gender = String(formData.get("gender") ?? "").trim() || null;
  const rawBranchId = String(formData.get("branchId") ?? "").trim() || null;
  const branchId = scopedBranchId ?? rawBranchId;
  if (scopedBranchId && rawBranchId && rawBranchId !== scopedBranchId) {
    redirect("/trial-reservations?error=branch_forbidden");
  }
  const whyBooking = String(formData.get("whyBooking") ?? "").trim() || null;
  const notes = String(formData.get("notes") ?? "").trim() || null;

  const bookingDate =
    parseOptionalDate(formData.get("bookingDate")) ?? new Date();
  const trialAt =
    parseOptionalDateTime(
      formData.get("trialDate"),
      formData.get("trialTime"),
    ) ?? null;

  const trialTypeRaw = String(formData.get("trialType") ?? "free").trim();
  const trialType = trialTypeRaw === "paid" ? "paid" : "free";

  const trainerId = String(formData.get("trainerId") ?? "").trim() || null;

  if (!fullName) redirect("/trial-reservations?error=missing_name");

  // Determine the customer globalStatus based on trial type
  const nextGlobalStatus = trialType === "paid" ? "trialPaid" : "trialFree";
  let customerId: string | null = null;

  // Try to find existing customer by phone/whatsapp
  if (whatsapp) {
    const existingCustomer = await prisma.customer.findFirst({
      where: { phone: whatsapp },
      select: { id: true, globalStatus: true, branchId: true },
      orderBy: { updatedAt: "desc" },
    });
    customerId = existingCustomer?.id ?? null;

    if (customerId) {
      // Update existing customer if needed
      const canUpdateGlobalStatus =
        existingCustomer?.globalStatus === "trialFree" ||
        existingCustomer?.globalStatus === "trialPaid";
      const canUpdateBranch = !existingCustomer?.branchId;

      await prisma.customer.update({
        where: { id: customerId },
        data: {
          ...(gender ? { gender } : {}),
          ...(canUpdateBranch && branchId ? { branchId } : {}),
          ...(canUpdateGlobalStatus
            ? { globalStatus: nextGlobalStatus as never }
            : {}),
        },
      });
    }
  }

  // Create customer if not found (auto-create for consistency with scheduling)
  if (!customerId) {
    const created = await prisma.customer.create({
      data: {
        fullName,
        phone: whatsapp,
        gender: gender || null,
        age,
        branchId,
        status: "active",
        globalStatus: nextGlobalStatus as never,
      },
      select: { id: true },
    });
    customerId = created.id;
  }

  await prisma.trialReservation.create({
    data: {
      bookingDate,
      whatsapp,
      fullName,
      age,
      gender,
      branchId,
      trialAt,
      trialType,
      whyBooking,
      notes,
      trainerId,
      status: "scheduled",
      customerId,
    },
  });

  redirect("/trial-reservations");
}

export async function updateTrialStatusAction(
  trialId: string,
  formData: FormData,
) {
  const role = await requireRole();
  if (!can(role, "trialReservations.manage")) {
    redirect("/trial-reservations?error=forbidden");
  }
  const scopedBranchId = role === "cs" ? await requireBranchId() : null;

  const status = String(formData.get("status") ?? "").trim();
  if (!trialId) redirect("/trial-reservations?error=missing_trial");

  const allowed = new Set([
    "scheduled",
    "done",
    "noShow",
    "rescheduled",
    "canceled",
  ]);
  if (!allowed.has(status))
    redirect("/trial-reservations?error=invalid_status");

  if (scopedBranchId) {
    const tr = await prisma.trialReservation.findUnique({
      where: { id: trialId },
      select: { branchId: true },
    });
    if (tr?.branchId && tr.branchId !== scopedBranchId) {
      redirect("/trial-reservations?error=branch_forbidden");
    }
  }

  await prisma.trialReservation.update({
    where: { id: trialId },
    data: {
      status: status as
        | "scheduled"
        | "done"
        | "noShow"
        | "rescheduled"
        | "canceled",
    },
  });

  redirect("/trial-reservations");
}

export async function convertTrialToCustomerAction(trialId: string) {
  const role = await requireRole();
  if (!can(role, "customers.create")) {
    redirect("/trial-reservations?error=forbidden");
  }
  const scopedBranchId = role === "cs" ? await requireBranchId() : null;

  if (!trialId) redirect("/trial-reservations?error=missing_trial");

  const trial = await prisma.trialReservation.findUnique({
    where: { id: trialId },
    include: { customer: true },
  });

  if (!trial) redirect("/trial-reservations?error=trial_not_found");

  if (scopedBranchId && trial.branchId && trial.branchId !== scopedBranchId) {
    redirect("/trial-reservations?error=branch_forbidden");
  }

  if (trial.customerId && trial.customer) {
    redirect(`/customers/${trial.customerId}`);
  }

  const created = await prisma.$transaction(async (tx) => {
    const customer = await tx.customer.create({
      data: {
        fullName: trial.fullName,
        phone: trial.whatsapp,
        gender: trial.gender,
        branchId: trial.branchId,
        globalStatus: "trialFree",
      },
      select: { id: true },
    });

    await tx.trialReservation.update({
      where: { id: trialId },
      data: { customerId: customer.id },
    });

    return customer;
  });

  redirect(`/customers/${created.id}`);
}

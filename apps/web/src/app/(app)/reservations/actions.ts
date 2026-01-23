"use server";

import { prisma } from "@/lib/db";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireBranchId, requireRole } from "@/lib/auth";

function parseDateOnly(value: string): Date {
  // Expect YYYY-MM-DD
  const [y, m, d] = value.split("-").map((part) => Number(part));
  const date = new Date(y, (m ?? 1) - 1, d ?? 1);
  date.setHours(0, 0, 0, 0);
  return date;
}

function parseTimeOnly(value: string): Date | null {
  const s = value.trim();
  if (!s) return null;
  const [hh, mm] = s.split(":").map((part) => Number(part));
  if (!Number.isFinite(hh) || !Number.isFinite(mm)) return null;
  return new Date(1970, 0, 1, hh || 0, mm || 0, 0, 0);
}

function parseLocalDateTime(value: string): Date | null {
  const s = value.trim();
  if (!s) return null;
  const d = new Date(s);
  if (Number.isNaN(d.getTime())) return null;
  return d;
}

function requireWriteRole(role: string) {
  if (role !== "admin" && role !== "cs") {
    redirect("/reservations?error=forbidden");
  }
}

export async function createReservationAction(formData: FormData) {
  const role = await requireRole();
  requireWriteRole(role);

  const scopedBranchId = role === "cs" ? await requireBranchId() : null;

  const type = String(formData.get("type") ?? "").trim();
  const rawBranchId = String(formData.get("branchId") ?? "").trim();
  const branchId = scopedBranchId ?? rawBranchId;
  const trainerIdRaw = String(formData.get("trainerId") ?? "").trim();
  const trainerId = trainerIdRaw ? trainerIdRaw : null;

  if (!branchId) redirect("/reservations?error=missing_branch");
  if (scopedBranchId && rawBranchId && rawBranchId !== scopedBranchId) {
    redirect("/reservations?error=branch_forbidden");
  }

  if (trainerId) {
    const trainer = await prisma.employee.findUnique({
      where: { id: trainerId },
      select: { id: true, branchId: true, roleLabel: true, status: true },
    });
    const ok =
      trainer &&
      trainer.status === "active" &&
      trainer.roleLabel === "Trainer" &&
      trainer.branchId === branchId;
    if (!ok) redirect("/reservations?error=invalid_trainer");
  }

  if (type === "member") {
    const customerId = String(formData.get("customerId") ?? "").trim();
    if (!customerId) redirect("/reservations?error=missing_customer");

    const dateStr = String(formData.get("date") ?? "").trim();
    if (!dateStr) redirect("/reservations?error=missing_date");
    const date = parseDateOnly(dateStr);

    const startTime = parseTimeOnly(String(formData.get("startTime") ?? ""));
    const endTime = parseTimeOnly(String(formData.get("endTime") ?? ""));
    if (startTime && endTime && endTime <= startTime) {
      redirect("/reservations?error=end_before_start");
    }

    const notes = String(formData.get("notes") ?? "").trim() || null;

    await prisma.memberReservation.create({
      data: {
        branchId,
        customerId,
        trainerId,
        date,
        startTime,
        endTime,
        status: "scheduled",
        notes,
      },
    });

    revalidatePath("/reservations");
    redirect("/reservations?type=member");
  }

  // default: trial
  const fullName = String(formData.get("fullName") ?? "").trim();
  if (!fullName) redirect("/reservations?error=missing_name");

  const whatsapp = String(formData.get("whatsapp") ?? "").trim() || null;
  const notes = String(formData.get("notes") ?? "").trim() || null;

  // Optional scheduled datetime
  const trialAtRaw = String(formData.get("trialAt") ?? "");
  const trialAt = parseLocalDateTime(trialAtRaw);

  await prisma.trialReservation.create({
    data: {
      fullName,
      whatsapp,
      branchId,
      trialAt,
      status: "scheduled",
      notes,
      trainerId,
    },
  });

  revalidatePath("/reservations");
  redirect("/reservations?type=trial");
}

export async function updateReservationStatusAction(reservationRef: string, formData: FormData) {
  const role = await requireRole();
  requireWriteRole(role);

  const scopedBranchId = role === "cs" ? await requireBranchId() : null;

  const status = String(formData.get("status") ?? "").trim();
  const allowed = new Set(["scheduled", "done", "noShow", "canceled"]);
  if (!allowed.has(status)) redirect("/reservations?error=invalid_status");

  const [kind, id] = reservationRef.split(":");
  if (!id) redirect("/reservations?error=missing_reservation");

  if (kind === "member") {
    if (scopedBranchId) {
      const mr = await prisma.memberReservation.findUnique({
        where: { id },
        select: { branchId: true },
      });
      if (mr?.branchId && mr.branchId !== scopedBranchId) {
        redirect("/reservations?error=branch_forbidden");
      }
    }

    await prisma.memberReservation.update({
      where: { id },
      data: { status: status as "scheduled" | "done" | "noShow" | "canceled" },
    });
  } else {
    if (scopedBranchId) {
      const tr = await prisma.trialReservation.findUnique({
        where: { id },
        select: { branchId: true },
      });
      if (tr?.branchId && tr.branchId !== scopedBranchId) {
        redirect("/reservations?error=branch_forbidden");
      }
    }

    await prisma.trialReservation.update({
      where: { id },
      data: { status: status as "scheduled" | "done" | "noShow" | "canceled" },
    });
  }

  revalidatePath("/reservations");
  redirect("/reservations");
}

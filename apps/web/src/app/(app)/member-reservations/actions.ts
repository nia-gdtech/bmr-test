"use server";

import { prisma } from "@/lib/db";
import { redirect } from "next/navigation";
import { requireBranchId, requireRole } from "@/lib/auth";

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
  const scopedBranchId =
    role === "cs" || role === "trainer" ? await requireBranchId() : null;

  const status = String(formData.get("status") ?? "").trim();
  const allowed = new Set(["scheduled", "done", "noShow", "canceled"]);
  if (!reservationId)
    redirect("/member-reservations?error=missing_reservation");
  if (!allowed.has(status))
    redirect("/member-reservations?error=invalid_status");

  if (scopedBranchId) {
    const mr = await prisma.memberReservation.findUnique({
      where: { id: reservationId },
      select: { branchId: true },
    });
    if (mr?.branchId && mr.branchId !== scopedBranchId) {
      redirect("/member-reservations?error=branch_forbidden");
    }
  }

  await prisma.memberReservation.update({
    where: { id: reservationId },
    data: { status: status as "scheduled" | "done" | "noShow" | "canceled" },
  });

  redirect("/member-reservations");
}

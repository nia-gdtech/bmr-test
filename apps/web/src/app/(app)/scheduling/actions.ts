"use server";

import { prisma } from "@/lib/db";
import { revalidatePath } from "next/cache";
import { requireBranchId, requireRole } from "@/lib/auth";

function parseDateOnly(value: string): Date {
  // Expect YYYY-MM-DD
  const [y, m, d] = value.split("-").map((part) => Number(part));
  return new Date(y, (m ?? 1) - 1, d ?? 1);
}

function parseTimeOnly(value: string): Date {
  // Expect HH:MM (local time)
  const [hh, mm] = value.split(":").map((part) => Number(part));
  const date = new Date(1970, 0, 1, hh || 0, mm || 0, 0, 0);
  return date;
}

function parseOptionalDateOnly(value: FormDataEntryValue | null): Date | null {
  const s = String(value ?? "").trim();
  if (!s) return null;
  try {
    const d = parseDateOnly(s);
    if (Number.isNaN(d.getTime())) return null;
    return d;
  } catch {
    return null;
  }
}

function parseOptionalDateTime(
  dateValue: FormDataEntryValue | null,
  timeValue: FormDataEntryValue | null,
): Date | null {
  const dateStr = String(dateValue ?? "").trim();
  const timeStr = String(timeValue ?? "").trim();
  if (!dateStr) return null;
  if (!timeStr) return parseOptionalDateOnly(dateStr) ?? null;
  const d = new Date(`${dateStr}T${timeStr}`);
  return Number.isNaN(d.getTime()) ? null : d;
}

function assertSchedulingWriteRole(role: string) {
  if (role !== "admin" && role !== "cs") {
    throw new Error("forbidden");
  }
}

export async function createTrialFromGridAction(formData: FormData) {
  const role = await requireRole();
  assertSchedulingWriteRole(role);
  const scopedBranchId = role === "cs" ? await requireBranchId() : null;

  const rawBranchId = String(formData.get("branchId") ?? "").trim() || null;
  const branchId = scopedBranchId ?? rawBranchId;
  if (scopedBranchId && rawBranchId && rawBranchId !== scopedBranchId) {
    throw new Error("branch_forbidden");
  }

  const fullName = String(formData.get("fullName") ?? "").trim();
  if (!fullName) throw new Error("missing_name");

  const whatsapp = String(formData.get("whatsapp") ?? "").trim() || null;
  const trialTypeRaw = String(formData.get("trialType") ?? "free").trim();
  const trialType = trialTypeRaw === "paid" ? "paid" : "free";
  const trainerId = String(formData.get("trainerId") ?? "").trim() || null;
  const notes = String(formData.get("notes") ?? "").trim() || null;

  const bookingDate =
    parseOptionalDateOnly(formData.get("bookingDate")) ?? new Date();
  const trialAt =
    parseOptionalDateTime(
      formData.get("trialDate"),
      formData.get("trialTime"),
    ) ?? parseOptionalDateTime(formData.get("date"), formData.get("startTime"));

  await prisma.trialReservation.create({
    data: {
      bookingDate,
      branchId,
      fullName,
      whatsapp,
      trialAt,
      trialType,
      trainerId,
      notes,
      status: "scheduled",
    },
    select: { id: true },
  });

  revalidatePath("/scheduling");
}

export async function createMemberFromGridAction(formData: FormData) {
  const role = await requireRole();
  assertSchedulingWriteRole(role);
  const scopedBranchId = role === "cs" ? await requireBranchId() : null;

  const rawBranchId = String(formData.get("branchId") ?? "").trim();
  const branchId = scopedBranchId ?? rawBranchId;
  if (!branchId) throw new Error("missing_branch");
  if (scopedBranchId && rawBranchId && rawBranchId !== scopedBranchId) {
    throw new Error("branch_forbidden");
  }

  const customerId = String(formData.get("customerId") ?? "").trim();
  if (!customerId) throw new Error("missing_customer");

  const dateStr = String(formData.get("date") ?? "").trim();
  const startTimeStr = String(formData.get("startTime") ?? "").trim();
  if (!dateStr) throw new Error("missing_date");
  if (!startTimeStr) throw new Error("missing_start_time");

  const date = parseDateOnly(dateStr);
  date.setHours(0, 0, 0, 0);

  const startTime = parseTimeOnly(startTimeStr);
  const endTimeStr = String(formData.get("endTime") ?? "").trim();
  const endTime = endTimeStr ? parseTimeOnly(endTimeStr) : null;
  if (endTime && endTime <= startTime) throw new Error("end_before_start");

  const trainerId = String(formData.get("trainerId") ?? "").trim() || null;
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
    select: { id: true },
  });

  revalidatePath("/scheduling");
}

export async function updateTrialStatusFromGridAction(
  trialId: string,
  formData: FormData,
) {
  const role = await requireRole();
  assertSchedulingWriteRole(role);
  const scopedBranchId = role === "cs" ? await requireBranchId() : null;

  const status = String(formData.get("status") ?? "").trim();
  const allowed = new Set(["done", "rescheduled", "canceled"]);
  if (!trialId) throw new Error("missing_trial");
  if (!allowed.has(status)) throw new Error("invalid_status");

  if (scopedBranchId) {
    const tr = await prisma.trialReservation.findUnique({
      where: { id: trialId },
      select: { branchId: true },
    });
    if (tr?.branchId && tr.branchId !== scopedBranchId)
      throw new Error("branch_forbidden");
  }

  await prisma.trialReservation.update({
    where: { id: trialId },
    data: { status: status as never },
    select: { id: true },
  });

  revalidatePath("/scheduling");
}

export async function updateMemberStatusFromGridAction(
  reservationId: string,
  formData: FormData,
) {
  const role = await requireRole();
  assertSchedulingWriteRole(role);
  const scopedBranchId = role === "cs" ? await requireBranchId() : null;

  const status = String(formData.get("status") ?? "").trim();
  const allowed = new Set(["done", "canceled"]);
  if (!reservationId) throw new Error("missing_reservation");
  if (!allowed.has(status)) throw new Error("invalid_status");

  if (scopedBranchId) {
    const mr = await prisma.memberReservation.findUnique({
      where: { id: reservationId },
      select: { branchId: true },
    });
    if (mr?.branchId && mr.branchId !== scopedBranchId)
      throw new Error("branch_forbidden");
  }

  await prisma.memberReservation.update({
    where: { id: reservationId },
    data: { status: status as never },
    select: { id: true },
  });

  revalidatePath("/scheduling");
}

export async function createSessionWithOptionalBookingAction(
  formData: FormData,
) {
  const role = await requireRole();
  const scopedBranchId = role === "cs" ? await requireBranchId() : null;

  const branchId = String(formData.get("branchId") || "");
  const dateStr = String(formData.get("date") || "");

  const title = String(formData.get("title") || "").trim() || "Session";
  const kind = String(formData.get("kind") || "paidSession");
  const trainerIdRaw = String(formData.get("trainerId") || "");
  const roomIdRaw = String(formData.get("roomId") || "");
  const customerIdRaw = String(formData.get("customerId") || "");
  const reservationRefRaw = String(formData.get("reservationRef") || "");
  // Backward-compat fields
  const trialReservationIdRaw = String(formData.get("reservationId") || "");
  const memberReservationIdRaw = String(
    formData.get("memberReservationId") || "",
  );

  const startTimeStr = String(formData.get("startTime") || "");
  const endTimeStr = String(formData.get("endTime") || "");

  if (!branchId) throw new Error("branchId is required");

  if (scopedBranchId && branchId !== scopedBranchId) {
    throw new Error("branch_forbidden");
  }
  if (!dateStr) throw new Error("date is required");
  if (!startTimeStr) throw new Error("startTime is required");
  if (!endTimeStr) throw new Error("endTime is required");

  const date = parseDateOnly(dateStr);
  const startTime = parseTimeOnly(startTimeStr);
  const endTime = parseTimeOnly(endTimeStr);

  if (endTime <= startTime) throw new Error("endTime must be after startTime");

  const session = await prisma.classSession.create({
    data: {
      title,
      kind: kind as never,
      branchId,
      date,
      startTime,
      endTime,
      trainerId: trainerIdRaw || null,
      roomId: roomIdRaw || null,
      capacity: 20,
      status: "scheduled",
    },
    select: { id: true },
  });

  let bookingCustomerId = customerIdRaw || "";

  const reservationRef = reservationRefRaw.trim();

  if (reservationRef) {
    const [kindKey, rawId] = reservationRef.split(":");
    const id = (rawId ?? "").trim();
    if (!id) throw new Error("reservation_not_found");

    if (kindKey === "member") {
      const reservation = await prisma.memberReservation.findUnique({
        where: { id },
        select: { id: true, branchId: true, customerId: true },
      });
      if (!reservation) throw new Error("reservation_not_found");
      if (reservation.branchId !== branchId)
        throw new Error("branch_forbidden");
      bookingCustomerId = reservation.customerId;
    } else {
      // Default: trial
      const reservation = await prisma.trialReservation.findUnique({
        where: { id },
        select: {
          id: true,
          branchId: true,
          fullName: true,
          whatsapp: true,
          customerId: true,
        },
      });
      if (!reservation) throw new Error("reservation_not_found");
      if (reservation.branchId && reservation.branchId !== branchId) {
        throw new Error("branch_forbidden");
      }

      if (reservation.customerId) {
        bookingCustomerId = reservation.customerId;
      } else {
        const created = await prisma.customer.create({
          data: {
            fullName: reservation.fullName,
            phone: reservation.whatsapp || null,
            branchId,
            globalStatus: "trialFree",
            status: "active",
          },
          select: { id: true },
        });
        bookingCustomerId = created.id;
        await prisma.trialReservation.update({
          where: { id: reservation.id },
          data: { customerId: created.id },
        });
      }
    }
  } else if (memberReservationIdRaw) {
    const reservation = await prisma.memberReservation.findUnique({
      where: { id: memberReservationIdRaw },
      select: { id: true, branchId: true, customerId: true },
    });
    if (!reservation) throw new Error("reservation_not_found");
    if (reservation.branchId !== branchId) throw new Error("branch_forbidden");
    bookingCustomerId = reservation.customerId;
  } else if (trialReservationIdRaw) {
    const reservation = await prisma.trialReservation.findUnique({
      where: { id: trialReservationIdRaw },
      select: {
        id: true,
        branchId: true,
        fullName: true,
        whatsapp: true,
        customerId: true,
      },
    });
    if (!reservation) throw new Error("reservation_not_found");
    if (reservation.branchId && reservation.branchId !== branchId) {
      throw new Error("branch_forbidden");
    }
    if (reservation.customerId) {
      bookingCustomerId = reservation.customerId;
    } else {
      const created = await prisma.customer.create({
        data: {
          fullName: reservation.fullName,
          phone: reservation.whatsapp || null,
          branchId,
          globalStatus: "trialFree",
          status: "active",
        },
        select: { id: true },
      });
      bookingCustomerId = created.id;
      await prisma.trialReservation.update({
        where: { id: reservation.id },
        data: { customerId: created.id },
      });
    }
  }

  if (bookingCustomerId) {
    await prisma.sessionBooking.create({
      data: {
        sessionId: session.id,
        customerId: bookingCustomerId,
        status: "registered",
      },
    });
  }

  revalidatePath("/scheduling");
}

export async function addBookingToSessionAction(
  sessionId: string,
  formData: FormData,
) {
  const role = await requireRole();
  const scopedBranchId = role === "cs" ? await requireBranchId() : null;

  const customerId = String(formData.get("customerId") || "");

  if (!customerId) throw new Error("customerId is required");

  if (scopedBranchId) {
    const session = await prisma.classSession.findUnique({
      where: { id: sessionId },
      select: { branchId: true },
    });
    if (session?.branchId && session.branchId !== scopedBranchId) {
      throw new Error("branch_forbidden");
    }
  }

  await prisma.sessionBooking.create({
    data: {
      sessionId,
      customerId,
      status: "registered",
    },
  });

  revalidatePath("/scheduling");
}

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

export async function createSessionWithOptionalBookingAction(formData: FormData) {
  const role = await requireRole();
  const scopedBranchId = role === "cs" || role === "trainer" ? await requireBranchId() : null;

  const branchId = String(formData.get("branchId") || "");
  const branchCode = String(formData.get("branchCode") || "");
  const dateStr = String(formData.get("date") || "");

  const title = String(formData.get("title") || "").trim() || "Session";
  const kind = String(formData.get("kind") || "paidSession");
  const trainerIdRaw = String(formData.get("trainerId") || "");
  const roomIdRaw = String(formData.get("roomId") || "");
  const customerIdRaw = String(formData.get("customerId") || "");
  const reservationRefRaw = String(formData.get("reservationRef") || "");
  // Backward-compat fields
  const trialReservationIdRaw = String(formData.get("reservationId") || "");
  const memberReservationIdRaw = String(formData.get("memberReservationId") || "");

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
      if (reservation.branchId !== branchId) throw new Error("branch_forbidden");
      bookingCustomerId = reservation.customerId;
    } else {
      // Default: trial
      const reservation = await prisma.trialReservation.findUnique({
        where: { id },
        select: { id: true, branchId: true, fullName: true, whatsapp: true, customerId: true },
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
      select: { id: true, branchId: true, fullName: true, whatsapp: true, customerId: true },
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

  const path = branchCode ? `/scheduling/${branchCode}?date=${encodeURIComponent(dateStr)}` : "/scheduling";
  revalidatePath(path);
}

export async function addBookingToSessionAction(sessionId: string, formData: FormData) {
  const role = await requireRole();
  const scopedBranchId = role === "cs" || role === "trainer" ? await requireBranchId() : null;

  const customerId = String(formData.get("customerId") || "");
  const branchCode = String(formData.get("branchCode") || "");
  const dateStr = String(formData.get("date") || "");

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

  const path = branchCode ? `/scheduling/${branchCode}?date=${encodeURIComponent(dateStr)}` : "/scheduling";
  revalidatePath(path);
}

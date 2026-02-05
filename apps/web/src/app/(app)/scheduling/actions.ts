"use server";

import { prisma } from "@/lib/db";
import type { Prisma } from "@prisma/client";
import { revalidatePath } from "next/cache";
import { requireBranchId, requireRole } from "@/lib/auth";
import { recomputeCustomerGlobalStatus } from "@/lib/customerStatus";

type Tx = Pick<
  Prisma.TransactionClient,
  "customerPass" | "customer" | "sale" | "membership"
>;

/**
 * Decrements the remaining sessions for a customer's active pass.
 * Uses the earliest expiring active pass first (FIFO).
 * Updates pass status to "exhausted" when remaining = 0.
 * Also recomputes customer globalStatus after deduction.
 */
async function deductSessionFromCustomerPass(
  tx: Tx,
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

async function adjustGroupPassSessions(
  tx: Tx,
  args: { customerId: string; groupName: string; delta: number },
) {
  const { customerId, groupName, delta } = args;
  if (!groupName || delta === 0) return;

  if (delta < 0) {
    const pass = await tx.customerPass.findFirst({
      where: {
        customerId,
        status: "active",
        remainingSessions: { gt: 0 },
        OR: [{ expiresAt: null }, { expiresAt: { gte: new Date() } }],
        sale: { package: { name: { equals: groupName, mode: "insensitive" } } },
      },
      orderBy: [{ expiresAt: "asc" }, { createdAt: "asc" }],
      select: { id: true, remainingSessions: true },
    });
    if (!pass) throw new Error("no_group_pass");
    await tx.customerPass.update({
      where: { id: pass.id },
      data: { remainingSessions: pass.remainingSessions - 1 },
    });
    return;
  }

  const pass = await tx.customerPass.findFirst({
    where: {
      customerId,
      status: { in: ["active", "exhausted"] },
      sale: { package: { name: { equals: groupName, mode: "insensitive" } } },
    },
    orderBy: [{ createdAt: "desc" }],
    select: { id: true, remainingSessions: true, totalSessions: true, status: true },
  });
  if (!pass) return;
  const nextRemaining = Math.min(pass.totalSessions, pass.remainingSessions + 1);
  await tx.customerPass.update({
    where: { id: pass.id },
    data: {
      remainingSessions: nextRemaining,
      status: nextRemaining > 0 ? "active" : pass.status,
    },
  });
}

function normalizeWhatsapp(value: string | null | undefined): string | null {
  const raw = String(value ?? "").trim();
  if (!raw) return null;
  const digits = raw.replace(/[^0-9+]/g, "");
  return digits ? digits : null;
}

function parseDateOnly(value: string): Date {
  // Expect YYYY-MM-DD - create as UTC noon to avoid timezone shifting issues
  const [y, m, d] = value.split("-").map((part) => Number(part));
  // Use UTC noon (12:00) to ensure the date doesn't shift when converted to/from UTC
  return new Date(Date.UTC(y, (m ?? 1) - 1, d ?? 1, 12, 0, 0, 0));
}

function isUtcDateInFuture(value: Date): boolean {
  const today = new Date();
  const todayKey = Date.UTC(
    today.getUTCFullYear(),
    today.getUTCMonth(),
    today.getUTCDate(),
  );
  const valueKey = Date.UTC(
    value.getUTCFullYear(),
    value.getUTCMonth(),
    value.getUTCDate(),
  );
  return valueKey > todayKey;
}

function parseTimeOnly(value: string): Date {
  // Expect HH:MM (local time)
  const [hh, mm] = value.split(":").map((part) => Number(part));
  const date = new Date(1970, 0, 1, hh || 0, mm || 0, 0, 0);
  return date;
}

function addMinutesToTimeOnly(time: Date, minutesToAdd: number): Date {
  return new Date(time.getTime() + minutesToAdd * 60 * 1000);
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

function overlapWhere(startTime: Date, endTime: Date) {
  return {
    startTime: { lt: endTime },
    endTime: { gt: startTime },
  };
}

async function hasTrainerTimeConflict(args: {
  branchId: string;
  trainerId: string | null;
  date: Date;
  startTime: Date;
  endTime: Date;
  exclude?: { memberReservationId?: string; sessionId?: string };
}): Promise<boolean> {
  const { branchId, trainerId, date, startTime, endTime, exclude } = args;

  const trainerFilter = trainerId ? { trainerId } : { trainerId: null };
  const common = {
    branchId,
    date,
    ...trainerFilter,
    ...overlapWhere(startTime, endTime),
  };

  const [memberHit, sessionHit] = await Promise.all([
    prisma.memberReservation.findFirst({
      where: {
        ...common,
        ...(exclude?.memberReservationId
          ? { id: { not: exclude.memberReservationId } }
          : {}),
      },
      select: { id: true },
    }),
    prisma.classSession.findFirst({
      where: {
        ...common,
        ...(exclude?.sessionId ? { id: { not: exclude.sessionId } } : {}),
      },
      select: { id: true },
    }),
  ]);

  return Boolean(memberHit || sessionHit);
}

async function hasRoomTimeConflict(args: {
  branchId: string;
  roomId: string;
  date: Date;
  startTime: Date;
  endTime: Date;
  exclude?: { sessionId?: string };
}): Promise<boolean> {
  const { branchId, roomId, date, startTime, endTime, exclude } = args;

  const hit = await prisma.classSession.findFirst({
    where: {
      branchId,
      roomId,
      date,
      ...overlapWhere(startTime, endTime),
      ...(exclude?.sessionId ? { id: { not: exclude.sessionId } } : {}),
    },
    select: { id: true },
  });

  return Boolean(hit);
}

async function hasTrialDateTimeConflict(args: {
  branchId: string;
  trainerId: string | null;
  startAt: Date;
  endAt: Date;
  exclude?: { trialReservationId?: string };
}): Promise<boolean> {
  const { branchId, trainerId, startAt, endAt, exclude } = args;
  const trainerFilter = trainerId ? { trainerId } : { trainerId: null };
  const windowStart = new Date(startAt.getTime() - 60 * 60 * 1000);

  const hit = await prisma.trialReservation.findFirst({
    where: {
      branchId,
      ...trainerFilter,
      trialAt: { gte: windowStart, lt: endAt },
      ...(exclude?.trialReservationId
        ? { id: { not: exclude.trialReservationId } }
        : {}),
    },
    select: { id: true },
  });

  return Boolean(hit);
}

export async function updateTrialFromGridAction(
  trialId: string,
  formData: FormData,
) {
  const role = await requireRole();
  assertSchedulingWriteRole(role);
  const scopedBranchId = role === "cs" ? await requireBranchId() : null;

  if (!trialId) throw new Error("missing_trial");

  const existing = await prisma.trialReservation.findUnique({
    where: { id: trialId },
    select: { id: true, branchId: true },
  });
  if (!existing) throw new Error("trial_not_found");

  const rawBranchId = String(formData.get("branchId") ?? "").trim() || null;
  const branchId = scopedBranchId ?? rawBranchId ?? existing.branchId;
  if (!branchId) throw new Error("missing_branch");
  if (scopedBranchId && branchId !== scopedBranchId) {
    throw new Error("branch_forbidden");
  }

  const fullName = String(formData.get("fullName") ?? "").trim();
  if (!fullName) throw new Error("missing_name");

  const whatsapp = normalizeWhatsapp(
    String(formData.get("whatsapp") ?? "").trim() || null,
  );
  const trialTypeRaw = String(formData.get("trialType") ?? "free").trim();
  const trialType = trialTypeRaw === "paid" ? "paid" : "free";
  const trainerId = String(formData.get("trainerId") ?? "").trim() || null;
  const notes = String(formData.get("notes") ?? "").trim() || null;

  const ageRaw = String(formData.get("age") ?? "").trim();
  const age = ageRaw ? Number(ageRaw) : null;
  const gender = String(formData.get("gender") ?? "").trim() || null;
  const whyBooking = String(formData.get("whyBooking") ?? "").trim() || null;

  const statusRaw = String(formData.get("status") ?? "scheduled").trim();
  const allowedStatus = new Set([
    "scheduled",
    "done",
    "noShow",
    "canceled",
    "rescheduled",
  ]);
  const status = allowedStatus.has(statusRaw) ? statusRaw : "scheduled";

  const bookingDate =
    parseOptionalDateOnly(formData.get("bookingDate")) ?? undefined;
  const trialAt = parseOptionalDateTime(
    formData.get("trialDate"),
    formData.get("trialTime"),
  );
  if (!trialAt) throw new Error("missing_trial_time");

  const dateStr = String(formData.get("trialDate") ?? "").trim();
  const startTimeStr = String(formData.get("trialTime") ?? "").trim();
  const endTimeStr = String(formData.get("endTime") ?? "").trim();
  const startTimeOnly = startTimeStr ? parseTimeOnly(startTimeStr) : null;
  const endTimeOnly = endTimeStr ? parseTimeOnly(endTimeStr) : null;
  const endAt = (() => {
    if (!dateStr || !endTimeStr) return new Date(trialAt.getTime() + 60 * 60 * 1000);
    const d = new Date(`${dateStr}T${endTimeStr}`);
    return Number.isNaN(d.getTime())
      ? new Date(trialAt.getTime() + 60 * 60 * 1000)
      : d;
  })();

  if (dateStr && startTimeOnly && endTimeOnly) {
    const dateOnly = parseDateOnly(dateStr);
    const hasTimeOverlap = await hasTrainerTimeConflict({
      branchId,
      trainerId,
      date: dateOnly,
      startTime: startTimeOnly,
      endTime: endTimeOnly,
      exclude: {},
    });
    const hasTrialOverlap = await hasTrialDateTimeConflict({
      branchId,
      trainerId,
      startAt: trialAt,
      endAt,
      exclude: { trialReservationId: trialId },
    });
    if (hasTimeOverlap || hasTrialOverlap) {
      throw new Error("trainer_unavailable");
    }
  }

  if (status === "done" && isUtcDateInFuture(trialAt)) {
    throw new Error("cannot_mark_done_in_future");
  }

  await prisma.trialReservation.update({
    where: { id: trialId },
    data: {
      branchId,
      fullName,
      whatsapp,
      age: typeof age === "number" && Number.isFinite(age) ? age : null,
      gender,
      whyBooking,
      trialType,
      trainerId,
      notes,
      status: status as never,
      ...(bookingDate ? { bookingDate } : {}),
      trialAt,
    },
    select: { id: true },
  });

  const nextGlobalStatus = trialType === "paid" ? "trialPaid" : "trialFree";
  const updated = await prisma.trialReservation.findUnique({
    where: { id: trialId },
    select: { customerId: true },
  });
  if (updated?.customerId) {
    const current = await prisma.customer.findUnique({
      where: { id: updated.customerId },
      select: { globalStatus: true, branchId: true },
    });
    const canUpdateGlobalStatus =
      current?.globalStatus === "trialFree" ||
      current?.globalStatus === "trialPaid";
    const canUpdateBranch = !current?.branchId;

    await prisma.customer.update({
      where: { id: updated.customerId },
      data: {
        fullName,
        ...(whatsapp ? { phone: whatsapp } : {}),
        ...(gender ? { gender } : {}),
        ...(canUpdateBranch ? { branchId } : {}),
        ...(canUpdateGlobalStatus
          ? { globalStatus: nextGlobalStatus as never }
          : {}),
      },
      select: { id: true },
    });
  }

  revalidatePath("/scheduling");
}

export async function updateMemberFromGridAction(
  reservationId: string,
  formData: FormData,
) {
  const role = await requireRole();
  assertSchedulingWriteRole(role);
  const scopedBranchId = role === "cs" ? await requireBranchId() : null;

  if (!reservationId) throw new Error("missing_reservation");

  const existing = await prisma.memberReservation.findUnique({
    where: { id: reservationId },
    select: {
      id: true,
      branchId: true,
      customerId: true,
      startTime: true,
      endTime: true,
    },
  });
  if (!existing) throw new Error("reservation_not_found");

  if (scopedBranchId && existing.branchId !== scopedBranchId) {
    throw new Error("branch_forbidden");
  }

  const rawBranchId = String(formData.get("branchId") ?? "").trim();
  const nextBranchId = rawBranchId || existing.branchId;
  if (!nextBranchId) throw new Error("missing_branch");
  if (scopedBranchId && nextBranchId !== scopedBranchId) {
    throw new Error("branch_forbidden");
  }

  const dateStr = String(formData.get("date") ?? "").trim();
  const startTimeStr = String(formData.get("startTime") ?? "").trim();
  const endTimeStr = String(formData.get("endTime") ?? "").trim();
  if (!dateStr) throw new Error("missing_date");
  if (!startTimeStr) throw new Error("missing_start_time");

  const date = parseDateOnly(dateStr);
  const startTime = parseTimeOnly(startTimeStr);

  let endTime = addMinutesToTimeOnly(startTime, 60);
  if (endTimeStr) {
    const parsedEnd = parseTimeOnly(endTimeStr);
    if (parsedEnd <= startTime)
      throw new Error("endTime must be after startTime");
    const diff = Math.round(
      (parsedEnd.getTime() - startTime.getTime()) / (60 * 1000),
    );
    if (diff <= 0 || diff > 12 * 60) throw new Error("invalid_duration");
    endTime = parsedEnd;
  } else if (existing.startTime && existing.endTime) {
    const diffMs = existing.endTime.getTime() - existing.startTime.getTime();
    const diff = Math.round(diffMs / (60 * 1000));
    if (diff > 0 && diff <= 12 * 60)
      endTime = addMinutesToTimeOnly(startTime, diff);
  }

  const trainerId = String(formData.get("trainerId") ?? "").trim() || null;
  const notes = String(formData.get("notes") ?? "").trim() || null;

  const hasOverlap = await hasTrainerTimeConflict({
    branchId: nextBranchId,
    trainerId,
    date,
    startTime,
    endTime,
    exclude: { memberReservationId: reservationId },
  });
  if (hasOverlap) {
    throw new Error("trainer_unavailable");
  }

  const customerId = String(formData.get("customerId") ?? "").trim();
  const nextCustomerId = customerId || existing.customerId;
  if (!nextCustomerId) throw new Error("missing_customer");

  await prisma.memberReservation.update({
    where: { id: reservationId },
    data: {
      branchId: nextBranchId,
      customerId: nextCustomerId,
      trainerId,
      date,
      startTime,
      endTime,
      notes,
    },
    select: { id: true },
  });

  revalidatePath("/scheduling");
}

export async function createTrialFromGridAction(formData: FormData): Promise<{ error?: string }> {
  try {
  const role = await requireRole();
  assertSchedulingWriteRole(role);
  const scopedBranchId = role === "cs" ? await requireBranchId() : null;

  const rawBranchId = String(formData.get("branchId") ?? "").trim() || null;
  const branchId = scopedBranchId ?? rawBranchId;
  if (!branchId) return { error: "Branch is required" };
  if (scopedBranchId && rawBranchId && rawBranchId !== scopedBranchId) {
    return { error: "You are not allowed to create reservations for this branch" };
  }

  const fullName = String(formData.get("fullName") ?? "").trim();
  if (!fullName) return { error: "Name is required" };

  const whatsapp = normalizeWhatsapp(
    String(formData.get("whatsapp") ?? "").trim() || null,
  );
  const ageRaw = String(formData.get("age") ?? "").trim();
  const age = ageRaw ? Number(ageRaw) : null;
  const gender = String(formData.get("gender") ?? "").trim() || null;
  const whyBooking = String(formData.get("whyBooking") ?? "").trim() || null;

  const trialTypeRaw = String(formData.get("trialType") ?? "free").trim();
  const trialType = trialTypeRaw === "paid" ? "paid" : "free";
  const trainerId = String(formData.get("trainerId") ?? "").trim() || null;
  const notes = String(formData.get("notes") ?? "").trim() || null;

  const statusRaw = String(formData.get("status") ?? "scheduled").trim();
  const allowedStatus = new Set([
    "scheduled",
    "done",
    "noShow",
    "canceled",
    "rescheduled",
  ]);
  const status = allowedStatus.has(statusRaw) ? statusRaw : "scheduled";

  const bookingDate =
    parseOptionalDateOnly(formData.get("bookingDate")) ?? new Date();
  const trialAt =
    parseOptionalDateTime(
      formData.get("trialDate"),
      formData.get("trialTime"),
    ) ?? parseOptionalDateTime(formData.get("date"), formData.get("startTime"));

  if (!trialAt) {
    return { error: "Trial time is required" };
  }

  const dateStr = String(formData.get("trialDate") ?? formData.get("date") ?? "").trim();
  const startTimeStr = String(formData.get("trialTime") ?? formData.get("startTime") ?? "").trim();
  const endTimeStr = String(formData.get("endTime") ?? "").trim();

  const startTimeOnly = startTimeStr ? parseTimeOnly(startTimeStr) : null;
  const endTimeOnly = endTimeStr ? parseTimeOnly(endTimeStr) : null;
  const endAt = (() => {
    if (dateStr && endTimeStr) {
      const d = new Date(`${dateStr}T${endTimeStr}`);
      if (!Number.isNaN(d.getTime())) return d;
    }
    return new Date(trialAt.getTime() + 60 * 60 * 1000);
  })();

  if (dateStr && startTimeOnly && endTimeOnly) {
    const dateOnly = parseDateOnly(dateStr);
    const hasTimeOverlap = await hasTrainerTimeConflict({
      branchId,
      trainerId,
      date: dateOnly,
      startTime: startTimeOnly,
      endTime: endTimeOnly,
    });
    const hasTrialOverlap = await hasTrialDateTimeConflict({
      branchId,
      trainerId,
      startAt: trialAt,
      endAt,
    });

    if (hasTimeOverlap || hasTrialOverlap) {
      return {
        error:
          "Trainer/jadwal pada waktu tersebut tidak tersedia. Silakan pilih time range lain.",
      };
    }
  }

  if (trialAt && status === "done" && isUtcDateInFuture(trialAt)) {
    return { error: "Cannot mark future trial as done" };
  }

  // Trial can only be booked once per person (check by whatsapp)
  if (whatsapp) {
    const existingTrial = await prisma.trialReservation.findFirst({
      where: { whatsapp },
      select: { id: true },
    });
    if (existingTrial) {
      return { error: "This WhatsApp number already has a trial reservation" };
    }
  }

  const nextGlobalStatus = trialType === "paid" ? "trialPaid" : "trialFree";
  let customerId: string | null = null;

  let existingCustomer: {
    id: string;
    globalStatus: string;
    branchId: string | null;
  } | null = null;
  if (whatsapp) {
    existingCustomer = await prisma.customer.findFirst({
      where: { phone: whatsapp },
      select: { id: true, globalStatus: true, branchId: true },
      orderBy: { updatedAt: "desc" },
    });
    customerId = existingCustomer?.id ?? null;
  }

  if (!customerId) {
    const created = await prisma.customer.create({
      data: {
        fullName,
        phone: whatsapp,
        gender: gender || null,
        branchId,
        status: "active",
        globalStatus: nextGlobalStatus as never,
      },
      select: { id: true },
    });
    customerId = created.id;
  } else {
    const canUpdateGlobalStatus =
      existingCustomer?.globalStatus === "trialFree" ||
      existingCustomer?.globalStatus === "trialPaid";
    const canUpdateBranch = !existingCustomer?.branchId;

    await prisma.customer.update({
      where: { id: customerId },
      data: {
        ...(whatsapp ? { phone: whatsapp } : {}),
        ...(gender ? { gender } : {}),
        ...(canUpdateBranch ? { branchId } : {}),
        ...(canUpdateGlobalStatus
          ? { globalStatus: nextGlobalStatus as never }
          : {}),
      },
      select: { id: true },
    });
  }

  await prisma.trialReservation.create({
    data: {
      bookingDate,
      branchId,
      fullName,
      whatsapp,
      age: typeof age === "number" && Number.isFinite(age) ? age : null,
      gender,
      whyBooking,
      trialAt,
      trialType,
      trainerId,
      notes,
      status: status as never,
      customerId,
    },
    select: { id: true },
  });

  revalidatePath("/scheduling");
  return {};
  } catch (err) {
    console.error("createTrialFromGridAction error:", err);
    return { error: err instanceof Error ? err.message : "An unexpected error occurred" };
  }
}

export async function createMemberFromGridAction(formData: FormData): Promise<{ error?: string }> {
  try {
  const role = await requireRole();
  assertSchedulingWriteRole(role);
  const scopedBranchId = role === "cs" ? await requireBranchId() : null;

  const rawBranchId = String(formData.get("branchId") ?? "").trim();
  const branchId = scopedBranchId ?? rawBranchId;
  if (!branchId) return { error: "Branch is required" };
  if (scopedBranchId && rawBranchId && rawBranchId !== scopedBranchId) {
    return { error: "You are not allowed to create reservations for this branch" };
  }

  const customerId = String(formData.get("customerId") ?? "").trim();
  if (!customerId) return { error: "Please select a member" };

  const dateStr = String(formData.get("date") ?? "").trim();
  const startTimeStr = String(formData.get("startTime") ?? "").trim();
  const endTimeStr = String(formData.get("endTime") ?? "").trim();
  if (!dateStr) return { error: "Date is required" };
  if (!startTimeStr) return { error: "Start time is required" };

  const date = parseDateOnly(dateStr);

  const startTime = parseTimeOnly(startTimeStr);
  let endTime = addMinutesToTimeOnly(startTime, 60);
  if (endTimeStr) {
    const parsedEnd = parseTimeOnly(endTimeStr);
    if (parsedEnd <= startTime)
      return { error: "End time must be after start time" };
    const diff = Math.round(
      (parsedEnd.getTime() - startTime.getTime()) / (60 * 1000),
    );
    if (diff <= 0 || diff > 12 * 60) return { error: "Invalid session duration" };
    endTime = parsedEnd;
  }

  const trainerId = String(formData.get("trainerId") ?? "").trim() || null;
  const notes = String(formData.get("notes") ?? "").trim() || null;

  const startAt = new Date(`${dateStr}T${startTimeStr}`);
  const endTimeHHMM = endTimeStr
    ? endTimeStr
    : `${String(endTime.getHours()).padStart(2, "0")}:${String(endTime.getMinutes()).padStart(2, "0")}`;
  const endAt = new Date(`${dateStr}T${endTimeHHMM}`);

  const hasTimeOverlap = await hasTrainerTimeConflict({
    branchId,
    trainerId,
    date,
    startTime,
    endTime,
  });

  const hasTrialOverlap = await hasTrialDateTimeConflict({
    branchId,
    trainerId,
    startAt: Number.isNaN(startAt.getTime()) ? new Date(date.getTime()) : startAt,
    endAt: Number.isNaN(endAt.getTime())
      ? new Date(
          (Number.isNaN(startAt.getTime()) ? Date.now() : startAt.getTime()) +
            60 * 60 * 1000,
        )
      : endAt,
  });

  if (hasTimeOverlap || hasTrialOverlap) {
    return {
      error:
        "Trainer/jadwal pada waktu tersebut tidak tersedia. Silakan pilih time range lain.",
    };
  }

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
  return {};
  } catch (err) {
    console.error("createMemberFromGridAction error:", err);
    return { error: err instanceof Error ? err.message : "An unexpected error occurred" };
  }
}

export async function updateTrialStatusFromGridAction(
  trialId: string,
  formData: FormData,
) {
  const role = await requireRole();
  assertSchedulingWriteRole(role);
  const scopedBranchId = role === "cs" ? await requireBranchId() : null;

  const status = String(formData.get("status") ?? "").trim();
  const allowed = new Set(["scheduled", "done", "rescheduled", "noShow", "canceled"]);
  if (!trialId) throw new Error("missing_trial");
  if (!allowed.has(status)) throw new Error("invalid_status");

  const tr = await prisma.trialReservation.findUnique({
    where: { id: trialId },
    select: { branchId: true, trialAt: true },
  });

  if (!tr) throw new Error("trial_not_found");

  if (scopedBranchId && tr.branchId && tr.branchId !== scopedBranchId) {
    throw new Error("branch_forbidden");
  }

  if (status === "done" && tr.trialAt && isUtcDateInFuture(tr.trialAt)) {
    throw new Error("cannot_mark_done_in_future");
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
  const allowed = new Set(["scheduled", "done", "canceled"]);
  if (!reservationId) throw new Error("missing_reservation");
  if (!allowed.has(status)) throw new Error("invalid_status");

  const mr = await prisma.memberReservation.findUnique({
    where: { id: reservationId },
    select: { branchId: true, customerId: true, status: true, date: true },
  });

  if (!mr) throw new Error("reservation_not_found");

  if (scopedBranchId && mr.branchId !== scopedBranchId) {
    throw new Error("branch_forbidden");
  }

  if (status === "done" && mr.date && isUtcDateInFuture(mr.date)) {
    throw new Error("cannot_mark_done_in_future");
  }

  // Only deduct session if transitioning TO "done" from a non-done status
  const shouldDeductSession = status === "done" && mr.status !== "done";

  await prisma.$transaction(async (tx) => {
    await tx.memberReservation.update({
      where: { id: reservationId },
      data: { status: status as never },
    });

    // Deduct session from customer's pass when marked as done
    if (shouldDeductSession) {
      await deductSessionFromCustomerPass(tx, mr.customerId);
    }
  });

  revalidatePath("/scheduling");
}

export async function deleteTrialFromGridAction(trialId: string) {
  const role = await requireRole();
  assertSchedulingWriteRole(role);
  const scopedBranchId = role === "cs" ? await requireBranchId() : null;

  if (!trialId) throw new Error("missing_trial");

  if (scopedBranchId) {
    const tr = await prisma.trialReservation.findUnique({
      where: { id: trialId },
      select: { branchId: true },
    });
    if (tr?.branchId && tr.branchId !== scopedBranchId)
      throw new Error("branch_forbidden");
  }

  await prisma.trialReservation.delete({ where: { id: trialId } });
  revalidatePath("/scheduling");
}

export async function deleteMemberFromGridAction(reservationId: string) {
  const role = await requireRole();
  assertSchedulingWriteRole(role);
  const scopedBranchId = role === "cs" ? await requireBranchId() : null;

  if (!reservationId) throw new Error("missing_reservation");

  if (scopedBranchId) {
    const mr = await prisma.memberReservation.findUnique({
      where: { id: reservationId },
      select: { branchId: true },
    });
    if (mr?.branchId && mr.branchId !== scopedBranchId)
      throw new Error("branch_forbidden");
  }

  await prisma.memberReservation.delete({ where: { id: reservationId } });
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
  const groupNameRaw = String(formData.get("groupName") || "").trim();
  const capacityRaw = String(formData.get("capacity") || "").trim();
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

  if (kind === "groupSession" && role !== "admin") {
    throw new Error("forbidden");
  }

  const date = parseDateOnly(dateStr);
  const startTime = parseTimeOnly(startTimeStr);
  const endTime = parseTimeOnly(endTimeStr);

  if (endTime <= startTime) throw new Error("endTime must be after startTime");

  const capacity = Math.max(1, Number.parseInt(capacityRaw || "20", 10) || 20);

  const trainerId = trainerIdRaw || null;
  const roomId = roomIdRaw || null;

  // Prevent accidental overrides: do not allow overlapping schedules for the same trainer/room.
  const hasTrainerOverlap = await hasTrainerTimeConflict({
    branchId,
    trainerId,
    date,
    startTime,
    endTime,
  });
  if (hasTrainerOverlap) {
    throw new Error("trainer_unavailable");
  }

  if (roomId) {
    const hasRoomOverlap = await hasRoomTimeConflict({
      branchId,
      roomId,
      date,
      startTime,
      endTime,
    });
    if (hasRoomOverlap) {
      throw new Error("room_unavailable");
    }
  }

  const session = await prisma.classSession.create({
    data: {
      title,
      kind: kind as never,
      groupName: groupNameRaw || null,
      branchId,
      date,
      startTime,
      endTime,
      trainerId,
      roomId,
      capacity,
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
    await prisma.sessionBooking.upsert({
      where: {
        sessionId_customerId: {
          sessionId: session.id,
          customerId: bookingCustomerId,
        },
      },
      create: {
        sessionId: session.id,
        customerId: bookingCustomerId,
        status: "registered",
      },
      update: {},
    });
  }

  revalidatePath("/scheduling");
}

export async function addBookingToSessionAction(
  sessionId: string,
  formData: FormData,
) {
  const role = await requireRole();
  assertSchedulingWriteRole(role);
  const scopedBranchId = role === "cs" ? await requireBranchId() : null;

  const customerId = String(formData.get("customerId") || "");

  if (!customerId) throw new Error("customerId is required");

  const session = await prisma.classSession.findUnique({
    where: { id: sessionId },
    select: {
      branchId: true,
      capacity: true,
      kind: true,
      groupName: true,
      title: true,
      _count: { select: { bookings: true } },
    },
  });

  if (!session) throw new Error("session_not_found");

  if (scopedBranchId && session.branchId !== scopedBranchId) {
    throw new Error("branch_forbidden");
  }

  if (session._count.bookings >= session.capacity) {
    throw new Error("capacity_full");
  }

  if (session.kind === "groupSession") {
    const groupName = (session.groupName ?? session.title ?? "").trim();
    if (!groupName) throw new Error("invalid_group_session");

    const eligiblePass = await prisma.customerPass.findFirst({
      where: {
        customerId,
        status: "active",
        remainingSessions: { gt: 0 },
        OR: [{ expiresAt: null }, { expiresAt: { gte: new Date() } }],
        sale: {
          package: {
            name: { equals: groupName, mode: "insensitive" },
          },
        },
      },
      select: { id: true },
    });

    if (!eligiblePass) throw new Error("invalid_group_package");
  }

  await prisma.sessionBooking.upsert({
    where: {
      sessionId_customerId: {
        sessionId,
        customerId,
      },
    },
    create: {
      sessionId,
      customerId,
      status: "registered",
    },
    update: {},
  });

  revalidatePath("/scheduling");
}

export async function deleteSessionAction(sessionId: string) {
  const role = await requireRole();
  assertSchedulingWriteRole(role);
  const scopedBranchId = role === "cs" ? await requireBranchId() : null;

  if (!sessionId) throw new Error("missing_session");

  if (scopedBranchId) {
    const session = await prisma.classSession.findUnique({
      where: { id: sessionId },
      select: { branchId: true },
    });
    if (session?.branchId && session.branchId !== scopedBranchId) {
      throw new Error("branch_forbidden");
    }
  }

  await prisma.classSession.delete({ where: { id: sessionId } });
  revalidatePath("/scheduling");
}

export async function updateSessionStatusAction(
  sessionId: string,
  formData: FormData,
) {
  const role = await requireRole();
  assertSchedulingWriteRole(role);
  const scopedBranchId = role === "cs" ? await requireBranchId() : null;

  const status = String(formData.get("status") ?? "").trim();
  const allowed = new Set(["scheduled", "done", "canceled"]);
  if (!sessionId) throw new Error("missing_session");
  if (!allowed.has(status)) throw new Error("invalid_status");

  if (scopedBranchId) {
    const session = await prisma.classSession.findUnique({
      where: { id: sessionId },
      select: { branchId: true },
    });
    if (session?.branchId && session.branchId !== scopedBranchId) {
      throw new Error("branch_forbidden");
    }
  }

  await prisma.$transaction(async (tx) => {
    const session = await tx.classSession.findUnique({
      where: { id: sessionId },
      select: {
        id: true,
        kind: true,
        groupName: true,
        title: true,
        bookings: { select: { id: true, status: true, customerId: true } },
      },
    });
    if (!session) throw new Error("session_not_found");

    const sessionStatus = status === "done" ? "done" : status === "canceled" ? "canceled" : "scheduled";

    await tx.classSession.update({
      where: { id: sessionId },
      data: { status: sessionStatus as never },
    });

    if (session.kind === "groupSession") {
      const groupName = (session.groupName ?? session.title ?? "").trim();
      const targetStatus =
        sessionStatus === "done"
          ? "attended"
          : sessionStatus === "canceled"
            ? "canceled"
            : "registered";

      for (const booking of session.bookings) {
        if (booking.status !== "registered") continue;
        await tx.sessionBooking.update({
          where: { id: booking.id },
          data: { status: targetStatus as never },
        });
        if (targetStatus === "attended") {
          await adjustGroupPassSessions(tx, {
            customerId: booking.customerId,
            groupName,
            delta: -1,
          });
        }
      }
    }
  });

  revalidatePath("/scheduling");
}

export async function deleteSessionBookingAction(bookingId: string) {
  const role = await requireRole();
  assertSchedulingWriteRole(role);
  const scopedBranchId = role === "cs" ? await requireBranchId() : null;

  if (!bookingId) throw new Error("missing_booking");

  if (scopedBranchId) {
    const booking = await prisma.sessionBooking.findUnique({
      where: { id: bookingId },
      select: { session: { select: { branchId: true } } },
    });
    if (booking?.session.branchId && booking.session.branchId !== scopedBranchId) {
      throw new Error("branch_forbidden");
    }
  }

  await prisma.sessionBooking.delete({ where: { id: bookingId } });
  revalidatePath("/scheduling");
}

export async function updateSessionBookingStatusAction(
  bookingId: string,
  formData: FormData,
) {
  const role = await requireRole();
  assertSchedulingWriteRole(role);
  const scopedBranchId = role === "cs" ? await requireBranchId() : null;

  const status = String(formData.get("status") ?? "").trim();
  const allowed = new Set(["scheduled", "done", "canceled"]);
  if (!bookingId) throw new Error("missing_booking");
  if (!allowed.has(status)) throw new Error("invalid_status");

  const mappedStatus =
    status === "done" ? "attended" : status === "canceled" ? "canceled" : "registered";

  if (scopedBranchId) {
    const booking = await prisma.sessionBooking.findUnique({
      where: { id: bookingId },
      select: { session: { select: { branchId: true } } },
    });
    if (booking?.session.branchId && booking.session.branchId !== scopedBranchId) {
      throw new Error("branch_forbidden");
    }
  }

  await prisma.$transaction(async (tx) => {
    const booking = await tx.sessionBooking.findUnique({
      where: { id: bookingId },
      select: {
        id: true,
        status: true,
        customerId: true,
        session: { select: { kind: true, groupName: true, title: true } },
      },
    });
    if (!booking) throw new Error("booking_not_found");

    const prevStatus = booking.status;

    await tx.sessionBooking.update({
      where: { id: bookingId },
      data: { status: mappedStatus as never },
    });

    if (booking.session.kind === "groupSession") {
      const groupName = (booking.session.groupName ?? booking.session.title ?? "").trim();
      if (prevStatus !== "attended" && mappedStatus === "attended") {
        await adjustGroupPassSessions(tx, {
          customerId: booking.customerId,
          groupName,
          delta: -1,
        });
      }
      if (prevStatus === "attended" && mappedStatus !== "attended") {
        await adjustGroupPassSessions(tx, {
          customerId: booking.customerId,
          groupName,
          delta: 1,
        });
      }
    }
  });

  revalidatePath("/scheduling");
}

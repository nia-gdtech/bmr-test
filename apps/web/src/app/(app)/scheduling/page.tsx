import { PageTitle } from "@/components/PageTitle";
import { prisma } from "@/lib/db";
import { getBranchId, getRole } from "@/lib/auth";
import { getLocale, t } from "@/lib/i18n";
import {
  normalizeBranchCode,
  tryNormalizeBranchCode,
} from "@/lib/branchColors";
import { ScheduleGridView } from "./_components/ScheduleGridView";
import { SchedulingFiltersClient } from "./_components/SchedulingFiltersClient";
import type { BookingSlot, ScheduleManagerDay } from "./_components/types";

export const dynamic = "force-dynamic";

function toIsoDate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function parseIsoDateOnly(value: string | undefined): Date | null {
  if (!value) return null;
  const match = value.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return null;
  const y = Number(match[1]);
  const m = Number(match[2]);
  const d = Number(match[3]);
  if (!Number.isFinite(y) || !Number.isFinite(m) || !Number.isFinite(d))
    return null;
  const date = new Date(y, m - 1, d);
  date.setHours(0, 0, 0, 0);
  return date;
}

function startOfWeekMonday(d: Date): Date {
  const date = new Date(d);
  const day = date.getDay(); // 0=Sun
  const diff = (day === 0 ? -6 : 1) - day; // Monday-based
  date.setDate(date.getDate() + diff);
  date.setHours(0, 0, 0, 0);
  return date;
}

function startOfMonth(d: Date): Date {
  const date = new Date(d.getFullYear(), d.getMonth(), 1);
  date.setHours(0, 0, 0, 0);
  return date;
}

function endOfMonth(d: Date): Date {
  const date = new Date(d.getFullYear(), d.getMonth() + 1, 0);
  date.setHours(0, 0, 0, 0);
  return date;
}

function addDays(d: Date, days: number): Date {
  const next = new Date(d);
  next.setDate(next.getDate() + days);
  next.setHours(0, 0, 0, 0);
  return next;
}

function formatTimeHHMM(d: Date): string {
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

function formatDayLabel(d: Date): string {
  return d.toLocaleDateString("en-GB", { day: "numeric", month: "short" });
}

function addMinutes(d: Date, minutes: number): Date {
  const next = new Date(d);
  next.setMinutes(next.getMinutes() + minutes);
  return next;
}

function formatWeekRangeLabel(locale: string, start: Date, end: Date): string {
  const dtf = new Intl.DateTimeFormat(locale, { dateStyle: "medium" });
  // formatRange isn't available everywhere
  const anyDtf = dtf as Intl.DateTimeFormat & {
    formatRange?: (startDate: Date, endDate: Date) => string;
  };
  if (typeof anyDtf.formatRange === "function") {
    return anyDtf.formatRange(start, end);
  }
  return `${dtf.format(start)} - ${dtf.format(end)}`;
}

export default async function SchedulingPage({
  searchParams,
}: {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}) {
  const locale = await getLocale();
  const role = await getRole();
  const branchId = await getBranchId();
  const scopedBranchId = role === "cs" && branchId ? branchId : null;
  const canEditStatus = role === "admin" || role === "cs" || role === "trainer";
  const canAdd = role !== "management";

  const sp = searchParams ? await searchParams : {};
  const dateParam = typeof sp.date === "string" ? sp.date.trim() : "";
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const selectedDate = parseIsoDateOnly(dateParam) ?? today;

  const weekStart = startOfWeekMonday(selectedDate);
  const weekEnd = addDays(weekStart, 6);
  const monthStart = startOfMonth(selectedDate);
  const monthEnd = endOfMonth(selectedDate);
  const rangeStart = weekStart < monthStart ? monthStart : weekStart;
  const rangeEnd = weekEnd > monthEnd ? monthEnd : weekEnd;

  const rangeStartIso = toIsoDate(rangeStart);
  const rangeDisplayShort = `${formatDayLabel(rangeStart)} - ${formatDayLabel(rangeEnd)}`;

  const dateStart = new Date(rangeStart);
  dateStart.setHours(0, 0, 0, 0);
  const dateEndExclusive = addDays(rangeEnd, 1);

  const branchIdParam =
    typeof sp.branchId === "string" ? sp.branchId.trim() : "";
  const effectiveBranchId = scopedBranchId ?? (branchIdParam || null);

  const trainerIdParam =
    typeof sp.trainerId === "string" ? sp.trainerId.trim() : "";
  const effectiveTrainerId = trainerIdParam || null;

  // Fetch active branches for UI display
  const branches = await prisma.branch.findMany({
    where: {
      status: "active",
      ...(scopedBranchId ? { id: scopedBranchId } : {}),
    },
    orderBy: [{ code: "asc" }, { name: "asc" }],
    select: { id: true, name: true, code: true },
    take: 500,
  });

  // Also fetch ALL branches (including inactive) to build complete idsByCode mapping.
  // This is needed because some members may be linked to legacy/inactive branch records.
  const allBranches = await prisma.branch.findMany({
    where: scopedBranchId ? { id: scopedBranchId } : {},
    orderBy: [{ code: "asc" }, { name: "asc" }],
    select: { id: true, name: true, code: true },
    take: 500,
  });

  // Only 3 branch codes are supported: KG / PI / PIK.
  // Build mapping using ALL branches to include legacy branch IDs
  const idsByCode = new Map<string, string[]>();
  const primaryByCode = new Map<
    string,
    { id: string; name: string; code: string | null }
  >();
  const score = (b: { id: string; name: string; code: string | null }) =>
    (b.code ? 1 : 0) + (b.code && b.name === b.code ? 1 : 0);

  // Use allBranches to build the complete mapping (includes inactive legacy branches)
  for (const b of allBranches) {
    const code = tryNormalizeBranchCode(b.code ?? b.name);
    if (!code) continue;
    if (!idsByCode.has(code)) idsByCode.set(code, []);
    idsByCode.get(code)?.push(b.id);
  }

  // Use active branches only for determining the primary (displayed) branch per code
  for (const b of branches) {
    const code = tryNormalizeBranchCode(b.code ?? b.name);
    if (!code) continue;
    const existing = primaryByCode.get(code);
    if (!existing || score(b) > score(existing)) {
      primaryByCode.set(code, b);
    }
  }

  const effectiveBranchRow = effectiveBranchId
    ? (branches.find((b) => b.id === effectiveBranchId) ?? null)
    : null;
  const effectiveBranchCode = effectiveBranchRow
    ? tryNormalizeBranchCode(effectiveBranchRow.code ?? effectiveBranchRow.name)
    : null;

  const effectiveBranchIds = effectiveBranchCode
    ? (idsByCode.get(effectiveBranchCode) ?? [])
    : effectiveBranchId
      ? [effectiveBranchId]
      : [];

  const effectiveBranchIdForUi = effectiveBranchCode
    ? (primaryByCode.get(effectiveBranchCode)?.id ?? effectiveBranchId)
    : effectiveBranchId;

  const branchOptions = ["KG", "PI", "PIK"]
    .map((code) => {
      const b = primaryByCode.get(code);
      return b ? { id: b.id, code } : null;
    })
    .filter((x): x is { id: string; code: string } => Boolean(x));

  const [
    trainers,
    members,
    trialReservations,
    memberReservations,
    classSessions,
  ] = await Promise.all([
    prisma.employee.findMany({
      where: {
        status: "active",
        roleLabel: "Trainer",
        ...(effectiveBranchIds.length
          ? { branchId: { in: effectiveBranchIds } }
          : {}),
      },
      orderBy: [{ name: "asc" }],
      select: { id: true, name: true, branchId: true },
      take: 2000,
    }),
    prisma.customer.findMany({
      where: {
        status: "active",
        globalStatus: "memberActive",
        ...(effectiveBranchIds.length
          ? { branchId: { in: effectiveBranchIds } }
          : {}),
      },
      orderBy: [{ fullName: "asc" }],
      select: { id: true, fullName: true, branchId: true },
      take: 2000,
    }),
    prisma.trialReservation.findMany({
      where: {
        trialAt: { gte: dateStart, lt: dateEndExclusive },
        ...(effectiveBranchIds.length
          ? { branchId: { in: effectiveBranchIds } }
          : {}),
        ...(effectiveTrainerId ? { trainerId: effectiveTrainerId } : {}),
      },
      orderBy: [{ trialAt: "asc" }, { createdAt: "desc" }],
      include: {
        branch: { select: { id: true, name: true, code: true } },
        trainer: { select: { id: true, name: true } },
      },
      take: 2000,
    }),
    prisma.memberReservation.findMany({
      where: {
        date: { gte: rangeStart, lte: rangeEnd },
        ...(effectiveBranchIds.length
          ? { branchId: { in: effectiveBranchIds } }
          : {}),
        ...(effectiveTrainerId
          ? { OR: [{ trainerId: effectiveTrainerId }, { trainerId: null }] }
          : {}),
      },
      orderBy: [{ startTime: "asc" }, { createdAt: "desc" }],
      include: {
        branch: { select: { id: true, name: true, code: true } },
        trainer: { select: { id: true, name: true } },
        customer: { select: { id: true, fullName: true, branchId: true } },
      },
      take: 2000,
    }),
    prisma.classSession.findMany({
      where: {
        date: { gte: dateStart, lt: dateEndExclusive },
        ...(effectiveBranchIds.length
          ? { branchId: { in: effectiveBranchIds } }
          : {}),
        ...(effectiveTrainerId ? { trainerId: effectiveTrainerId } : {}),
      },
      orderBy: [{ date: "asc" }, { startTime: "asc" }, { createdAt: "desc" }],
      include: {
        branch: { select: { id: true, name: true, code: true } },
        trainer: { select: { id: true, name: true } },
        bookings: {
          select: {
            id: true,
            status: true,
            customer: { select: { id: true, fullName: true } },
          },
        },
      },
      take: 5000,
    }),
  ]);

  const days: ScheduleManagerDay[] = [];
  const dayByIso = new Map<string, ScheduleManagerDay>();
  for (let d = new Date(rangeStart); d <= rangeEnd; d = addDays(d, 1)) {
    const iso = toIsoDate(d);
    const day: ScheduleManagerDay = { date: iso, slots: [] };
    days.push(day);
    dayByIso.set(iso, day);
  }

  for (const tr of trialReservations) {
    if (!tr.trialAt) continue;

    const slotDate = toIsoDate(tr.trialAt);
    const targetDay = dayByIso.get(slotDate);
    if (!targetDay) continue;

    const startTime = formatTimeHHMM(tr.trialAt);
    const endTime = formatTimeHHMM(addMinutes(tr.trialAt, 60));

    const participants: BookingSlot["participants"] = [
      { id: tr.id, role: "MEMBER", name: tr.fullName },
    ];
    if (tr.trainer?.name) {
      participants.push({
        id: tr.trainer.id,
        role: "TRAINER",
        name: tr.trainer.name,
      });
    }

    const slot: BookingSlot = {
      id: tr.id,
      recordType: "trial",
      branchId: tr.branchId ?? null,
      branchCode: tr.branch?.code ?? null,
      branchLabel: tr.branch
        ? (tr.branch.code ?? normalizeBranchCode(tr.branch.name))
        : "—",
      trainerId: tr.trainerId ?? null,
      roomId: null,
      customerId: tr.customerId ?? null,
      whatsapp: tr.whatsapp ?? null,
      trialType: tr.trialType,
      age: tr.age ?? null,
      gender: tr.gender ?? null,
      whyBooking: tr.whyBooking ?? null,
      slotDate,
      startTime,
      endTime,
      slotType: `${tr.whyBooking ? `${tr.whyBooking} · ` : ""}${tr.trialType === "paid" ? "Trial Paid" : "Trial Free"}`,
      slotStatus: tr.status,
      trainerName: tr.trainer?.name ?? null,
      notes: tr.notes ?? null,
      participants,
    };

    targetDay.slots.push(slot);
  }

  for (const mr of memberReservations) {
    if (!mr.startTime) continue;

    const slotDate = toIsoDate(mr.date);
    const targetDay = dayByIso.get(slotDate);
    if (!targetDay) continue;

    const participants: BookingSlot["participants"] = [
      { id: mr.customer.id, role: "MEMBER", name: mr.customer.fullName },
    ];
    if (mr.trainer?.name) {
      participants.push({
        id: mr.trainer.id,
        role: "TRAINER",
        name: mr.trainer.name,
      });
    }

    const slot: BookingSlot = {
      id: mr.id,
      recordType: "member",
      branchId: mr.branchId,
      branchCode: mr.branch.code ?? null,
      branchLabel: mr.branch.code ?? normalizeBranchCode(mr.branch.name),
      trainerId: mr.trainerId ?? null,
      roomId: null,
      customerId: mr.customerId,
      whatsapp: null,
      trialType: null,
      slotDate,
      startTime: formatTimeHHMM(mr.startTime),
      endTime: mr.endTime ? formatTimeHHMM(mr.endTime) : null,
      slotType: "Member",
      slotStatus: mr.status,
      trainerName: mr.trainer?.name ?? null,
      notes: mr.notes ?? null,
      participants,
    };

    targetDay.slots.push(slot);
  }

  for (const cs of classSessions) {
    const slotDate = toIsoDate(cs.date);
    const targetDay = dayByIso.get(slotDate);
    if (!targetDay) continue;

    const participants: BookingSlot["participants"] = [];
    if (cs.trainer?.name) {
      participants.push({
        id: cs.trainer.id,
        role: "TRAINER",
        name: cs.trainer.name,
      });
    }

    for (const b of cs.bookings) {
      participants.push({
        id: b.customer.id,
        role: "MEMBER",
        name: b.customer.fullName,
        outcome: b.status,
      });
    }

    const slot: BookingSlot = {
      id: cs.id,
      recordType: "session",
      branchId: cs.branchId,
      branchCode: cs.branch.code ?? null,
      branchLabel: cs.branch.code ?? normalizeBranchCode(cs.branch.name),
      trainerId: cs.trainerId ?? null,
      roomId: cs.roomId ?? null,
      customerId: null,
      whatsapp: null,
      trialType: null,
      age: null,
      gender: null,
      whyBooking: null,
      slotDate,
      startTime: formatTimeHHMM(cs.startTime),
      endTime: formatTimeHHMM(cs.endTime),
      slotType: cs.title,
      slotStatus: cs.status,
      trainerName: cs.trainer?.name ?? null,
      notes: cs.notes ?? null,
      participants,
    };

    targetDay.slots.push(slot);
  }

  for (const day of days) {
    day.slots.sort((a, b) => a.startTime.localeCompare(b.startTime));
  }

  const weekLabel = formatWeekRangeLabel(
    locale,
    new Date(`${toIsoDate(rangeStart)}T00:00:00`),
    new Date(`${toIsoDate(rangeEnd)}T00:00:00`),
  );

  const prevAnchor = addDays(rangeStart, -1);
  const nextAnchor = addDays(rangeEnd, 1);

  const prevWeekStart = startOfWeekMonday(prevAnchor);
  const prevMonthStart = startOfMonth(prevAnchor);
  const prevRangeStart =
    prevWeekStart < prevMonthStart ? prevMonthStart : prevWeekStart;

  const nextWeekStart = startOfWeekMonday(nextAnchor);
  const nextMonthStart = startOfMonth(nextAnchor);
  const nextRangeStart =
    nextWeekStart < nextMonthStart ? nextMonthStart : nextWeekStart;

  const baseParams = `${effectiveBranchIdForUi ? `&branchId=${encodeURIComponent(effectiveBranchIdForUi)}` : ""}${effectiveTrainerId ? `&trainerId=${encodeURIComponent(effectiveTrainerId)}` : ""}`;
  const prevHref = `/scheduling?date=${encodeURIComponent(toIsoDate(prevRangeStart))}${baseParams}`;
  const nextHref = `/scheduling?date=${encodeURIComponent(toIsoDate(nextRangeStart))}${baseParams}`;
  const addHref = `/scheduling?date=${encodeURIComponent(rangeStartIso)}${baseParams}&create=1`;

  return (
    <div>
      <PageTitle
        title={t(locale, "page.scheduling.title")}
        description={`${t(locale, "page.scheduling.desc")} · ${weekLabel}`}
      />

      <div className="soft-panel mb-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="flex flex-wrap items-end gap-3">
            <div className="flex flex-col">
              <a
                href={prevHref}
                className="soft-button-compact w-8 text-center"
                aria-label="Previous"
              >
                &lt;
              </a>
            </div>

            <div className="flex flex-col">
              <a
                href={nextHref}
                className="soft-button-compact w-8 text-center"
                aria-label="Next"
              >
                &gt;
              </a>
            </div>

            <SchedulingFiltersClient
              selectedDateIso={toIsoDate(selectedDate)}
              rangeDisplayShort={rangeDisplayShort}
              branchId={effectiveBranchIdForUi ?? ""}
              trainerId={effectiveTrainerId ?? ""}
              scopedBranchId={scopedBranchId}
              branchOptions={branchOptions}
              trainerOptions={trainers.map((t) => ({
                id: t.id,
                name: t.name,
              }))}
              labels={{
                branch: t(locale, "table.branch"),
                trainer: t(locale, "table.trainer"),
                all: t(locale, "common.all"),
              }}
            />
          </div>

          {canAdd && (
          <div className="flex flex-col items-end">
            <a
              href={addHref}
              className="btn-primary flex items-center gap-1 text-xs"
            >
              <svg
                className="h-4 w-4"
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M12 4v16m8-8H4"
                />
              </svg>
              Add
            </a>
          </div>
          )}
        </div>
      </div>

      <div id="schedule-grid">
        <ScheduleGridView
          days={days}
          branches={allBranches}
          trainers={trainers}
          members={members}
          lockedBranchId={scopedBranchId}
          canEditStatus={canEditStatus}
          defaultBranchId={effectiveBranchIdForUi}
          defaultTrainerId={effectiveTrainerId}
        />
      </div>
    </div>
  );
}

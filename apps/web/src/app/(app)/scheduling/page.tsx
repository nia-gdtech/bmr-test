import { PageTitle } from "@/components/PageTitle";
import { prisma } from "@/lib/db";
import { getBranchId, getRole } from "@/lib/auth";
import { getLocale, t } from "@/lib/i18n";
import { can } from "@/lib/permissions";
import { ScheduleGridView } from "./_components/ScheduleGridView";
import { SchedulingFiltersClient } from "./_components/SchedulingFiltersClient";
import type { BookingSlot, ScheduleManagerDay } from "./_components/types";

export const dynamic = "force-dynamic";

const DEFAULT_GROUP_CLASS_NAMES = [
  "Posture Correction",
  "Lower Back Pain",
  "Knee Pain",
  "Postpartum Recovery",
  "Senior Group Class",
];

function toIsoDate(d: Date): string {
  // Use UTC to avoid timezone shifting - database stores dates in UTC
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, "0");
  const day = String(d.getUTCDate()).padStart(2, "0");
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
  // Use UTC noon to avoid timezone issues when converting back with toIsoDate
  return new Date(Date.UTC(y, m - 1, d, 12, 0, 0, 0));
}

function startOfWeekMonday(d: Date): Date {
  // Use UTC to avoid timezone issues
  const day = d.getUTCDay(); // 0=Sun
  const diff = (day === 0 ? -6 : 1) - day; // Monday-based
  const ms = d.getTime() + diff * 24 * 60 * 60 * 1000;
  return new Date(ms);
}

function addDays(d: Date, days: number): Date {
  // Use UTC arithmetic to avoid timezone issues
  const ms = d.getTime() + days * 24 * 60 * 60 * 1000;
  return new Date(ms);
}

function startOfUtcDay(d: Date): Date {
  return new Date(
    Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), 0, 0, 0, 0),
  );
}

function formatTimeHHMM(d: Date): string {
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

function formatDayLabel(d: Date): string {
  return d.toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
}

function getBranchLabel(branch?: { code: string | null; name: string } | null): string {
  if (!branch) return "—";
  const code = String(branch.code ?? "").trim();
  if (code) return code.toUpperCase();
  const name = String(branch.name ?? "").trim();
  return name || "—";
}

function addMinutes(d: Date, minutes: number): Date {
  const next = new Date(d);
  next.setMinutes(next.getMinutes() + minutes);
  return next;
}

export default async function SchedulingPage({
  searchParams,
}: {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}) {
  const locale = await getLocale();
  const role = await getRole();
  const branchId = await getBranchId();
  const scopedBranchId = (role === "cs" || role === "trainer") && branchId ? branchId : null;
  const canEditStatus = can(role, "scheduling.manage");
  const canEditTrialMember = role === "cs"; // Only CS can edit trial/member, not admin
  const canManageSessions = role === "admin" || role === "cs";
  const canCreateGroupSession = role === "admin";
  const canAdd = canEditStatus;

  const sp = searchParams ? await searchParams : {};
  const dateParam = typeof sp.date === "string" ? sp.date.trim() : "";
  const createRequested = sp.create === "1";
  // Use UTC noon for today to avoid timezone issues
  const now = new Date();
  const today = new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate(), 12, 0, 0, 0));
  const selectedDate = parseIsoDateOnly(dateParam) ?? today;

  const weekStart = startOfWeekMonday(selectedDate);
  const weekEnd = addDays(weekStart, 6);
  const rangeStart = weekStart;
  const rangeEnd = weekEnd;

  const rangeStartIso = toIsoDate(rangeStart);
  const rangeDisplayShort = `${formatDayLabel(rangeStart)} - ${formatDayLabel(rangeEnd)}`;

  // Use full-day UTC boundaries for datetime fields (e.g. TrialReservation.trialAt).
  // Using UTC noon here would exclude morning slots on the first day of the week.
  const dateStart = startOfUtcDay(rangeStart);
  const dateEndExclusive = startOfUtcDay(addDays(rangeEnd, 1));

  const branchIdParam =
    typeof sp.branchId === "string" ? sp.branchId.trim() : "";
  const trainerIdParam =
    typeof sp.trainerId === "string" ? sp.trainerId.trim() : "";

  // Fetch active branches for UI display
  const branches = await prisma.branch.findMany({
    where: {
      status: "active",
      ...(scopedBranchId ? { id: scopedBranchId } : {}),
    },
    orderBy: [{ code: "asc" }, { name: "asc" }],
    select: { id: true, name: true, code: true, color: true },
    take: 500,
  });

  // Validate URL params against current DB state.
  // Invalid/stale params previously caused the schedule to show empty data.
  const effectiveBranchId = scopedBranchId
    ? scopedBranchId
    : branchIdParam && branches.some((b) => b.id === branchIdParam)
      ? branchIdParam
      : null;

  const effectiveTrainerId = trainerIdParam
    ? (await prisma.employee
        .findUnique({ where: { id: trainerIdParam }, select: { id: true } })
        .then((r) => (r ? trainerIdParam : null)))
    : null;

  // Use branch ID directly for filtering (no normalization needed)
  const effectiveBranchIds = effectiveBranchId ? [effectiveBranchId] : [];
  const effectiveBranchIdForUi = effectiveBranchId;

  // Hide inactive branches across the app: only allow active branch IDs in queries.
  const activeBranchIds = branches.map((b) => b.id);
  const branchIdFilter = effectiveBranchIds.length
    ? { branchId: { in: effectiveBranchIds } }
    : { OR: [{ branchId: null }, { branchId: { in: activeBranchIds } }] };

  // Build branch options from active branches directly (not normalized).
  // This ensures all active branches appear in the dropdown.
  const branchOptions = branches.map((b) => ({
    id: b.id,
    code: b.code ?? b.name,
  }));

  let groupClassOptions = DEFAULT_GROUP_CLASS_NAMES;
  let groupClassDefaultCapacityByName: Record<string, number> =
    Object.fromEntries(DEFAULT_GROUP_CLASS_NAMES.map((n) => [n, 10]));
  try {
    const groupClasses = await prisma.groupClass.findMany({
      where: { status: "active" },
      orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
      select: { name: true, defaultCapacity: true },
      take: 500,
    });
    if (groupClasses.length) {
      groupClassOptions = groupClasses.map((g) => g.name);
      groupClassDefaultCapacityByName = Object.fromEntries(
        groupClasses.map((g) => [g.name, g.defaultCapacity ?? 10]),
      );
    }
  } catch {
    // Backward-compat: if GroupClass table doesn't exist yet in the DB,
    // fall back to the hardcoded defaults.
  }

  const [
    trainers,
    members,
    trialReservations,
    memberReservations,
    classSessions,
    groupPasses,
  ] = await Promise.all([
    prisma.employee.findMany({
      where: {
        status: "active",
        roleLabel: "Trainer",
        branch: { is: { status: "active" } },
        branchId: {
          in: effectiveBranchIds.length ? effectiveBranchIds : activeBranchIds,
        },
      },
      orderBy: [{ name: "asc" }],
      select: { id: true, name: true, branchId: true },
      take: 2000,
    }),
    prisma.customer.findMany({
      where: {
        status: "active",
        // Include customers who are active members OR have active passes
        OR: [
          { globalStatus: "memberActive" },
          { passes: { some: { status: "active", remainingSessions: { gt: 0 } } } },
        ],
        AND: [branchIdFilter],
      },
      orderBy: [{ fullName: "asc" }],
      select: { id: true, fullName: true, branchId: true },
      take: 2000,
    }),
    prisma.trialReservation.findMany({
      where: {
        trialAt: { gte: dateStart, lt: dateEndExclusive },
        AND: [branchIdFilter],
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
        branchId: {
          in: effectiveBranchIds.length ? effectiveBranchIds : activeBranchIds,
        },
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
        branchId: {
          in: effectiveBranchIds.length ? effectiveBranchIds : activeBranchIds,
        },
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
      // NOTE: We use include here but also need capacity; Prisma will include all scalar fields by default
      take: 5000,
    }),
    prisma.customerPass.findMany({
      where: {
        status: "active",
        remainingSessions: { gt: 0 },
        OR: [{ expiresAt: null }, { expiresAt: { gte: today } }],
        sale: {
          package: {
            name: { in: groupClassOptions },
          },
        },
      },
      select: {
        customerId: true,
        sale: { select: { package: { select: { name: true } } } },
      },
      take: 5000,
    }),
  ]);

  const groupEligibilityByCustomer: Record<string, string[]> = {};
  for (const pass of groupPasses) {
    const name = pass.sale.package.name;
    if (!groupEligibilityByCustomer[pass.customerId]) {
      groupEligibilityByCustomer[pass.customerId] = [];
    }
    if (!groupEligibilityByCustomer[pass.customerId].includes(name)) {
      groupEligibilityByCustomer[pass.customerId].push(name);
    }
  }

  const days: ScheduleManagerDay[] = [];
  const dayByIso = new Map<string, ScheduleManagerDay>();
  for (let d = new Date(rangeStart); d <= rangeEnd; d = addDays(d, 1)) {
    const iso = toIsoDate(d);
    const day: ScheduleManagerDay = { date: iso, slots: [] };
    days.push(day);
    dayByIso.set(iso, day);
  }

  const todayIso = toIsoDate(today);

  function normalizeStatus(status: string | null | undefined, slotDate: string): string | null {
    const raw = String(status ?? "").trim();
    if (!raw) return null;
    const norm = raw.toLowerCase();
    if (norm.includes("done") && slotDate > todayIso) return "scheduled";
    return raw;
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
      branchLabel: getBranchLabel(tr.branch),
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
      slotStatus: normalizeStatus(tr.status, slotDate),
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
      branchLabel: getBranchLabel(mr.branch),
      trainerId: mr.trainerId ?? null,
      roomId: null,
      customerId: mr.customerId,
      whatsapp: null,
      trialType: null,
      slotDate,
      startTime: formatTimeHHMM(mr.startTime),
      endTime: mr.endTime ? formatTimeHHMM(mr.endTime) : null,
      slotType: "Member",
      slotStatus: normalizeStatus(mr.status, slotDate),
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
        id: b.id,
        role: "MEMBER",
        name: b.customer.fullName,
        customerId: b.customer.id,
        outcome: b.status,
      });
    }

    const slot: BookingSlot = {
      id: cs.id,
      recordType: "session",
      branchId: cs.branchId,
      branchCode: cs.branch.code ?? null,
      branchLabel: getBranchLabel(cs.branch),
      trainerId: cs.trainerId ?? null,
      roomId: cs.roomId ?? null,
      customerId: null,
      whatsapp: null,
      trialType: null,
      sessionKind: cs.kind ?? null,
      age: null,
      gender: null,
      whyBooking: null,
      slotDate,
      startTime: formatTimeHHMM(cs.startTime),
      endTime: formatTimeHHMM(cs.endTime),
      slotType: cs.groupName ?? cs.title,
      slotStatus: normalizeStatus(cs.status, slotDate),
      trainerName: cs.trainer?.name ?? null,
      notes: cs.notes ?? null,
      participants,
      capacity: cs.capacity ?? null,
    };

    targetDay.slots.push(slot);
  }

  for (const day of days) {
    day.slots.sort((a, b) => a.startTime.localeCompare(b.startTime));
  }

  const statusCounts = (() => {
    const counts = {
      scheduled: 0,
      done: 0,
      rescheduled: 0,
      canceled: 0,
      noShow: 0,
      other: 0,
    };

    for (const day of days) {
      for (const slot of day.slots) {
        const raw = String(slot.slotStatus ?? "").toLowerCase();
        const norm = raw.replace(/[^a-z]/g, "");

        if (!norm) continue;
        if (norm.includes("done")) counts.done++;
        else if (norm === "scheduled") counts.scheduled++;
        else if (norm === "rescheduled") counts.rescheduled++;
        else if (norm === "canceled" || norm === "cancelled") counts.canceled++;
        else if (norm === "noshow") counts.noShow++;
        else counts.other++;
      }
    }

    return counts;
  })();

  const prevRangeStart = addDays(rangeStart, -7);
  const nextRangeStart = addDays(rangeStart, 7);

  const baseParams = `${effectiveBranchIdForUi ? `&branchId=${encodeURIComponent(effectiveBranchIdForUi)}` : ""}${effectiveTrainerId ? `&trainerId=${encodeURIComponent(effectiveTrainerId)}` : ""}`;
  const prevHref = `/scheduling?date=${encodeURIComponent(toIsoDate(prevRangeStart))}${baseParams}`;
  const nextHref = `/scheduling?date=${encodeURIComponent(toIsoDate(nextRangeStart))}${baseParams}`;
  const addHref = `/scheduling?date=${encodeURIComponent(rangeStartIso)}${baseParams}&create=1`;

  return (
    <div>
      <PageTitle
        title={t(locale, "page.scheduling.title")}
        description={t(locale, "page.scheduling.desc").replace(/[.。]\s*$/, "")}
        className="mb-2"
      />

      <div className="mb-3 flex flex-col gap-2 md:flex-row md:items-end md:justify-between">
        <div>
          <div className="mb-2 flex gap-2 text-sm font-semibold leading-tight" style={{ color: "var(--foreground)" }}>
            <span aria-hidden>📅</span>
            <span>{rangeDisplayShort}</span>
          </div>
          <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[0.6875rem]" style={{ color: "var(--foreground-muted)" }}>
            <span className="whitespace-nowrap">
              <span className="font-semibold tabular-nums" style={{ color: "var(--foreground)" }}>
                {statusCounts.scheduled}
              </span>{" "}
              Scheduled
            </span>
            <span style={{ color: "var(--color-border)" }}>•</span>
            <span className="whitespace-nowrap">
              <span className="font-semibold tabular-nums" style={{ color: "var(--foreground)" }}>
                {statusCounts.done}
              </span>{" "}
              Done
            </span>
            <span style={{ color: "var(--color-border)" }}>•</span>
            <span className="whitespace-nowrap">
              <span className="font-semibold tabular-nums" style={{ color: "var(--foreground)" }}>
                {statusCounts.rescheduled}
              </span>{" "}
              Rescheduled
            </span>
            <span style={{ color: "var(--color-border)" }}>•</span>
            <span className="whitespace-nowrap">
              <span className="font-semibold tabular-nums" style={{ color: "var(--foreground)" }}>
                {statusCounts.noShow}
              </span>{" "}
              No Show
            </span>
            <span style={{ color: "var(--color-border)" }}>•</span>
            <span className="whitespace-nowrap">
              <span className="font-semibold tabular-nums" style={{ color: "var(--foreground)" }}>
                {statusCounts.canceled}
              </span>{" "}
              Canceled
            </span>
            {statusCounts.other ? (
              <>
                <span style={{ color: "var(--color-border)" }}>•</span>
                <span className="whitespace-nowrap">
                  <span className="font-semibold tabular-nums" style={{ color: "var(--foreground)" }}>
                    {statusCounts.other}
                  </span>{" "}
                  Other
                </span>
              </>
            ) : null}
          </div>
        </div>

        <div className="flex w-full flex-wrap items-end justify-start gap-2 md:w-auto md:justify-end md:self-end">
          <SchedulingFiltersClient
            selectedDateIso={toIsoDate(selectedDate)}
            prevHref={prevHref}
            nextHref={nextHref}
            branchId={effectiveBranchIdForUi ?? ""}
            trainerId={effectiveTrainerId ?? ""}
            scopedBranchId={scopedBranchId}
            branchOptions={branchOptions}
            trainerOptions={trainers.map((t) => ({
              id: t.id,
              name: t.name,
            }))}
            labels={{
              date: t(locale, "table.date"),
              branch: t(locale, "table.branch"),
              trainer: t(locale, "table.trainer"),
              all: t(locale, "common.all"),
            }}
          />

          {canAdd && (
            <a href={addHref} className="btn-add">
              {role === "admin" ? "+ Add Group Session" : "+ Add"}
            </a>
          )}
        </div>
      </div>

      <div id="schedule-grid">
        <ScheduleGridView
          locale={locale}
          days={days}
          branches={branches}
          trainers={trainers}
          members={members}
          activeTrainerId={effectiveTrainerId}
          lockedBranchId={scopedBranchId}
          canEditStatus={canEditStatus}
          canEditTrialMember={canEditTrialMember}
          canManageSessions={canManageSessions}
          canCreateGroupSession={canCreateGroupSession}
          groupSessionOnly={role === "admin"}
          groupClassOptions={groupClassOptions}
          groupClassDefaultCapacityByName={groupClassDefaultCapacityByName}
          groupEligibilityByCustomer={groupEligibilityByCustomer}
          defaultBranchId={effectiveBranchIdForUi}
          defaultTrainerId={effectiveTrainerId}
          createRequested={createRequested}
          defaultDraftDateIso={toIsoDate(selectedDate)}
        />
      </div>
    </div>
  );
}

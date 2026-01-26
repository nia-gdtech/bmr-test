import { PageTitle } from "@/components/PageTitle";
import { prisma } from "@/lib/db";
import { getBranchId, getRole } from "@/lib/auth";
import { getLocale, t } from "@/lib/i18n";
import { ScheduleGridView } from "./_components/ScheduleGridView";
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

function addDays(d: Date, days: number): Date {
  const next = new Date(d);
  next.setDate(next.getDate() + days);
  next.setHours(0, 0, 0, 0);
  return next;
}

function formatTimeHHMM(d: Date): string {
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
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
  const canEditStatus = role === "admin" || role === "cs";

  const sp = searchParams ? await searchParams : {};
  const dateParam = typeof sp.date === "string" ? sp.date.trim() : "";
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const selectedDate = parseIsoDateOnly(dateParam) ?? today;

  const weekStart = startOfWeekMonday(selectedDate);
  const weekEnd = addDays(weekStart, 6);

  const selectedDateIso = toIsoDate(selectedDate);
  const dateStart = new Date(selectedDate);
  dateStart.setHours(0, 0, 0, 0);
  const dateEndExclusive = addDays(dateStart, 1);

  const branchIdParam =
    typeof sp.branchId === "string" ? sp.branchId.trim() : "";
  const effectiveBranchId = scopedBranchId ?? (branchIdParam || null);

  const trainerIdParam =
    typeof sp.trainerId === "string" ? sp.trainerId.trim() : "";
  const effectiveTrainerId = trainerIdParam || null;

  const branches = await prisma.branch.findMany({
    where: {
      status: "active",
      ...(scopedBranchId ? { id: scopedBranchId } : {}),
    },
    orderBy: [{ code: "asc" }, { name: "asc" }],
    select: { id: true, name: true, code: true },
    take: 500,
  });

  const [trainers, members, trialReservations, memberReservations] =
    await Promise.all([
      prisma.employee.findMany({
        where: {
          status: "active",
          roleLabel: "Trainer",
          ...(effectiveBranchId
            ? { branchId: effectiveBranchId }
            : scopedBranchId
              ? { branchId: scopedBranchId }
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
          ...(scopedBranchId ? { branchId: scopedBranchId } : {}),
        },
        orderBy: [{ fullName: "asc" }],
        select: { id: true, fullName: true, branchId: true },
        take: 2000,
      }),
      prisma.trialReservation.findMany({
        where: {
          trialAt: { gte: dateStart, lt: dateEndExclusive },
          ...(effectiveBranchId ? { branchId: effectiveBranchId } : {}),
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
          date: selectedDate,
          ...(effectiveBranchId ? { branchId: effectiveBranchId } : {}),
          ...(effectiveTrainerId ? { trainerId: effectiveTrainerId } : {}),
        },
        orderBy: [{ startTime: "asc" }, { createdAt: "desc" }],
        include: {
          branch: { select: { id: true, name: true, code: true } },
          trainer: { select: { id: true, name: true } },
          customer: { select: { id: true, fullName: true, branchId: true } },
        },
        take: 2000,
      }),
    ]);

  const days: ScheduleManagerDay[] = [{ date: selectedDateIso, slots: [] }];

  for (const tr of trialReservations) {
    if (!tr.trialAt) continue;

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
      branchLabel: tr.branch?.code ?? tr.branch?.name ?? "—",
      trainerId: tr.trainerId ?? null,
      roomId: null,
      customerId: tr.customerId ?? null,
      whatsapp: tr.whatsapp ?? null,
      trialType: tr.trialType,
      slotDate: selectedDateIso,
      startTime,
      endTime,
      slotType: tr.trialType === "paid" ? "Trial Paid" : "Trial Free",
      slotStatus: tr.status,
      trainerName: tr.trainer?.name ?? null,
      notes: tr.notes ?? null,
      participants,
    };

    days[0].slots.push(slot);
  }

  for (const mr of memberReservations) {
    if (!mr.startTime) continue;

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
      branchLabel: mr.branch.code ?? mr.branch.name,
      trainerId: mr.trainerId ?? null,
      roomId: null,
      customerId: mr.customerId,
      whatsapp: null,
      trialType: null,
      slotDate: selectedDateIso,
      startTime: formatTimeHHMM(mr.startTime),
      endTime: mr.endTime ? formatTimeHHMM(mr.endTime) : null,
      slotType: "Member",
      slotStatus: mr.status,
      trainerName: mr.trainer?.name ?? null,
      notes: mr.notes ?? null,
      participants,
    };

    days[0].slots.push(slot);
  }

  days[0].slots.sort((a, b) => a.startTime.localeCompare(b.startTime));

  const weekLabel = formatWeekRangeLabel(
    locale,
    new Date(`${toIsoDate(weekStart)}T00:00:00`),
    new Date(`${toIsoDate(weekEnd)}T00:00:00`),
  );

  const prevDate = addDays(selectedDate, -7);
  const nextDate = addDays(selectedDate, 7);

  const baseParams = `${effectiveBranchId ? `&branchId=${encodeURIComponent(effectiveBranchId)}` : ""}${effectiveTrainerId ? `&trainerId=${encodeURIComponent(effectiveTrainerId)}` : ""}`;
  const prevHref = `/scheduling?date=${encodeURIComponent(toIsoDate(prevDate))}${baseParams}`;
  const nextHref = `/scheduling?date=${encodeURIComponent(toIsoDate(nextDate))}${baseParams}`;

  return (
    <div>
      <PageTitle
        title={t(locale, "page.scheduling.title")}
        description={`${t(locale, "page.scheduling.desc")} · ${weekLabel}`}
      />

      <div className="soft-panel mb-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <form action="/scheduling" className="flex flex-wrap items-end gap-3">
            <label className="block">
              <span className="text-xs text-slate-600">Date</span>
              <input
                name="date"
                type="date"
                defaultValue={selectedDateIso}
                className="soft-input mt-1"
              />
            </label>

            <label className="block">
              <span className="text-xs text-slate-600">Branch</span>
              <select
                name="branchId"
                defaultValue={effectiveBranchId ?? ""}
                disabled={Boolean(scopedBranchId)}
                className="soft-select mt-1"
              >
                <option value="">All</option>
                {branches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {(b.code ? `${b.code} — ` : "") + b.name}
                  </option>
                ))}
              </select>
            </label>

            <label className="block">
              <span className="text-xs text-slate-600">Trainer</span>
              <select
                name="trainerId"
                defaultValue={effectiveTrainerId ?? ""}
                className="soft-select mt-1"
              >
                <option value="">All</option>
                {trainers.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
            </label>

            <button
              type="submit"
              className="soft-button"
            >
              Refresh
            </button>
          </form>

          <div className="flex items-center gap-2">
            <a
              href={prevHref}
              className="soft-button"
            >
              Prev
            </a>
            <a
              href={nextHref}
              className="soft-button"
            >
              Next
            </a>
          </div>
        </div>
      </div>

      <ScheduleGridView
        days={days}
        branches={branches}
        trainers={trainers}
        members={members}
        lockedBranchId={scopedBranchId}
        canEditStatus={canEditStatus}
      />
    </div>
  );
}

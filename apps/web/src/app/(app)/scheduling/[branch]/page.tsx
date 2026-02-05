import Link from "next/link";
import { PageTitle } from "@/components/PageTitle";
import { AutoRefreshQueryForm } from "@/components/AutoRefreshQueryForm";
import { prisma } from "@/lib/db";
import { getBranchId, getRole } from "@/lib/auth";
import { getLocale, t, type Locale } from "@/lib/i18n";
import { createSessionWithOptionalBookingAction } from "../actions";
import { GLOBAL_STATUS_LABELS } from "@/lib/customerLabels";
import { can } from "@/lib/permissions";
import { redirect } from "next/navigation";

function toDateInput(d: Date): string {
  // Use UTC to avoid timezone shifting - database stores dates in UTC
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, "0");
  const day = String(d.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function parseDateOnly(value: string): Date {
  const [y, m, d] = value.split("-").map((part) => Number(part));
  // Use UTC noon (12:00) to ensure the date doesn't shift when converted to/from UTC
  return new Date(Date.UTC(y, (m ?? 1) - 1, d ?? 1, 12, 0, 0, 0));
}

function startOfWeek(d: Date): Date {
  const date = new Date(d);
  const day = date.getDay(); // 0=Sun
  const diff = (day === 0 ? -6 : 1) - day; // Monday-based
  date.setDate(date.getDate() + diff);
  date.setHours(0, 0, 0, 0);
  return date;
}

function endOfWeek(d: Date): Date {
  const start = startOfWeek(d);
  const end = new Date(start);
  end.setDate(end.getDate() + 6);
  end.setHours(0, 0, 0, 0);
  return end;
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

function timeToMinutes(t: Date): number {
  return t.getHours() * 60 + t.getMinutes();
}

type KindKey = "freeTrial" | "paidTrial" | "paidSession" | "groupSession";

function emptyCounts(): Record<KindKey, number> {
  return { freeTrial: 0, paidTrial: 0, paidSession: 0, groupSession: 0 };
}

function buildRecap(
  trainers: Array<{ id: string; name: string }>,
  sessions: Array<{
    trainerId: string | null;
    kind: KindKey;
    startTime: Date;
    endTime: Date;
  }>,
) {
  const rows = new Map<
    string,
    { name: string; counts: Record<KindKey, number> }
  >();

  for (const t of trainers) {
    rows.set(t.id, { name: t.name, counts: emptyCounts() });
  }
  rows.set("__unassigned__", { name: "Other / Event", counts: emptyCounts() });

  for (const s of sessions) {
    const key = s.trainerId ?? "__unassigned__";
    const row = rows.get(key) ?? {
      name: "Other / Event",
      counts: emptyCounts(),
    };
    row.counts[s.kind] = (row.counts[s.kind] ?? 0) + 1;
    rows.set(key, row);
  }

  const ordered = [
    ...trainers.map((t) => ({ key: t.id, ...rows.get(t.id)! })),
    { key: "__unassigned__", ...rows.get("__unassigned__")! },
  ];

  const total = emptyCounts();
  for (const r of ordered) {
    total.freeTrial += r.counts.freeTrial;
    total.paidTrial += r.counts.paidTrial;
    total.paidSession += r.counts.paidSession;
    total.groupSession += r.counts.groupSession;
  }

  return { ordered, total };
}

export default async function BranchSchedulingPage({
  params,
  searchParams,
}: {
  params?: Promise<{ branch?: string }> | { branch?: string };
  searchParams?:
    | Promise<Record<string, string | string[] | undefined>>
    | Record<string, string | string[] | undefined>;
}) {
  const locale = await getLocale();
  const role = await getRole();
  const canAdd = can(role, "scheduling.manage");
  const branchId = await getBranchId();
  const scopedBranchId = (role === "cs" || role === "trainer") && branchId ? branchId : null;
  const resolvedParams = (await params) ?? {};
  const branchCode =
    typeof resolvedParams.branch === "string"
      ? resolvedParams.branch.toUpperCase()
      : "";
  const sp = (await searchParams) ?? {};
  const dateStr =
    typeof sp.date === "string" ? sp.date : toDateInput(new Date());
  const reservationRefParam =
    typeof sp.reservationRef === "string" ? sp.reservationRef.trim() : "";
  const date = parseDateOnly(dateStr);
  const weekStart = startOfWeek(date);
  const weekEnd = endOfWeek(date);
  const monthStart = startOfMonth(date);
  const monthEnd = endOfMonth(date);

  const branch = await prisma.branch.findFirst({
    where: { status: "active", code: branchCode },
    select: { id: true, name: true, code: true },
  });

  if (!branch) {
    return (
      <div>
        <div className="mb-4">
          <Link
            href="/scheduling"
            className="text-xs text-[#999] hover:text-[#333]"
          >
            Back to Scheduling
          </Link>
        </div>
        <div className="alert-warning">
          Branch not found. Please pick a branch from the scheduling overview.
        </div>
      </div>
    );
  }

  if (scopedBranchId && branch.id !== scopedBranchId) {
    const myBranch = await prisma.branch.findUnique({
      where: { id: scopedBranchId },
      select: { code: true },
    });
    const code = String(myBranch?.code ?? "").trim();
    if (code) {
      const usp = new URLSearchParams();
      if (typeof sp.date === "string" && sp.date) usp.set("date", sp.date);
      if (typeof sp.reservationRef === "string" && sp.reservationRef)
        usp.set("reservationRef", sp.reservationRef);
      const qs = usp.toString();
      redirect(qs ? `/scheduling/${code}?${qs}` : `/scheduling/${code}`);
    }
    redirect("/scheduling");
  }

  const dateStart = new Date(date);
  dateStart.setHours(0, 0, 0, 0);
  const dateEndExclusive = new Date(dateStart);
  dateEndExclusive.setDate(dateEndExclusive.getDate() + 1);

  const dayOfWeek = dateStart.getDay();

  const [
    trainers,
    customers,
    trialReservations,
    memberReservations,
    daySessions,
    weekSessions,
    monthSessions,
  ] = await Promise.all([
    prisma.employee.findMany({
      where: { branchId: branch.id, status: "active", roleLabel: "Trainer" },
      orderBy: { name: "asc" },
      select: { id: true, name: true },
    }),
    prisma.customer.findMany({
      where: { status: "active" },
      orderBy: { createdAt: "desc" },
      select: { id: true, fullName: true },
      take: 250,
    }),
    prisma.trialReservation.findMany({
      where: {
        branchId: branch.id,
        status: "scheduled",
        OR: [
          { trialAt: { gte: dateStart, lt: dateEndExclusive } },
          {
            trialAt: null,
            bookingDate: { gte: dateStart, lt: dateEndExclusive },
          },
        ],
      },
      orderBy: [{ trialAt: "asc" }, { bookingDate: "asc" }],
      select: {
        id: true,
        fullName: true,
        whatsapp: true,
        customerId: true,
        trainerId: true,
      },
      take: 200,
    }),
    prisma.memberReservation.findMany({
      where: {
        branchId: branch.id,
        status: "scheduled",
        date,
      },
      orderBy: [{ startTime: "asc" }, { createdAt: "desc" }],
      select: {
        id: true,
        startTime: true,
        endTime: true,
        trainerId: true,
        customer: { select: { id: true, fullName: true, globalStatus: true } },
        notes: true,
      },
      take: 200,
    }),
    prisma.classSession.findMany({
      where: { branchId: branch.id, date },
      orderBy: [{ startTime: "asc" }],
      include: {
        trainer: { select: { id: true, name: true } },
        bookings: {
          include: {
            customer: {
              select: { id: true, fullName: true, globalStatus: true },
            },
          },
        },
      },
    }),
    prisma.classSession.findMany({
      where: { branchId: branch.id, date: { gte: weekStart, lte: weekEnd } },
      select: { trainerId: true, kind: true, startTime: true, endTime: true },
    }),
    prisma.classSession.findMany({
      where: { branchId: branch.id, date: { gte: monthStart, lte: monthEnd } },
      select: { trainerId: true, kind: true, startTime: true, endTime: true },
    }),
  ]);

  const availabilities = await prisma.trainerAvailability.findMany({
    where: {
      trainerId: {
        in: trainers.length ? trainers.map((t) => t.id) : ["__none__"],
      },
      dayOfWeek,
    },
    select: { trainerId: true, startTime: true, endTime: true },
  });

  const dayRecap = buildRecap(
    trainers,
    daySessions.map((s) => ({
      trainerId: s.trainerId,
      kind: s.kind as KindKey,
      startTime: s.startTime,
      endTime: s.endTime,
    })),
  );
  const weekRecap = buildRecap(
    trainers,
    weekSessions.map((s) => ({
      trainerId: s.trainerId,
      kind: s.kind as KindKey,
      startTime: s.startTime,
      endTime: s.endTime,
    })),
  );
  const monthRecap = buildRecap(
    trainers,
    monthSessions.map((s) => ({
      trainerId: s.trainerId,
      kind: s.kind as KindKey,
      startTime: s.startTime,
      endTime: s.endTime,
    })),
  );

  const DAY_START_MIN = 8 * 60;
  const DAY_END_MIN = 20 * 60;

  const availabilityByTrainerId = new Map<
    string,
    Array<{ startMin: number; endMin: number }>
  >();
  for (const a of availabilities) {
    const startMin = timeToMinutes(a.startTime);
    const endMin = timeToMinutes(a.endTime);
    if (endMin <= startMin) continue;
    availabilityByTrainerId.set(a.trainerId, [
      ...(availabilityByTrainerId.get(a.trainerId) ?? []),
      { startMin, endMin },
    ]);
  }

  const kindStyle: Record<KindKey, { cls: string; label: string }> = {
    freeTrial: {
      cls: "bg-pink-200 text-pink-950 border-pink-300",
      label: "Free Trial",
    },
    paidTrial: {
      cls: "bg-rose-200 text-rose-950 border-rose-300",
      label: "Paid Trial",
    },
    paidSession: {
      cls: "bg-amber-200 text-amber-950 border-amber-300",
      label: "Paid Session",
    },
    groupSession: {
      cls: "bg-sky-200 text-sky-950 border-sky-300",
      label: "Group Session",
    },
  };

  const sessionsByTrainer = new Map<string, typeof daySessions>();
  for (const s of daySessions) {
    const key = s.trainerId ?? "__unassigned__";
    sessionsByTrainer.set(key, [...(sessionsByTrainer.get(key) ?? []), s]);
  }

  const rowTrainers = [
    ...trainers,
    { id: "__unassigned__", name: "Other / Event" },
  ];

  const selectedReservationTrainerId = (() => {
    if (!reservationRefParam) return "";
    const [kind, id] = reservationRefParam.split(":");
    if (!id) return "";
    if (kind === "trial") {
      const r = trialReservations.find((x) => x.id === id);
      return r?.trainerId ?? "";
    }
    if (kind === "member") {
      const r = memberReservations.find((x) => x.id === id);
      return r?.trainerId ?? "";
    }
    return "";
  })();

  return (
    <div>
      <div className="mb-4">
        <Link
          href="/scheduling"
          className="text-xs text-[#]500 hover:text-[#4a3535]"
        >
          {t(locale, "common.back")}
        </Link>
      </div>

      <PageTitle
        title={`${t(locale, "page.scheduling.title")} · ${branch.code ?? branch.name}`}
        description={t(locale, "page.schedulingBranch.desc")}
      />

      <div className="grid gap-4 lg:grid-cols-[1.6fr_1fr]">
        <div className="soft-panel">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <AutoRefreshQueryForm
              action="/scheduling"
              className="flex items-end gap-2"
            >
              <label className="block">
                <div className="text-xs text-[#666]">
                  {t(locale, "table.date")}
                </div>
                <input
                  name="date"
                  type="date"
                  defaultValue={dateStr}
                  className="soft-input mt-1"
                />
              </label>
            </AutoRefreshQueryForm>

            <Link
              href={`/reservations?view=calendar&date=${encodeURIComponent(dateStr)}&branchId=${encodeURIComponent(branch.id)}`}
              className="soft-button"
            >
              Reservations
            </Link>

            <div className="flex items-center gap-3">
              <span className="text-xs text-[#8b6b6b]">
                Slots: 08:00–20:00 · 30-min
              </span>
              {canAdd && (
              <a
                href="#add-schedule-form"
                className="btn-add"
              >
                + Add Schedule
              </a>
              )}
            </div>
          </div>

          <div className="mt-4 overflow-x-auto rounded-lg border border-[#eaeaea]">
            {(() => {
              const MINUTE_PX = 1.1;
              const timelineHeight = (DAY_END_MIN - DAY_START_MIN) * MINUTE_PX;
              const columns = rowTrainers;

              type SessionEvent = {
                id: string;
                kind: KindKey;
                title: string;
                customerStatus: string | null;
                startMin: number;
                endMin: number;
                status: string;
              };

              const buildUnavailableSegments = (
                intervals: Array<{ startMin: number; endMin: number }>,
              ) => {
                if (!intervals.length)
                  return [] as Array<{ startMin: number; endMin: number }>;
                const sorted = [...intervals]
                  .filter((i) => i.endMin > i.startMin)
                  .sort((a, b) => a.startMin - b.startMin);
                const merged: Array<{ startMin: number; endMin: number }> = [];
                for (const it of sorted) {
                  const last = merged[merged.length - 1];
                  if (!last || it.startMin > last.endMin)
                    merged.push({ ...it });
                  else last.endMin = Math.max(last.endMin, it.endMin);
                }

                const gaps: Array<{ startMin: number; endMin: number }> = [];
                let cursor = DAY_START_MIN;
                for (const it of merged) {
                  const s = Math.max(DAY_START_MIN, it.startMin);
                  const e = Math.min(DAY_END_MIN, it.endMin);
                  if (s > cursor) gaps.push({ startMin: cursor, endMin: s });
                  cursor = Math.max(cursor, e);
                }
                if (cursor < DAY_END_MIN)
                  gaps.push({ startMin: cursor, endMin: DAY_END_MIN });
                return gaps.filter((g) => g.endMin > g.startMin);
              };

              const positionedByTrainerId = new Map<
                string,
                Array<SessionEvent & { col: number; maxCols: number }>
              >();

              for (const tr of columns) {
                const sessions = sessionsByTrainer.get(tr.id) ?? [];
                const list: SessionEvent[] = sessions
                  .map((s) => {
                    const startMin = timeToMinutes(s.startTime);
                    const endMin = timeToMinutes(s.endTime);
                    const clampedStart = Math.max(DAY_START_MIN, startMin);
                    const clampedEnd = Math.min(DAY_END_MIN, endMin);
                    const primaryCustomer = s.bookings[0]?.customer;
                    const title =
                      primaryCustomer?.fullName ?? s.groupName ?? s.title;
                    const customerStatus = primaryCustomer?.globalStatus
                      ? (GLOBAL_STATUS_LABELS[primaryCustomer.globalStatus as keyof typeof GLOBAL_STATUS_LABELS] ??
                        String(primaryCustomer.globalStatus))
                      : null;
                    return {
                      id: s.id,
                      kind: s.kind as KindKey,
                      title,
                      customerStatus,
                      startMin: clampedStart,
                      endMin: clampedEnd,
                      status: s.status,
                    };
                  })
                  .filter((e) => e.endMin > e.startMin);

                list.sort(
                  (a, b) =>
                    a.startMin - b.startMin || a.title.localeCompare(b.title),
                );

                const active: Array<{ end: number; col: number }> = [];
                const positioned: Array<
                  SessionEvent & { col: number; maxCols: number }
                > = [];
                let maxCols = 1;

                for (const e of list) {
                  for (let i = active.length - 1; i >= 0; i--) {
                    if (active[i].end <= e.startMin) active.splice(i, 1);
                  }
                  const used = new Set(active.map((a) => a.col));
                  let col = 0;
                  while (used.has(col)) col++;
                  active.push({ end: e.endMin, col });
                  maxCols = Math.max(maxCols, col + 1, active.length);
                  positioned.push({ ...e, col, maxCols: 1 });
                }
                for (const e of positioned) e.maxCols = maxCols;
                positionedByTrainerId.set(tr.id, positioned);
              }

              return (
                <div className="rounded-lg" style={{ background: "var(--background)" }}>
                  <div
                    className="grid"
                    style={{ gridTemplateColumns: "64px 1fr" }}
                  >
                    <div
                      className="border-r"
                      style={{ 
                        height: timelineHeight,
                        borderColor: "var(--color-border-strong)",
                        background: "var(--background-muted)"
                      }}
                    >
                      {Array.from({ length: 13 }).map((_, i) => {
                        const hour = 8 + i;
                        return (
                          <div
                            key={hour}
                            className="relative text-[0.625rem]"
                            style={{ height: 60 * MINUTE_PX, color: "var(--foreground-muted)" }}
                          >
                            <div className="absolute -top-2 right-2">
                              {String(hour).padStart(2, "0")}:00
                            </div>
                          </div>
                        );
                      })}
                    </div>

                    <div className="overflow-x-auto">
                      <div
                        className="grid"
                        style={{
                          gridTemplateColumns: `repeat(${columns.length}, minmax(160px, 1fr))`,
                        }}
                      >
                        {columns.map((c) => (
                          <div
                            key={c.id}
                            className="border-r px-3 py-2 text-xs font-medium text-white"
                            style={{ 
                              borderColor: "var(--color-table-header-border)",
                              background: "var(--color-table-header)"
                            }}
                          >
                            {c.name}
                          </div>
                        ))}
                      </div>

                      <div
                        className="relative grid"
                        style={{
                          gridTemplateColumns: `repeat(${columns.length}, minmax(160px, 1fr))`,
                          height: timelineHeight,
                        }}
                      >
                        {Array.from({ length: 24 }).map((_, i) => {
                          const top = i * 30 * MINUTE_PX;
                          return (
                            <div
                              key={i}
                              className="border-t"
                              style={{
                                position: "absolute",
                                left: 0,
                                right: 0,
                                top,
                                borderColor: i % 2 === 0 ? "var(--color-border-strong)" : "var(--color-border)",
                              }}
                            />
                          );
                        })}

                        {columns.map((c, idx) => {
                          const positioned =
                            positionedByTrainerId.get(c.id) ?? [];
                          const showAvailability = c.id !== "__unassigned__";
                          const intervals =
                            availabilityByTrainerId.get(c.id) ?? [];
                          const unavailable = showAvailability
                            ? buildUnavailableSegments(intervals)
                            : [];

                          return (
                            <div
                              key={c.id}
                              className="relative border-r"
                              style={{ gridColumn: idx + 1, borderColor: "var(--color-border)" }}
                            >
                              {unavailable.map((u, i) => {
                                const top =
                                  (u.startMin - DAY_START_MIN) * MINUTE_PX;
                                const height =
                                  (u.endMin - u.startMin) * MINUTE_PX;
                                return (
                                  <div
                                    key={i}
                                    className="absolute right-0 left-0"
                                    style={{ top, height, opacity: 0.5, background: "var(--background-muted)" }}
                                  />
                                );
                              })}

                              {positioned.map((e) => {
                                const style =
                                  kindStyle[e.kind] ?? kindStyle.paidSession;
                                const top =
                                  (e.startMin - DAY_START_MIN) * MINUTE_PX;
                                const height = Math.max(
                                  26,
                                  (e.endMin - e.startMin) * MINUTE_PX,
                                );
                                const maxCols = Math.max(1, e.maxCols);
                                const widthPct = 100 / maxCols;
                                const leftPct = e.col * widthPct;

                                const statusCls =
                                  e.status === "canceled"
                                    ? "opacity-50"
                                    : e.status === "done"
                                      ? "ring-1 ring-green-300"
                                      : "";

                                return (
                                  <div
                                    key={e.id}
                                    className={`absolute rounded-md border p-2 text-xs shadow-sm ${style.cls} ${statusCls}`}
                                    style={{
                                      top,
                                      height,
                                      left: `calc(${leftPct}% + 6px)`,
                                      width: `calc(${widthPct}% - 12px)`,
                                    }}
                                    title={`${e.title} (${style.label})`}
                                  >
                                    <div className="truncate font-medium">
                                      {e.title}
                                    </div>
                                    {e.customerStatus ? (
                                      <div className="truncate text-[0.625rem] opacity-90">
                                        {e.customerStatus}
                                      </div>
                                    ) : null}
                                    <div className="truncate text-[0.625rem] opacity-80">
                                      {style.label}
                                    </div>
                                  </div>
                                );
                              })}

                              {positioned.length === 0 ? (
                                <div className="absolute top-3 left-3 text-xs text-[#999]">
                                  —
                                </div>
                              ) : null}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                </div>
              );
            })()}
          </div>

          {canAdd && (
          <div id="add-schedule-form" className="soft-panel-muted mt-4">
            <div className="text-sm font-medium text-[#222]">
              Add schedule item
            </div>
            <div className="mt-1 text-xs text-[#8b6b6b]">
              Creates a session (and optionally a booking).
            </div>
            <form
              action={createSessionWithOptionalBookingAction}
              className="mt-3 grid gap-3 md:grid-cols-6"
            >
              <input type="hidden" name="branchId" value={branch.id} />
              <input
                type="hidden"
                name="branchCode"
                value={branch.code ?? branchCode}
              />
              <input type="hidden" name="date" value={dateStr} />

              <label className="block md:col-span-2">
                <span className="text-xs text-[#6b4f4f]">Title</span>
                <input
                  name="title"
                  placeholder="e.g. Trial / Personal / Group"
                  className="soft-input mt-1 w-full"
                />
              </label>

              <label className="block md:col-span-2">
                <span className="text-xs text-[#6b4f4f]">
                  Reservation (optional)
                </span>
                <select
                  name="reservationRef"
                  defaultValue={reservationRefParam || ""}
                  className="soft-select mt-1 w-full"
                >
                  <option value="">—</option>
                  {trialReservations.length ? (
                    <optgroup label="Trial reservations">
                      {trialReservations.map((r) => (
                        <option key={r.id} value={`trial:${r.id}`}>
                          {r.fullName}
                          {r.whatsapp ? ` (${r.whatsapp})` : ""}
                          {r.customerId ? "" : " · will create customer"}
                        </option>
                      ))}
                    </optgroup>
                  ) : null}
                  {memberReservations.length ? (
                    <optgroup label="Member reservations">
                      {memberReservations.map((r) => {
                        const label =
                          GLOBAL_STATUS_LABELS[r.customer.globalStatus as keyof typeof GLOBAL_STATUS_LABELS] ??
                          String(r.customer.globalStatus);
                        const time = r.startTime
                          ? `${String(r.startTime.getHours()).padStart(2, "0")}:${String(r.startTime.getMinutes()).padStart(2, "0")}`
                          : "";
                        return (
                          <option key={r.id} value={`member:${r.id}`}>
                            {time ? `${time} · ` : ""}
                            {r.customer.fullName} · {label}
                            {r.notes ? ` · ${r.notes}` : ""}
                          </option>
                        );
                      })}
                    </optgroup>
                  ) : null}
                </select>
              </label>

              <label className="block">
                <span className="text-xs text-[#6b4f4f]">Kind</span>
                <select
                  name="kind"
                  defaultValue="paidSession"
                  className="soft-select mt-1 w-full"
                >
                  <option value="freeTrial">Free Trial</option>
                  <option value="paidTrial">Paid Trial</option>
                  <option value="paidSession">Paid Session</option>
                  <option value="groupSession">Group Session</option>
                </select>
              </label>

              <label className="block">
                <span className="text-xs text-[#6b4f4f]">Trainer</span>
                <select
                  name="trainerId"
                  defaultValue={selectedReservationTrainerId || ""}
                  className="soft-select mt-1 w-full"
                >
                  <option value="">—</option>
                  {trainers.map((tr) => (
                    <option key={tr.id} value={tr.id}>
                      {tr.name}
                    </option>
                  ))}
                </select>
              </label>

              <label className="block">
                <span className="text-xs text-[#6b4f4f]">Start</span>
                <input
                  name="startTime"
                  type="time"
                  defaultValue="10:00"
                  className="soft-input mt-1 w-full"
                  required
                />
              </label>

              <label className="block">
                <span className="text-xs text-[#6b4f4f]">End</span>
                <input
                  name="endTime"
                  type="time"
                  defaultValue="11:00"
                  className="soft-input mt-1 w-full"
                  required
                />
              </label>

              <label className="block md:col-span-3">
                <span className="text-xs text-[#6b4f4f]">
                  Customer (optional)
                </span>
                <select
                  name="customerId"
                  defaultValue=""
                  className="soft-select mt-1 w-full"
                >
                  <option value="">—</option>
                  {customers.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.fullName}
                    </option>
                  ))}
                </select>
              </label>

              <div className="md:col-span-2" />
              <button type="submit" className="btn-add">
                + Add
              </button>
            </form>
          </div>
          )}
        </div>

        <div className="space-y-4">
          <div className="soft-panel">
            <div className="text-sm font-medium text-[#390002]">
              Daily recap
            </div>
            <div className="mt-1 text-xs text-[#8b6b6b]">{dateStr}</div>
            <RecapTable locale={locale} recap={dayRecap} />
          </div>

          <div className="soft-panel">
            <div className="text-sm font-medium text-[#390002]">
              Weekly recap
            </div>
            <div className="mt-1 text-xs text-[#8b6b6b]">
              {toDateInput(weekStart)} – {toDateInput(weekEnd)}
            </div>
            <RecapTable locale={locale} recap={weekRecap} />
          </div>

          <div className="soft-panel">
            <div className="text-sm font-medium text-[#390002]">
              Monthly recap
            </div>
            <div className="mt-1 text-xs text-[#8b6b6b]">
              {toDateInput(monthStart)} – {toDateInput(monthEnd)}
            </div>
            <RecapTable locale={locale} recap={monthRecap} />
          </div>
        </div>
      </div>
    </div>
  );
}

function RecapTable({
  locale,
  recap,
}: {
  locale: Locale;
  recap: {
    ordered: Array<{
      key: string;
      name: string;
      counts: Record<KindKey, number>;
    }>;
    total: Record<KindKey, number>;
  };
}) {
  const fmt = (v: number) => String(Math.round(v));

  return (
    <div className="soft-table-wrap mt-3">
      <table className="w-full border-separate border-spacing-0">
        <thead className="soft-thead">
          <tr className="text-left text-xs text-slate-600">
            <th className="soft-th">{t(locale, "table.trainer")}</th>
            <th className="soft-th">{t(locale, "table.freeTrial")}</th>
            <th className="soft-th">{t(locale, "table.paidTrial")}</th>
            <th className="soft-th">{t(locale, "table.paidSession")}</th>
            <th className="soft-th">{t(locale, "table.group")}</th>
          </tr>
        </thead>
        <tbody>
          {recap.ordered.map((r) => (
            <tr key={r.key} className="text-xs text-[#4a3535]">
              <td className="soft-td font-medium text-[#390002]">{r.name}</td>
              <td className="soft-td">{fmt(r.counts.freeTrial)}</td>
              <td className="soft-td">{fmt(r.counts.paidTrial)}</td>
              <td className="soft-td">{fmt(r.counts.paidSession)}</td>
              <td className="soft-td">{fmt(r.counts.groupSession)}</td>
            </tr>
          ))}
          <tr className="bg-[#f5f0f0] text-xs">
            <td className="soft-td border-t border-[#dfd6d6] font-semibold text-[#390002]">
              {t(locale, "table.total")}
            </td>
            <td className="soft-td border-t border-[#dfd6d6] font-semibold text-[#390002]">
              {fmt(recap.total.freeTrial)}
            </td>
            <td className="soft-td border-t border-[#dfd6d6] font-semibold text-[#390002]">
              {fmt(recap.total.paidTrial)}
            </td>
            <td className="soft-td border-t border-[#dfd6d6] font-semibold text-slate-900">
              {fmt(recap.total.paidSession)}
            </td>
            <td className="soft-td border-t border-slate-200 font-semibold text-slate-900">
              {fmt(recap.total.groupSession)}
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  );
}

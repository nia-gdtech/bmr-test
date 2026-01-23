import Link from "next/link";
import { PageTitle } from "@/components/PageTitle";
import { prisma } from "@/lib/db";
import { getBranchId, getRole } from "@/lib/auth";
import { getLocale, t } from "@/lib/i18n";
import { createSessionWithOptionalBookingAction } from "../actions";

function toDateInput(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function parseDateOnly(value: string): Date {
  const [y, m, d] = value.split("-").map((part) => Number(part));
  const date = new Date(y, (m ?? 1) - 1, d ?? 1);
  date.setHours(0, 0, 0, 0);
  return date;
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
  sessions: Array<{ trainerId: string | null; kind: KindKey; startTime: Date; endTime: Date }>,
) {
  const rows = new Map<string, { name: string; counts: Record<KindKey, number> }>();

  for (const t of trainers) {
    rows.set(t.id, { name: t.name, counts: emptyCounts() });
  }
  rows.set("__unassigned__", { name: "Other / Event", counts: emptyCounts() });

  for (const s of sessions) {
    const key = s.trainerId ?? "__unassigned__";
    const row = rows.get(key) ?? { name: "Other / Event", counts: emptyCounts() };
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
  const scopedBranchId = role === "cs" ? await getBranchId() : null;
  const resolvedParams = (await params) ?? {};
  const branchCode = typeof resolvedParams.branch === "string" ? resolvedParams.branch.toUpperCase() : "";
  const sp = (await searchParams) ?? {};
  const dateStr = typeof sp.date === "string" ? sp.date : toDateInput(new Date());
  const reservationRefParam = typeof sp.reservationRef === "string" ? sp.reservationRef.trim() : "";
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
          <Link href="/scheduling" className="text-xs text-zinc-500 hover:text-zinc-700">
            Back to Scheduling
          </Link>
        </div>
        <div className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
          Branch not found. Please pick a branch from the scheduling overview.
        </div>
      </div>
    );
  }

  if (scopedBranchId && branch.id !== scopedBranchId) {
    return (
      <div>
        <div className="mb-4">
          <Link href="/scheduling" className="text-xs text-zinc-500 hover:text-zinc-700">
            Back to Scheduling
          </Link>
        </div>
        <div className="rounded-lg border border-rose-200 bg-rose-50 p-4 text-sm text-rose-900">
          Forbidden: CS can only view their own branch schedule.
        </div>
      </div>
    );
  }

  const dateStart = new Date(date);
  dateStart.setHours(0, 0, 0, 0);
  const dateEndExclusive = new Date(dateStart);
  dateEndExclusive.setDate(dateEndExclusive.getDate() + 1);

  const dayOfWeek = dateStart.getDay();

  const [trainers, customers, trialReservations, memberReservations, daySessions, weekSessions, monthSessions] =
    await Promise.all([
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
            { trialAt: null, bookingDate: { gte: dateStart, lt: dateEndExclusive } },
          ],
        },
        orderBy: [{ trialAt: "asc" }, { bookingDate: "asc" }],
        select: { id: true, fullName: true, whatsapp: true, customerId: true, trainerId: true },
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
            include: { customer: { select: { id: true, fullName: true, globalStatus: true } } },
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
      trainerId: { in: trainers.length ? trainers.map((t) => t.id) : ["__none__"] },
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

  const availabilityByTrainerId = new Map<string, Array<{ startMin: number; endMin: number }>>();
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
    freeTrial: { cls: "bg-pink-200 text-pink-950 border-pink-300", label: "Free Trial" },
    paidTrial: { cls: "bg-rose-200 text-rose-950 border-rose-300", label: "Paid Trial" },
    paidSession: { cls: "bg-amber-200 text-amber-950 border-amber-300", label: "Paid Session" },
    groupSession: { cls: "bg-sky-200 text-sky-950 border-sky-300", label: "Group Session" },
  };

  const statusLabel: Record<string, string> = {
    trialFree: "Trial Free",
    trialPaid: "Trial Paid",
    memberActive: "Member",
    memberInactive: "Member Inactive",
  };

  const sessionsByTrainer = new Map<string, typeof daySessions>();
  for (const s of daySessions) {
    const key = s.trainerId ?? "__unassigned__";
    sessionsByTrainer.set(key, [...(sessionsByTrainer.get(key) ?? []), s]);
  }

  const rowTrainers = [...trainers, { id: "__unassigned__", name: "Other / Event" }];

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
          className="text-xs text-zinc-500 hover:text-zinc-700"
        >
          Back to Scheduling
        </Link>
      </div>

      <PageTitle
        title={`${t(locale, "page.scheduling.title")} · ${branch.code ?? ""} ${branch.name}`}
        description="Daily grid + weekly/monthly recap."
      />

      <div className="grid gap-4 lg:grid-cols-[1.6fr_1fr]">
        <div className="rounded-lg border border-zinc-200 bg-white p-4">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <form action="/scheduling" className="flex items-end gap-2">
              <label className="block">
                <span className="text-xs text-zinc-600">Date</span>
                <input
                  name="date"
                  type="date"
                  defaultValue={dateStr}
                  className="mt-1 rounded-md border border-zinc-200 bg-white px-3 py-2 text-sm"
                />
              </label>
              <Link
                href={`/scheduling/${branchCode}?date=${encodeURIComponent(dateStr)}`}
                className="rounded-md border border-zinc-200 bg-white px-3 py-2 text-sm text-zinc-700 hover:bg-zinc-50"
              >
                Refresh
              </Link>
              <Link
                href={`/reservations?view=calendar&date=${encodeURIComponent(dateStr)}&branchId=${encodeURIComponent(branch.id)}`}
                className="rounded-md border border-zinc-200 bg-white px-3 py-2 text-sm text-zinc-700 hover:bg-zinc-50"
              >
                Reservations
              </Link>
            </form>

            <div className="text-xs text-zinc-500">
              Slots: 08:00–20:00 · 30-min
            </div>
          </div>

          <div className="mt-4 overflow-x-auto rounded-lg border border-zinc-200">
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

              const buildUnavailableSegments = (intervals: Array<{ startMin: number; endMin: number }>) => {
                if (!intervals.length) return [] as Array<{ startMin: number; endMin: number }>;
                const sorted = [...intervals]
                  .filter((i) => i.endMin > i.startMin)
                  .sort((a, b) => a.startMin - b.startMin);
                const merged: Array<{ startMin: number; endMin: number }> = [];
                for (const it of sorted) {
                  const last = merged[merged.length - 1];
                  if (!last || it.startMin > last.endMin) merged.push({ ...it });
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
                if (cursor < DAY_END_MIN) gaps.push({ startMin: cursor, endMin: DAY_END_MIN });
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
                    const title = primaryCustomer?.fullName ?? s.groupName ?? s.title;
                    const customerStatus = primaryCustomer?.globalStatus
                      ? (statusLabel[String(primaryCustomer.globalStatus)] ?? String(primaryCustomer.globalStatus))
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

                list.sort((a, b) => (a.startMin - b.startMin) || a.title.localeCompare(b.title));

                const active: Array<{ end: number; col: number }> = [];
                const positioned: Array<SessionEvent & { col: number; maxCols: number }> = [];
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
                <div className="rounded-lg bg-white">
                  <div className="grid" style={{ gridTemplateColumns: "64px 1fr" }}>
                    <div className="border-r border-zinc-200 bg-zinc-50" style={{ height: timelineHeight }}>
                      {Array.from({ length: 13 }).map((_, i) => {
                        const hour = 8 + i;
                        return (
                          <div
                            key={hour}
                            className="relative text-[10px] text-zinc-500"
                            style={{ height: 60 * MINUTE_PX }}
                          >
                            <div className="absolute -top-2 right-2">{String(hour).padStart(2, "0")}:00</div>
                          </div>
                        );
                      })}
                    </div>

                    <div className="overflow-x-auto">
                      <div
                        className="grid"
                        style={{
                          gridTemplateColumns: `repeat(${columns.length}, minmax(220px, 1fr))`,
                        }}
                      >
                        {columns.map((c) => (
                          <div
                            key={c.id}
                            className="border-r border-zinc-200 bg-zinc-50 px-3 py-2 text-xs font-medium text-zinc-700"
                          >
                            {c.name}
                          </div>
                        ))}
                      </div>

                      <div
                        className="relative grid"
                        style={{
                          gridTemplateColumns: `repeat(${columns.length}, minmax(220px, 1fr))`,
                          height: timelineHeight,
                        }}
                      >
                        {Array.from({ length: 24 }).map((_, i) => {
                          const top = i * 30 * MINUTE_PX;
                          return (
                            <div
                              key={i}
                              className={i % 2 === 0 ? "border-t border-zinc-200" : "border-t border-zinc-100"}
                              style={{ position: "absolute", left: 0, right: 0, top }}
                            />
                          );
                        })}

                        {columns.map((c, idx) => {
                          const positioned = positionedByTrainerId.get(c.id) ?? [];
                          const showAvailability = c.id !== "__unassigned__";
                          const intervals = availabilityByTrainerId.get(c.id) ?? [];
                          const unavailable = showAvailability ? buildUnavailableSegments(intervals) : [];

                          return (
                            <div
                              key={c.id}
                              className="relative border-r border-zinc-100"
                              style={{ gridColumn: idx + 1 }}
                            >
                              {unavailable.map((u, i) => {
                                const top = (u.startMin - DAY_START_MIN) * MINUTE_PX;
                                const height = (u.endMin - u.startMin) * MINUTE_PX;
                                return (
                                  <div
                                    key={i}
                                    className="absolute left-0 right-0 bg-zinc-100"
                                    style={{ top, height, opacity: 0.7 }}
                                  />
                                );
                              })}

                              {positioned.map((e) => {
                                const style = kindStyle[e.kind] ?? kindStyle.paidSession;
                                const top = (e.startMin - DAY_START_MIN) * MINUTE_PX;
                                const height = Math.max(26, (e.endMin - e.startMin) * MINUTE_PX);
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
                                    <div className="truncate font-medium">{e.title}</div>
                                    {e.customerStatus ? (
                                      <div className="truncate text-[10px] opacity-90">{e.customerStatus}</div>
                                    ) : null}
                                    <div className="truncate text-[10px] opacity-80">{style.label}</div>
                                  </div>
                                );
                              })}

                              {positioned.length === 0 ? (
                                <div className="absolute left-3 top-3 text-xs text-zinc-400">—</div>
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

          <div className="mt-4 rounded-lg border border-zinc-200 bg-zinc-50 p-4">
            <div className="text-sm font-medium text-zinc-900">Add schedule item</div>
            <div className="mt-1 text-xs text-zinc-500">
              Creates a session (and optionally a booking).
            </div>
            <form
              action={createSessionWithOptionalBookingAction}
              className="mt-3 grid gap-3 md:grid-cols-6"
            >
              <input type="hidden" name="branchId" value={branch.id} />
              <input type="hidden" name="branchCode" value={branch.code ?? branchCode} />
              <input type="hidden" name="date" value={dateStr} />

              <label className="block md:col-span-2">
                <span className="text-xs text-zinc-600">Title</span>
                <input
                  name="title"
                  placeholder="e.g. Trial / Personal / Group"
                  className="mt-1 w-full rounded-md border border-zinc-200 bg-white px-3 py-2 text-sm"
                />
              </label>

              <label className="block md:col-span-2">
                <span className="text-xs text-zinc-600">Reservation (optional)</span>
                <select
                  name="reservationRef"
                  defaultValue={reservationRefParam || ""}
                  className="mt-1 w-full rounded-md border border-zinc-200 bg-white px-3 py-2 text-sm"
                >
                  <option value="">—</option>
                  {trialReservations.length ? (
                    <optgroup label="Trial reservations">
                      {trialReservations.map((r) => (
                        <option key={r.id} value={`trial:${r.id}`}>
                          {r.fullName}{r.whatsapp ? ` (${r.whatsapp})` : ""}
                          {r.customerId ? "" : " · will create customer"}
                        </option>
                      ))}
                    </optgroup>
                  ) : null}
                  {memberReservations.length ? (
                    <optgroup label="Member reservations">
                      {memberReservations.map((r) => {
                        const label = statusLabel[String(r.customer.globalStatus)] ?? String(r.customer.globalStatus);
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
                <span className="text-xs text-zinc-600">Kind</span>
                <select
                  name="kind"
                  defaultValue="paidSession"
                  className="mt-1 w-full rounded-md border border-zinc-200 bg-white px-3 py-2 text-sm"
                >
                  <option value="freeTrial">Free Trial</option>
                  <option value="paidTrial">Paid Trial</option>
                  <option value="paidSession">Paid Session</option>
                  <option value="groupSession">Group Session</option>
                </select>
              </label>

              <label className="block">
                <span className="text-xs text-zinc-600">Trainer</span>
                <select
                  name="trainerId"
                  defaultValue={selectedReservationTrainerId || ""}
                  className="mt-1 w-full rounded-md border border-zinc-200 bg-white px-3 py-2 text-sm"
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
                <span className="text-xs text-zinc-600">Start</span>
                <input
                  name="startTime"
                  type="time"
                  defaultValue="10:00"
                  className="mt-1 w-full rounded-md border border-zinc-200 bg-white px-3 py-2 text-sm"
                  required
                />
              </label>

              <label className="block">
                <span className="text-xs text-zinc-600">End</span>
                <input
                  name="endTime"
                  type="time"
                  defaultValue="11:00"
                  className="mt-1 w-full rounded-md border border-zinc-200 bg-white px-3 py-2 text-sm"
                  required
                />
              </label>

              <label className="block md:col-span-3">
                <span className="text-xs text-zinc-600">Customer (optional)</span>
                <select
                  name="customerId"
                  defaultValue=""
                  className="mt-1 w-full rounded-md border border-zinc-200 bg-white px-3 py-2 text-sm"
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
              <button
                type="submit"
                className="rounded-md bg-zinc-900 px-4 py-2 text-sm font-medium text-white"
              >
                Add
              </button>
            </form>
          </div>
        </div>

        <div className="space-y-4">
          <div className="rounded-lg border border-zinc-200 bg-white p-4">
            <div className="text-sm font-medium text-zinc-900">Daily recap</div>
            <div className="mt-1 text-xs text-zinc-500">{dateStr}</div>
            <RecapTable recap={dayRecap} />
          </div>

          <div className="rounded-lg border border-zinc-200 bg-white p-4">
            <div className="text-sm font-medium text-zinc-900">Weekly recap</div>
            <div className="mt-1 text-xs text-zinc-500">
              {toDateInput(weekStart)} – {toDateInput(weekEnd)}
            </div>
            <RecapTable recap={weekRecap} />
          </div>

          <div className="rounded-lg border border-zinc-200 bg-white p-4">
            <div className="text-sm font-medium text-zinc-900">Monthly recap</div>
            <div className="mt-1 text-xs text-zinc-500">
              {toDateInput(monthStart)} – {toDateInput(monthEnd)}
            </div>
            <RecapTable recap={monthRecap} />
          </div>
        </div>
      </div>
    </div>
  );
}

function RecapTable({
  recap,
}: {
  recap: {
    ordered: Array<{ key: string; name: string; counts: Record<KindKey, number> }>;
    total: Record<KindKey, number>;
  };
}) {
  const fmt = (v: number) => String(Math.round(v));

  return (
    <div className="mt-3 overflow-x-auto rounded-lg border border-zinc-200">
      <table className="w-full border-separate border-spacing-0">
        <thead className="bg-zinc-50">
          <tr className="text-left text-xs text-zinc-600">
            <th className="border-b border-zinc-200 px-3 py-2">Trainer</th>
            <th className="border-b border-zinc-200 px-3 py-2">Free Trial</th>
            <th className="border-b border-zinc-200 px-3 py-2">Paid Trial</th>
            <th className="border-b border-zinc-200 px-3 py-2">Paid Session</th>
            <th className="border-b border-zinc-200 px-3 py-2">Group</th>
          </tr>
        </thead>
        <tbody>
          {recap.ordered.map((r) => (
            <tr key={r.key} className="text-xs text-zinc-700">
              <td className="border-b border-zinc-100 px-3 py-2 font-medium text-zinc-900">
                {r.name}
              </td>
              <td className="border-b border-zinc-100 px-3 py-2">{fmt(r.counts.freeTrial)}</td>
              <td className="border-b border-zinc-100 px-3 py-2">{fmt(r.counts.paidTrial)}</td>
              <td className="border-b border-zinc-100 px-3 py-2">{fmt(r.counts.paidSession)}</td>
              <td className="border-b border-zinc-100 px-3 py-2">{fmt(r.counts.groupSession)}</td>
            </tr>
          ))}
          <tr className="bg-zinc-50 text-xs">
            <td className="border-t border-zinc-200 px-3 py-2 font-semibold text-zinc-900">
              Total
            </td>
            <td className="border-t border-zinc-200 px-3 py-2 font-semibold text-zinc-900">
              {fmt(recap.total.freeTrial)}
            </td>
            <td className="border-t border-zinc-200 px-3 py-2 font-semibold text-zinc-900">
              {fmt(recap.total.paidTrial)}
            </td>
            <td className="border-t border-zinc-200 px-3 py-2 font-semibold text-zinc-900">
              {fmt(recap.total.paidSession)}
            </td>
            <td className="border-t border-zinc-200 px-3 py-2 font-semibold text-zinc-900">
              {fmt(recap.total.groupSession)}
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  );
}

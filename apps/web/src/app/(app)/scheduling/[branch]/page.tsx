import Link from "next/link";
import { PageTitle } from "@/components/PageTitle";
import { prisma } from "@/lib/db";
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

function hoursBetween(startTime: Date, endTime: Date): number {
  const ms = endTime.getTime() - startTime.getTime();
  if (!Number.isFinite(ms) || ms <= 0) return 0;
  return ms / (1000 * 60 * 60);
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
    const h = hoursBetween(s.startTime, s.endTime);
    row.counts[s.kind] = (row.counts[s.kind] ?? 0) + h;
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
  params?: { branch?: string };
  searchParams?: Record<string, string | string[] | undefined>;
}) {
  const locale = await getLocale();
  const branchCode = typeof params?.branch === "string" ? params.branch.toUpperCase() : "";
  const sp = searchParams ?? {};
  const dateStr = typeof sp.date === "string" ? sp.date : toDateInput(new Date());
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

  const dateStart = new Date(date);
  dateStart.setHours(0, 0, 0, 0);
  const dateEndExclusive = new Date(dateStart);
  dateEndExclusive.setDate(dateEndExclusive.getDate() + 1);

  const [trainers, rooms, customers, trialReservations, memberReservations, daySessions, weekSessions, monthSessions] =
    await Promise.all([
      prisma.employee.findMany({
        where: { branchId: branch.id, status: "active", roleLabel: "Trainer" },
        orderBy: { name: "asc" },
        select: { id: true, name: true },
      }),
      prisma.room.findMany({
        where: { branchId: branch.id, status: "active" },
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
        select: { id: true, fullName: true, whatsapp: true, customerId: true },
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
          room: { select: { name: true } },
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
  const SLOT_MIN = 30;
  const slotCount = (DAY_END_MIN - DAY_START_MIN) / SLOT_MIN;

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
            </form>

            <div className="text-xs text-zinc-500">
              Slots: 08:00–20:00 · 30-min
            </div>
          </div>

          <div className="mt-4 overflow-x-auto rounded-lg border border-zinc-200">
            <div className="min-w-[1200px]">
              {/* Header */}
              <div className="grid" style={{ gridTemplateColumns: `180px 1fr` }}>
                <div className="border-b border-zinc-200 bg-zinc-50 px-3 py-2 text-xs font-medium text-zinc-700">
                  Trainer
                </div>
                <div
                  className="grid border-b border-zinc-200 bg-zinc-50"
                  style={{ gridTemplateColumns: `repeat(${slotCount}, minmax(28px, 1fr))` }}
                >
                  {Array.from({ length: slotCount }).map((_, idx) => {
                    const minutes = DAY_START_MIN + idx * SLOT_MIN;
                    const isHour = minutes % 60 === 0;
                    const label = isHour
                      ? `${String(Math.floor(minutes / 60)).padStart(2, "0")}:00`
                      : "";
                    return (
                      <div
                        key={idx}
                        className={`border-l border-zinc-200 px-1 py-2 text-[10px] text-zinc-600 ${
                          isHour ? "font-medium" : ""
                        }`}
                      >
                        {label}
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Rows */}
              {rowTrainers.map((tr) => {
                const sessions = sessionsByTrainer.get(tr.id) ?? [];
                return (
                  <div key={tr.id} className="grid" style={{ gridTemplateColumns: `180px 1fr` }}>
                    <div className="border-b border-zinc-100 bg-white px-3 py-3 text-sm font-medium text-zinc-900">
                      {tr.name}
                    </div>
                    <div
                      className="relative grid border-b border-zinc-100 bg-white"
                      style={{ gridTemplateColumns: `repeat(${slotCount}, minmax(28px, 1fr))` }}
                    >
                      {Array.from({ length: slotCount }).map((_, idx) => (
                        <div key={idx} className="border-l border-zinc-100" />
                      ))}

                      {sessions.map((s) => {
                        const startMin = timeToMinutes(s.startTime);
                        const endMin = timeToMinutes(s.endTime);
                        const clampedStart = Math.max(DAY_START_MIN, startMin);
                        const clampedEnd = Math.min(DAY_END_MIN, endMin);
                        const startSlot = Math.floor((clampedStart - DAY_START_MIN) / SLOT_MIN);
                        const spanSlots = Math.max(
                          1,
                          Math.ceil((clampedEnd - clampedStart) / SLOT_MIN),
                        );
                        const kind = s.kind as KindKey;
                        const style = kindStyle[kind] ?? kindStyle.paidSession;
                        const primaryCustomer = s.bookings[0]?.customer;
                        const primaryName = primaryCustomer?.fullName ?? s.groupName ?? s.title;
                        const primaryStatus = primaryCustomer?.globalStatus
                          ? (statusLabel[String(primaryCustomer.globalStatus)] ?? String(primaryCustomer.globalStatus))
                          : null;
                        const secondary = `${style.label}${s.room?.name ? ` · ${s.room.name}` : ""}`;

                        return (
                          <div
                            key={s.id}
                            className={`m-1 rounded-md border px-2 py-1 text-[11px] leading-tight shadow-sm ${style.cls}`}
                            style={{ gridColumn: `${startSlot + 1} / span ${spanSlots}` }}
                            title={`${primaryName} (${secondary})`}
                          >
                            <div className="truncate font-medium">{primaryName}</div>
                            {primaryStatus ? (
                              <div className="truncate text-[10px] opacity-90">{primaryStatus}</div>
                            ) : null}
                            <div className="truncate opacity-80">{secondary}</div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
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
                  defaultValue=""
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
                  defaultValue=""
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
                <span className="text-xs text-zinc-600">Room</span>
                <select
                  name="roomId"
                  defaultValue=""
                  className="mt-1 w-full rounded-md border border-zinc-200 bg-white px-3 py-2 text-sm"
                >
                  <option value="">—</option>
                  {rooms.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.name}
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
  const fmt = (v: number) => {
    const rounded = Math.round(v * 2) / 2;
    return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1);
  };

  return (
    <div className="mt-3 overflow-x-auto rounded-lg border border-zinc-200">
      <table className="w-full border-separate border-spacing-0">
        <thead className="bg-zinc-50">
          <tr className="text-left text-xs text-zinc-600">
            <th className="border-b border-zinc-200 px-3 py-2">Trainer</th>
            <th className="border-b border-zinc-200 px-3 py-2">Free Trial (hrs)</th>
            <th className="border-b border-zinc-200 px-3 py-2">Paid Trial (hrs)</th>
            <th className="border-b border-zinc-200 px-3 py-2">Paid Session (hrs)</th>
            <th className="border-b border-zinc-200 px-3 py-2">Group (hrs)</th>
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

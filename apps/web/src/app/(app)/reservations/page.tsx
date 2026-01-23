import { PageTitle } from "@/components/PageTitle";
import { prisma } from "@/lib/db";
import { getBranchId, getRole } from "@/lib/auth";
import { getLocale, t } from "@/lib/i18n";
import { createReservationAction, updateReservationStatusAction } from "./actions";

export const dynamic = "force-dynamic";

function fmtTime(d: Date | null | undefined): string {
  if (!d) return "";
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

function fmtDate(d: Date | null | undefined): string {
  if (!d) return "";
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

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

function minutesOf(t: Date): number {
  return t.getHours() * 60 + t.getMinutes();
}

export default async function ReservationsPage({
  searchParams,
}: {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}) {
  const locale = await getLocale();
  const role = await getRole();
  const branchId = await getBranchId();

  const sp = searchParams ? await searchParams : {};
  const type = typeof sp.type === "string" && sp.type === "member" ? "member" : "trial";
  const view = typeof sp.view === "string" && sp.view === "list" ? "list" : "calendar";
  const q = typeof sp.q === "string" ? sp.q.trim() : "";
  const error = typeof sp.error === "string" ? sp.error : null;

  const today = toDateInput(new Date());
  const dateStr = typeof sp.date === "string" ? sp.date : today;
  const selectedDate = parseDateOnly(dateStr);

  const branchIdParam = typeof sp.branchId === "string" ? sp.branchId.trim() : "";

  const scopedBranchId = role === "cs" && branchId ? branchId : null;
  const effectiveBranchId = scopedBranchId ?? branchIdParam;
  const canWrite = role === "admin" || role === "cs";

  const dateStart = new Date(selectedDate);
  dateStart.setHours(0, 0, 0, 0);
  const dateEndExclusive = new Date(dateStart);
  dateEndExclusive.setDate(dateEndExclusive.getDate() + 1);

  const [branches, trainers, customers, trialReservations, memberReservations] = await Promise.all([
    prisma.branch.findMany({
      where: { status: "active", ...(scopedBranchId ? { id: scopedBranchId } : {}) },
      orderBy: [{ code: "asc" }, { name: "asc" }],
      select: { id: true, name: true, code: true },
      take: 200,
    }),
    effectiveBranchId
      ? prisma.employee.findMany({
          where: { branchId: effectiveBranchId, status: "active", roleLabel: "Trainer" },
          orderBy: { name: "asc" },
          select: { id: true, name: true },
          take: 200,
        })
      : Promise.resolve([] as Array<{ id: string; name: string }>),
    prisma.customer.findMany({
      where: { status: "active", ...(scopedBranchId ? { branchId: scopedBranchId } : {}) },
      orderBy: [{ fullName: "asc" }],
      select: { id: true, fullName: true },
      take: 400,
    }),
    prisma.trialReservation.findMany({
      where: {
        ...(effectiveBranchId ? { branchId: effectiveBranchId } : {}),
        OR: [
          { trialAt: { gte: dateStart, lt: dateEndExclusive } },
          { trialAt: null, bookingDate: { gte: dateStart, lt: dateEndExclusive } },
        ],
        ...(q
          ? {
              OR: [
                { fullName: { contains: q, mode: "insensitive" } },
                { whatsapp: { contains: q, mode: "insensitive" } },
              ],
            }
          : {}),
      },
      orderBy: [{ status: "asc" }, { trialAt: "asc" }, { bookingDate: "desc" }],
      include: {
        branch: { select: { id: true, name: true, code: true } },
        customer: { select: { id: true, fullName: true } },
        trainer: { select: { id: true, name: true } },
      },
      take: 400,
    }),
    prisma.memberReservation.findMany({
      where: {
        ...(effectiveBranchId ? { branchId: effectiveBranchId } : {}),
        date: selectedDate,
        ...(q
          ? {
              OR: [
                { customer: { fullName: { contains: q, mode: "insensitive" } } },
                { notes: { contains: q, mode: "insensitive" } },
              ],
            }
          : {}),
      },
      orderBy: [{ status: "asc" }, { date: "desc" }, { startTime: "asc" }, { createdAt: "desc" }],
      include: {
        branch: { select: { id: true, name: true, code: true } },
        customer: { select: { id: true, fullName: true } },
        trainer: { select: { id: true, name: true } },
      },
      take: 400,
    }),
  ]);

  type Row = {
    ref: string;
    type: "trial" | "member";
    name: string;
    contact: string;
    when: string;
    branch: string;
    status: string;
    notes: string;
  };

  const rows: Row[] = [];

  for (const tr of trialReservations) {
    const name = tr.customer?.fullName ?? tr.fullName;
    const when = tr.trialAt ? `${fmtDate(tr.trialAt)} ${fmtTime(tr.trialAt)}` : fmtDate(tr.bookingDate);
    rows.push({
      ref: `trial:${tr.id}`,
      type: "trial",
      name,
      contact: tr.whatsapp ?? "",
      when,
      branch: tr.branch ? `${tr.branch.name}${tr.branch.code ? ` (${tr.branch.code})` : ""}` : "—",
      status: tr.status,
      notes: tr.notes ?? "",
    });
  }

  for (const mr of memberReservations) {
    const when = `${fmtDate(mr.date)}${mr.startTime ? ` ${fmtTime(mr.startTime)}` : ""}${mr.endTime ? `–${fmtTime(mr.endTime)}` : ""}`;
    rows.push({
      ref: `member:${mr.id}`,
      type: "member",
      name: mr.customer.fullName,
      contact: "",
      when,
      branch: `${mr.branch.name}${mr.branch.code ? ` (${mr.branch.code})` : ""}`,
      status: mr.status,
      notes: mr.notes ?? "",
    });
  }

  rows.sort((a, b) => a.when.localeCompare(b.when));

  const defaultBranchId = scopedBranchId ?? branchIdParam ?? branches[0]?.id ?? "";

  const baseParams = new URLSearchParams();
  baseParams.set("type", type);
  baseParams.set("view", view);
  baseParams.set("date", dateStr);
  if (defaultBranchId) baseParams.set("branchId", defaultBranchId);
  if (q) baseParams.set("q", q);

  const hrefWith = (updates: Record<string, string | null | undefined>) => {
    const p = new URLSearchParams(baseParams);
    for (const [k, v] of Object.entries(updates)) {
      if (!v) p.delete(k);
      else p.set(k, v);
    }
    return `/reservations?${p.toString()}`;
  };

  type CalEvent = {
    id: string;
    ref: string;
    type: "trial" | "member";
    title: string;
    subtitle: string;
    status: string;
    notes: string;
    branchCode: string;
    branchName: string;
    trainerId: string | null;
    startMin: number | null;
    endMin: number | null;
  };

  const events: CalEvent[] = [];

  for (const tr of trialReservations) {
    const name = tr.customer?.fullName ?? tr.fullName;
    const startMin = tr.trialAt ? minutesOf(tr.trialAt) : null;
    const endMin = startMin != null ? startMin + 60 : null;
    events.push({
      id: tr.id,
      ref: `trial:${tr.id}`,
      type: "trial",
      title: name,
      subtitle: tr.whatsapp ? `WA: ${tr.whatsapp}` : "Trial",
      status: tr.status,
      notes: tr.notes ?? "",
      branchCode: tr.branch?.code ?? "",
      branchName: tr.branch?.name ?? "—",
      trainerId: tr.trainerId ?? null,
      startMin,
      endMin,
    });
  }

  for (const mr of memberReservations) {
    const startMin = mr.startTime ? minutesOf(mr.startTime) : null;
    const endMin =
      startMin != null
        ? mr.endTime
          ? minutesOf(mr.endTime)
          : startMin + 60
        : null;
    events.push({
      id: mr.id,
      ref: `member:${mr.id}`,
      type: "member",
      title: mr.customer.fullName,
      subtitle: "Member",
      status: mr.status,
      notes: mr.notes ?? "",
      branchCode: mr.branch?.code ?? "",
      branchName: mr.branch?.name ?? "—",
      trainerId: mr.trainerId ?? null,
      startMin,
      endMin,
    });
  }

  const DAY_START_MIN = 8 * 60;
  const DAY_END_MIN = 20 * 60;
  const MINUTE_PX = 1.1;
  const timelineHeight = (DAY_END_MIN - DAY_START_MIN) * MINUTE_PX;

  const allDayEvents = events.filter((e) => e.startMin == null || e.endMin == null);
  const timedEvents = events
    .filter((e) => e.startMin != null && e.endMin != null)
    .map((e) => ({
      ...e,
      startMin: Math.max(DAY_START_MIN, Math.min(DAY_END_MIN, e.startMin!)),
      endMin: Math.max(DAY_START_MIN, Math.min(DAY_END_MIN, e.endMin!)),
    }))
    .filter((e) => e.endMin! > e.startMin!);

  timedEvents.sort((a, b) => (a.startMin! - b.startMin!) || a.title.localeCompare(b.title));

  const columns = [...trainers.map((tr) => ({ id: tr.id, name: tr.name })), { id: "__unassigned__", name: "Unassigned" }];

  const positionedByTrainerId = new Map<
    string,
    { events: Array<(typeof timedEvents)[number] & { col: number; maxCols: number }>; maxCols: number }
  >();

  for (const c of columns) {
    const list = timedEvents.filter((e) => (e.trainerId ?? "__unassigned__") === c.id);
    const active: Array<{ end: number; col: number }> = [];
    const result: Array<(typeof list)[number] & { col: number; maxCols: number }> = [];
    let maxCols = 1;

    for (const e of list) {
      const start = e.startMin!;
      const end = e.endMin!;

      for (let i = active.length - 1; i >= 0; i--) {
        if (active[i].end <= start) active.splice(i, 1);
      }

      const used = new Set(active.map((a) => a.col));
      let col = 0;
      while (used.has(col)) col++;

      active.push({ end, col });
      maxCols = Math.max(maxCols, col + 1, active.length);
      result.push({ ...e, col, maxCols: 1 });
    }

    for (const e of result) e.maxCols = maxCols;
    positionedByTrainerId.set(c.id, { events: result, maxCols });
  }

  return (
    <div>
      <PageTitle
        title={t(locale, "nav.reservations")}
        description="Calendar-like day view for easier reading."
      />

      {error ? (
        <div className="mb-4 rounded-md border border-rose-200 bg-rose-50 p-3 text-sm text-rose-900">
          Error: {error}
        </div>
      ) : null}

      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          <a
            href={hrefWith({ view: "calendar" })}
            className={`rounded-md px-3 py-2 text-sm ${
              view === "calendar" ? "bg-zinc-900 text-white" : "border border-zinc-200 bg-white"
            }`}
          >
            Calendar
          </a>
          <a
            href={hrefWith({ view: "list" })}
            className={`rounded-md px-3 py-2 text-sm ${
              view === "list" ? "bg-zinc-900 text-white" : "border border-zinc-200 bg-white"
            }`}
          >
            List
          </a>
        </div>

        <form className="flex flex-wrap items-end gap-2" action="/reservations">
          <input type="hidden" name="type" value={type} />
          <input type="hidden" name="view" value={view} />

          <label className="block">
            <span className="text-xs text-zinc-600">Date</span>
            <input
              name="date"
              type="date"
              defaultValue={dateStr}
              className="mt-1 rounded-md border border-zinc-200 bg-white px-3 py-2 text-sm"
            />
          </label>

          {scopedBranchId ? (
            <input type="hidden" name="branchId" value={scopedBranchId} />
          ) : (
            <label className="block">
              <span className="text-xs text-zinc-600">Branch</span>
              <select
                name="branchId"
                defaultValue={defaultBranchId}
                className="mt-1 rounded-md border border-zinc-200 bg-white px-3 py-2 text-sm"
              >
                <option value="">All</option>
                {branches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}{b.code ? ` (${b.code})` : ""}
                  </option>
                ))}
              </select>
            </label>
          )}

          <label className="block">
            <span className="text-xs text-zinc-600">Search</span>
            <input
              name="q"
              defaultValue={q}
              placeholder="Name / phone / notes"
              className="mt-1 w-64 rounded-md border border-zinc-200 bg-white px-3 py-2 text-sm"
            />
          </label>

          <button
            type="submit"
            className="rounded-md border border-zinc-200 bg-white px-3 py-2 text-sm text-zinc-700 hover:bg-zinc-50"
          >
            Apply
          </button>
        </form>
      </div>

      <div className="grid gap-4 lg:grid-cols-[1.2fr_1fr]">
        <div className="rounded-lg border border-zinc-200 bg-white p-4">
          <div className="flex items-end justify-between gap-3">
            <div>
              <div className="text-sm font-medium text-zinc-900">
                {view === "calendar" ? "Day View" : "Reservations"}
              </div>
              <div className="mt-1 text-xs text-zinc-500">
                {dateStr} · {effectiveBranchId ? "Branch filtered" : "All branches"} · {events.length} items
              </div>
            </div>
          </div>

          {view === "calendar" ? (
            <div className="mt-4">
                  <div className="rounded-lg border border-zinc-200 bg-white">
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
                            gridTemplateColumns: `repeat(${columns.length}, minmax(180px, 1fr))`,
                          }}
                        >
                          {columns.map((c) => (
                            <div key={c.id} className="border-r border-zinc-200 bg-zinc-50 px-3 py-2 text-xs font-medium text-zinc-700">
                              {c.name}
                            </div>
                          ))}
                        </div>

                        <div
                          className="relative grid"
                          style={{
                            gridTemplateColumns: `repeat(${columns.length}, minmax(180px, 1fr))`,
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
                            const pack = positionedByTrainerId.get(c.id);
                            const colEvents = pack?.events ?? [];
                            const colAllDay = allDayEvents.filter((e) => (e.trainerId ?? "__unassigned__") === c.id);

                            return (
                              <div key={c.id} className="relative border-r border-zinc-100" style={{ gridColumn: idx + 1 }}>
                                {colAllDay.length > 0 ? (
                                  <div className="sticky top-0 z-10 bg-white p-2">
                                    <div className="text-[10px] text-zinc-500">No time</div>
                                    <div className="mt-1 flex flex-col gap-1">
                                      {colAllDay.slice(0, 3).map((e) => (
                                        <div
                                          key={e.ref}
                                          className={`rounded-md border px-2 py-1 text-[10px] ${
                                            e.type === "trial"
                                              ? "border-pink-200 bg-pink-50 text-pink-950"
                                              : "border-amber-200 bg-amber-50 text-amber-950"
                                          }`}
                                        >
                                          <div className="truncate font-medium">{e.title}</div>
                                        </div>
                                      ))}
                                    </div>
                                  </div>
                                ) : null}

                                {colEvents.map((e) => {
                                  const top = (e.startMin! - DAY_START_MIN) * MINUTE_PX;
                                  const height = Math.max(24, (e.endMin! - e.startMin!) * MINUTE_PX);
                                  const maxCols = Math.max(1, e.maxCols);
                                  const widthPct = 100 / maxCols;
                                  const leftPct = e.col * widthPct;

                                  const baseCls =
                                    e.type === "trial"
                                      ? "border-pink-300 bg-pink-100 text-pink-950"
                                      : "border-amber-300 bg-amber-100 text-amber-950";

                                  const statusCls =
                                    e.status === "canceled"
                                      ? "opacity-50"
                                      : e.status === "done"
                                        ? "ring-1 ring-green-300"
                                        : "";

                                  const scheduleHref = e.branchCode
                                    ? `/scheduling/${encodeURIComponent(e.branchCode)}?date=${encodeURIComponent(dateStr)}&reservationRef=${encodeURIComponent(e.ref)}`
                                    : null;

                                  return (
                                    <div
                                      key={e.ref}
                                      className={`absolute rounded-md border p-2 text-xs shadow-sm ${baseCls} ${statusCls}`}
                                      style={{
                                        top,
                                        height,
                                        left: `calc(${leftPct}% + 6px)`,
                                        width: `calc(${widthPct}% - 12px)`,
                                      }}
                                    >
                                      <div className="flex items-start justify-between gap-2">
                                        <div className="min-w-0">
                                          <div className="truncate font-medium">{e.title}</div>
                                          <div className="truncate opacity-80">{e.subtitle}</div>
                                        </div>
                                        {scheduleHref ? (
                                          <a
                                            href={scheduleHref}
                                            className="shrink-0 rounded-md border border-zinc-200 bg-white px-2 py-1 text-[10px] text-zinc-700 hover:bg-zinc-50"
                                          >
                                            Schedule
                                          </a>
                                        ) : null}
                                      </div>
                                      {e.notes ? (
                                        <div className="mt-1 line-clamp-2 text-[10px] opacity-80">{e.notes}</div>
                                      ) : null}
                                      <div className="mt-1 text-[10px] opacity-70">{e.status}</div>
                                    </div>
                                  );
                                })}

                                {colEvents.length === 0 && colAllDay.length === 0 ? (
                                  <div className="absolute left-3 top-3 text-xs text-zinc-400">—</div>
                                ) : null}
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    </div>
                  </div>
            </div>
          ) : (
            <div className="mt-3 overflow-x-auto rounded-lg border border-zinc-200">
              <table className="w-full border-separate border-spacing-0">
                <thead className="bg-zinc-50">
                  <tr className="text-left text-xs text-zinc-600">
                    <th className="border-b border-zinc-200 px-3 py-2">Type</th>
                    <th className="border-b border-zinc-200 px-3 py-2">Name</th>
                    <th className="border-b border-zinc-200 px-3 py-2">When</th>
                    <th className="border-b border-zinc-200 px-3 py-2">Branch</th>
                    <th className="border-b border-zinc-200 px-3 py-2">Status</th>
                    <th className="border-b border-zinc-200 px-3 py-2">Notes</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r.ref} className="text-sm text-zinc-700">
                      <td className="border-b border-zinc-100 px-3 py-2 text-xs">
                        <span className={r.type === "trial" ? "text-pink-700" : "text-amber-700"}>
                          {r.type === "trial" ? "Trial" : "Member"}
                        </span>
                      </td>
                      <td className="border-b border-zinc-100 px-3 py-2">
                        <div className="font-medium text-zinc-900">{r.name}</div>
                        {r.contact ? <div className="text-xs text-zinc-500">{r.contact}</div> : null}
                      </td>
                      <td className="border-b border-zinc-100 px-3 py-2 text-xs">{r.when || "—"}</td>
                      <td className="border-b border-zinc-100 px-3 py-2 text-xs">{r.branch}</td>
                      <td className="border-b border-zinc-100 px-3 py-2 text-xs">
                        {canWrite ? (
                          <form action={updateReservationStatusAction.bind(null, r.ref)}>
                            <select
                              name="status"
                              defaultValue={r.status}
                              className="rounded-md border border-zinc-200 bg-white px-2 py-1 text-xs"
                            >
                              <option value="scheduled">scheduled</option>
                              <option value="done">done</option>
                              <option value="noShow">noShow</option>
                              <option value="canceled">canceled</option>
                            </select>
                            <button
                              type="submit"
                              className="ml-2 rounded-md border border-zinc-200 bg-white px-2 py-1 text-xs hover:bg-zinc-50"
                            >
                              Save
                            </button>
                          </form>
                        ) : (
                          r.status
                        )}
                      </td>
                      <td className="border-b border-zinc-100 px-3 py-2 text-xs text-zinc-500">{r.notes || "—"}</td>
                    </tr>
                  ))}
                  {rows.length === 0 ? (
                    <tr>
                      <td className="px-3 py-6 text-sm text-zinc-500" colSpan={6}>
                        No reservations.
                      </td>
                    </tr>
                  ) : null}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="rounded-lg border border-zinc-200 bg-white p-4">
          <div className="text-sm font-medium text-zinc-900">New Reservation</div>
          <div className="mt-1 text-xs text-zinc-500">
            {canWrite ? "Fill the form and submit." : "Read-only for your role."}
          </div>

          <div className="mt-3 flex gap-2">
            <a
              href={hrefWith({ type: "trial" })}
              className={`rounded-md px-3 py-2 text-sm ${
                type === "trial" ? "bg-zinc-900 text-white" : "border border-zinc-200 bg-white"
              }`}
            >
              Trial
            </a>
            <a
              href={hrefWith({ type: "member" })}
              className={`rounded-md px-3 py-2 text-sm ${
                type === "member" ? "bg-zinc-900 text-white" : "border border-zinc-200 bg-white"
              }`}
            >
              Member
            </a>
          </div>

          <form action={createReservationAction} className="mt-4 grid gap-3">
            <input type="hidden" name="type" value={type} />

            <input type="hidden" name="branchId" value={defaultBranchId} />

            <label className="block">
              <span className="text-xs text-zinc-600">Trainer (optional)</span>
              <select
                name="trainerId"
                defaultValue=""
                className="mt-1 w-full rounded-md border border-zinc-200 bg-white px-3 py-2 text-sm"
                disabled={!canWrite}
              >
                <option value="">— Unassigned —</option>
                {trainers.map((tr) => (
                  <option key={tr.id} value={tr.id}>
                    {tr.name}
                  </option>
                ))}
              </select>
            </label>

            {type === "trial" ? (
              <>
                <label className="block">
                  <span className="text-xs text-zinc-600">Full name</span>
                  <input
                    name="fullName"
                    className="mt-1 w-full rounded-md border border-zinc-200 bg-white px-3 py-2 text-sm"
                    required
                    disabled={!canWrite}
                  />
                </label>

                <label className="block">
                  <span className="text-xs text-zinc-600">WhatsApp</span>
                  <input
                    name="whatsapp"
                    className="mt-1 w-full rounded-md border border-zinc-200 bg-white px-3 py-2 text-sm"
                    disabled={!canWrite}
                  />
                </label>

                <label className="block">
                  <span className="text-xs text-zinc-600">Trial schedule (optional)</span>
                  <input
                    name="trialAt"
                    type="datetime-local"
                    className="mt-1 w-full rounded-md border border-zinc-200 bg-white px-3 py-2 text-sm"
                    disabled={!canWrite}
                  />
                </label>
              </>
            ) : (
              <>
                <label className="block">
                  <span className="text-xs text-zinc-600">Customer</span>
                  <select
                    name="customerId"
                    defaultValue={customers[0]?.id ?? ""}
                    className="mt-1 w-full rounded-md border border-zinc-200 bg-white px-3 py-2 text-sm"
                    required
                    disabled={!canWrite}
                  >
                    {customers.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.fullName}
                      </option>
                    ))}
                  </select>
                </label>

                <div className="grid grid-cols-3 gap-2">
                  <label className="block col-span-3">
                    <span className="text-xs text-zinc-600">Date</span>
                    <input
                      name="date"
                      type="date"
                      defaultValue={dateStr}
                      className="mt-1 w-full rounded-md border border-zinc-200 bg-white px-3 py-2 text-sm"
                      required
                      disabled={!canWrite}
                    />
                  </label>
                  <label className="block">
                    <span className="text-xs text-zinc-600">Start</span>
                    <input
                      name="startTime"
                      type="time"
                      className="mt-1 w-full rounded-md border border-zinc-200 bg-white px-3 py-2 text-sm"
                      disabled={!canWrite}
                    />
                  </label>
                  <label className="block">
                    <span className="text-xs text-zinc-600">End</span>
                    <input
                      name="endTime"
                      type="time"
                      className="mt-1 w-full rounded-md border border-zinc-200 bg-white px-3 py-2 text-sm"
                      disabled={!canWrite}
                    />
                  </label>
                  <div />
                </div>
              </>
            )}

            <label className="block">
              <span className="text-xs text-zinc-600">Notes</span>
              <textarea
                name="notes"
                rows={3}
                className="mt-1 w-full rounded-md border border-zinc-200 bg-white px-3 py-2 text-sm"
                disabled={!canWrite}
              />
            </label>

            <button
              type="submit"
              disabled={!canWrite}
              className={`rounded-md px-4 py-2 text-sm font-medium ${
                canWrite ? "bg-zinc-900 text-white" : "bg-zinc-200 text-zinc-500"
              }`}
            >
              Create
            </button>
          </form>
        </div>
      </div>

      {role === "cs" && !branchId ? (
        <div className="mt-6 rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
          CS needs a branch selected to see branch-scoped counts.
        </div>
      ) : null}
    </div>
  );
}

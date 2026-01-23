import Link from "next/link";
import { PageTitle } from "@/components/PageTitle";
import { prisma } from "@/lib/db";
import { getBranchId, getRole } from "@/lib/auth";
import { getLocale, t } from "@/lib/i18n";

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

function fmtTime(d: Date | null): string {
  if (!d) return "";
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

const statusStyle: Record<string, string> = {
  scheduled: "bg-blue-100 text-blue-900 border-blue-200",
  done: "bg-green-100 text-green-900 border-green-200",
  noShow: "bg-amber-100 text-amber-900 border-amber-200",
  canceled: "bg-zinc-100 text-zinc-600 border-zinc-200",
};

const customerStatusLabel: Record<string, string> = {
  trialFree: "Trial Free",
  trialPaid: "Trial Paid",
  memberActive: "Member",
  memberInactive: "Inactive",
};

export default async function SchedulingPage({
  searchParams,
}: {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}) {
  const locale = await getLocale();
  const role = await getRole();
  const branchId = await getBranchId();
  const scopedBranchId = role === "cs" && branchId ? branchId : null;
  const sp = searchParams ? await searchParams : {};
  const dateStr = typeof sp.date === "string" ? sp.date : toDateInput(new Date());
  const selectedDate = parseDateOnly(dateStr);

  const weekStart = startOfWeek(selectedDate);
  const weekEnd = endOfWeek(selectedDate);

  // Bounds for day query
  const dateStart = new Date(selectedDate);
  dateStart.setHours(0, 0, 0, 0);
  const dateEndExclusive = new Date(dateStart);
  dateEndExclusive.setDate(dateEndExclusive.getDate() + 1);

  const [branches, weekSessions, trialReservations, memberReservations, daySessions] =
    await Promise.all([
      prisma.branch.findMany({
        where: { status: "active", ...(scopedBranchId ? { id: scopedBranchId } : {}) },
        orderBy: [{ code: "asc" }, { name: "asc" }],
        select: { id: true, name: true, code: true },
      }),
      prisma.classSession.findMany({
        where: { date: { gte: weekStart, lte: weekEnd }, ...(scopedBranchId ? { branchId: scopedBranchId } : {}) },
        select: { branchId: true },
      }),
      prisma.trialReservation.findMany({
        where: {
          status: { in: ["scheduled", "done"] },
          ...(scopedBranchId ? { branchId: scopedBranchId } : {}),
          OR: [
            { trialAt: { gte: dateStart, lt: dateEndExclusive } },
            { trialAt: null, bookingDate: { gte: dateStart, lt: dateEndExclusive } },
          ],
        },
        orderBy: [{ trialAt: "asc" }, { bookingDate: "asc" }],
        include: {
          branch: { select: { id: true, name: true, code: true } },
          customer: { select: { id: true, fullName: true, globalStatus: true } },
        },
        take: 200,
      }),
      prisma.memberReservation.findMany({
        where: {
          status: { in: ["scheduled", "done"] },
          date: selectedDate,
          ...(scopedBranchId ? { branchId: scopedBranchId } : {}),
        },
        orderBy: [{ startTime: "asc" }, { createdAt: "desc" }],
        include: {
          branch: { select: { id: true, name: true, code: true } },
          customer: { select: { id: true, fullName: true, globalStatus: true } },
        },
        take: 200,
      }),
      prisma.classSession.findMany({
        where: { date: selectedDate, ...(scopedBranchId ? { branchId: scopedBranchId } : {}) },
        orderBy: [{ startTime: "asc" }],
        include: {
          branch: { select: { id: true, name: true, code: true } },
          trainer: { select: { name: true } },
          bookings: {
            include: { customer: { select: { id: true, fullName: true, globalStatus: true } } },
          },
        },
        take: 300,
      }),
    ]);

  const sessionsByBranchId = new Map<string, number>();
  for (const s of weekSessions) {
    sessionsByBranchId.set(s.branchId, (sessionsByBranchId.get(s.branchId) ?? 0) + 1);
  }

  // Combine reservations for timetable display
  type TimetableRow = {
    id: string;
    type: "trial" | "member" | "session";
    time: string;
    name: string;
    customerStatus: string;
    branch: string;
    branchCode: string;
    status: string;
    notes: string;
    trainer?: string;
  };

  const timetable: TimetableRow[] = [];

  for (const tr of trialReservations) {
    const time = tr.trialAt ? fmtTime(tr.trialAt) : "—";
    timetable.push({
      id: tr.id,
      type: "trial",
      time,
      name: tr.customer?.fullName ?? tr.fullName,
      customerStatus: tr.customer?.globalStatus
        ? (customerStatusLabel[tr.customer.globalStatus] ?? tr.customer.globalStatus)
        : "Trial",
      branch: tr.branch?.name ?? "—",
      branchCode: tr.branch?.code ?? "",
      status: tr.status,
      notes: tr.notes ?? "",
    });
  }

  for (const mr of memberReservations) {
    const time = mr.startTime ? `${fmtTime(mr.startTime)}${mr.endTime ? `–${fmtTime(mr.endTime)}` : ""}` : "—";
    timetable.push({
      id: mr.id,
      type: "member",
      time,
      name: mr.customer.fullName,
      customerStatus: customerStatusLabel[mr.customer.globalStatus] ?? mr.customer.globalStatus,
      branch: mr.branch.name,
      branchCode: mr.branch.code ?? "",
      status: mr.status,
      notes: mr.notes ?? "",
    });
  }

  for (const sess of daySessions) {
    const time = `${fmtTime(sess.startTime)}–${fmtTime(sess.endTime)}`;
    const primaryCustomer = sess.bookings[0]?.customer;
    const name = primaryCustomer?.fullName ?? sess.groupName ?? sess.title;
    timetable.push({
      id: sess.id,
      type: "session",
      time,
      name,
      customerStatus: primaryCustomer?.globalStatus
        ? (customerStatusLabel[primaryCustomer.globalStatus] ?? primaryCustomer.globalStatus)
        : sess.kind,
      branch: sess.branch.name,
      branchCode: sess.branch.code ?? "",
      status: sess.status,
      notes: "",
      trainer: sess.trainer?.name ?? "",
    });
  }

  // Sort by time
  timetable.sort((a, b) => a.time.localeCompare(b.time));

  return (
    <div>
      <PageTitle
        title={t(locale, "page.scheduling.title")}
        description={t(locale, "page.scheduling.desc")}
      />

      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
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
          <button
            type="submit"
            className="rounded-md border border-zinc-200 bg-white px-3 py-2 text-sm text-zinc-700 hover:bg-zinc-50"
          >
            Refresh
          </button>
          <Link
            href={`/reservations?view=calendar&date=${encodeURIComponent(dateStr)}${scopedBranchId ? `&branchId=${encodeURIComponent(scopedBranchId)}` : ""}`}
            className="rounded-md border border-zinc-200 bg-white px-3 py-2 text-sm text-zinc-700 hover:bg-zinc-50"
          >
            Reservations
          </Link>
        </form>
        <div className="text-xs text-zinc-500">Selected: {dateStr}</div>
      </div>

      {/* Daily Timetable */}
      <div className="mb-6 rounded-lg border border-zinc-200 bg-white p-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <div className="text-sm font-medium text-zinc-900">Daily Timetable</div>
            <div className="mt-1 text-xs text-zinc-500">
              All reservations (trial + member) and scheduled sessions for {dateStr}.
            </div>
          </div>
          <div className="flex gap-2 text-xs">
            <span className="rounded-full bg-pink-100 px-2 py-1 text-pink-900">
              Trials: {trialReservations.length}
            </span>
            <span className="rounded-full bg-amber-100 px-2 py-1 text-amber-900">
              Members: {memberReservations.length}
            </span>
            <span className="rounded-full bg-sky-100 px-2 py-1 text-sky-900">
              Sessions: {daySessions.length}
            </span>
          </div>
        </div>

        {timetable.length === 0 ? (
          <div className="mt-4 text-sm text-zinc-500">
            No reservations or sessions for this date.
          </div>
        ) : (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full border-separate border-spacing-0 text-sm">
              <thead>
                <tr className="text-left text-xs text-zinc-600">
                  <th className="border-b border-zinc-200 pb-2 pr-3">Time</th>
                  <th className="border-b border-zinc-200 pb-2 pr-3">Type</th>
                  <th className="border-b border-zinc-200 pb-2 pr-3">Customer</th>
                  <th className="border-b border-zinc-200 pb-2 pr-3">Status</th>
                  <th className="border-b border-zinc-200 pb-2 pr-3">Branch</th>
                  <th className="border-b border-zinc-200 pb-2 pr-3">Trainer</th>
                   {/* <th className="border-b border-zinc-200 pb-2 pr-3">Room</th> */}
                  <th className="border-b border-zinc-200 pb-2">Notes</th>
                </tr>
              </thead>
              <tbody>
                {timetable.map((row) => (
                  <tr key={`${row.type}-${row.id}`} className="hover:bg-zinc-50">
                    <td className="border-b border-zinc-100 py-2 pr-3 font-medium text-zinc-900">
                      {row.time}
                    </td>
                    <td className="border-b border-zinc-100 py-2 pr-3">
                      <span
                        className={`inline-block rounded-full px-2 py-0.5 text-xs ${
                          row.type === "trial"
                            ? "bg-pink-100 text-pink-900"
                            : row.type === "member"
                              ? "bg-amber-100 text-amber-900"
                              : "bg-sky-100 text-sky-900"
                        }`}
                      >
                        {row.type === "trial" ? "Trial" : row.type === "member" ? "Member" : "Session"}
                      </span>
                    </td>
                    <td className="border-b border-zinc-100 py-2 pr-3">
                      <div className="font-medium text-zinc-900">{row.name}</div>
                      <div className="text-xs text-zinc-500">{row.customerStatus}</div>
                    </td>
                    <td className="border-b border-zinc-100 py-2 pr-3">
                      <span
                        className={`inline-block rounded-full border px-2 py-0.5 text-xs ${
                          statusStyle[row.status] ?? statusStyle.scheduled
                        }`}
                      >
                        {row.status}
                      </span>
                    </td>
                    <td className="border-b border-zinc-100 py-2 pr-3 text-zinc-700">
                      {row.branchCode ? (
                        <Link
                          href={`/scheduling/${row.branchCode}?date=${encodeURIComponent(dateStr)}`}
                          className="text-blue-600 hover:underline"
                        >
                          {row.branch}
                        </Link>
                      ) : (
                        row.branch
                      )}
                    </td>
                    <td className="border-b border-zinc-100 py-2 pr-3 text-zinc-700">
                      {row.trainer ?? "—"}
                    </td>
                    <td className="border-b border-zinc-100 py-2 text-zinc-500">
                      {row.notes || "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Branch selector */}
      <div className="rounded-lg border border-zinc-200 bg-white p-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <div className="text-sm font-medium text-zinc-900">Branch Scheduling</div>
            <div className="mt-1 text-xs text-zinc-500">
              Pick a branch to view/edit the daily grid, plus weekly/monthly recap.
            </div>
          </div>
          <div className="flex items-center gap-2 text-xs text-zinc-600">
            <span>This week sessions:</span>
            <span className="rounded-full bg-zinc-100 px-2 py-1 text-zinc-800">
              {weekSessions.length}
            </span>
          </div>
        </div>

        <div className="mt-4 grid gap-3 md:grid-cols-2 lg:grid-cols-3">
          {branches.map((b) => {
            const code = b.code ?? "";
            const href = code
              ? `/scheduling/${code}?date=${encodeURIComponent(dateStr)}`
              : "/scheduling";

            return (
              <Link
                key={b.id}
                href={href}
                className="rounded-lg border border-zinc-200 p-4 hover:bg-zinc-50"
              >
                <div className="text-sm font-medium text-zinc-900">{b.name}</div>
                <div className="mt-1 text-xs text-zinc-500">Code: {b.code ?? "—"}</div>
                <div className="mt-3 text-xs text-zinc-700">
                  Sessions this week: {sessionsByBranchId.get(b.id) ?? 0}
                </div>
              </Link>
            );
          })}
        </div>

        {branches.length === 0 ? (
          <div className="mt-3 text-xs text-zinc-500">No branches found.</div>
        ) : null}
      </div>
    </div>
  );
}

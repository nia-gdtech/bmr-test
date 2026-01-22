import { PageTitle } from "@/components/PageTitle";
import { prisma } from "@/lib/db";
import Link from "next/link";
import { createMemberReservationAction, updateMemberReservationStatusAction } from "@/app/(app)/member-reservations/actions";
import { getLocale, t } from "@/lib/i18n";
import { getBranchId, getRole } from "@/lib/auth";

function toDateInput(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export default async function MemberReservationsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const locale = await getLocale();
  const role = await getRole();
  const scopedBranchId = role === "cs" || role === "trainer" ? await getBranchId() : null;

  const sp = await searchParams;
  const q = typeof sp.q === "string" ? sp.q.trim() : "";
  const error = typeof sp.error === "string" ? sp.error : null;

  const [branches, customers, reservations] = await Promise.all([
    prisma.branch.findMany({
      where: { status: "active" },
      orderBy: { name: "asc" },
      select: { id: true, name: true, code: true },
      take: 200,
    }),
    prisma.customer.findMany({
      where: q
        ? { status: "active", fullName: { contains: q, mode: "insensitive" } }
        : { status: "active" },
      orderBy: { createdAt: "desc" },
      select: { id: true, fullName: true, globalStatus: true, branchId: true },
      take: 300,
    }),
    prisma.memberReservation.findMany({
      where: {
        ...(scopedBranchId ? { branchId: scopedBranchId } : {}),
      },
      orderBy: [{ date: "desc" }, { startTime: "asc" }, { createdAt: "desc" }],
      include: {
        branch: { select: { name: true, code: true } },
        customer: { select: { id: true, fullName: true, globalStatus: true } },
      },
      take: 200,
    }),
  ]);

  const today = toDateInput(new Date());

  const statusLabel: Record<string, string> = {
    trialFree: "Trial Free",
    trialPaid: "Trial Paid",
    memberActive: "Member",
    memberInactive: "Member Inactive",
  };

  const canPickBranch = !(role === "cs" || role === "trainer");

  return (
    <div>
      <PageTitle
        title="Member Reservations"
        description="Reservation list for existing customers (members), used by CS to schedule conduct sessions."
      />

      {error ? (
        <div className="mb-4 rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-900">
          Failed: {error}
        </div>
      ) : null}

      <div className="rounded-lg border border-zinc-200 bg-white p-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <form className="flex w-full gap-2 md:max-w-md" action="/member-reservations" method="get">
            <input
              name="q"
              defaultValue={q}
              placeholder="Search customer name"
              className="w-full rounded-md border border-zinc-200 bg-white px-3 py-2 text-sm"
            />
            <button
              type="submit"
              className="rounded-md border border-zinc-200 bg-white px-4 py-2 text-sm"
            >
              {t(locale, "common.search")}
            </button>
          </form>

          <Link
            href="/scheduling"
            className="rounded-md border border-zinc-200 bg-white px-3 py-2 text-sm text-zinc-700 hover:bg-zinc-50"
          >
            Go to Scheduling
          </Link>
        </div>

        <div className="mt-4 rounded-lg border border-zinc-200 bg-zinc-50 p-4">
          <div className="text-sm font-medium text-zinc-900">Add member reservation</div>
          <div className="mt-1 text-xs text-zinc-500">
            Creates a reservation record; then you can schedule it on the daily grid.
          </div>

          <form action={createMemberReservationAction} className="mt-3 grid gap-3 md:grid-cols-6">
            <label className="block md:col-span-2">
              <span className="text-sm font-medium">Customer *</span>
              <select
                name="customerId"
                required
                className="mt-2 w-full rounded-md border border-zinc-200 bg-white px-3 py-2"
                defaultValue=""
              >
                <option value="">—</option>
                {customers.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.fullName} · {statusLabel[String(c.globalStatus)] ?? String(c.globalStatus)}
                  </option>
                ))}
              </select>
            </label>

            <label className="block">
              <span className="text-sm font-medium">Branch *</span>
              <select
                name="branchId"
                required
                disabled={!canPickBranch}
                className="mt-2 w-full rounded-md border border-zinc-200 bg-white px-3 py-2 disabled:bg-zinc-100"
                defaultValue={scopedBranchId ?? ""}
              >
                <option value="">—</option>
                {branches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}{b.code ? ` (${b.code})` : ""}
                  </option>
                ))}
              </select>
              {!canPickBranch ? (
                <div className="mt-1 text-[11px] text-zinc-500">Scoped to your branch.</div>
              ) : null}
            </label>

            <label className="block">
              <span className="text-sm font-medium">Date *</span>
              <input
                name="date"
                type="date"
                defaultValue={today}
                className="mt-2 w-full rounded-md border border-zinc-200 bg-white px-3 py-2"
                required
              />
            </label>

            <label className="block">
              <span className="text-sm font-medium">Start</span>
              <input
                name="startTime"
                type="time"
                className="mt-2 w-full rounded-md border border-zinc-200 bg-white px-3 py-2"
              />
            </label>

            <label className="block">
              <span className="text-sm font-medium">End</span>
              <input
                name="endTime"
                type="time"
                className="mt-2 w-full rounded-md border border-zinc-200 bg-white px-3 py-2"
              />
            </label>

            <label className="block md:col-span-4">
              <span className="text-sm font-medium">Notes</span>
              <input
                name="notes"
                className="mt-2 w-full rounded-md border border-zinc-200 bg-white px-3 py-2"
                placeholder="e.g. Personal training"
              />
            </label>

            <div className="md:col-span-5" />
            <button
              type="submit"
              className="rounded-md bg-zinc-900 px-4 py-2 text-sm font-medium text-white"
            >
              Add Reservation
            </button>
          </form>
        </div>

        <div className="mt-4 overflow-x-auto">
          <table className="w-full border-separate border-spacing-0">
            <thead>
              <tr className="text-left text-xs text-zinc-600">
                <th className="border-b border-zinc-200 pb-2">Date</th>
                <th className="border-b border-zinc-200 pb-2">Time</th>
                <th className="border-b border-zinc-200 pb-2">Customer</th>
                <th className="border-b border-zinc-200 pb-2">Status</th>
                <th className="border-b border-zinc-200 pb-2">Branch</th>
                <th className="border-b border-zinc-200 pb-2">Notes</th>
                <th className="border-b border-zinc-200 pb-2">Status</th>
              </tr>
            </thead>
            <tbody>
              {reservations.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-6 text-sm text-zinc-600">
                    No member reservations.
                  </td>
                </tr>
              ) : (
                reservations.map((r) => {
                  const time = r.startTime
                    ? `${String(r.startTime.getHours()).padStart(2, "0")}:${String(r.startTime.getMinutes()).padStart(2, "0")}`
                    : "";
                  const timeEnd = r.endTime
                    ? `${String(r.endTime.getHours()).padStart(2, "0")}:${String(r.endTime.getMinutes()).padStart(2, "0")}`
                    : "";
                  return (
                    <tr key={r.id} className="text-sm">
                      <td className="border-b border-zinc-100 py-3 pr-3 text-zinc-700">
                        {toDateInput(r.date)}
                      </td>
                      <td className="border-b border-zinc-100 py-3 pr-3 text-zinc-700">
                        {time || timeEnd ? `${time}${timeEnd ? `–${timeEnd}` : ""}` : "—"}
                      </td>
                      <td className="border-b border-zinc-100 py-3 pr-3 font-medium text-zinc-900">
                        {r.customer.fullName}
                      </td>
                      <td className="border-b border-zinc-100 py-3 pr-3 text-zinc-700">
                        {statusLabel[String(r.customer.globalStatus)] ?? String(r.customer.globalStatus)}
                      </td>
                      <td className="border-b border-zinc-100 py-3 pr-3 text-zinc-700">
                        {r.branch.name}{r.branch.code ? ` (${r.branch.code})` : ""}
                      </td>
                      <td className="border-b border-zinc-100 py-3 pr-3 text-zinc-700">
                        {r.notes ?? "—"}
                      </td>
                      <td className="border-b border-zinc-100 py-3 text-zinc-700">
                        <form
                          action={updateMemberReservationStatusAction.bind(null, r.id)}
                          className="flex items-center gap-2"
                        >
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
                            className="rounded-md border border-zinc-200 bg-white px-2 py-1 text-xs"
                          >
                            Update
                          </button>
                        </form>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

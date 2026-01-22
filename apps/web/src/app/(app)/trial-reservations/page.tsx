import { PageTitle } from "@/components/PageTitle";
import { prisma } from "@/lib/db";
import Link from "next/link";
import {
  convertTrialToCustomerAction,
  createTrialReservationAction,
  updateTrialStatusAction,
} from "@/app/(app)/trial-reservations/actions";
import { getLocale, t } from "@/lib/i18n";

function toDateInput(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export default async function TrialReservationsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const locale = await getLocale();
  const sp = await searchParams;
  const q = typeof sp.q === "string" ? sp.q.trim() : "";
  const error = typeof sp.error === "string" ? sp.error : null;

  const [branches, trials] = await Promise.all([
    prisma.branch.findMany({
      where: { status: "active" },
      orderBy: { name: "asc" },
      select: { id: true, name: true, code: true },
      take: 200,
    }),
    prisma.trialReservation.findMany({
      where: q
        ? {
            OR: [
              { fullName: { contains: q, mode: "insensitive" } },
              { whatsapp: { contains: q, mode: "insensitive" } },
            ],
          }
        : undefined,
      orderBy: { bookingDate: "desc" },
      take: 200,
      include: {
        branch: { select: { name: true, code: true } },
        customer: { select: { id: true } },
      },
    }),
  ]);

  const today = toDateInput(new Date());

  return (
    <div>
      <PageTitle
        title={t(locale, "page.trials.title")}
        description={t(locale, "page.trials.desc")}
      />

      {error ? (
        <div className="mb-4 rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-900">
          Failed: {error}
        </div>
      ) : null}

      <div className="rounded-lg border border-zinc-200 bg-white p-4">
        <form action={createTrialReservationAction} className="grid gap-3 md:grid-cols-6">
          <label className="block md:col-span-2">
            <span className="text-sm font-medium">Name *</span>
            <input
              name="fullName"
              required
              className="mt-2 w-full rounded-md border border-zinc-200 bg-white px-3 py-2"
              placeholder="Customer name"
            />
          </label>

          <label className="block">
            <span className="text-sm font-medium">WhatsApp</span>
            <input
              name="whatsapp"
              className="mt-2 w-full rounded-md border border-zinc-200 bg-white px-3 py-2"
              placeholder="0812..."
            />
          </label>

          <label className="block">
            <span className="text-sm font-medium">Age</span>
            <input
              name="age"
              inputMode="numeric"
              className="mt-2 w-full rounded-md border border-zinc-200 bg-white px-3 py-2"
            />
          </label>

          <label className="block">
            <span className="text-sm font-medium">Gender</span>
            <select
              name="gender"
              className="mt-2 w-full rounded-md border border-zinc-200 bg-white px-3 py-2"
              defaultValue=""
            >
              <option value="">—</option>
              <option value="male">Male</option>
              <option value="female">Female</option>
            </select>
          </label>

          <label className="block">
            <span className="text-sm font-medium">Branch</span>
            <select
              name="branchId"
              className="mt-2 w-full rounded-md border border-zinc-200 bg-white px-3 py-2"
              defaultValue=""
            >
              <option value="">—</option>
              {branches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}{b.code ? ` (${b.code})` : ""}
                </option>
              ))}
            </select>
          </label>

          <label className="block">
            <span className="text-sm font-medium">Booking Date</span>
            <input
              name="bookingDate"
              type="date"
              defaultValue={today}
              className="mt-2 w-full rounded-md border border-zinc-200 bg-white px-3 py-2"
            />
          </label>

          <label className="block">
            <span className="text-sm font-medium">Trial Date</span>
            <input
              name="trialDate"
              type="date"
              className="mt-2 w-full rounded-md border border-zinc-200 bg-white px-3 py-2"
            />
          </label>

          <label className="block">
            <span className="text-sm font-medium">Trial Time</span>
            <input
              name="trialTime"
              type="time"
              className="mt-2 w-full rounded-md border border-zinc-200 bg-white px-3 py-2"
            />
          </label>

          <label className="block md:col-span-2">
            <span className="text-sm font-medium">Why booking trial</span>
            <input
              name="whyBooking"
              className="mt-2 w-full rounded-md border border-zinc-200 bg-white px-3 py-2"
              placeholder="Goal / reason"
            />
          </label>

          <label className="block md:col-span-2">
            <span className="text-sm font-medium">Notes</span>
            <input
              name="notes"
              className="mt-2 w-full rounded-md border border-zinc-200 bg-white px-3 py-2"
            />
          </label>

          <div className="md:col-span-5" />
          <button
            type="submit"
            className="rounded-md bg-zinc-900 px-4 py-2 text-sm font-medium text-white"
          >
            Add Trial
          </button>
        </form>

        <div className="mt-5 flex items-center justify-between gap-3">
          <form className="flex w-full gap-2" action="/trial-reservations" method="get">
            <input
              name="q"
              defaultValue={q}
              placeholder="Search name or WhatsApp"
              className="w-full rounded-md border border-zinc-200 bg-white px-3 py-2 text-sm"
            />
            <button
              type="submit"
              className="rounded-md border border-zinc-200 bg-white px-4 py-2 text-sm"
            >
              {t(locale, "common.search")}
            </button>
          </form>
        </div>

        <div className="mt-4 overflow-x-auto">
          <table className="w-full border-separate border-spacing-0">
            <thead>
              <tr className="text-left text-xs text-zinc-600">
                <th className="border-b border-zinc-200 pb-2">Booking</th>
                <th className="border-b border-zinc-200 pb-2">Trial</th>
                <th className="border-b border-zinc-200 pb-2">Name</th>
                <th className="border-b border-zinc-200 pb-2">WA</th>
                <th className="border-b border-zinc-200 pb-2">Branch</th>
                <th className="border-b border-zinc-200 pb-2">Status</th>
                <th className="border-b border-zinc-200 pb-2">Actions</th>
              </tr>
            </thead>
            <tbody>
              {trials.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-6 text-sm text-zinc-600">
                    No trials.
                  </td>
                </tr>
              ) : (
                trials.map((tr) => (
                  <tr key={tr.id} className="text-sm">
                    <td className="border-b border-zinc-100 py-3 text-zinc-700">
                      {new Date(tr.bookingDate).toLocaleDateString()}
                    </td>
                    <td className="border-b border-zinc-100 py-3 text-zinc-700">
                      {tr.trialAt ? new Date(tr.trialAt).toLocaleString() : "—"}
                    </td>
                    <td className="border-b border-zinc-100 py-3 font-medium text-zinc-900">
                      {tr.fullName}
                    </td>
                    <td className="border-b border-zinc-100 py-3 text-zinc-700">
                      {tr.whatsapp ?? "—"}
                    </td>
                    <td className="border-b border-zinc-100 py-3 text-zinc-700">
                      {tr.branch?.name ?? "—"}
                    </td>
                    <td className="border-b border-zinc-100 py-3 text-zinc-700">
                      <form
                        action={updateTrialStatusAction.bind(null, tr.id)}
                        className="flex items-center gap-2"
                      >
                        <select
                          name="status"
                          defaultValue={tr.status}
                          className="rounded-md border border-zinc-200 bg-white px-2 py-1 text-xs"
                        >
                          <option value="scheduled">Scheduled</option>
                          <option value="done">Done</option>
                          <option value="noShow">No-show</option>
                          <option value="canceled">Canceled</option>
                        </select>
                        <button
                          type="submit"
                          className="rounded-md border border-zinc-200 bg-white px-3 py-1 text-xs"
                        >
                          Save
                        </button>
                      </form>
                    </td>
                    <td className="border-b border-zinc-100 py-3">
                      <div className="flex flex-wrap gap-2">
                        {tr.customerId ? (
                          <Link
                            href={`/customers/${tr.customerId}`}
                            className="rounded-md border border-zinc-200 bg-white px-3 py-1 text-xs"
                          >
                            View Member
                          </Link>
                        ) : (
                          <form action={convertTrialToCustomerAction.bind(null, tr.id)}>
                            <button
                              type="submit"
                              className="rounded-md bg-zinc-900 px-3 py-1 text-xs font-medium text-white"
                            >
                              Create Member
                            </button>
                          </form>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

import { PageTitle } from "@/components/PageTitle";
import { AutoRefreshQueryForm } from "@/components/AutoRefreshQueryForm";
import { BranchPill } from "@/components/BranchPill";
import { prisma } from "@/lib/db";
import Link from "next/link";
import {
  convertTrialToCustomerAction,
  createTrialReservationAction,
  updateTrialStatusAction,
} from "@/app/(app)/trial-reservations/actions";
import { getLocale, t } from "@/lib/i18n";
import { getRole } from "@/lib/auth";

function toDateInput(d: Date): string {
  // Use UTC to avoid timezone shifting - database stores dates in UTC
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, "0");
  const day = String(d.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export default async function TrialReservationsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const locale = await getLocale();
  const role = await getRole();
  const canEdit = role !== "management";
  const sp = await searchParams;
  const q = typeof sp.q === "string" ? sp.q.trim() : "";
  const error = typeof sp.error === "string" ? sp.error : null;

  const [branches, trials] = await Promise.all([
    prisma.branch.findMany({
      where: { status: "active" },
      orderBy: { name: "asc" },
      select: { id: true, name: true, code: true, color: true },
      take: 200,
    }),
    prisma.trialReservation.findMany({
      where: {
        AND: [
          { branch: { is: { status: "active" } } },
          ...(q
            ? [
                {
                  OR: [
                    { fullName: { contains: q, mode: "insensitive" as const } },
                    { whatsapp: { contains: q, mode: "insensitive" as const } },
                  ],
                },
              ]
            : []),
        ],
      },
      orderBy: { bookingDate: "desc" },
      take: 200,
      include: {
        branch: { select: { name: true, code: true, color: true, status: true } },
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

      <div className="soft-panel">
        {canEdit && (
        <form
          action={createTrialReservationAction}
          className="grid gap-3 md:grid-cols-6"
        >
          <label className="block md:col-span-2">
            <span className="text-sm font-medium text-slate-800">Name *</span>
            <input
              name="fullName"
              required
              className="soft-input mt-2 w-full"
              placeholder="Customer name"
            />
          </label>

          <label className="block">
            <span className="text-sm font-medium text-slate-800">WhatsApp</span>
            <input
              name="whatsapp"
              className="soft-input mt-2 w-full"
              placeholder="0812..."
            />
          </label>

          <label className="block">
            <span className="text-sm font-medium text-slate-800">Age</span>
            <input
              name="age"
              inputMode="numeric"
              className="soft-input mt-2 w-full"
            />
          </label>

          <label className="block">
            <span className="text-sm font-medium text-slate-800">Gender</span>
            <select
              name="gender"
              className="soft-select mt-2 w-full"
              defaultValue=""
            >
              <option value="">—</option>
              <option value="male">Male</option>
              <option value="female">Female</option>
            </select>
          </label>

          <label className="block">
            <span className="text-sm font-medium text-slate-800">Branch</span>
            <select
              name="branchId"
              className="soft-select mt-2 w-full"
              defaultValue=""
            >
              <option value="">—</option>
              {branches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                  {b.code ? ` (${b.code})` : ""}
                </option>
              ))}
            </select>
          </label>

          <label className="block">
            <span className="text-sm font-medium text-slate-800">
              Booking Date
            </span>
            <input
              name="bookingDate"
              type="date"
              defaultValue={today}
              className="soft-input mt-2 w-full"
            />
          </label>

          <label className="block">
            <span className="text-sm font-medium text-slate-800">
              Trial Date
            </span>
            <input
              name="trialDate"
              type="date"
              className="soft-input mt-2 w-full"
            />
          </label>

          <label className="block">
            <span className="text-sm font-medium text-slate-800">
              Trial Time
            </span>
            <input
              name="trialTime"
              type="time"
              className="soft-input mt-2 w-full"
            />
          </label>

          <label className="block md:col-span-2">
            <span className="text-sm font-medium text-slate-800">
              Why booking trial
            </span>
            <input
              name="whyBooking"
              className="soft-input mt-2 w-full"
              placeholder="Goal / reason"
            />
          </label>

          <label className="block md:col-span-2">
            <span className="text-sm font-medium text-slate-800">Notes</span>
            <input name="notes" className="soft-input mt-2 w-full" />
          </label>

          <div className="md:col-span-5" />
          <button type="submit" className="btn-primary">
            Add Trial
          </button>
        </form>
        )}

        <div className="mt-5 flex items-center justify-between gap-3">
          <AutoRefreshQueryForm
            className="flex w-full gap-2"
            action="/trial-reservations"
            debounceMs={300}
          >
            <input
              name="q"
              defaultValue={q}
              placeholder="Search name or WhatsApp"
              className="soft-input w-full"
            />
          </AutoRefreshQueryForm>
        </div>

        <div className="soft-table-wrap mt-4">
          <table className="w-full border-separate border-spacing-0">
            <thead className="soft-thead">
              <tr>
                <th className="soft-th">{t(locale, "table.booking")}</th>
                <th className="soft-th">{t(locale, "table.trial")}</th>
                <th className="soft-th">{t(locale, "common.name")}</th>
                <th className="soft-th">{t(locale, "table.whatsapp")}</th>
                <th className="soft-th">{t(locale, "table.branch")}</th>
                <th className="soft-th">{t(locale, "common.status")}</th>
                <th className="soft-th">{t(locale, "table.actions")}</th>
              </tr>
            </thead>
            <tbody>
              {trials.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-6 text-sm text-slate-600">
                    No trials.
                  </td>
                </tr>
              ) : (
                trials.map((tr) => (
                  <tr key={tr.id}>
                    <td className="soft-td">
                      {new Date(tr.bookingDate).toLocaleDateString()}
                    </td>
                    <td className="soft-td">
                      {tr.trialAt ? new Date(tr.trialAt).toLocaleString() : "—"}
                    </td>
                    <td className="soft-td font-medium text-slate-900">
                      {tr.fullName}
                    </td>
                    <td className="soft-td">{tr.whatsapp ?? "—"}</td>
                    <td className="soft-td">
                      {tr.branch ? (
                        <BranchPill
                          code={tr.branch.code}
                          name={tr.branch.name}
                          color={tr.branch.color}
                          status={tr.branch.status}
                        />
                      ) : (
                        "—"
                      )}
                    </td>
                    <td className="soft-td">
                      {canEdit ? (
                      <form
                        action={updateTrialStatusAction.bind(null, tr.id)}
                        className="flex items-center gap-2"
                      >
                        <select
                          name="status"
                          defaultValue={tr.status}
                          className="soft-select-compact"
                        >
                          <option value="scheduled">Scheduled</option>
                          <option value="done">Done</option>
                          <option value="noShow">No Show</option>
                          <option value="rescheduled">Rescheduled</option>
                          <option value="canceled">Canceled</option>
                        </select>
                        <button type="submit" className="soft-button-compact">
                          Save
                        </button>
                      </form>
                      ) : (
                        <span className="text-sm text-slate-500">{tr.status}</span>
                      )}
                    </td>
                    <td className="soft-td">
                      <div className="flex flex-wrap gap-2">
                        {tr.customerId ? (
                          <Link
                            href={`/customers/${tr.customerId}`}
                            className="soft-button-compact"
                          >
                            View Member
                          </Link>
                        ) : canEdit ? (
                          <form
                            action={convertTrialToCustomerAction.bind(
                              null,
                              tr.id,
                            )}
                          >
                            <button
                              type="submit"
                              className="btn-primary-compact"
                            >
                              Create Member
                            </button>
                          </form>
                        ) : (
                          <span className="text-sm text-slate-500">—</span>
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

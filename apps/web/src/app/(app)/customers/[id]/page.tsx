import { PageTitle } from "@/components/PageTitle";
import { BranchPill } from "@/components/BranchPill";
import { prisma } from "@/lib/db";
import { getRole } from "@/lib/auth";
import { recomputeCustomerGlobalStatus } from "@/lib/customerStatus";
import Link from "next/link";
import { deleteCustomerAction } from "./actions";
import { DeleteCustomerButton } from "./_components/DeleteCustomerButton";
import { getLocale, t } from "@/lib/i18n";

function fmtTime(d: Date | null | undefined): string {
  if (!d) return "—";
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

export default async function CustomerDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const locale = await getLocale();

  // Keep the stored globalStatus in sync with tickets/expiry.
  await recomputeCustomerGlobalStatus(prisma, id);

  const customer = await prisma.customer.findUnique({
    where: { id },
    include: {
      counseling: true,
      passes: {
        orderBy: { createdAt: "desc" },
        take: 10,
        include: { sale: { include: { package: true } } },
      },
      trialReservations: {
        orderBy: [{ trialAt: "desc" }, { createdAt: "desc" }],
        take: 20,
        include: {
          trainer: { select: { id: true, name: true } },
          branch: { select: { id: true, name: true, code: true } },
        },
      },
      memberReservations: {
        orderBy: [{ date: "desc" }, { createdAt: "desc" }],
        take: 20,
        include: {
          trainer: { select: { id: true, name: true } },
          branch: { select: { id: true, name: true, code: true } },
        },
      },
    },
  });

  const role = await getRole();
  const canEdit = role === "admin" || role === "cs";

  if (!customer) {
    return (
      <div>
        <PageTitle title="Customer" description="Not found." />
        <Link href="/customers" className="soft-button">
          Back to Customers
        </Link>
      </div>
    );
  }

  return (
    <div>
      <PageTitle
        title={customer.fullName}
        description="Customer profile and history."
      />

      <div className="grid gap-4 md:grid-cols-2">
        <div className="soft-panel">
          <div className="text-sm font-medium">Profile</div>
          <dl className="mt-3 grid grid-cols-3 gap-x-3 gap-y-2 text-sm">
            <dt className="col-span-1 text-slate-600">Global status</dt>
            <dd className="col-span-2 text-slate-900">
              {customer.globalStatus}
            </dd>

            <dt className="col-span-1 text-slate-600">Phone</dt>
            <dd className="col-span-2 text-slate-900">
              {customer.phone ?? "—"}
            </dd>

            <dt className="col-span-1 text-slate-600">Email</dt>
            <dd className="col-span-2 text-slate-900">
              {customer.email ?? "—"}
            </dd>

            <dt className="col-span-1 text-slate-600">DOB</dt>
            <dd className="col-span-2 text-slate-900">
              {customer.dateOfBirth
                ? new Date(customer.dateOfBirth).toLocaleDateString()
                : "—"}
            </dd>

            <dt className="col-span-1 text-slate-600">Gender</dt>
            <dd className="col-span-2 text-slate-900">
              {customer.gender ?? "—"}
            </dd>

            <dt className="col-span-1 text-slate-600">Address</dt>
            <dd className="col-span-2 text-slate-900">
              {customer.address ?? "—"}
            </dd>
          </dl>
        </div>

        <div className="soft-panel">
          <div className="text-sm font-medium">Tickets</div>
          <div className="mt-1 text-xs text-slate-600">
            Balance & expiry (auto-created from Sales).
          </div>

          <div className="soft-table-wrap mt-3">
            <table className="w-full border-separate border-spacing-0">
              <thead>
                <tr className="soft-thead text-left text-xs font-semibold tracking-wide uppercase">
                  <th className="soft-th">{t(locale, "table.package")}</th>
                  <th className="soft-th">{t(locale, "table.sessionsLeft")}</th>
                  <th className="soft-th">{t(locale, "table.expires")}</th>
                  <th className="soft-th">{t(locale, "common.status")}</th>
                </tr>
              </thead>
              <tbody>
                {customer.passes.map((p) => (
                  <tr key={p.id} className="text-xs text-slate-700">
                    <td className="soft-td text-slate-900">
                      {p.sale.package.name}
                    </td>
                    <td className="soft-td">
                      {p.remainingSessions}/{p.totalSessions}
                    </td>
                    <td className="soft-td">
                      {p.expiresAt
                        ? new Date(p.expiresAt).toISOString().slice(0, 10)
                        : "—"}
                    </td>
                    <td className="soft-td">{p.status}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {customer.passes.length === 0 ? (
            <div className="mt-2 text-xs text-slate-600">No tickets yet.</div>
          ) : null}
        </div>

        <div className="soft-panel">
          <div className="text-sm font-medium">Counseling</div>
          <div className="mt-2 text-sm text-slate-700">
            {customer.counseling ? (
              <div>
                <div className="text-xs text-slate-600">Stored payload</div>
                <pre className="mt-2 max-h-80 overflow-auto rounded-md bg-slate-950/10 p-3 text-xs text-slate-900">
                  {JSON.stringify(customer.counseling.payload, null, 2)}
                </pre>
              </div>
            ) : (
              "No counseling data saved."
            )}
          </div>

          <div className="mt-4 flex flex-wrap gap-2">
            <Link href="/customers" className="soft-button">
              Back
            </Link>

            {canEdit ? (
              <Link href={`/customers/${id}/edit`} className="soft-button">
                Edit
              </Link>
            ) : null}

            {canEdit ? (
              <DeleteCustomerButton
                action={deleteCustomerAction.bind(null, id)}
              />
            ) : null}

            <a
              href={`/api/customers/${id}/counseling/pdf`}
              target="_blank"
              rel="noreferrer"
              className="soft-button"
            >
              Print PDF
            </a>

            {canEdit &&
            customer.globalStatus !== "memberActive" &&
            customer.globalStatus !== "memberInactive" ? (
              <Link
                href={`/sales?add=1&mode=new&customerId=${encodeURIComponent(id)}`}
                className="btn-primary"
              >
                Trial → Member
              </Link>
            ) : null}
          </div>
        </div>

        <div className="soft-panel md:col-span-2">
          <div className="text-sm font-medium">Trial History</div>
          <div className="mt-1 text-xs text-slate-600">
            Latest 20 trial reservations.
          </div>

          <div className="soft-table-wrap mt-3">
            <table className="w-full border-separate border-spacing-0">
              <thead>
                <tr className="soft-thead text-left text-xs font-semibold tracking-wide uppercase">
                  <th className="soft-th">{t(locale, "table.date")}</th>
                  <th className="soft-th">{t(locale, "table.trial")}</th>
                  <th className="soft-th">{t(locale, "table.time")}</th>
                  <th className="soft-th">{t(locale, "table.trainer")}</th>
                  <th className="soft-th">{t(locale, "table.location")}</th>
                  <th className="soft-th">{t(locale, "common.notes")}</th>
                  <th className="soft-th">F/P</th>
                  <th className="soft-th">{t(locale, "common.status")}</th>
                </tr>
              </thead>
              <tbody>
                {customer.trialReservations.map((tr) => (
                  <tr key={tr.id} className="text-xs text-slate-700">
                    <td className="soft-td">
                      {new Date(tr.bookingDate).toISOString().slice(0, 10)}
                    </td>
                    <td className="soft-td">
                      {tr.trialAt ? new Date(tr.trialAt).toISOString().slice(0, 10) : "—"}
                    </td>
                    <td className="soft-td">{tr.trialAt ? fmtTime(tr.trialAt) : "—"}</td>
                    <td className="soft-td">{tr.trainer?.name ?? "—"}</td>
                    <td className="soft-td">
                      {tr.branch ? (
                        <BranchPill
                          code={tr.branch.code ?? tr.branch.name}
                          name={tr.branch.name}
                        />
                      ) : (
                        "—"
                      )}
                    </td>
                    <td className="soft-td">{tr.whyBooking ?? "—"}</td>
                    <td className="soft-td">{tr.trialType}</td>
                    <td className="soft-td">{tr.status}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {customer.trialReservations.length === 0 ? (
            <div className="mt-2 text-xs text-slate-600">No trials yet.</div>
          ) : null}
        </div>

        <div className="soft-panel md:col-span-2">
          <div className="text-sm font-medium">Member Reservation History</div>
          <div className="mt-1 text-xs text-slate-600">
            Latest 20 member reservations.
          </div>

          <div className="soft-table-wrap mt-3">
            <table className="w-full border-separate border-spacing-0">
              <thead>
                <tr className="soft-thead text-left text-xs font-semibold tracking-wide uppercase">
                  <th className="soft-th">{t(locale, "table.date")}</th>
                  <th className="soft-th">{t(locale, "table.start")}</th>
                  <th className="soft-th">{t(locale, "table.end")}</th>
                  <th className="soft-th">{t(locale, "table.trainer")}</th>
                  <th className="soft-th">{t(locale, "table.location")}</th>
                  <th className="soft-th">{t(locale, "common.status")}</th>
                  <th className="soft-th">{t(locale, "common.notes")}</th>
                </tr>
              </thead>
              <tbody>
                {customer.memberReservations.map((mr) => (
                  <tr key={mr.id} className="text-xs text-slate-700">
                    <td className="soft-td">
                      {new Date(mr.date).toISOString().slice(0, 10)}
                    </td>
                    <td className="soft-td">{mr.startTime ? fmtTime(mr.startTime) : "—"}</td>
                    <td className="soft-td">{mr.endTime ? fmtTime(mr.endTime) : "—"}</td>
                    <td className="soft-td">{mr.trainer?.name ?? "—"}</td>
                    <td className="soft-td">
                      {mr.branch ? (
                        <BranchPill
                          code={mr.branch.code ?? mr.branch.name}
                          name={mr.branch.name}
                        />
                      ) : (
                        "—"
                      )}
                    </td>
                    <td className="soft-td">{mr.status}</td>
                    <td className="soft-td">{mr.notes ?? ""}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {customer.memberReservations.length === 0 ? (
            <div className="mt-2 text-xs text-slate-600">No member reservations yet.</div>
          ) : null}
        </div>
      </div>
    </div>
  );
}

import { PageTitle } from "@/components/PageTitle";
import { prisma } from "@/lib/db";
import { getRole } from "@/lib/auth";
import { recomputeCustomerGlobalStatus } from "@/lib/customerStatus";
import Link from "next/link";

export default async function CustomerDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;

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
    },
  });

  const role = await getRole();
  const canEdit = role === "admin" || role === "cs";

  if (!customer) {
    return (
      <div>
        <PageTitle title="Member" description="Not found." />
        <Link
          href="/customers"
          className="soft-button"
        >
          Back to Members
        </Link>
      </div>
    );
  }

  return (
    <div>
      <PageTitle
        title={customer.fullName}
        description="Member profile and counseling data."
      />

      <div className="grid gap-4 md:grid-cols-2">
        <div className="soft-panel">
          <div className="text-sm font-medium">Profile</div>
          <dl className="mt-3 grid grid-cols-3 gap-x-3 gap-y-2 text-sm">
            <dt className="col-span-1 text-slate-600">Global status</dt>
            <dd className="col-span-2 text-slate-900">{customer.globalStatus}</dd>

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
                <tr className="soft-thead text-left text-xs font-semibold uppercase tracking-wide">
                  <th className="soft-th">Package</th>
                  <th className="soft-th">Remaining</th>
                  <th className="soft-th">Expires</th>
                  <th className="soft-th">Status</th>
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
                      {p.expiresAt ? new Date(p.expiresAt).toISOString().slice(0, 10) : "—"}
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
            <Link
              href="/customers"
              className="soft-button"
            >
              Back
            </Link>

            {canEdit ? (
              <Link
                href={`/customers/${id}/edit`}
                className="soft-button"
              >
                Edit
              </Link>
            ) : null}

            <a
              href={`/api/customers/${id}/counseling/pdf`}
              target="_blank"
              rel="noreferrer"
              className="soft-button"
            >
              Print PDF
            </a>
          </div>
        </div>
      </div>
    </div>
  );
}

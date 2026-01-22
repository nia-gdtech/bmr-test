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
          className="rounded-md border border-zinc-200 bg-white px-4 py-2 text-sm"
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
        <div className="rounded-lg border border-zinc-200 bg-white p-4">
          <div className="text-sm font-medium">Profile</div>
          <dl className="mt-3 grid grid-cols-3 gap-x-3 gap-y-2 text-sm">
            <dt className="col-span-1 text-zinc-600">Global status</dt>
            <dd className="col-span-2 text-zinc-900">{customer.globalStatus}</dd>

            <dt className="col-span-1 text-zinc-600">Phone</dt>
            <dd className="col-span-2 text-zinc-900">
              {customer.phone ?? "—"}
            </dd>

            <dt className="col-span-1 text-zinc-600">Email</dt>
            <dd className="col-span-2 text-zinc-900">
              {customer.email ?? "—"}
            </dd>

            <dt className="col-span-1 text-zinc-600">DOB</dt>
            <dd className="col-span-2 text-zinc-900">
              {customer.dateOfBirth
                ? new Date(customer.dateOfBirth).toLocaleDateString()
                : "—"}
            </dd>

            <dt className="col-span-1 text-zinc-600">Gender</dt>
            <dd className="col-span-2 text-zinc-900">
              {customer.gender ?? "—"}
            </dd>

            <dt className="col-span-1 text-zinc-600">Address</dt>
            <dd className="col-span-2 text-zinc-900">
              {customer.address ?? "—"}
            </dd>
          </dl>
        </div>

        <div className="rounded-lg border border-zinc-200 bg-white p-4">
          <div className="text-sm font-medium">Tickets</div>
          <div className="mt-1 text-xs text-zinc-500">
            Balance & expiry (auto-created from Sales).
          </div>

          <div className="mt-3 overflow-x-auto rounded-lg border border-zinc-200">
            <table className="w-full border-separate border-spacing-0">
              <thead className="bg-zinc-50">
                <tr className="text-left text-xs text-zinc-600">
                  <th className="border-b border-zinc-200 px-3 py-2">Package</th>
                  <th className="border-b border-zinc-200 px-3 py-2">Remaining</th>
                  <th className="border-b border-zinc-200 px-3 py-2">Expires</th>
                  <th className="border-b border-zinc-200 px-3 py-2">Status</th>
                </tr>
              </thead>
              <tbody>
                {customer.passes.map((p) => (
                  <tr key={p.id} className="text-xs text-zinc-700">
                    <td className="border-b border-zinc-100 px-3 py-2 text-zinc-900">
                      {p.sale.package.name}
                    </td>
                    <td className="border-b border-zinc-100 px-3 py-2">
                      {p.remainingSessions}/{p.totalSessions}
                    </td>
                    <td className="border-b border-zinc-100 px-3 py-2">
                      {p.expiresAt ? new Date(p.expiresAt).toISOString().slice(0, 10) : "—"}
                    </td>
                    <td className="border-b border-zinc-100 px-3 py-2">{p.status}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {customer.passes.length === 0 ? (
            <div className="mt-2 text-xs text-zinc-500">No tickets yet.</div>
          ) : null}
        </div>

        <div className="rounded-lg border border-zinc-200 bg-white p-4">
          <div className="text-sm font-medium">Counseling</div>
          <div className="mt-2 text-sm text-zinc-600">
            {customer.counseling ? (
              <div>
                <div className="text-xs text-zinc-600">Stored payload</div>
                <pre className="mt-2 max-h-80 overflow-auto rounded-md bg-zinc-50 p-3 text-xs text-zinc-900">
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
              className="rounded-md border border-zinc-200 bg-white px-3 py-2 text-sm"
            >
              Back
            </Link>

            {canEdit ? (
              <Link
                href={`/customers/${id}/edit`}
                className="rounded-md border border-zinc-200 bg-white px-3 py-2 text-sm"
              >
                Edit
              </Link>
            ) : null}

            <a
              href={`/api/customers/${id}/counseling/pdf`}
              target="_blank"
              rel="noreferrer"
              className="rounded-md border border-zinc-200 bg-white px-3 py-2 text-sm"
            >
              Print PDF
            </a>
          </div>
        </div>
      </div>
    </div>
  );
}

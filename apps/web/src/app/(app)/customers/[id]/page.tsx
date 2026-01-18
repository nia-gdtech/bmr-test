import { PageTitle } from "@/components/PageTitle";
import { prisma } from "@/lib/db";
import { getRole } from "@/lib/auth";
import Link from "next/link";

export default async function CustomerDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;

  const customer = await prisma.customer.findUnique({
    where: { id },
    include: { counseling: true },
  });

  const role = await getRole();
  const canEdit = role === "admin" || role === "cs";

  if (!customer) {
    return (
      <div>
        <PageTitle title="Customer" description="Not found." />
        <Link
          href="/customers"
          className="rounded-md border border-zinc-200 bg-white px-4 py-2 text-sm"
        >
          Back to Customers
        </Link>
      </div>
    );
  }

  return (
    <div>
      <PageTitle
        title={customer.fullName}
        description="Customer profile and counseling data."
      />

      <div className="grid gap-4 md:grid-cols-2">
        <div className="rounded-lg border border-zinc-200 bg-white p-4">
          <div className="text-sm font-medium">Profile</div>
          <dl className="mt-3 grid grid-cols-3 gap-x-3 gap-y-2 text-sm">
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
              href="#"
              className="rounded-md border border-zinc-200 bg-white px-3 py-2 text-sm"
            >
              Print PDF (TBD)
            </a>
          </div>
        </div>
      </div>
    </div>
  );
}

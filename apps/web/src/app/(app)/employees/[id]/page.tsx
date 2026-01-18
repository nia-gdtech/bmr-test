import { PageTitle } from "@/components/PageTitle";
import { prisma } from "@/lib/db";
import { getRole } from "@/lib/auth";
import Link from "next/link";
import { getLocale, t } from "@/lib/i18n";

export default async function EmployeeDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const locale = await getLocale();
  const { id } = await params;

  const employee = await prisma.employee.findUnique({
    where: { id },
    include: { branch: true },
  });

  if (!employee) {
    return (
      <div>
        <PageTitle title={t(locale, "page.staff.title")} description="Not found." />
        <Link
          href="/employees"
          className="rounded-md border border-zinc-200 bg-white px-4 py-2 text-sm"
        >
          Back to Staff
        </Link>
      </div>
    );
  }

  const role = await getRole();
  const canEdit = role === "admin";

  return (
    <div>
      <PageTitle
        title={employee.name}
        description={t(locale, "page.staffDetail.desc")}
      />

      <div className="grid gap-4 md:grid-cols-2">
        <div className="rounded-lg border border-zinc-200 bg-white p-4">
          <div className="text-sm font-medium">Profile</div>
          <dl className="mt-3 grid grid-cols-3 gap-x-3 gap-y-2 text-sm">
            <dt className="col-span-1 text-zinc-600">Branch</dt>
            <dd className="col-span-2 text-zinc-900">
              {employee.branch?.name ?? "—"}
            </dd>

            <dt className="col-span-1 text-zinc-600">Role</dt>
            <dd className="col-span-2 text-zinc-900">{employee.roleLabel}</dd>

            <dt className="col-span-1 text-zinc-600">Status</dt>
            <dd className="col-span-2 text-zinc-900">{employee.status}</dd>

            <dt className="col-span-1 text-zinc-600">Phone</dt>
            <dd className="col-span-2 text-zinc-900">
              {employee.phone ?? "—"}
            </dd>

            <dt className="col-span-1 text-zinc-600">Email</dt>
            <dd className="col-span-2 text-zinc-900">
              {employee.email ?? "—"}
            </dd>

            <dt className="col-span-1 text-zinc-600">Address</dt>
            <dd className="col-span-2 text-zinc-900">
              {employee.address ?? "—"}
            </dd>
          </dl>
        </div>

        <div className="rounded-lg border border-zinc-200 bg-white p-4">
          <div className="text-sm font-medium">Legal & Finance</div>
          <dl className="mt-3 grid grid-cols-3 gap-x-3 gap-y-2 text-sm">
            <dt className="col-span-1 text-zinc-600">Birth Date</dt>
            <dd className="col-span-2 text-zinc-900">
              {employee.birthDate
                ? new Date(employee.birthDate).toLocaleDateString()
                : "—"}
            </dd>

            <dt className="col-span-1 text-zinc-600">KTP</dt>
            <dd className="col-span-2 text-zinc-900">{employee.ktp ?? "—"}</dd>

            <dt className="col-span-1 text-zinc-600">NPWP</dt>
            <dd className="col-span-2 text-zinc-900">{employee.npwp ?? "—"}</dd>

            <dt className="col-span-1 text-zinc-600">Bank</dt>
            <dd className="col-span-2 text-zinc-900">
              {employee.bankName ?? "—"}
            </dd>

            <dt className="col-span-1 text-zinc-600">Account No.</dt>
            <dd className="col-span-2 text-zinc-900">
              {employee.bankAccountNumber ?? "—"}
            </dd>
          </dl>

          <hr className="my-4 border-zinc-200" />

          <div className="text-sm font-medium">Emergency</div>
          <dl className="mt-3 grid grid-cols-3 gap-x-3 gap-y-2 text-sm">
            <dt className="col-span-1 text-zinc-600">Name</dt>
            <dd className="col-span-2 text-zinc-900">
              {employee.emergencyName ?? "—"}
            </dd>

            <dt className="col-span-1 text-zinc-600">Phone</dt>
            <dd className="col-span-2 text-zinc-900">
              {employee.emergencyPhone ?? "—"}
            </dd>
          </dl>

          <div className="mt-4 flex flex-wrap gap-2">
            <Link
              href="/employees"
              className="rounded-md border border-zinc-200 bg-white px-3 py-2 text-sm"
            >
              Back
            </Link>

            {canEdit ? (
              <Link
                href={`/employees/${id}/edit`}
                className="rounded-md border border-zinc-200 bg-white px-3 py-2 text-sm"
              >
                Edit
              </Link>
            ) : null}
          </div>
        </div>
      </div>
    </div>
  );
}

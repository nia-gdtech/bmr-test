import { PageTitle } from "@/components/PageTitle";
import { prisma } from "@/lib/db";
import Link from "next/link";
import { updateEmployeeAction } from "@/app/(app)/employees/actions";
import { isoDateToInput } from "@/app/(app)/customers/_shared/counseling";
import { getLocale, t } from "@/lib/i18n";

export default async function EditEmployeePage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const locale = await getLocale();
  const { id } = await params;
  const sp = await searchParams;
  const error = typeof sp.error === "string" ? sp.error : null;

  const employee = await prisma.employee.findUnique({
    where: { id },
  });

  if (!employee) {
    return (
      <div>
        <PageTitle title={t(locale, "page.staffEdit.title")} description="Not found." />
        <Link
          href="/employees"
          className="rounded-md border border-zinc-200 bg-white px-4 py-2 text-sm"
        >
          Back to Staff
        </Link>
      </div>
    );
  }

  const branches = await prisma.branch.findMany({
    where: { status: "active" },
    orderBy: { name: "asc" },
    select: { id: true, name: true },
    take: 200,
  });

  return (
    <div>
      <PageTitle
        title={t(locale, "page.staffEdit.title")}
        description={t(locale, "page.staffEdit.desc")}
      />

      {error ? (
        <div className="mb-4 rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-900">
          Failed to save: {error}
        </div>
      ) : null}

      <form
        action={updateEmployeeAction.bind(null, id)}
        className="rounded-lg border border-zinc-200 bg-white p-4"
      >
        <div className="grid gap-4 md:grid-cols-2">
          <label className="block">
            <span className="text-sm font-medium">Name *</span>
            <input
              name="name"
              required
              defaultValue={employee.name}
              className="mt-2 w-full rounded-md border border-zinc-200 bg-white px-3 py-2"
            />
          </label>

          <label className="block">
            <span className="text-sm font-medium">Branch *</span>
            <select
              name="branchId"
              required
              defaultValue={employee.branchId}
              className="mt-2 w-full rounded-md border border-zinc-200 bg-white px-3 py-2"
            >
              {branches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
          </label>

          <label className="block">
            <span className="text-sm font-medium">Role *</span>
            <input
              name="roleLabel"
              required
              defaultValue={employee.roleLabel}
              className="mt-2 w-full rounded-md border border-zinc-200 bg-white px-3 py-2"
            />
          </label>

          <label className="block">
            <span className="text-sm font-medium">Status</span>
            <select
              name="status"
              defaultValue={employee.status}
              className="mt-2 w-full rounded-md border border-zinc-200 bg-white px-3 py-2"
            >
              <option value="active">Active</option>
              <option value="inactive">Inactive</option>
            </select>
          </label>

          <label className="block">
            <span className="text-sm font-medium">Phone</span>
            <input
              name="phone"
              defaultValue={employee.phone ?? ""}
              className="mt-2 w-full rounded-md border border-zinc-200 bg-white px-3 py-2"
            />
          </label>

          <label className="block">
            <span className="text-sm font-medium">Email</span>
            <input
              name="email"
              type="email"
              defaultValue={employee.email ?? ""}
              className="mt-2 w-full rounded-md border border-zinc-200 bg-white px-3 py-2"
            />
          </label>

          <label className="block md:col-span-2">
            <span className="text-sm font-medium">Address</span>
            <textarea
              name="address"
              defaultValue={employee.address ?? ""}
              className="mt-2 w-full rounded-md border border-zinc-200 bg-white px-3 py-2"
              rows={3}
            />
          </label>
        </div>

        <hr className="my-6 border-zinc-200" />

        <div className="grid gap-4 md:grid-cols-2">
          <label className="block">
            <span className="text-sm font-medium">Birth Date</span>
            <input
              name="birthDate"
              type="date"
              defaultValue={isoDateToInput(employee.birthDate)}
              className="mt-2 w-full rounded-md border border-zinc-200 bg-white px-3 py-2"
            />
          </label>

          <div />

          <label className="block">
            <span className="text-sm font-medium">KTP</span>
            <input
              name="ktp"
              defaultValue={employee.ktp ?? ""}
              className="mt-2 w-full rounded-md border border-zinc-200 bg-white px-3 py-2"
            />
          </label>

          <label className="block">
            <span className="text-sm font-medium">NPWP</span>
            <input
              name="npwp"
              defaultValue={employee.npwp ?? ""}
              className="mt-2 w-full rounded-md border border-zinc-200 bg-white px-3 py-2"
            />
          </label>
        </div>

        <hr className="my-6 border-zinc-200" />

        <div className="grid gap-4 md:grid-cols-2">
          <label className="block">
            <span className="text-sm font-medium">Emergency Name</span>
            <input
              name="emergencyName"
              defaultValue={employee.emergencyName ?? ""}
              className="mt-2 w-full rounded-md border border-zinc-200 bg-white px-3 py-2"
            />
          </label>

          <label className="block">
            <span className="text-sm font-medium">Emergency Phone</span>
            <input
              name="emergencyPhone"
              defaultValue={employee.emergencyPhone ?? ""}
              className="mt-2 w-full rounded-md border border-zinc-200 bg-white px-3 py-2"
            />
          </label>
        </div>

        <hr className="my-6 border-zinc-200" />

        <div className="grid gap-4 md:grid-cols-2">
          <label className="block">
            <span className="text-sm font-medium">Bank Name</span>
            <input
              name="bankName"
              defaultValue={employee.bankName ?? ""}
              className="mt-2 w-full rounded-md border border-zinc-200 bg-white px-3 py-2"
            />
          </label>

          <label className="block">
            <span className="text-sm font-medium">Bank Account Number</span>
            <input
              name="bankAccountNumber"
              defaultValue={employee.bankAccountNumber ?? ""}
              className="mt-2 w-full rounded-md border border-zinc-200 bg-white px-3 py-2"
            />
          </label>
        </div>

        <div className="mt-6 flex flex-wrap gap-3">
          <button
            type="submit"
            className="rounded-md bg-zinc-900 px-4 py-2 text-sm font-medium text-white"
          >
            Save Changes
          </button>
          <Link
            href={`/employees/${id}`}
            className="rounded-md border border-zinc-200 bg-white px-4 py-2 text-sm"
          >
            Cancel
          </Link>
        </div>
      </form>
    </div>
  );
}

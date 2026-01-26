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
          className="soft-button"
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
        className="soft-panel"
      >
        <div className="grid gap-4 md:grid-cols-2">
          <label className="block">
            <span className="text-sm font-medium">Name *</span>
            <input
              name="name"
              required
              defaultValue={employee.name}
              className="soft-input mt-2 w-full"
            />
          </label>

          <label className="block">
            <span className="text-sm font-medium">Branch *</span>
            <select
              name="branchId"
              required
              defaultValue={employee.branchId}
              className="soft-select mt-2 w-full"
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
              className="soft-input mt-2 w-full"
            />
          </label>

          <label className="block">
            <span className="text-sm font-medium">Status</span>
            <select
              name="status"
              defaultValue={employee.status}
              className="soft-select mt-2 w-full"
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
              className="soft-input mt-2 w-full"
            />
          </label>

          <label className="block">
            <span className="text-sm font-medium">Email</span>
            <input
              name="email"
              type="email"
              defaultValue={employee.email ?? ""}
              className="soft-input mt-2 w-full"
            />
          </label>

          <label className="block md:col-span-2">
            <span className="text-sm font-medium">Address</span>
            <textarea
              name="address"
              defaultValue={employee.address ?? ""}
              className="soft-input mt-2 w-full"
              rows={3}
            />
          </label>
        </div>

        <hr className="my-6 border-slate-200/60" />

        <div className="grid gap-4 md:grid-cols-2">
          <label className="block">
            <span className="text-sm font-medium">Birth Date</span>
            <input
              name="birthDate"
              type="date"
              defaultValue={isoDateToInput(employee.birthDate)}
              className="soft-input mt-2 w-full"
            />
          </label>

          <div />

          <label className="block">
            <span className="text-sm font-medium">KTP</span>
            <input
              name="ktp"
              defaultValue={employee.ktp ?? ""}
              className="soft-input mt-2 w-full"
            />
          </label>

          <label className="block">
            <span className="text-sm font-medium">NPWP</span>
            <input
              name="npwp"
              defaultValue={employee.npwp ?? ""}
              className="soft-input mt-2 w-full"
            />
          </label>
        </div>

        <hr className="my-6 border-slate-200/60" />

        <div className="grid gap-4 md:grid-cols-2">
          <label className="block">
            <span className="text-sm font-medium">Emergency Name</span>
            <input
              name="emergencyName"
              defaultValue={employee.emergencyName ?? ""}
              className="soft-input mt-2 w-full"
            />
          </label>

          <label className="block">
            <span className="text-sm font-medium">Emergency Phone</span>
            <input
              name="emergencyPhone"
              defaultValue={employee.emergencyPhone ?? ""}
              className="soft-input mt-2 w-full"
            />
          </label>
        </div>

        <hr className="my-6 border-slate-200/60" />

        <div className="grid gap-4 md:grid-cols-2">
          <label className="block">
            <span className="text-sm font-medium">Bank Name</span>
            <input
              name="bankName"
              defaultValue={employee.bankName ?? ""}
              className="soft-input mt-2 w-full"
            />
          </label>

          <label className="block">
            <span className="text-sm font-medium">Bank Account Number</span>
            <input
              name="bankAccountNumber"
              defaultValue={employee.bankAccountNumber ?? ""}
              className="soft-input mt-2 w-full"
            />
          </label>
        </div>

        <div className="mt-6 flex flex-wrap gap-3">
          <button type="submit" className="btn-primary">
            Save Changes
          </button>
          <Link
            href={`/employees/${id}`}
            className="soft-button"
          >
            Cancel
          </Link>
        </div>
      </form>
    </div>
  );
}

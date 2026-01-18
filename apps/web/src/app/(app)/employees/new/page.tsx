import { PageTitle } from "@/components/PageTitle";
import { prisma } from "@/lib/db";
import Link from "next/link";
import { createEmployeeAction } from "@/app/(app)/employees/actions";
import { getLocale, t } from "@/lib/i18n";

export default async function NewEmployeePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const locale = await getLocale();
  const sp = await searchParams;
  const error = typeof sp.error === "string" ? sp.error : null;

  const branches = await prisma.branch.findMany({
    where: { status: "active" },
    orderBy: { name: "asc" },
    select: { id: true, name: true },
    take: 200,
  });

  return (
    <div>
      <PageTitle
        title={t(locale, "page.staffNew.title")}
        description={t(locale, "page.staffNew.desc")}
      />

      {error ? (
        <div className="mb-4 rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-900">
          Failed to save: {error}
        </div>
      ) : null}

      {branches.length === 0 ? (
        <div className="rounded-lg border border-zinc-200 bg-white p-4 text-sm text-zinc-700">
          <div className="font-medium text-zinc-900">No branches found</div>
          <p className="mt-2 text-sm text-zinc-600">
            Employees require a Branch. Please create a Branch first.
          </p>
          <div className="mt-4 flex flex-wrap gap-2">
            <Link
              href="/settings/branches"
              className="rounded-md bg-zinc-900 px-4 py-2 text-sm font-medium text-white"
            >
              Go to Branch Settings
            </Link>
            <Link
              href="/employees"
              className="rounded-md border border-zinc-200 bg-white px-4 py-2 text-sm"
            >
              Back
            </Link>
          </div>
        </div>
      ) : (
        <form
          action={createEmployeeAction}
          className="rounded-lg border border-zinc-200 bg-white p-4"
        >
          <div className="grid gap-4 md:grid-cols-2">
            <label className="block">
              <span className="text-sm font-medium">Name *</span>
              <input
                name="name"
                required
                className="mt-2 w-full rounded-md border border-zinc-200 bg-white px-3 py-2"
              />
            </label>

            <label className="block">
              <span className="text-sm font-medium">Branch *</span>
              <select
                name="branchId"
                required
                className="mt-2 w-full rounded-md border border-zinc-200 bg-white px-3 py-2"
                defaultValue={branches[0]?.id}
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
              <select
                name="roleLabel"
                required
                className="mt-2 w-full rounded-md border border-zinc-200 bg-white px-3 py-2"
                defaultValue="trainer"
              >
                <option value="trainer">Trainer</option>
                <option value="cs">Customer Service</option>
                <option value="marketing">Marketing</option>
                <option value="management">Management</option>
                <option value="admin">Admin</option>
                <option value="other">Other</option>
              </select>
            </label>

            <label className="block">
              <span className="text-sm font-medium">Status</span>
              <select
                name="status"
                className="mt-2 w-full rounded-md border border-zinc-200 bg-white px-3 py-2"
                defaultValue="active"
              >
                <option value="active">Active</option>
                <option value="inactive">Inactive</option>
              </select>
            </label>

            <label className="block">
              <span className="text-sm font-medium">Phone</span>
              <input
                name="phone"
                className="mt-2 w-full rounded-md border border-zinc-200 bg-white px-3 py-2"
              />
            </label>

            <label className="block">
              <span className="text-sm font-medium">Email</span>
              <input
                name="email"
                type="email"
                className="mt-2 w-full rounded-md border border-zinc-200 bg-white px-3 py-2"
              />
            </label>

            <label className="block md:col-span-2">
              <span className="text-sm font-medium">Address</span>
              <textarea
                name="address"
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
                className="mt-2 w-full rounded-md border border-zinc-200 bg-white px-3 py-2"
              />
            </label>

            <div />

            <label className="block">
              <span className="text-sm font-medium">KTP</span>
              <input
                name="ktp"
                className="mt-2 w-full rounded-md border border-zinc-200 bg-white px-3 py-2"
              />
            </label>

            <label className="block">
              <span className="text-sm font-medium">NPWP</span>
              <input
                name="npwp"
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
                className="mt-2 w-full rounded-md border border-zinc-200 bg-white px-3 py-2"
              />
            </label>

            <label className="block">
              <span className="text-sm font-medium">Emergency Phone</span>
              <input
                name="emergencyPhone"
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
                className="mt-2 w-full rounded-md border border-zinc-200 bg-white px-3 py-2"
              />
            </label>

            <label className="block">
              <span className="text-sm font-medium">Bank Account Number</span>
              <input
                name="bankAccountNumber"
                className="mt-2 w-full rounded-md border border-zinc-200 bg-white px-3 py-2"
              />
            </label>
          </div>

          <div className="mt-6 flex flex-wrap gap-3">
            <button
              type="submit"
              className="rounded-md bg-zinc-900 px-4 py-2 text-sm font-medium text-white"
            >
              Save
            </button>
            <Link
              href="/employees"
              className="rounded-md border border-zinc-200 bg-white px-4 py-2 text-sm"
            >
              Cancel
            </Link>
          </div>
        </form>
      )}
    </div>
  );
}

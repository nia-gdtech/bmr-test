import { PageTitle } from "@/components/PageTitle";
import { prisma } from "@/lib/db";
import { createPackageAction } from "@/app/(app)/settings/packages/actions";
import { getLocale, t } from "@/lib/i18n";

export default async function PackageSettingsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const locale = await getLocale();
  const sp = await searchParams;
  const error = typeof sp.error === "string" ? sp.error : null;

  const packages = await prisma.package.findMany({
    orderBy: { createdAt: "desc" },
    take: 200,
    select: { id: true, name: true, type: true, basePrice: true, status: true },
  });

  return (
    <div>
      <PageTitle
        title={t(locale, "page.packages.title")}
        description={t(locale, "page.packages.desc")}
      />

      {error ? (
        <div className="mb-4 rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-900">
          Failed to save: {error}
        </div>
      ) : null}

      <div className="soft-panel">
        <form
          action={createPackageAction}
          className="grid gap-3 md:grid-cols-4"
        >
          <label className="block md:col-span-2">
            <span className="text-sm font-medium text-slate-800">Name *</span>
            <input
              name="name"
              required
              className="soft-input mt-2 w-full"
            />
          </label>

          <label className="block">
            <span className="text-sm font-medium text-slate-800">Type *</span>
            <select
              name="type"
              required
              defaultValue="package"
              className="soft-select mt-2 w-full"
            >
              <option value="package">Package</option>
              <option value="voucher">Voucher</option>
            </select>
          </label>

          <label className="block">
            <span className="text-sm font-medium text-slate-800">Base Price *</span>
            <input
              name="basePrice"
              required
              inputMode="numeric"
              className="soft-input mt-2 w-full"
            />
          </label>

          <label className="block">
            <span className="text-sm font-medium text-slate-800">Status</span>
            <select
              name="status"
              defaultValue="active"
              className="soft-select mt-2 w-full"
            >
              <option value="active">Active</option>
              <option value="inactive">Inactive</option>
            </select>
          </label>

          <div className="md:col-span-3" />

          <button type="submit" className="btn-primary">
            Add Package
          </button>
        </form>

        <div className="mt-5 soft-table-wrap">
          <table className="w-full border-separate border-spacing-0">
            <thead className="soft-thead">
              <tr>
                <th className="soft-th">Name</th>
                <th className="soft-th">Type</th>
                <th className="soft-th">Base Price</th>
                <th className="soft-th">Status</th>
              </tr>
            </thead>
            <tbody>
              {packages.length === 0 ? (
                <tr>
                  <td colSpan={4} className="py-6 text-sm text-slate-600">
                    No packages yet.
                  </td>
                </tr>
              ) : (
                packages.map((p) => (
                  <tr key={p.id}>
                    <td className="soft-td font-medium text-slate-900">
                      {p.name}
                    </td>
                    <td className="soft-td">
                      {p.type}
                    </td>
                    <td className="soft-td">
                      {p.basePrice.toLocaleString()}
                    </td>
                    <td className="soft-td">
                      {p.status}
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

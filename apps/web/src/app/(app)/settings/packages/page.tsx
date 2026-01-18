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

      <div className="rounded-lg border border-zinc-200 bg-white p-4">
        <form
          action={createPackageAction}
          className="grid gap-3 md:grid-cols-4"
        >
          <label className="block md:col-span-2">
            <span className="text-sm font-medium">Name *</span>
            <input
              name="name"
              required
              className="mt-2 w-full rounded-md border border-zinc-200 bg-white px-3 py-2"
            />
          </label>

          <label className="block">
            <span className="text-sm font-medium">Type *</span>
            <select
              name="type"
              required
              defaultValue="package"
              className="mt-2 w-full rounded-md border border-zinc-200 bg-white px-3 py-2"
            >
              <option value="package">Package</option>
              <option value="voucher">Voucher</option>
            </select>
          </label>

          <label className="block">
            <span className="text-sm font-medium">Base Price *</span>
            <input
              name="basePrice"
              required
              inputMode="numeric"
              className="mt-2 w-full rounded-md border border-zinc-200 bg-white px-3 py-2"
            />
          </label>

          <label className="block">
            <span className="text-sm font-medium">Status</span>
            <select
              name="status"
              defaultValue="active"
              className="mt-2 w-full rounded-md border border-zinc-200 bg-white px-3 py-2"
            >
              <option value="active">Active</option>
              <option value="inactive">Inactive</option>
            </select>
          </label>

          <div className="md:col-span-3" />

          <button
            type="submit"
            className="rounded-md bg-zinc-900 px-4 py-2 text-sm font-medium text-white"
          >
            Add Package
          </button>
        </form>

        <div className="mt-5 overflow-x-auto">
          <table className="w-full border-separate border-spacing-0">
            <thead>
              <tr className="text-left text-xs text-zinc-600">
                <th className="border-b border-zinc-200 pb-2">Name</th>
                <th className="border-b border-zinc-200 pb-2">Type</th>
                <th className="border-b border-zinc-200 pb-2">Base Price</th>
                <th className="border-b border-zinc-200 pb-2">Status</th>
              </tr>
            </thead>
            <tbody>
              {packages.length === 0 ? (
                <tr>
                  <td colSpan={4} className="py-6 text-sm text-zinc-600">
                    No packages yet.
                  </td>
                </tr>
              ) : (
                packages.map((p) => (
                  <tr key={p.id} className="text-sm">
                    <td className="border-b border-zinc-100 py-3 font-medium text-zinc-900">
                      {p.name}
                    </td>
                    <td className="border-b border-zinc-100 py-3 text-zinc-700">
                      {p.type}
                    </td>
                    <td className="border-b border-zinc-100 py-3 text-zinc-700">
                      {p.basePrice.toLocaleString()}
                    </td>
                    <td className="border-b border-zinc-100 py-3 text-zinc-700">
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

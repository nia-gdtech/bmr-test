import { PageTitle } from "@/components/PageTitle";
import { prisma } from "@/lib/db";
import { createPromoAction, updatePromoStatusAction } from "./actions";
import { getLocale, t } from "@/lib/i18n";

export default async function PromoSettingsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const locale = await getLocale();
  const sp = await searchParams;
  const error = typeof sp.error === "string" ? sp.error : null;

  const promos = await prisma.promo.findMany({
    orderBy: { createdAt: "desc" },
    take: 200,
    select: {
      id: true,
      name: true,
      type: true,
      value: true,
      status: true,
      validFrom: true,
      validTo: true,
      createdAt: true,
    },
  });

  return (
    <div>
      <PageTitle
        title={t(locale, "page.promos.title")}
        description={t(locale, "page.promos.desc")}
      />

      {error ? (
        <div className="mb-4 rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-900">
          Failed to save: {error}
        </div>
      ) : null}

      <div className="rounded-lg border border-zinc-200 bg-white p-4">
        <form action={createPromoAction} className="grid gap-3 md:grid-cols-6">
          <label className="block md:col-span-2">
            <span className="text-sm font-medium">Name *</span>
            <input
              name="name"
              required
              className="mt-2 w-full rounded-md border border-zinc-200 bg-white px-3 py-2"
              placeholder="New year promo"
            />
          </label>

          <label className="block">
            <span className="text-sm font-medium">Type *</span>
            <select
              name="type"
              required
              defaultValue="amount"
              className="mt-2 w-full rounded-md border border-zinc-200 bg-white px-3 py-2"
            >
              <option value="amount">Amount</option>
              <option value="percent">Percent</option>
            </select>
          </label>

          <label className="block">
            <span className="text-sm font-medium">Value *</span>
            <input
              name="value"
              required
              inputMode="numeric"
              className="mt-2 w-full rounded-md border border-zinc-200 bg-white px-3 py-2"
              placeholder="0"
            />
          </label>

          <label className="block">
            <span className="text-sm font-medium">Valid From</span>
            <input
              name="validFrom"
              type="date"
              className="mt-2 w-full rounded-md border border-zinc-200 bg-white px-3 py-2"
            />
          </label>

          <label className="block">
            <span className="text-sm font-medium">Valid To</span>
            <input
              name="validTo"
              type="date"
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

          <div className="md:col-span-5" />

          <button
            type="submit"
            className="rounded-md bg-zinc-900 px-4 py-2 text-sm font-medium text-white"
          >
            Add Promo
          </button>
        </form>

        <div className="mt-5 overflow-x-auto">
          <table className="w-full border-separate border-spacing-0">
            <thead>
              <tr className="text-left text-xs text-zinc-600">
                <th className="border-b border-zinc-200 pb-2">Name</th>
                <th className="border-b border-zinc-200 pb-2">Type</th>
                <th className="border-b border-zinc-200 pb-2">Value</th>
                <th className="border-b border-zinc-200 pb-2">Valid</th>
                <th className="border-b border-zinc-200 pb-2">Status</th>
              </tr>
            </thead>
            <tbody>
              {promos.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-6 text-sm text-zinc-600">
                    No promos yet.
                  </td>
                </tr>
              ) : (
                promos.map((p) => (
                  <tr key={p.id} className="text-sm">
                    <td className="border-b border-zinc-100 py-3 font-medium text-zinc-900">
                      {p.name}
                    </td>
                    <td className="border-b border-zinc-100 py-3 text-zinc-700">
                      {p.type}
                    </td>
                    <td className="border-b border-zinc-100 py-3 text-zinc-700">
                      {p.value}
                    </td>
                    <td className="border-b border-zinc-100 py-3 text-zinc-700">
                      {(p.validFrom ? new Date(p.validFrom).toLocaleDateString() : "—")}
                      {" – "}
                      {(p.validTo ? new Date(p.validTo).toLocaleDateString() : "—")}
                    </td>
                    <td className="border-b border-zinc-100 py-3 text-zinc-700">
                      <form
                        action={updatePromoStatusAction.bind(null, p.id)}
                        className="flex items-center gap-2"
                      >
                        <select
                          name="status"
                          defaultValue={p.status}
                          className="rounded-md border border-zinc-200 bg-white px-2 py-1 text-xs"
                        >
                          <option value="active">Active</option>
                          <option value="inactive">Inactive</option>
                        </select>
                        <button
                          type="submit"
                          className="rounded-md border border-zinc-200 bg-white px-3 py-1 text-xs"
                        >
                          Save
                        </button>
                      </form>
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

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

      <div className="soft-panel">
        <form action={createPromoAction} className="grid gap-3 md:grid-cols-6">
          <label className="block md:col-span-2">
            <span className="text-sm font-medium text-slate-800">Name *</span>
            <input
              name="name"
              required
              className="soft-input mt-2 w-full"
              placeholder="New year promo"
            />
          </label>

          <label className="block">
            <span className="text-sm font-medium text-slate-800">Type *</span>
            <select
              name="type"
              required
              defaultValue="amount"
              className="soft-select mt-2 w-full"
            >
              <option value="amount">Amount</option>
              <option value="percent">Percent</option>
            </select>
          </label>

          <label className="block">
            <span className="text-sm font-medium text-slate-800">Value *</span>
            <input
              name="value"
              required
              inputMode="numeric"
              className="soft-input mt-2 w-full"
              placeholder="0"
            />
          </label>

          <label className="block">
            <span className="text-sm font-medium text-slate-800">
              Valid From
            </span>
            <input
              name="validFrom"
              type="date"
              className="soft-input mt-2 w-full"
            />
          </label>

          <label className="block">
            <span className="text-sm font-medium text-slate-800">Valid To</span>
            <input
              name="validTo"
              type="date"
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

          <div className="md:col-span-5" />

          <button type="submit" className="btn-primary">
            Add Promo
          </button>
        </form>

        <div className="soft-table-wrap mt-5">
          <table className="w-full border-separate border-spacing-0">
            <thead className="soft-thead">
              <tr>
                <th className="soft-th">{t(locale, "common.name")}</th>
                <th className="soft-th">{t(locale, "table.type")}</th>
                <th className="soft-th">{t(locale, "table.value")}</th>
                <th className="soft-th">{t(locale, "table.valid")}</th>
                <th className="soft-th">{t(locale, "common.status")}</th>
              </tr>
            </thead>
            <tbody>
              {promos.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-6 text-sm text-slate-600">
                    No promos yet.
                  </td>
                </tr>
              ) : (
                promos.map((p) => (
                  <tr key={p.id}>
                    <td className="soft-td font-medium text-slate-900">
                      {p.name}
                    </td>
                    <td className="soft-td">{p.type}</td>
                    <td className="soft-td">{p.value}</td>
                    <td className="soft-td">
                      {p.validFrom
                        ? new Date(p.validFrom).toLocaleDateString()
                        : "—"}
                      {" – "}
                      {p.validTo
                        ? new Date(p.validTo).toLocaleDateString()
                        : "—"}
                    </td>
                    <td className="soft-td">
                      <form
                        action={updatePromoStatusAction.bind(null, p.id)}
                        className="flex items-center gap-2"
                      >
                        <select
                          name="status"
                          defaultValue={p.status}
                          className="soft-select-compact"
                        >
                          <option value="active">Active</option>
                          <option value="inactive">Inactive</option>
                        </select>
                        <button type="submit" className="soft-button-compact">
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

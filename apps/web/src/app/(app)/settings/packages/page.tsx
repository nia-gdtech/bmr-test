import { PageTitle } from "@/components/PageTitle";
import { prisma } from "@/lib/db";
import {
  createPackageAction,
  deletePackageAction,
  updatePackageAction,
} from "@/app/(app)/settings/packages/actions";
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
    orderBy: [{ status: "asc" }, { name: "asc" }],
    take: 200,
    select: {
      id: true,
      code: true,
      name: true,
      type: true,
      basePrice: true,
      sessions: true,
      sessionMinutes: true,
      validityMonths: true,
      pricePerSession: true,
      status: true,
    },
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
          <label className="block">
            <span className="text-sm font-medium text-slate-800">Code</span>
            <input
              name="code"
              placeholder="e.g. MEM-9M-36-60"
              className="soft-input mt-2 w-full"
            />
          </label>

          <label className="block md:col-span-2">
            <span className="text-sm font-medium text-slate-800">Name *</span>
            <input name="name" required className="soft-input mt-2 w-full" />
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
            <span className="text-sm font-medium text-slate-800">
              Base Price *
            </span>
            <input
              name="basePrice"
              required
              inputMode="numeric"
              className="soft-input mt-2 w-full"
            />
          </label>

          <label className="block">
            <span className="text-sm font-medium text-slate-800">Sessions *</span>
            <input
              name="sessions"
              required
              defaultValue={1}
              inputMode="numeric"
              className="soft-input mt-2 w-full"
            />
          </label>

          <label className="block">
            <span className="text-sm font-medium text-slate-800">
              Session Minutes *
            </span>
            <input
              name="sessionMinutes"
              required
              defaultValue={60}
              inputMode="numeric"
              className="soft-input mt-2 w-full"
            />
          </label>

          <label className="block">
            <span className="text-sm font-medium text-slate-800">
              Validity (Months) *
            </span>
            <input
              name="validityMonths"
              required
              defaultValue={1}
              inputMode="numeric"
              className="soft-input mt-2 w-full"
            />
          </label>

          <label className="block">
            <span className="text-sm font-medium text-slate-800">
              Price / Session
            </span>
            <input
              name="pricePerSession"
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

        <div className="soft-table-wrap mt-5">
          <table className="w-full border-separate border-spacing-0">
            <thead className="soft-thead">
              <tr>
                <th className="soft-th">Code</th>
                <th className="soft-th">{t(locale, "common.name")}</th>
                <th className="soft-th">{t(locale, "table.type")}</th>
                <th className="soft-th">{t(locale, "table.basePrice")}</th>
                <th className="soft-th">Sessions</th>
                <th className="soft-th">Minutes</th>
                <th className="soft-th">Months</th>
                <th className="soft-th">Price/Session</th>
                <th className="soft-th">{t(locale, "common.status")}</th>
                <th className="soft-th" />
              </tr>
            </thead>
            <tbody>
              {packages.length === 0 ? (
                <tr>
                  <td colSpan={10} className="py-6 text-sm text-slate-600">
                    No packages yet.
                  </td>
                </tr>
              ) : (
                packages.map((p) => (
                  <tr key={p.id}>
                    <td className="soft-td">
                      <input
                        form={`pkg-${p.id}`}
                        name="code"
                        defaultValue={p.code ?? ""}
                        className="soft-input w-full"
                      />
                    </td>
                    <td className="soft-td">
                      <input
                        form={`pkg-${p.id}`}
                        name="name"
                        defaultValue={p.name}
                        required
                        className="soft-input w-full"
                      />
                    </td>
                    <td className="soft-td">
                      <select
                        form={`pkg-${p.id}`}
                        name="type"
                        defaultValue={p.type}
                        className="soft-select w-full"
                      >
                        <option value="package">Package</option>
                        <option value="voucher">Voucher</option>
                      </select>
                    </td>
                    <td className="soft-td">
                      <input
                        form={`pkg-${p.id}`}
                        name="basePrice"
                        defaultValue={p.basePrice}
                        required
                        inputMode="numeric"
                        className="soft-input w-full"
                      />
                    </td>
                    <td className="soft-td">
                      <input
                        form={`pkg-${p.id}`}
                        name="sessions"
                        defaultValue={p.sessions}
                        required
                        inputMode="numeric"
                        className="soft-input w-full"
                      />
                    </td>
                    <td className="soft-td">
                      <input
                        form={`pkg-${p.id}`}
                        name="sessionMinutes"
                        defaultValue={p.sessionMinutes}
                        required
                        inputMode="numeric"
                        className="soft-input w-full"
                      />
                    </td>
                    <td className="soft-td">
                      <input
                        form={`pkg-${p.id}`}
                        name="validityMonths"
                        defaultValue={p.validityMonths}
                        required
                        inputMode="numeric"
                        className="soft-input w-full"
                      />
                    </td>
                    <td className="soft-td">
                      <input
                        form={`pkg-${p.id}`}
                        name="pricePerSession"
                        defaultValue={p.pricePerSession ?? ""}
                        inputMode="numeric"
                        className="soft-input w-full"
                      />
                    </td>
                    <td className="soft-td">
                      <select
                        form={`pkg-${p.id}`}
                        name="status"
                        defaultValue={p.status}
                        className="soft-select w-full"
                      >
                        <option value="active">Active</option>
                        <option value="inactive">Inactive</option>
                      </select>
                    </td>
                    <td className="soft-td">
                      <form id={`pkg-${p.id}`} action={updatePackageAction}>
                        <input type="hidden" name="id" value={p.id} />
                        <div className="flex gap-2">
                          <button type="submit" className="soft-button">
                            Save
                          </button>
                          <button
                            form={`pkgdel-${p.id}`}
                            type="submit"
                            className="soft-button border-red-200 text-red-700 hover:border-red-300"
                          >
                            Delete
                          </button>
                        </div>
                      </form>

                      <form id={`pkgdel-${p.id}`} action={deletePackageAction}>
                        <input type="hidden" name="id" value={p.id} />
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

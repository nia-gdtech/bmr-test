import { PageTitle } from "@/components/PageTitle";
import { prisma } from "@/lib/db";
import {
  createBranchAction,
  updateBranchCodeAction,
} from "@/app/(app)/settings/branches/actions";
import { getRole } from "@/lib/auth";
import { getLocale, t } from "@/lib/i18n";

export default async function BranchSettingsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const role = await getRole();
  const canCreate = role === "admin";
  const locale = await getLocale();

  const sp = await searchParams;
  const error = typeof sp.error === "string" ? sp.error : null;

  const branches = await prisma.branch.findMany({
    orderBy: { createdAt: "desc" },
    take: 100,
    select: { id: true, name: true, code: true, status: true, createdAt: true },
  });

  return (
    <div>
      <PageTitle
        title={t(locale, "page.branches.title")}
        description={t(locale, "page.branches.desc")}
      />

      {error ? (
        <div className="mb-4 rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-900">
          {error === "missing_branch_name" && "Branch name is required."}
          {error === "invalid_branch_name" && "Branch name is too long."}
          {error === "invalid_branch_code" &&
            "Branch code must be 1-10 chars (A-Z / 0-9)."}
          {error === "duplicate" &&
            "Duplicate branch name or code. Please choose another."}
          {error === "unknown" && "Something went wrong. Please try again."}
          {error !== "missing_branch_name" &&
          error !== "invalid_branch_name" &&
          error !== "invalid_branch_code" &&
          error !== "duplicate" &&
          error !== "unknown"
            ? `Failed to save: ${error}`
            : null}
        </div>
      ) : null}

      <div className="soft-panel">
        {canCreate ? (
          <form action={createBranchAction} className="flex flex-wrap gap-2">
            <input
              name="name"
              placeholder="Branch name (e.g. BeMore BSD)"
              className="soft-input w-full max-w-[320px]"
              required
            />
            <input
              name="code"
              placeholder="Code (e.g. BSD)"
              className="soft-input w-full max-w-[220px]"
            />
            <select
              name="status"
              className="soft-input w-full max-w-[180px]"
              defaultValue="active"
            >
              <option value="active">Active</option>
              <option value="inactive">Inactive</option>
            </select>
            <button type="submit" className="btn-primary">
              {t(locale, "branches.add")}
            </button>
          </form>
        ) : null}

        <div className="soft-table-wrap mt-4">
          <table className="w-full border-separate border-spacing-0">
            <thead className="soft-thead">
              <tr>
                <th className="soft-th">{t(locale, "common.name")}</th>
                <th className="soft-th">Code</th>
                <th className="soft-th">{t(locale, "common.status")}</th>
                <th className="soft-th">{t(locale, "common.created")}</th>
              </tr>
            </thead>
            <tbody>
              {branches.length === 0 ? (
                <tr>
                  <td colSpan={4} className="py-6 text-sm text-slate-600">
                    {t(locale, "branches.empty")}
                  </td>
                </tr>
              ) : (
                branches.map((b) => (
                  <tr key={b.id}>
                    <td className="soft-td font-medium text-slate-900">
                      {b.name}
                    </td>
                    <td className="soft-td">
                      {canCreate ? (
                        <form
                          action={updateBranchCodeAction.bind(null, b.id)}
                          className="flex items-center gap-2"
                        >
                          <input
                            name="code"
                            defaultValue={b.code ?? ""}
                            placeholder="(optional)"
                            className="soft-input-compact w-[120px] text-sm"
                          />
                          <button type="submit" className="soft-button-compact">
                            Save
                          </button>
                        </form>
                      ) : (
                        (b.code ?? "-")
                      )}
                    </td>
                    <td className="soft-td">{b.status}</td>
                    <td className="soft-td">
                      {new Date(b.createdAt).toLocaleDateString()}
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

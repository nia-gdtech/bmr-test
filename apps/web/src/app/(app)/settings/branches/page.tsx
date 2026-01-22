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
          Failed to save: {error}
        </div>
      ) : null}

      <div className="rounded-lg border border-zinc-200 bg-white p-4">
        {canCreate ? (
          <form action={createBranchAction} className="flex flex-wrap gap-2">
            <input
              name="name"
              placeholder={t(locale, "branches.namePlaceholder")}
              className="w-full max-w-md rounded-md border border-zinc-200 bg-white px-3 py-2 text-sm"
            />
            <input
              name="code"
              placeholder="Branch code (e.g. PIK)"
              className="w-full max-w-[180px] rounded-md border border-zinc-200 bg-white px-3 py-2 text-sm"
            />
            <button
              type="submit"
              className="rounded-md bg-zinc-900 px-4 py-2 text-sm font-medium text-white"
            >
              {t(locale, "branches.add")}
            </button>
          </form>
        ) : null}

        <div className="mt-4 overflow-x-auto">
          <table className="w-full border-separate border-spacing-0">
            <thead>
              <tr className="text-left text-xs text-zinc-600">
                <th className="border-b border-zinc-200 pb-2">
                  {t(locale, "common.name")}
                </th>
                <th className="border-b border-zinc-200 pb-2">Code</th>
                <th className="border-b border-zinc-200 pb-2">
                  {t(locale, "common.status")}
                </th>
                <th className="border-b border-zinc-200 pb-2">
                  {t(locale, "common.created")}
                </th>
              </tr>
            </thead>
            <tbody>
              {branches.length === 0 ? (
                <tr>
                  <td colSpan={4} className="py-6 text-sm text-zinc-600">
                    {t(locale, "branches.empty")}
                  </td>
                </tr>
              ) : (
                branches.map((b) => (
                  <tr key={b.id} className="text-sm">
                    <td className="border-b border-zinc-100 py-3 font-medium text-zinc-900">
                      {b.name}
                    </td>
                    <td className="border-b border-zinc-100 py-3 text-zinc-700">
                      {canCreate ? (
                        <form
                          action={updateBranchCodeAction.bind(null, b.id)}
                          className="flex items-center gap-2"
                        >
                          <input
                            name="code"
                            defaultValue={b.code ?? ""}
                            placeholder="PIK"
                            className="w-[120px] rounded-md border border-zinc-200 bg-white px-2 py-1 text-sm"
                          />
                          <button
                            type="submit"
                            className="rounded-md border border-zinc-200 bg-white px-3 py-1 text-xs font-medium"
                          >
                            Save
                          </button>
                        </form>
                      ) : (
                        (b.code ?? "-")
                      )}
                    </td>
                    <td className="border-b border-zinc-100 py-3 text-zinc-700">
                      {b.status}
                    </td>
                    <td className="border-b border-zinc-100 py-3 text-zinc-700">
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

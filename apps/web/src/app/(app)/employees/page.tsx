import { PageTitle } from "@/components/PageTitle";
import { prisma } from "@/lib/db";
import { getRole } from "@/lib/auth";
import Link from "next/link";
import { getLocale, t } from "@/lib/i18n";

export default async function EmployeesPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const sp = await searchParams;
  const q = typeof sp.q === "string" ? sp.q.trim() : "";

  const role = await getRole();
  const canCreate = role === "admin";
  const locale = await getLocale();

  const employees = await prisma.employee.findMany({
    where: q
      ? {
          OR: [
            { name: { contains: q, mode: "insensitive" } },
            { email: { contains: q, mode: "insensitive" } },
            { phone: { contains: q, mode: "insensitive" } },
            { roleLabel: { contains: q, mode: "insensitive" } },
          ],
        }
      : undefined,
    orderBy: { createdAt: "desc" },
    take: 50,
    select: {
      id: true,
      name: true,
      roleLabel: true,
      status: true,
      phone: true,
      email: true,
      createdAt: true,
      branch: { select: { name: true } },
    },
  });

  return (
    <div>
      <PageTitle
        title={t(locale, "page.staff.title")}
        description={t(locale, "page.staff.desc")}
      />

      <div className="rounded-lg border border-zinc-200 bg-white p-4">
        <div className="flex flex-wrap gap-3">
          {canCreate ? (
            <Link
              href="/employees/new"
              className="rounded-md bg-zinc-900 px-3 py-2 text-sm font-medium text-white"
            >
              {t(locale, "staff.add")}
            </Link>
          ) : null}
        </div>

        <form className="mt-4 flex gap-2" action="/employees" method="get">
          <input
            name="q"
            defaultValue={q}
            placeholder={t(locale, "staff.searchPlaceholder")}
            className="w-full rounded-md border border-zinc-200 bg-white px-3 py-2 text-sm"
          />
          <button
            type="submit"
            className="rounded-md border border-zinc-200 bg-white px-4 py-2 text-sm"
          >
            {t(locale, "common.search")}
          </button>
        </form>

        <div className="mt-4 overflow-x-auto">
          <table className="w-full border-separate border-spacing-0">
            <thead>
              <tr className="text-left text-xs text-zinc-600">
                <th className="border-b border-zinc-200 pb-2">Name</th>
                <th className="border-b border-zinc-200 pb-2">Role</th>
                <th className="border-b border-zinc-200 pb-2">Branch</th>
                <th className="border-b border-zinc-200 pb-2">Phone</th>
                <th className="border-b border-zinc-200 pb-2">Email</th>
                <th className="border-b border-zinc-200 pb-2">Status</th>
              </tr>
            </thead>
            <tbody>
              {employees.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-6 text-sm text-zinc-600">
                    {t(locale, "staff.empty")}
                  </td>
                </tr>
              ) : (
                employees.map((e) => (
                  <tr key={e.id} className="text-sm">
                    <td className="border-b border-zinc-100 py-3">
                      <Link
                        href={`/employees/${e.id}`}
                        className="font-medium text-zinc-900 hover:underline"
                      >
                        {e.name}
                      </Link>
                      <div className="mt-0.5 text-xs text-zinc-600">
                        Added {new Date(e.createdAt).toLocaleDateString()}
                      </div>
                    </td>
                    <td className="border-b border-zinc-100 py-3 text-zinc-700">
                      {e.roleLabel}
                    </td>
                    <td className="border-b border-zinc-100 py-3 text-zinc-700">
                      {e.branch?.name ?? "—"}
                    </td>
                    <td className="border-b border-zinc-100 py-3 text-zinc-700">
                      {e.phone ?? "—"}
                    </td>
                    <td className="border-b border-zinc-100 py-3 text-zinc-700">
                      {e.email ?? "—"}
                    </td>
                    <td className="border-b border-zinc-100 py-3 text-zinc-700">
                      {e.status}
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

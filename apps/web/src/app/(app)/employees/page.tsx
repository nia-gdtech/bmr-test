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

      <div className="soft-panel">
        <div className="flex flex-wrap gap-3">
          {canCreate ? (
            <Link href="/employees/new" className="btn-primary-compact">
              {t(locale, "staff.add")}
            </Link>
          ) : null}
        </div>

        <form className="mt-4 flex gap-2" action="/employees" method="get">
          <input
            name="q"
            defaultValue={q}
            placeholder={t(locale, "staff.searchPlaceholder")}
            className="soft-input w-full"
          />
          <button
            type="submit"
            className="soft-button px-4"
          >
            {t(locale, "common.search")}
          </button>
        </form>

        <div className="mt-4 soft-table-wrap">
          <table className="w-full border-separate border-spacing-0">
            <thead className="soft-thead">
              <tr>
                <th className="soft-th">Name</th>
                <th className="soft-th">Role</th>
                <th className="soft-th">Branch</th>
                <th className="soft-th">Phone</th>
                <th className="soft-th">Email</th>
                <th className="soft-th">Status</th>
              </tr>
            </thead>
            <tbody>
              {employees.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-6 text-sm text-slate-600">
                    {t(locale, "staff.empty")}
                  </td>
                </tr>
              ) : (
                employees.map((e) => (
                  <tr key={e.id}>
                    <td className="soft-td">
                      <Link
                        href={`/employees/${e.id}`}
                        className="soft-link"
                      >
                        {e.name}
                      </Link>
                      <div className="mt-0.5 text-xs text-slate-600">
                        Added {new Date(e.createdAt).toLocaleDateString()}
                      </div>
                    </td>
                    <td className="soft-td">
                      {e.roleLabel}
                    </td>
                    <td className="soft-td">
                      {e.branch?.name ?? "—"}
                    </td>
                    <td className="soft-td">
                      {e.phone ?? "—"}
                    </td>
                    <td className="soft-td">
                      {e.email ?? "—"}
                    </td>
                    <td className="soft-td">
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

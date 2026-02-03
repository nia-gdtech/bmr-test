import { PageTitle } from "@/components/PageTitle";
import { AutoRefreshQueryForm } from "@/components/AutoRefreshQueryForm";
import { BranchPill } from "@/components/BranchPill";
import { prisma } from "@/lib/db";
import { getBranchId, getRole } from "@/lib/auth";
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
  const branchId = await getBranchId();
  const canCreate = role === "admin";
  const locale = await getLocale();

  const isBranchScopedViewer = role === "cs" || role === "trainer";
  const scopedBranchId = isBranchScopedViewer ? branchId : null;

  const employees = await prisma.employee.findMany({
    where: q
      ? {
          branch: { is: { status: "active" } },
          OR: [
            { name: { contains: q, mode: "insensitive" } },
            { email: { contains: q, mode: "insensitive" } },
            { phone: { contains: q, mode: "insensitive" } },
            { roleLabel: { contains: q, mode: "insensitive" } },
          ],
          ...(scopedBranchId ? { branchId: scopedBranchId } : {}),
        }
      : {
          branch: { is: { status: "active" } },
          ...(scopedBranchId ? { branchId: scopedBranchId } : {}),
        },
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
      branch: { select: { name: true, code: true, color: true, status: true } },
    },
  });

  return (
    <div>
      <PageTitle
        title={t(locale, "page.staff.title")}
        description={t(locale, "page.staff.desc")}
      />

      <div>
        <div className="flex flex-wrap gap-3">
          {canCreate ? (
            <Link href="/employees/new" className="btn-primary-compact">
              {t(locale, "staff.add")}
            </Link>
          ) : null}
        </div>

        <AutoRefreshQueryForm
          action="/employees"
          className="mt-4 flex gap-2"
          debounceMs={300}
        >
          <input
            name="q"
            defaultValue={q}
            placeholder={t(locale, "staff.searchPlaceholder")}
            className="soft-input w-full"
          />
        </AutoRefreshQueryForm>

        <div className="mt-4">
          <table className="w-full border-separate border-spacing-0">
            <thead className="soft-thead">
              <tr>
                <th className="soft-th">{t(locale, "common.name")}</th>
                <th className="soft-th">{t(locale, "table.role")}</th>
                <th className="soft-th">{t(locale, "table.branch")}</th>
                <th className="soft-th">{t(locale, "table.phone")}</th>
                <th className="soft-th">{t(locale, "table.email")}</th>
                <th className="soft-th">{t(locale, "common.status")}</th>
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
                      <Link href={`/employees/${e.id}`} className="soft-link">
                        {e.name}
                      </Link>
                      <div className="mt-0.5 text-xs text-slate-600">
                        Added {new Date(e.createdAt).toLocaleDateString()}
                      </div>
                    </td>
                    <td className="soft-td">{e.roleLabel}</td>
                    <td className="soft-td">
                      {e.branch ? (
                        <BranchPill
                          code={e.branch.code}
                          name={e.branch.name}
                          color={e.branch.color}
                          status={e.branch.status}
                        />
                      ) : (
                        "—"
                      )}
                    </td>
                    <td className="soft-td">{e.phone ?? "—"}</td>
                    <td className="soft-td">{e.email ?? "—"}</td>
                    <td className="soft-td">{e.status}</td>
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

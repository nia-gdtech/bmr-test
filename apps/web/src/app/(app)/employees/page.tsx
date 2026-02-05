import { PageTitle } from "@/components/PageTitle";
import { AutoRefreshQueryForm } from "@/components/AutoRefreshQueryForm";
import { BranchPill } from "@/components/BranchPill";
import { prisma } from "@/lib/db";
import { getBranchId, getRole } from "@/lib/auth";
import Link from "next/link";
import { getLocale, t } from "@/lib/i18n";
import { can } from "@/lib/permissions";

export default async function EmployeesPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const sp = await searchParams;
  const q = typeof sp.q === "string" ? sp.q.trim() : "";
  const statusParamRaw = typeof sp.status === "string" ? sp.status.trim() : "";
  const statusParam =
    statusParamRaw === "active" || statusParamRaw === "inactive"
      ? statusParamRaw
      : "";
  const branchParamRaw = typeof sp.branchId === "string" ? sp.branchId.trim() : "";

  const role = await getRole();
  const branchId = await getBranchId();
  const canCreate = can(role, "employees.manage");
  const locale = await getLocale();

  const isBranchScopedViewer = role === "cs" || role === "trainer";
  const scopedBranchId = isBranchScopedViewer ? branchId : null;

  const branchesForFilter = scopedBranchId
    ? []
    : await prisma.branch.findMany({
        where: { status: "active" },
        orderBy: { name: "asc" },
        select: { id: true, name: true, code: true },
        take: 200,
      });

  const selectedBranchIdForList = scopedBranchId
    ? scopedBranchId
    : branchParamRaw && branchesForFilter.some((b) => b.id === branchParamRaw)
      ? branchParamRaw
      : "";

  const employees = await prisma.employee.findMany({
    where: {
      branch: { is: { status: "active" } },
      ...(selectedBranchIdForList ? { branchId: selectedBranchIdForList } : {}),
      ...(statusParam ? { status: statusParam } : {}),
      ...(q
        ? {
            OR: [
              { name: { contains: q, mode: "insensitive" } },
              { email: { contains: q, mode: "insensitive" } },
              { phone: { contains: q, mode: "insensitive" } },
              { roleLabel: { contains: q, mode: "insensitive" } },
            ],
          }
        : {}),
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

  const nf = new Intl.NumberFormat(locale);
  const staffSummary = employees.reduce(
    (acc, e) => {
      acc.total += 1;
      if (e.status === "active") acc.active += 1;
      const roleText = (e.roleLabel ?? "").toLowerCase();
      if (roleText.includes("trainer")) acc.trainer += 1;
      if (
        roleText === "cs" ||
        roleText.includes(" cs") ||
        roleText.includes("customer service") ||
        roleText.includes("customerservice")
      ) {
        acc.cs += 1;
      }
      return acc;
    },
    { total: 0, active: 0, trainer: 0, cs: 0 },
  );

  return (
    <div>
      <PageTitle
        title={t(locale, "page.staff.title")}
        description={t(locale, "page.staff.desc")}
        className="mb-2"
      />

      <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
        <div className="flex flex-col">
          <div className="mb-2 flex flex-wrap gap-2">
            {canCreate ? (
              <Link href="/employees/new" className="btn-add">
                + {t(locale, "staff.add")}
              </Link>
            ) : null}
          </div>

          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-500">
            <span className="whitespace-nowrap">
              Total staff: {" "}
              <span className="font-semibold text-slate-700">
                {nf.format(staffSummary.total)}
              </span>
            </span>
            <span className="text-slate-300">•</span>
            <span className="whitespace-nowrap">
              Active: {" "}
              <span className="font-semibold text-slate-700">
                {nf.format(staffSummary.active)}
              </span>
            </span>
            <span className="text-slate-300">•</span>
            <span className="whitespace-nowrap">
              Trainer: {" "}
              <span className="font-semibold text-slate-700">
                {nf.format(staffSummary.trainer)}
              </span>
            </span>
            <span className="text-slate-300">•</span>
            <span className="whitespace-nowrap">
              CS: {" "}
              <span className="font-semibold text-slate-700">
                {nf.format(staffSummary.cs)}
              </span>
            </span>
          </div>
        </div>

        <AutoRefreshQueryForm
          action="/employees"
          className="flex flex-wrap items-end gap-2"
          debounceMs={600}
        >
          <label className="block">
            <div className="text-xs text-slate-600">{t(locale, "common.search")}</div>
            <input
              name="q"
              defaultValue={q}
              placeholder={t(locale, "staff.searchPlaceholder")}
              className="soft-input mt-1 w-64"
            />
          </label>

          {!scopedBranchId ? (
            <label className="block">
              <div className="text-xs text-slate-600">{t(locale, "table.branch")}</div>
              <select
                name="branchId"
                defaultValue={selectedBranchIdForList}
                className="soft-input mt-1"
              >
                <option value="">{t(locale, "common.all")}</option>
                {branchesForFilter.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.code ?? b.name}
                  </option>
                ))}
              </select>
            </label>
          ) : null}

          <label className="block">
            <div className="text-xs text-slate-600">{t(locale, "common.status")}</div>
            <select
              name="status"
              defaultValue={statusParam}
              className="soft-input mt-1"
            >
              <option value="">{t(locale, "common.all")}</option>
              <option value="active">Active</option>
              <option value="inactive">Inactive</option>
            </select>
          </label>
        </AutoRefreshQueryForm>
      </div>

      <div className="soft-table-wrap">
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
  );
}

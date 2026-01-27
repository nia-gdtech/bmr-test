import Link from "next/link";
import { PageTitle } from "@/components/PageTitle";
import { AutoRefreshQueryForm } from "@/components/AutoRefreshQueryForm";
import { BranchPill } from "@/components/BranchPill";
import { prisma } from "@/lib/db";
import { getBranchId, getRole } from "@/lib/auth";
import { getLocale, t } from "@/lib/i18n";

export const dynamic = "force-dynamic";

function fmtDate(d: Date | null | undefined): string {
  if (!d) return "—";
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function daysUntil(d: Date): number {
  const now = new Date();
  const start = new Date(now);
  start.setHours(0, 0, 0, 0);
  const target = new Date(d);
  target.setHours(0, 0, 0, 0);
  return Math.round(
    (target.getTime() - start.getTime()) / (1000 * 60 * 60 * 24),
  );
}

const statusLabel: Record<string, string> = {
  trialFree: "Trial Free",
  trialPaid: "Trial Paid",
  memberActive: "Member Active",
  memberInactive: "Member Inactive",
};

export default async function CustomersPage({
  searchParams,
}: {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}) {
  const locale = await getLocale();
  const role = await getRole();
  const branchId = await getBranchId();
  const sp = searchParams ? await searchParams : {};
  const q = typeof sp.q === "string" ? sp.q.trim() : "";

  const typeParamRaw = typeof sp.type === "string" ? sp.type.trim() : "";
  const typeParam =
    typeParamRaw === "trial" || typeParamRaw === "member"
      ? typeParamRaw
      : "all";

  const scopedBranchId = role === "cs" && branchId ? branchId : null;

  const globalStatusFilter =
    typeParam === "trial"
      ? (["trialFree", "trialPaid"] as const)
      : typeParam === "member"
        ? (["memberActive", "memberInactive"] as const)
        : null;

  const customers = await prisma.customer.findMany({
    where: {
      status: "active",
      ...(scopedBranchId ? { branchId: scopedBranchId } : {}),
      ...(globalStatusFilter
        ? { globalStatus: { in: [...globalStatusFilter] } }
        : {}),
      ...(q
        ? {
            OR: [
              { fullName: { contains: q, mode: "insensitive" } },
              { phone: { contains: q, mode: "insensitive" } },
              { email: { contains: q, mode: "insensitive" } },
            ],
          }
        : {}),
    },
    orderBy: [{ updatedAt: "desc" }],
    select: {
      id: true,
      fullName: true,
      globalStatus: true,
      phone: true,
      branch: { select: { name: true, code: true } },
      passes: {
        where: { status: { in: ["active", "expired", "exhausted"] } },
        orderBy: { createdAt: "desc" },
        take: 1,
        select: {
          status: true,
          remainingSessions: true,
          totalSessions: true,
          expiresAt: true,
          sale: { select: { package: { select: { name: true } } } },
        },
      },
    },
    take: 300,
  });

  return (
    <div>
      <PageTitle
        title={t(locale, "nav.customers")}
        description="Unified customer list with Trial/Member filters."
      />

      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          <Link href="/customers/new" className="btn-primary-compact">
            {t(locale, "members.new")}
          </Link>
          <Link href="/customers/assessments" className="soft-button">
            {t(locale, "members.assessments")}
          </Link>
        </div>

        <AutoRefreshQueryForm
          className="flex flex-wrap items-end gap-2"
          action="/customers"
          debounceMs={250}
        >
          <label className="block">
            <div className="text-xs text-slate-600">Type</div>
            <select
              name="type"
              defaultValue={typeParam}
              className="soft-select mt-1"
            >
              <option value="all">{t(locale, "common.all")}</option>
              <option value="trial">Trial</option>
              <option value="member">Member</option>
            </select>
          </label>

          <label className="block">
            <div className="text-xs text-slate-600">{t(locale, "common.search")}</div>
            <input
              name="q"
              defaultValue={q}
              placeholder="Name / phone / email"
              className="soft-input mt-1 w-64"
            />
          </label>

        </AutoRefreshQueryForm>
      </div>

      <div className="soft-table-wrap">
        <table className="w-full border-separate border-spacing-0">
          <thead className="soft-thead">
            <tr>
              <th className="soft-th">{t(locale, "table.customer")}</th>
              <th className="soft-th">{t(locale, "table.branch")}</th>
              <th className="soft-th">{t(locale, "common.status")}</th>
              <th className="soft-th">{t(locale, "table.package")}</th>
              <th className="soft-th">{t(locale, "table.sessionsLeft")}</th>
              <th className="soft-th">{t(locale, "table.expires")}</th>
            </tr>
          </thead>
          <tbody>
            {customers.map((c) => {
              const pass = c.passes[0];
              const expiresAt = pass?.expiresAt ?? null;
              const expiresInDays = expiresAt ? daysUntil(expiresAt) : null;
              const expiringSoon =
                typeof expiresInDays === "number" &&
                expiresInDays >= 0 &&
                expiresInDays <= 14;

              return (
                <tr key={c.id}>
                  <td className="soft-td">
                    <Link href={`/customers/${c.id}`} className="soft-link">
                      {c.fullName}
                    </Link>
                    <div className="text-xs text-slate-500">
                      {c.phone ?? ""}
                    </div>
                  </td>
                  <td className="soft-td text-xs">
                    {c.branch ? (
                      <BranchPill code={c.branch.code} name={c.branch.name} />
                    ) : (
                      "—"
                    )}
                  </td>
                  <td className="soft-td text-xs">
                    <span className="soft-badge">
                      {statusLabel[String(c.globalStatus)] ??
                        String(c.globalStatus)}
                    </span>
                  </td>
                  <td className="soft-td text-xs">
                    {pass?.sale.package.name ?? "—"}
                  </td>
                  <td className="soft-td text-xs">
                    {pass
                      ? `${pass.remainingSessions}/${pass.totalSessions}`
                      : "—"}
                  </td>
                  <td className="soft-td text-xs">
                    <div
                      className={
                        expiringSoon ? "font-semibold text-amber-700" : ""
                      }
                    >
                      {fmtDate(expiresAt)}
                    </div>
                    {typeof expiresInDays === "number" ? (
                      <div className="text-[11px] text-slate-500">
                        {expiresInDays} days
                      </div>
                    ) : null}
                  </td>
                </tr>
              );
            })}
            {customers.length === 0 ? (
              <tr>
                <td className="px-3 py-6 text-sm text-slate-500" colSpan={6}>
                  No customers found.
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>

      {role === "cs" && !branchId ? (
        <div className="mt-6 rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
          CS needs a branch selected.
        </div>
      ) : null}
    </div>
  );
}

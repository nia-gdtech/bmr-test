import Link from "next/link";
import { PageTitle } from "@/components/PageTitle";
import { AutoRefreshQueryForm } from "@/components/AutoRefreshQueryForm";
import { BranchPill } from "@/components/BranchPill";
import { prisma } from "@/lib/db";
import { getBranchId, getRole } from "@/lib/auth";
import { getLocale, t } from "@/lib/i18n";
import { GLOBAL_STATUS_LABELS, type GlobalStatusKey } from "@/lib/customerLabels";
import { can } from "@/lib/permissions";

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

function passActiveFromExpiry(expiresAt: Date | null | undefined): boolean {
  if (!expiresAt) return true;
  const now = new Date();
  const end = new Date(expiresAt);
  end.setHours(23, 59, 59, 999);
  return end.getTime() >= now.getTime();
}

function statusBadgeClass(status: GlobalStatusKey): string {
  if (status === "memberActive") {
    return "border-emerald-200 bg-emerald-50 text-emerald-800";
  }
  if (status === "memberInactive") {
    return "border-rose-200 bg-rose-50 text-rose-800";
  }
  if (status === "trialPaid") {
    return "border-amber-200 bg-amber-50 text-amber-800";
  }
  return "border-blue-200 bg-[#fef5f6] text-[#740000]";
}

function deriveCustomerGlobalStatus(args: {
  storedGlobalStatus: unknown;
  pass:
    | {
        expiresAt: Date | null;
        remainingSessions: number;
      }
    | undefined;
}): GlobalStatusKey {
  const { storedGlobalStatus, pass } = args;
  if (
    storedGlobalStatus === "trialFree" ||
    storedGlobalStatus === "trialPaid"
  ) {
    return storedGlobalStatus;
  }

  const remaining = pass?.remainingSessions ?? 0;
  const hasRemaining = remaining > 0;
  const notExpired = pass ? passActiveFromExpiry(pass.expiresAt) : false;

  return hasRemaining && notExpired ? "memberActive" : "memberInactive";
}

export default async function CustomersPage({
  searchParams,
}: {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}) {
  const locale = await getLocale();
  const role = await getRole();
  const canCreate = can(role, "customers.create");
  const branchId = await getBranchId();
  const sp = searchParams ? await searchParams : {};
  const q = typeof sp.q === "string" ? sp.q.trim() : "";

  const typeParamRaw = typeof sp.type === "string" ? sp.type.trim() : "";
  const typeParam =
    typeParamRaw === "trial" || typeParamRaw === "member"
      ? typeParamRaw
      : "all";

  const statusParamRaw = typeof sp.status === "string" ? sp.status.trim() : "";
  const statusParam =
    statusParamRaw === "trialFree" ||
    statusParamRaw === "trialPaid" ||
    statusParamRaw === "memberActive" ||
    statusParamRaw === "memberInactive"
      ? statusParamRaw
      : "all";

  const branchParam = typeof sp.branchId === "string" ? sp.branchId.trim() : "";
  const packageParam =
    typeof sp.packageId === "string" ? sp.packageId.trim() : "";

  const scopedBranchId =
    (role === "cs" || role === "trainer") && branchId ? branchId : null;

  const globalStatusFilter =
    statusParam !== "all"
      ? ([statusParam] as const)
      : typeParam === "trial"
        ? (["trialFree", "trialPaid"] as const)
        : typeParam === "member"
          ? (["memberActive", "memberInactive"] as const)
          : null;

  const branchesForFilter = await prisma.branch.findMany({
    where: {
      status: "active",
      ...(scopedBranchId ? { id: scopedBranchId } : {}),
    },
    orderBy: { name: "asc" },
    select: { id: true, name: true, code: true },
    take: 200,
  });

  const packagesForFilter = await prisma.package.findMany({
    where: { status: "active" },
    orderBy: { createdAt: "desc" },
    select: { id: true, name: true },
    take: 200,
  });

  const selectedBranchIdForList = scopedBranchId
    ? scopedBranchId
    : branchParam && branchesForFilter.some((b) => b.id === branchParam)
      ? branchParam
      : "";

  const customers = await prisma.customer.findMany({
    where: {
      status: "active",
      AND: [
        {
          OR: [
            { branchId: null },
            { branch: { is: { status: "active" } } },
          ],
        },
      ],
      ...(selectedBranchIdForList ? { branchId: selectedBranchIdForList } : {}),
      ...(globalStatusFilter
        ? { globalStatus: { in: [...globalStatusFilter] } }
        : {}),
      ...(packageParam
        ? {
            passes: {
              some: {
                sale: { packageId: packageParam },
              },
            },
          }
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
      branch: { select: { name: true, code: true, color: true, status: true } },
      passes: {
        where: { status: { in: ["active", "expired", "exhausted"] } },
        orderBy: { createdAt: "desc" },
        take: 1,
        select: {
          status: true,
          remainingSessions: true,
          totalSessions: true,
          expiresAt: true,
          sale: { select: { date: true, package: { select: { name: true } } } },
        },
      },
    },
    take: 300,
  });

  const sessionSummary = customers.reduce(
    (acc, c) => {
      const pass = c.passes[0];
      if (!pass) return acc;
      return {
        purchased: acc.purchased + (pass.totalSessions ?? 0),
        unused: acc.unused + (pass.remainingSessions ?? 0),
      };
    },
    { purchased: 0, unused: 0 },
  );

  const nf = new Intl.NumberFormat(locale);

  return (
    <div>
      <PageTitle
        title={t(locale, "page.customers.title")}
        description={t(locale, "page.customers.desc")}
        className="mb-2"
      />

      <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
        <div className="flex flex-col">
          <div className="mb-2 flex flex-wrap gap-2">
            {canCreate ? (
              <Link href="/customers/new" className="btn-add">
                + {t(locale, "customers.newCounseling")}
              </Link>
            ) : null}
          </div>

          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-[#8b6b6b]">
            <span className="whitespace-nowrap">
              {t(locale, "customers.sessionsPurchased")}: {" "}
              <span className="font-semibold text-[#4a3535]">
                {nf.format(sessionSummary.purchased)}
              </span>
            </span>
            <span className="text-[#c5b5b5]">•</span>
            <span className="whitespace-nowrap">
              {t(locale, "customers.sessionsUnused")}: {" "}
              <span className="font-semibold text-[#4a3535]">
                {nf.format(sessionSummary.unused)}
              </span>
            </span>
          </div>
        </div>

        <AutoRefreshQueryForm
          className="flex flex-wrap items-end gap-2"
          action="/customers"
          debounceMs={600}
        >
          <label className="block">
            <div className="text-xs text-[#6b4f4f]">
              {t(locale, "common.search")}
            </div>
            <input
              name="q"
              defaultValue={q}
              placeholder={t(locale, "customers.searchPlaceholder")}
              className="soft-input mt-1 w-64"
            />
          </label>

          {!scopedBranchId && (
            <label className="block">
              <div className="text-xs text-[#6b4f4f]">
                {t(locale, "table.branch")}
              </div>
              <select
                name="branchId"
                defaultValue={branchParam}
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
          )}

          <label className="block">
            <div className="text-xs text-[#6b4f4f]">
              {t(locale, "common.status")}
            </div>
            <select
              name="status"
              defaultValue={statusParam === "all" ? "" : statusParam}
              className="soft-input mt-1"
            >
              <option value="">{t(locale, "common.all")}</option>
              <option value="trialFree">Trial Free</option>
              <option value="trialPaid">Trial Paid</option>
              <option value="memberActive">Member Active</option>
              <option value="memberInactive">Member Inactive</option>
            </select>
          </label>

          <label className="block">
            <div className="text-xs text-[#6b4f4f]">
              {t(locale, "table.package")}
            </div>
            <select
              name="packageId"
              defaultValue={packageParam}
              className="soft-input mt-1"
            >
              <option value="">{t(locale, "common.all")}</option>
              {packagesForFilter.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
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
              <th className="soft-th">{t(locale, "table.purchaseDate")}</th>
              <th className="soft-th">{t(locale, "table.sessionsLeft")}</th>
              <th className="soft-th">{t(locale, "table.expires")}</th>
            </tr>
          </thead>
          <tbody>
            {customers.map((c) => {
              const pass = c.passes[0];
              const purchaseDate = pass?.sale.date ?? null;
              const expiresAt = pass?.expiresAt ?? null;
              const expiresInDays = expiresAt ? daysUntil(expiresAt) : null;
              const expiredAlready =
                typeof expiresInDays === "number" && expiresInDays < 0;
              const expiringSoon =
                typeof expiresInDays === "number" &&
                expiresInDays >= 0 &&
                expiresInDays <= 14;

              const derivedStatus = deriveCustomerGlobalStatus({
                storedGlobalStatus: c.globalStatus,
                pass: pass
                  ? {
                      expiresAt: pass.expiresAt ?? null,
                      remainingSessions: pass.remainingSessions,
                    }
                  : undefined,
              });

              return (
                <tr key={c.id}>
                  <td className="soft-td">
                    <Link href={`/customers/${c.id}`} className="soft-link">
                      {c.fullName}
                    </Link>
                    <div className="text-xs text-[#8b6b6b]">
                      {c.phone ?? ""}
                    </div>
                  </td>
                  <td className="soft-td text-xs">
                    {c.branch ? (
                      <BranchPill
                        code={c.branch.code}
                        name={c.branch.name}
                        color={c.branch.color}
                        status={c.branch.status}
                      />
                    ) : (
                      "—"
                    )}
                  </td>
                  <td className="soft-td text-xs">
                    <span
                      className={`soft-badge ${statusBadgeClass(derivedStatus)}`}
                    >
                      {GLOBAL_STATUS_LABELS[derivedStatus] ?? String(derivedStatus)}
                    </span>
                  </td>
                  <td className="soft-td text-xs">
                    {pass?.sale.package.name ?? "—"}
                  </td>
                  <td className="soft-td text-xs">{fmtDate(purchaseDate)}</td>
                  <td className="soft-td text-xs">
                    {pass
                      ? `${pass.remainingSessions}/${pass.totalSessions}`
                      : "—"}
                  </td>
                  <td className="soft-td text-xs">
                    <div
                      className={
                        expiredAlready
                          ? "font-semibold text-rose-700"
                          : expiringSoon
                            ? "font-semibold text-amber-700"
                            : ""
                      }
                    >
                      {fmtDate(expiresAt)}
                    </div>
                    {typeof expiresInDays === "number" ? (
                      <div className="text-[11px] text-[#8b6b6b]">
                        {expiresInDays} days
                      </div>
                    ) : null}
                  </td>
                </tr>
              );
            })}
            {customers.length === 0 ? (
              <tr>
                <td className="px-3 py-6 text-sm text-[#8b6b6b]" colSpan={7}>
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

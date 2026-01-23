import Link from "next/link";
import { PageTitle } from "@/components/PageTitle";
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
  return Math.round((target.getTime() - start.getTime()) / (1000 * 60 * 60 * 24));
}

const statusLabel: Record<string, string> = {
  trialFree: "Trial Free",
  trialPaid: "Trial Paid",
  memberActive: "Member Active",
  memberInactive: "Member Inactive",
};

export default async function MembersPage({
  searchParams,
}: {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}) {
  const locale = await getLocale();
  const role = await getRole();
  const branchId = await getBranchId();
  const sp = searchParams ? await searchParams : {};
  const q = typeof sp.q === "string" ? sp.q.trim() : "";

  const scopedBranchId = role === "cs" && branchId ? branchId : null;

  const customers = await prisma.customer.findMany({
    where: {
      status: "active",
      ...(scopedBranchId ? { branchId: scopedBranchId } : {}),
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
        title={t(locale, "nav.member")}
        description="Member status, pass expiry, and sessions left."
      />

      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <form className="flex items-end gap-2" action="/members">
          <label className="block">
            <span className="text-xs text-zinc-600">Search</span>
            <input
              name="q"
              defaultValue={q}
              placeholder="Name / phone / email"
              className="mt-1 w-64 rounded-md border border-zinc-200 bg-white px-3 py-2 text-sm"
            />
          </label>
          <button
            type="submit"
            className="rounded-md border border-zinc-200 bg-white px-3 py-2 text-sm text-zinc-700 hover:bg-zinc-50"
          >
            {t(locale, "common.search")}
          </button>
        </form>

        <Link
          href="/customers"
          className="text-xs text-zinc-500 hover:text-zinc-700"
        >
          Open full customer list
        </Link>
      </div>

      <div className="overflow-x-auto rounded-lg border border-zinc-200 bg-white">
        <table className="w-full border-separate border-spacing-0">
          <thead className="bg-zinc-50">
            <tr className="text-left text-xs text-zinc-600">
              <th className="border-b border-zinc-200 px-3 py-2">Member</th>
              <th className="border-b border-zinc-200 px-3 py-2">Branch</th>
              <th className="border-b border-zinc-200 px-3 py-2">Status</th>
              <th className="border-b border-zinc-200 px-3 py-2">Package</th>
              <th className="border-b border-zinc-200 px-3 py-2">Sessions Left</th>
              <th className="border-b border-zinc-200 px-3 py-2">Expires</th>
            </tr>
          </thead>
          <tbody>
            {customers.map((c) => {
              const pass = c.passes[0];
              const expiresAt = pass?.expiresAt ?? null;
              const expiresInDays = expiresAt ? daysUntil(expiresAt) : null;
              const expiringSoon = typeof expiresInDays === "number" && expiresInDays >= 0 && expiresInDays <= 14;

              return (
                <tr key={c.id} className="text-sm text-zinc-700">
                  <td className="border-b border-zinc-100 px-3 py-2">
                    <div className="font-medium text-zinc-900">{c.fullName}</div>
                    <div className="text-xs text-zinc-500">{c.phone ?? ""}</div>
                  </td>
                  <td className="border-b border-zinc-100 px-3 py-2 text-xs">
                    {c.branch ? `${c.branch.name}${c.branch.code ? ` (${c.branch.code})` : ""}` : "—"}
                  </td>
                  <td className="border-b border-zinc-100 px-3 py-2 text-xs">
                    <span className="rounded-full bg-zinc-100 px-2 py-1 text-zinc-700">
                      {statusLabel[String(c.globalStatus)] ?? String(c.globalStatus)}
                    </span>
                  </td>
                  <td className="border-b border-zinc-100 px-3 py-2 text-xs">
                    {pass?.sale.package.name ?? "—"}
                  </td>
                  <td className="border-b border-zinc-100 px-3 py-2 text-xs">
                    {pass ? `${pass.remainingSessions}/${pass.totalSessions}` : "—"}
                  </td>
                  <td className="border-b border-zinc-100 px-3 py-2 text-xs">
                    <div className={expiringSoon ? "font-semibold text-amber-700" : ""}>
                      {fmtDate(expiresAt)}
                    </div>
                    {typeof expiresInDays === "number" ? (
                      <div className="text-[11px] text-zinc-500">{expiresInDays} days</div>
                    ) : null}
                  </td>
                </tr>
              );
            })}
            {customers.length === 0 ? (
              <tr>
                <td className="px-3 py-6 text-sm text-zinc-500" colSpan={6}>
                  No members found.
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

import Link from "next/link";
import { PageTitle } from "@/components/PageTitle";
import { prisma } from "@/lib/db";
import { createSaleAction } from "@/app/(app)/sales/actions";
import { isoDateToInput } from "@/app/(app)/customers/_shared/counseling";
import { getBranchId, getRole } from "@/lib/auth";
import { isAllowed } from "@/lib/routeAccess";
import { getLocale, t } from "@/lib/i18n";

export default async function SalesPage({
  searchParams,
}: {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}) {
  const locale = await getLocale();
  const role = await getRole();
  const branchId = await getBranchId();
  const scopedBranchId = role === "cs" && branchId ? branchId : null;

  const sp = searchParams ? await searchParams : {};
  const mode = typeof sp.mode === "string" && sp.mode === "renewal" ? "renewal" : "new";
  const error = typeof sp.error === "string" ? sp.error : null;

  const [branches, packages, customers, promos] = await Promise.all([
    prisma.branch.findMany({
      where: { status: "active", ...(scopedBranchId ? { id: scopedBranchId } : {}) },
      orderBy: { name: "asc" },
      select: { id: true, name: true },
      take: 200,
    }),
    prisma.package.findMany({
      where: { status: "active" },
      orderBy: { createdAt: "desc" },
      select: { id: true, name: true, type: true, basePrice: true },
      take: 200,
    }),
    prisma.customer.findMany({
      where: {
        status: "active",
        ...(scopedBranchId ? { branchId: scopedBranchId } : {}),
      },
      orderBy: { createdAt: "desc" },
      select: { id: true, fullName: true },
      take: 300,
    }),
    prisma.promo.findMany({
      where: { status: "active" },
      orderBy: { createdAt: "desc" },
      select: { id: true, name: true, type: true, value: true },
      take: 200,
    }),
  ]);

  const today = isoDateToInput(new Date());
  const canCreate = role === "admin" || role === "cs";

  return (
    <div>
      <PageTitle
        title={t(locale, "page.sales.title")}
        description={t(locale, "page.sales.desc")}
      />

      {error ? (
        <div className="mb-4 rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-900">
          Failed to save: {error}
        </div>
      ) : null}

      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex gap-2">
          <Link
            href="/sales?mode=new"
            className={`rounded-md px-3 py-2 text-sm ${
              mode === "new" ? "bg-zinc-900 text-white" : "border border-zinc-200 bg-white"
            }`}
          >
            New
          </Link>
          <Link
            href="/sales?mode=renewal"
            className={`rounded-md px-3 py-2 text-sm ${
              mode === "renewal" ? "bg-zinc-900 text-white" : "border border-zinc-200 bg-white"
            }`}
          >
            Renewal
          </Link>
        </div>

        <div className="flex flex-wrap gap-2">
          <Link
            href="/sales/list"
            className="rounded-md border border-zinc-200 bg-white px-3 py-2 text-sm"
          >
            {t(locale, "sales.list")}
          </Link>
          <Link
            href="/sales/invoices"
            className="rounded-md border border-zinc-200 bg-white px-3 py-2 text-sm"
          >
            {t(locale, "sales.invoices")}
          </Link>
        </div>
      </div>

      {branches.length === 0 || packages.length === 0 || (mode === "renewal" && customers.length === 0) ? (
        <div className="rounded-lg border border-zinc-200 bg-white p-4 text-sm text-zinc-700">
          <div className="font-medium text-zinc-900">Missing prerequisites</div>
          <p className="mt-2 text-sm text-zinc-600">
            Sales require at least one Branch and Package.
            {mode === "renewal" ? " Renewal also requires at least one Member." : ""}
          </p>
          <div className="mt-4 flex flex-wrap gap-2">
            {role && isAllowed("/settings/branches", role) ? (
              <Link
                href="/settings/branches"
                className="rounded-md border border-zinc-200 bg-white px-4 py-2 text-sm"
              >
                Manage Branches
              </Link>
            ) : null}
            {role && isAllowed("/settings/packages", role) ? (
              <Link
                href="/settings/packages"
                className="rounded-md border border-zinc-200 bg-white px-4 py-2 text-sm"
              >
                Manage Packages
              </Link>
            ) : null}
            {role && isAllowed("/customers/new", role) ? (
              <Link
                href="/customers/new"
                className="rounded-md border border-zinc-200 bg-white px-4 py-2 text-sm"
              >
                Add Member
              </Link>
            ) : null}
          </div>
        </div>
      ) : (
        <form action={createSaleAction} className="rounded-lg border border-zinc-200 bg-white p-4">
          <input type="hidden" name="saleType" value={mode} />
          <div className="grid gap-4 md:grid-cols-2">
            <label className="block">
              <span className="text-sm font-medium">Date</span>
              <input
                name="date"
                type="date"
                defaultValue={today}
                className="mt-2 w-full rounded-md border border-zinc-200 bg-white px-3 py-2"
                disabled={!canCreate}
              />
            </label>

            <div />

            {mode === "renewal" ? (
              <label className="block">
                <span className="text-sm font-medium">Member *</span>
                <select
                  name="customerId"
                  required
                  className="mt-2 w-full rounded-md border border-zinc-200 bg-white px-3 py-2"
                  defaultValue={customers[0]?.id}
                  disabled={!canCreate}
                >
                  {customers.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.fullName}
                    </option>
                  ))}
                </select>
              </label>
            ) : (
              <label className="block">
                <span className="text-sm font-medium">New Member Name *</span>
                <input
                  name="customerName"
                  type="text"
                  required
                  placeholder="Type name"
                  className="mt-2 w-full rounded-md border border-zinc-200 bg-white px-3 py-2"
                  disabled={!canCreate}
                />
              </label>
            )}

            <label className="block">
              <span className="text-sm font-medium">Branch *</span>
              <select
                name="branchId"
                required
                className="mt-2 w-full rounded-md border border-zinc-200 bg-white px-3 py-2"
                defaultValue={branches[0]?.id}
                disabled={!canCreate}
              >
                {branches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>
            </label>

            {mode === "new" ? (
              <>
                <label className="block">
                  <span className="text-sm font-medium">Phone</span>
                  <input
                    name="customerPhone"
                    type="text"
                    placeholder="Optional"
                    className="mt-2 w-full rounded-md border border-zinc-200 bg-white px-3 py-2"
                    disabled={!canCreate}
                  />
                </label>

                <label className="block">
                  <span className="text-sm font-medium">Email</span>
                  <input
                    name="customerEmail"
                    type="email"
                    placeholder="Optional"
                    className="mt-2 w-full rounded-md border border-zinc-200 bg-white px-3 py-2"
                    disabled={!canCreate}
                  />
                </label>
              </>
            ) : null}

            <label className="block md:col-span-2">
              <span className="text-sm font-medium">Package *</span>
              <select
                name="packageId"
                required
                className="mt-2 w-full rounded-md border border-zinc-200 bg-white px-3 py-2"
                defaultValue={packages[0]?.id}
                disabled={!canCreate}
              >
                {packages.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({p.type}) — {p.basePrice.toLocaleString()}
                  </option>
                ))}
              </select>
            </label>

            <label className="block">
              <span className="text-sm font-medium">Promo</span>
              <select
                name="promoId"
                defaultValue=""
                className="mt-2 w-full rounded-md border border-zinc-200 bg-white px-3 py-2"
                disabled={!canCreate}
              >
                <option value="">—</option>
                {promos.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({p.type} {p.value})
                  </option>
                ))}
              </select>
            </label>

            <label className="block">
              <span className="text-sm font-medium">Discount (amount)</span>
              <input
                name="discount"
                inputMode="numeric"
                placeholder="0"
                className="mt-2 w-full rounded-md border border-zinc-200 bg-white px-3 py-2"
                disabled={!canCreate}
              />
            </label>

            <label className="block">
              <span className="text-sm font-medium">Payment Method</span>
              <input
                name="paymentMethod"
                placeholder="Cash / Transfer / etc"
                className="mt-2 w-full rounded-md border border-zinc-200 bg-white px-3 py-2"
                disabled={!canCreate}
              />
            </label>

            <label className="block md:col-span-2">
              <span className="text-sm font-medium">Notes</span>
              <textarea
                name="notes"
                className="mt-2 w-full rounded-md border border-zinc-200 bg-white px-3 py-2"
                rows={3}
                disabled={!canCreate}
              />
            </label>
          </div>

          <div className="mt-6 flex flex-wrap gap-3">
            <button
              type="submit"
              disabled={!canCreate}
              className={`rounded-md px-4 py-2 text-sm font-medium ${
                canCreate ? "bg-zinc-900 text-white" : "bg-zinc-200 text-zinc-500"
              }`}
            >
              Create Sale
            </button>
          </div>
        </form>
      )}
    </div>
  );
}

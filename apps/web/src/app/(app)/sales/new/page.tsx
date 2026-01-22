import { PageTitle } from "@/components/PageTitle";
import { prisma } from "@/lib/db";
import Link from "next/link";
import { createSaleAction } from "@/app/(app)/sales/actions";
import { isoDateToInput } from "@/app/(app)/customers/_shared/counseling";
import { getRole } from "@/lib/auth";
import { isAllowed } from "@/lib/routeAccess";
import { getLocale, t } from "@/lib/i18n";

export default async function NewSalePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const sp = await searchParams;
  const error = typeof sp.error === "string" ? sp.error : null;

  const role = await getRole();
  const locale = await getLocale();

  const [branches, packages, customers, promos] = await Promise.all([
    prisma.branch.findMany({
      where: { status: "active" },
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
      where: { status: "active" },
      orderBy: { createdAt: "desc" },
      select: { id: true, fullName: true },
      take: 200,
    }),
    prisma.promo.findMany({
      where: { status: "active" },
      orderBy: { createdAt: "desc" },
      select: { id: true, name: true, type: true, value: true },
      take: 200,
    }),
  ]);

  const today = isoDateToInput(new Date());

  return (
    <div>
      <PageTitle
        title={t(locale, "page.salesNew.title")}
        description={t(locale, "page.salesNew.desc")}
      />

      {error ? (
        <div className="mb-4 rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-900">
          Failed to save: {error}
        </div>
      ) : null}

      {branches.length === 0 ||
      packages.length === 0 ||
      customers.length === 0 ? (
        <div className="rounded-lg border border-zinc-200 bg-white p-4 text-sm text-zinc-700">
          <div className="font-medium text-zinc-900">Missing prerequisites</div>
          <p className="mt-2 text-sm text-zinc-600">
            Sales require at least one Branch, Package, and Member.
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
            <Link
              href="/sales"
              className="rounded-md border border-zinc-200 bg-white px-4 py-2 text-sm"
            >
              Back
            </Link>
          </div>
        </div>
      ) : (
        <form
          action={createSaleAction}
          className="rounded-lg border border-zinc-200 bg-white p-4"
        >
          <div className="grid gap-4 md:grid-cols-2">
            <label className="block">
              <span className="text-sm font-medium">Date</span>
              <input
                name="date"
                type="date"
                defaultValue={today}
                className="mt-2 w-full rounded-md border border-zinc-200 bg-white px-3 py-2"
              />
            </label>

            <div />

            <label className="block">
              <span className="text-sm font-medium">Member *</span>
              <select
                name="customerId"
                required
                className="mt-2 w-full rounded-md border border-zinc-200 bg-white px-3 py-2"
                defaultValue={customers[0]?.id}
              >
                {customers.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.fullName}
                  </option>
                ))}
              </select>
            </label>

            <label className="block">
              <span className="text-sm font-medium">Branch *</span>
              <select
                name="branchId"
                required
                className="mt-2 w-full rounded-md border border-zinc-200 bg-white px-3 py-2"
                defaultValue={branches[0]?.id}
              >
                {branches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>
            </label>

            <label className="block md:col-span-2">
              <span className="text-sm font-medium">Package *</span>
              <select
                name="packageId"
                required
                className="mt-2 w-full rounded-md border border-zinc-200 bg-white px-3 py-2"
                defaultValue={packages[0]?.id}
              >
                {packages.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({p.type}) — {p.basePrice.toLocaleString()}
                  </option>
                ))}
              </select>
            </label>

            <label className="block">
              <span className="text-sm font-medium">Sale Type</span>
              <select
                name="saleType"
                defaultValue="new"
                className="mt-2 w-full rounded-md border border-zinc-200 bg-white px-3 py-2"
              >
                <option value="new">New</option>
                <option value="renewal">Renewal</option>
              </select>
            </label>

            <label className="block">
              <span className="text-sm font-medium">Promo</span>
              <select
                name="promoId"
                defaultValue=""
                className="mt-2 w-full rounded-md border border-zinc-200 bg-white px-3 py-2"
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
              />
            </label>

            <label className="block">
              <span className="text-sm font-medium">Payment Method</span>
              <input
                name="paymentMethod"
                placeholder="Cash / Transfer / etc"
                className="mt-2 w-full rounded-md border border-zinc-200 bg-white px-3 py-2"
              />
            </label>

            <label className="block md:col-span-2">
              <span className="text-sm font-medium">Notes</span>
              <textarea
                name="notes"
                className="mt-2 w-full rounded-md border border-zinc-200 bg-white px-3 py-2"
                rows={3}
              />
            </label>
          </div>

          <div className="mt-6 flex flex-wrap gap-3">
            <button
              type="submit"
              className="rounded-md bg-zinc-900 px-4 py-2 text-sm font-medium text-white"
            >
              Create Sale
            </button>
            <Link
              href="/sales"
              className="rounded-md border border-zinc-200 bg-white px-4 py-2 text-sm"
            >
              Cancel
            </Link>
          </div>
        </form>
      )}
    </div>
  );
}

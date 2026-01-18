import { PageTitle } from "@/components/PageTitle";
import { prisma } from "@/lib/db";
import Link from "next/link";
import { getLocale, t } from "@/lib/i18n";

export default async function InvoiceListPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const locale = await getLocale();
  const sp = await searchParams;
  const q = typeof sp.q === "string" ? sp.q.trim() : "";

  const invoices = await prisma.invoice.findMany({
    where: q
      ? {
          OR: [
            { number: { contains: q, mode: "insensitive" } },
            {
              sale: {
                customer: {
                  fullName: { contains: q, mode: "insensitive" },
                },
              },
            },
          ],
        }
      : undefined,
    orderBy: { issuedAt: "desc" },
    take: 100,
    include: {
      sale: {
        select: {
          id: true,
          date: true,
          finalPrice: true,
          customer: { select: { fullName: true } },
          branch: { select: { name: true } },
          package: { select: { name: true } },
        },
      },
    },
  });

  return (
    <div>
      <PageTitle
        title={t(locale, "page.invoices.title")}
        description={t(locale, "page.invoices.desc")}
      />

      <div className="rounded-lg border border-zinc-200 bg-white p-4">
        <div className="flex flex-wrap gap-3">
          <Link
            href="/sales/new"
            className="rounded-md bg-zinc-900 px-3 py-2 text-sm font-medium text-white"
          >
            {t(locale, "sales.new")}
          </Link>
          <Link
            href="/sales/list"
            className="rounded-md border border-zinc-200 bg-white px-3 py-2 text-sm"
          >
            {t(locale, "sales.list")}
          </Link>
        </div>

        <form className="mt-4 flex gap-2" action="/sales/invoices" method="get">
          <input
            name="q"
            defaultValue={q}
            placeholder={t(locale, "invoices.searchPlaceholder")}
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
                <th className="border-b border-zinc-200 pb-2">
                  {t(locale, "table.number")}
                </th>
                <th className="border-b border-zinc-200 pb-2">
                  {t(locale, "table.issued")}
                </th>
                <th className="border-b border-zinc-200 pb-2">
                  {t(locale, "table.member")}
                </th>
                <th className="border-b border-zinc-200 pb-2">
                  {t(locale, "table.branch")}
                </th>
                <th className="border-b border-zinc-200 pb-2">
                  {t(locale, "table.package")}
                </th>
                <th className="border-b border-zinc-200 pb-2">
                  {t(locale, "table.amount")}
                </th>
              </tr>
            </thead>
            <tbody>
              {invoices.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-6 text-sm text-zinc-600">
                    {t(locale, "invoices.empty")}
                  </td>
                </tr>
              ) : (
                invoices.map((inv) => (
                  <tr key={inv.id} className="text-sm">
                    <td className="border-b border-zinc-100 py-3">
                      <Link
                        href={`/sales/${inv.saleId}`}
                        className="font-medium text-zinc-900 hover:underline"
                      >
                        {inv.number}
                      </Link>
                    </td>
                    <td className="border-b border-zinc-100 py-3 text-zinc-700">
                      {new Date(inv.issuedAt).toLocaleString()}
                    </td>
                    <td className="border-b border-zinc-100 py-3 text-zinc-700">
                      {inv.sale.customer.fullName}
                    </td>
                    <td className="border-b border-zinc-100 py-3 text-zinc-700">
                      {inv.sale.branch.name}
                    </td>
                    <td className="border-b border-zinc-100 py-3 text-zinc-700">
                      {inv.sale.package.name}
                    </td>
                    <td className="border-b border-zinc-100 py-3 text-zinc-700">
                      {inv.sale.finalPrice.toLocaleString()}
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

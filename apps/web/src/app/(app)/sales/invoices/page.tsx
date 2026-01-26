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

      <div className="soft-panel">
        <div className="flex flex-wrap gap-3">
          <Link href="/sales/new" className="btn-primary-compact">
            {t(locale, "sales.new")}
          </Link>
          <Link
            href="/sales/list"
            className="soft-button"
          >
            {t(locale, "sales.list")}
          </Link>
        </div>

        <form className="mt-4 flex gap-2" action="/sales/invoices" method="get">
          <input
            name="q"
            defaultValue={q}
            placeholder={t(locale, "invoices.searchPlaceholder")}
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
                <th className="soft-th">
                  {t(locale, "table.number")}
                </th>
                <th className="soft-th">
                  {t(locale, "table.issued")}
                </th>
                <th className="soft-th">
                  {t(locale, "table.member")}
                </th>
                <th className="soft-th">
                  {t(locale, "table.branch")}
                </th>
                <th className="soft-th">
                  {t(locale, "table.package")}
                </th>
                <th className="soft-th">
                  {t(locale, "table.amount")}
                </th>
              </tr>
            </thead>
            <tbody>
              {invoices.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-6 text-sm text-slate-600">
                    {t(locale, "invoices.empty")}
                  </td>
                </tr>
              ) : (
                invoices.map((inv) => (
                  <tr key={inv.id}>
                    <td className="soft-td">
                      <Link
                        href={`/sales/${inv.saleId}`}
                        className="soft-link"
                      >
                        {inv.number}
                      </Link>
                    </td>
                    <td className="soft-td">
                      {new Date(inv.issuedAt).toLocaleString()}
                    </td>
                    <td className="soft-td">
                      {inv.sale.customer.fullName}
                    </td>
                    <td className="soft-td">
                      {inv.sale.branch.name}
                    </td>
                    <td className="soft-td">
                      {inv.sale.package.name}
                    </td>
                    <td className="soft-td">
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

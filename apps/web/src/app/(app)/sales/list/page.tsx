import { PageTitle } from "@/components/PageTitle";
import { prisma } from "@/lib/db";
import Link from "next/link";
import { getLocale, t } from "@/lib/i18n";

export default async function SalesListPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const locale = await getLocale();
  const sp = await searchParams;
  const q = typeof sp.q === "string" ? sp.q.trim() : "";

  const sales = await prisma.sale.findMany({
    where: q
      ? {
          OR: [
            {
              customer: {
                fullName: { contains: q, mode: "insensitive" },
              },
            },
            {
              invoice: {
                is: {
                  number: { contains: q, mode: "insensitive" },
                },
              },
            },
          ],
        }
      : undefined,
    orderBy: { createdAt: "desc" },
    take: 100,
    include: {
      customer: { select: { fullName: true } },
      branch: { select: { name: true } },
      package: { select: { name: true } },
      invoice: { select: { number: true } },
    },
  });

  return (
    <div>
      <PageTitle
        title={t(locale, "page.salesList.title")}
        description={t(locale, "page.salesList.desc")}
      />

      <div className="soft-panel">
        <div className="flex flex-wrap gap-3">
          <Link href="/sales/new" className="btn-primary-compact">
            {t(locale, "sales.new")}
          </Link>
          <Link
            href="/sales/invoices"
            className="soft-button"
          >
            {t(locale, "sales.invoices")}
          </Link>
        </div>

        <form className="mt-4 flex gap-2" action="/sales/list" method="get">
          <input
            name="q"
            defaultValue={q}
            placeholder={t(locale, "sales.searchPlaceholder")}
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
                  {t(locale, "table.invoice")}
                </th>
                <th className="soft-th">
                  {t(locale, "table.date")}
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
                  {t(locale, "table.finalPrice")}
                </th>
              </tr>
            </thead>
            <tbody>
              {sales.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-6 text-sm text-slate-600">
                    {t(locale, "sales.empty")}
                  </td>
                </tr>
              ) : (
                sales.map((s) => (
                  <tr key={s.id}>
                    <td className="soft-td">
                      <Link
                        href={`/sales/${s.id}`}
                        className="soft-link"
                      >
                        {s.invoice?.number ?? "—"}
                      </Link>
                    </td>
                    <td className="soft-td">
                      {new Date(s.date).toLocaleDateString()}
                    </td>
                    <td className="soft-td">
                      {s.customer.fullName}
                    </td>
                    <td className="soft-td">
                      {s.branch.name}
                    </td>
                    <td className="soft-td">
                      {s.package.name}
                    </td>
                    <td className="soft-td">
                      {s.finalPrice.toLocaleString()}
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

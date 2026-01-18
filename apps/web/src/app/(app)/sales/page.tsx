import { PageTitle } from "@/components/PageTitle";
import Link from "next/link";
import { getLocale, t } from "@/lib/i18n";

export default async function SalesPage() {
  const locale = await getLocale();

  return (
    <div>
      <PageTitle
        title={t(locale, "page.sales.title")}
        description={t(locale, "page.sales.desc")}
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
          <Link
            href="/sales/invoices"
            className="rounded-md border border-zinc-200 bg-white px-3 py-2 text-sm"
          >
            {t(locale, "sales.invoices")}
          </Link>
        </div>
        <div className="mt-4 text-sm text-zinc-600">
          {t(locale, "sales.hubHint")}
        </div>
      </div>
    </div>
  );
}

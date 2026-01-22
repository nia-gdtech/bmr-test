import { PageTitle } from "@/components/PageTitle";
import { getLocale, t } from "@/lib/i18n";

export default async function ReportsPage() {
  const locale = await getLocale();

  return (
    <div>
      <PageTitle
        title={t(locale, "page.reports.title")}
        description={t(locale, "page.reports.desc")}
      />

      <div className="rounded-lg border border-zinc-200 bg-white p-4">
        <div className="flex flex-wrap gap-3">
          <a
            href="/reports/customers"
            className="rounded-md border border-zinc-200 bg-white px-3 py-2 text-sm"
          >
            {t(locale, "page.reportMembers.title")}
          </a>
          <a
            href="/reports/sales"
            className="rounded-md border border-zinc-200 bg-white px-3 py-2 text-sm"
          >
            {t(locale, "page.reportSales.title")}
          </a>
        </div>
        <div className="mt-4 text-sm text-zinc-600">
          Placeholder: analysis charts/tables.
        </div>
      </div>
    </div>
  );
}

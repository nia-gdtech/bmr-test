import { PageTitle } from "@/components/PageTitle";
import { getLocale, t } from "@/lib/i18n";

export default async function SalesReportPage() {
  const locale = await getLocale();

  return (
    <div>
      <PageTitle
        title={t(locale, "page.reportSales.title")}
        description={t(locale, "page.reportSales.desc")}
      />
      <div className="rounded-lg border border-zinc-200 bg-white p-4 text-sm text-zinc-600">
        Placeholder: sales analysis by period and branch.
      </div>
    </div>
  );
}

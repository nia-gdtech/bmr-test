import { PageTitle } from "@/components/PageTitle";
import { getLocale, t } from "@/lib/i18n";

export default async function KpiPage() {
  const locale = await getLocale();

  return (
    <div>
      <PageTitle
        title={t(locale, "page.kpi.title")}
        description={t(locale, "page.kpi.desc")}
      />

      <div className="rounded-lg border border-zinc-200 bg-white p-4 text-sm text-zinc-600">
        Placeholder: KPI dashboard widgets (revenue, retention, attendance).
      </div>
    </div>
  );
}

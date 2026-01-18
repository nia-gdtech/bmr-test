import { PageTitle } from "@/components/PageTitle";
import { getLocale, t } from "@/lib/i18n";

export default async function SchedulingPage() {
  const locale = await getLocale();

  return (
    <div>
      <PageTitle
        title={t(locale, "page.scheduling.title")}
        description={t(locale, "page.scheduling.desc")}
      />

      <div className="rounded-lg border border-zinc-200 bg-white p-4 text-sm text-zinc-600">
        Placeholder: scheduling calendar and staff roster.
      </div>
    </div>
  );
}

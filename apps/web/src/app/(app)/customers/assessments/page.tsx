import { PageTitle } from "@/components/PageTitle";
import { getLocale, t } from "@/lib/i18n";

export default async function AssessmentHistoryPage() {
  const locale = await getLocale();

  return (
    <div>
      <PageTitle
        title={t(locale, "page.assessments.title")}
        description={t(locale, "page.assessments.desc")}
      />

      <div className="rounded-lg border border-zinc-200 bg-white p-4 text-sm text-zinc-600">
        Placeholder: assessment list + filters.
      </div>
    </div>
  );
}

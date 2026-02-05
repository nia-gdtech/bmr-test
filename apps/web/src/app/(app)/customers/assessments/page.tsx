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

      <div className="soft-panel text-sm text-[#6b4f4f]">
        Placeholder: assessment list + filters.
      </div>
    </div>
  );
}

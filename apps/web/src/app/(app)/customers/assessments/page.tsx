import { PageTitle } from "@/components/PageTitle";

export default function AssessmentHistoryPage() {
  return (
    <div>
      <PageTitle
        title="Assessment History"
        description="View all assessments linked per customer; printing to PDF will be added."
      />

      <div className="rounded-lg border border-zinc-200 bg-white p-4 text-sm text-zinc-600">
        Placeholder: assessment list + filters.
      </div>
    </div>
  );
}

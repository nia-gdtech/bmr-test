import { PageTitle } from "@/components/PageTitle";

export default function ReportsPage() {
  return (
    <div>
      <PageTitle
        title="Reports"
        description="Read-only analytics for Management; includes customer and sales reports."
      />

      <div className="rounded-lg border border-zinc-200 bg-white p-4">
        <div className="flex flex-wrap gap-3">
          <a
            href="/reports/customers"
            className="rounded-md border border-zinc-200 bg-white px-3 py-2 text-sm"
          >
            Customer Report
          </a>
          <a
            href="/reports/sales"
            className="rounded-md border border-zinc-200 bg-white px-3 py-2 text-sm"
          >
            Sales Report
          </a>
        </div>
        <div className="mt-4 text-sm text-zinc-600">
          Placeholder charts/tables.
        </div>
      </div>
    </div>
  );
}

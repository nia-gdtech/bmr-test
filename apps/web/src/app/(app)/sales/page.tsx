import { PageTitle } from "@/components/PageTitle";
import Link from "next/link";

export default function SalesPage() {
  return (
    <div>
      <PageTitle
        title="Sales"
        description="Record sales transactions and manage invoices."
      />

      <div className="rounded-lg border border-zinc-200 bg-white p-4">
        <div className="flex flex-wrap gap-3">
          <Link
            href="/sales/new"
            className="rounded-md bg-zinc-900 px-3 py-2 text-sm font-medium text-white"
          >
            New Sale
          </Link>
          <Link
            href="/sales/list"
            className="rounded-md border border-zinc-200 bg-white px-3 py-2 text-sm"
          >
            Sales List
          </Link>
          <Link
            href="/sales/invoices"
            className="rounded-md border border-zinc-200 bg-white px-3 py-2 text-sm"
          >
            Invoice List
          </Link>
        </div>
        <div className="mt-4 text-sm text-zinc-600">
          Create sales and the system will generate invoice numbers.
        </div>
      </div>
    </div>
  );
}

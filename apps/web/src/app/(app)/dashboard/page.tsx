import { PageTitle } from "@/components/PageTitle";
import { prisma } from "@/lib/db";

export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  const [totalCustomers, totalEmployees, totalSales] = await Promise.all([
    prisma.customer.count(),
    prisma.employee.count(),
    prisma.sale.count(),
  ]);

  return (
    <div>
      <PageTitle
        title="Dashboard"
        description="Business summary & charts (from System Specification)."
      />

      <div className="grid gap-4 md:grid-cols-3">
        <div className="rounded-lg border border-zinc-200 bg-white p-4">
          <div className="text-xs text-zinc-600">Total customers</div>
          <div className="mt-2 text-2xl font-semibold">
            {totalCustomers.toLocaleString()}
          </div>
        </div>
        <div className="rounded-lg border border-zinc-200 bg-white p-4">
          <div className="text-xs text-zinc-600">Total employees</div>
          <div className="mt-2 text-2xl font-semibold">
            {totalEmployees.toLocaleString()}
          </div>
        </div>
        <div className="rounded-lg border border-zinc-200 bg-white p-4">
          <div className="text-xs text-zinc-600">Total sales</div>
          <div className="mt-2 text-2xl font-semibold">
            {totalSales.toLocaleString()}
          </div>
        </div>
      </div>

      <div className="mt-6 rounded-lg border border-zinc-200 bg-white p-4">
        <div className="text-sm font-medium">Customer chart</div>
        <div className="mt-2 text-sm text-zinc-600">
          Placeholder: New customers over time.
        </div>
      </div>
    </div>
  );
}

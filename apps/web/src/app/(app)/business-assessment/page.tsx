import { PageTitle } from "@/components/PageTitle";
import { AutoRefreshQueryForm } from "@/components/AutoRefreshQueryForm";
import { prisma } from "@/lib/db";
import { getLocale } from "@/lib/i18n";

export const dynamic = "force-dynamic";

function parseFiscalYearParam(value: string | undefined): number {
  const now = new Date();
  const defaultYear = now.getFullYear();
  if (!value) return defaultYear;
  const year = Number(value);
  if (!Number.isFinite(year) || year < 2000 || year > 3000) {
    return defaultYear;
  }
  return Math.trunc(year);
}

function getMonthPeriods(year: number): string[] {
  const periods: string[] = [];
  for (let month = 1; month <= 12; month++) {
    periods.push(`${year}-${String(month).padStart(2, "0")}`);
  }
  return periods;
}

function formatNumber(value: number | null | undefined): string {
  if (value == null) return "-";
  return new Intl.NumberFormat("en-US", {
    maximumFractionDigits: 1,
  }).format(value);
}

function formatCurrency(value: number | null | undefined): string {
  if (value == null) return "-";
  return new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(value);
}

function formatPercent(value: number | null | undefined): string {
  if (value == null) return "-";
  return `${value.toFixed(1)}%`;
}

type BranchMetricData = {
  branchId: string;
  branchLabel: string;
  monthlyValues: Record<string, number>;
  total: number;
};

type MetricTableData = {
  title: string;
  isCurrency?: boolean;
  isPercent?: boolean;
  branchData: BranchMetricData[];
  totals: Record<string, number>;
  grandTotal: number;
  monthlyAverage: number;
};

export default async function BusinessAssessmentPage({
  searchParams,
}: {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}) {
  const locale = await getLocale();

  const sp = searchParams ? await searchParams : {};
  const yearParam = typeof sp.year === "string" ? sp.year : undefined;

  const year = parseFiscalYearParam(yearParam);
  const periods = getMonthPeriods(year);

  // Fetch all active branches
  const branches = await prisma.branch.findMany({
    where: { status: "active" },
    orderBy: [{ code: "asc" }, { name: "asc" }],
    select: { id: true, name: true, code: true },
    take: 500,
  });

  const branchIds = branches.map((b) => b.id);

  // Date range for the year
  const startDate = new Date(year, 0, 1);
  const endDate = new Date(year + 1, 0, 1);

  // Fetch all data without branch filter
  const [sales, trialReservations, memberReservations, customerPasses, customers] = await Promise.all([
    prisma.sale.findMany({
      where: {
        date: { gte: startDate, lt: endDate },
        branchId: { in: branchIds },
      },
      select: {
        id: true,
        branchId: true,
        customerId: true,
        saleType: true,
        date: true,
        finalPrice: true,
      },
      take: 200_000,
    }),
    prisma.trialReservation.findMany({
      where: {
        bookingDate: { gte: startDate, lt: endDate },
        status: "done",
        branchId: { in: branchIds },
      },
      select: { id: true, branchId: true, bookingDate: true },
      take: 200_000,
    }),
    prisma.memberReservation.findMany({
      where: {
        bookingDate: { gte: startDate, lt: endDate },
        status: "done",
        branchId: { in: branchIds },
      },
      select: {
        id: true,
        branchId: true,
        bookingDate: true,
        startTime: true,
        endTime: true,
      },
      take: 200_000,
    }),
    prisma.customerPass.findMany({
      where: {
        expiresAt: { gte: startDate, lt: endDate },
        sale: { branchId: { in: branchIds } },
      },
      select: { id: true, customerId: true, expiresAt: true, sale: { select: { branchId: true } } },
      take: 200_000,
    }),
    prisma.customer.findMany({
      where: {
        status: "active",
        createdAt: { gte: startDate, lt: endDate },
        branchId: { in: branchIds },
      },
      select: { id: true, branchId: true, createdAt: true },
      take: 200_000,
    }),
  ]);

  // Helper to get period from date
  const getPeriod = (date: Date): string => {
    const y = date.getFullYear();
    const m = date.getMonth() + 1;
    return `${y}-${String(m).padStart(2, "0")}`;
  };

  // Initialize per-branch, per-period data structures
  type BranchPeriodData = Record<string, Record<string, number>>;
  
  const initBranchPeriodData = (): BranchPeriodData => {
    const data: BranchPeriodData = {};
    for (const branch of branches) {
      data[branch.id] = {};
      for (const period of periods) {
        data[branch.id][period] = 0;
      }
    }
    return data;
  };

  const revenueByBranch = initBranchPeriodData();
  const newMemberSalesByBranch = initBranchPeriodData();
  const renewalSalesByBranch = initBranchPeriodData();
  const ticketQtyByBranch = initBranchPeriodData();
  const trialDoneByBranch = initBranchPeriodData();
  const conductHoursByBranch = initBranchPeriodData();
  const customerVisitsByBranch = initBranchPeriodData();
  const newCustomersByBranch = initBranchPeriodData();
  const expiredByBranch = initBranchPeriodData();

  // Process sales
  for (const sale of sales) {
    if (!sale.branchId) continue;
    const period = getPeriod(sale.date);
    if (!periods.includes(period)) continue;
    
    revenueByBranch[sale.branchId][period] += Number(sale.finalPrice) || 0;
    ticketQtyByBranch[sale.branchId][period] += 1;
    if (sale.saleType === "new") {
      newMemberSalesByBranch[sale.branchId][period] += 1;
    } else if (sale.saleType === "renewal") {
      renewalSalesByBranch[sale.branchId][period] += 1;
    }
  }

  // Process trial reservations
  for (const trial of trialReservations) {
    if (!trial.branchId) continue;
    const period = getPeriod(trial.bookingDate);
    if (!periods.includes(period)) continue;
    trialDoneByBranch[trial.branchId][period] += 1;
  }

  // Process member reservations
  for (const res of memberReservations) {
    if (!res.branchId) continue;
    const period = getPeriod(res.bookingDate);
    if (!periods.includes(period)) continue;
    
    let durationHours = 1;
    if (res.startTime && res.endTime) {
      const start = new Date(res.startTime);
      const end = new Date(res.endTime);
      const diffMs = end.getTime() - start.getTime();
      durationHours = diffMs / (1000 * 60 * 60);
      if (durationHours <= 0) durationHours = 1;
    }
    conductHoursByBranch[res.branchId][period] += durationHours;
    customerVisitsByBranch[res.branchId][period] += 1;
  }

  // Process new customers
  for (const cust of customers) {
    if (!cust.branchId) continue;
    const period = getPeriod(cust.createdAt);
    if (!periods.includes(period)) continue;
    newCustomersByBranch[cust.branchId][period] += 1;
  }

  // Process expired passes
  for (const pass of customerPasses) {
    if (!pass.expiresAt || !pass.sale?.branchId) continue;
    const period = getPeriod(pass.expiresAt);
    if (!periods.includes(period)) continue;
    expiredByBranch[pass.sale.branchId][period] += 1;
  }

  // Helper to build table data from branch period data
  const buildTableData = (
    title: string,
    data: BranchPeriodData,
    options?: { isCurrency?: boolean; isPercent?: boolean }
  ): MetricTableData => {
    const branchData: BranchMetricData[] = branches.map((branch) => {
      const monthlyValues = data[branch.id] || {};
      const total = Object.values(monthlyValues).reduce((a, b) => a + b, 0);
      return {
        branchId: branch.id,
        branchLabel: branch.code || branch.name,
        monthlyValues,
        total,
      };
    });

    // Calculate totals per period
    const totals: Record<string, number> = {};
    for (const period of periods) {
      totals[period] = branchData.reduce((sum, bd) => sum + (bd.monthlyValues[period] || 0), 0);
    }

    const grandTotal = branchData.reduce((sum, bd) => sum + bd.total, 0);
    const monthlyAverage = grandTotal / periods.length;

    return {
      title,
      isCurrency: options?.isCurrency,
      isPercent: options?.isPercent,
      branchData,
      totals,
      grandTotal,
      monthlyAverage,
    };
  };

  // Build all metric tables
  const tables: MetricTableData[] = [
    buildTableData("📊 Monthly Revenue", revenueByBranch, { isCurrency: true }),
    buildTableData("🆕 Monthly New Member Sales", newMemberSalesByBranch),
    buildTableData("🔄 Monthly Renewal", renewalSalesByBranch),
    buildTableData("🎫 Monthly Ticket Qty", ticketQtyByBranch),
    buildTableData("✅ Monthly Trial Done", trialDoneByBranch),
    buildTableData("⏱️ Monthly Session Hours", conductHoursByBranch),
    buildTableData("👥 Monthly Customer Visits", customerVisitsByBranch),
    buildTableData("🆕 Monthly New Customers", newCustomersByBranch),
    buildTableData("⏳ Monthly Expired Passes", expiredByBranch),
  ];

  // Calculate overall stats
  const totalRevenue = tables[0].grandTotal;
  const totalSales = tables[3].grandTotal;
  const totalNewMembers = tables[1].grandTotal;
  const totalRenewals = tables[2].grandTotal;
  const totalTrialDone = tables[4].grandTotal;
  const totalSessionHours = tables[5].grandTotal;

  // Generate year options
  const currentYear = new Date().getFullYear();
  const yearOptions = [
    currentYear - 2,
    currentYear - 1,
    currentYear,
    currentYear + 1,
  ];

  return (
    <div>
      <PageTitle
        title="Business Assessment"
        description="Comprehensive business metrics and performance analysis (read-only view for management)"
      />

      {/* Year Filter Only */}
      <div className="mb-6">
        <AutoRefreshQueryForm
          action="/business-assessment"
          className="flex flex-wrap items-end gap-3"
        >
          <div>
            <label
              htmlFor="year"
              className="mb-1 block text-sm font-medium text-slate-700"
            >
              Year
            </label>
            <select
              id="year"
              name="year"
              defaultValue={year}
              className="rounded-md border border-slate-300 px-3 py-1.5 text-sm"
            >
              {yearOptions.map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </select>
          </div>
        </AutoRefreshQueryForm>
      </div>

      {/* Summary Stats */}
      <div className="mb-6 grid grid-cols-2 gap-3 md:grid-cols-4 lg:grid-cols-6">
        <div className="soft-panel">
          <div className="text-xs text-slate-600">Total Revenue</div>
          <div className="mt-1 text-lg font-semibold">
            {formatCurrency(totalRevenue)}
          </div>
        </div>
        <div className="soft-panel">
          <div className="text-xs text-slate-600">Total Sales</div>
          <div className="mt-1 text-lg font-semibold">
            {formatNumber(totalSales)}
          </div>
        </div>
        <div className="soft-panel">
          <div className="text-xs text-slate-600">New Members</div>
          <div className="mt-1 text-lg font-semibold">
            {formatNumber(totalNewMembers)}
          </div>
        </div>
        <div className="soft-panel">
          <div className="text-xs text-slate-600">Renewals</div>
          <div className="mt-1 text-lg font-semibold">
            {formatNumber(totalRenewals)}
          </div>
        </div>
        <div className="soft-panel">
          <div className="text-xs text-slate-600">Trial Done</div>
          <div className="mt-1 text-lg font-semibold">
            {formatNumber(totalTrialDone)}
          </div>
        </div>
        <div className="soft-panel">
          <div className="text-xs text-slate-600">Session Hours</div>
          <div className="mt-1 text-lg font-semibold">
            {formatNumber(totalSessionHours)}
          </div>
        </div>
      </div>

      {/* Metric Tables */}
      <div className="space-y-6">
        {tables.map((table) => (
          <div key={table.title} className="soft-panel overflow-x-auto">
            <div className="mb-3 text-sm font-semibold text-slate-900">
              {table.title}
            </div>

            <div className="soft-table-wrap">
              <table className="w-full border-separate border-spacing-0 text-xs">
                <thead className="soft-thead">
                  <tr>
                    <th className="soft-th sticky left-0 z-10 bg-slate-50 min-w-[120px]">
                      {year}
                    </th>
                    {periods.map((p) => {
                      const monthNum = parseInt(p.split("-")[1], 10);
                      const monthName = new Date(year, monthNum - 1, 1).toLocaleDateString(
                        locale,
                        { month: "short" },
                      );
                      return (
                        <th
                          key={p}
                          className="soft-th text-center whitespace-nowrap min-w-[70px]"
                        >
                          {monthName.toUpperCase()}
                        </th>
                      );
                    })}
                    <th className="soft-th text-center font-semibold min-w-[80px]">
                      Total
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {/* Branch rows */}
                  {table.branchData.map((bd, idx) => (
                    <tr
                      key={bd.branchId}
                      className={idx % 2 === 0 ? "bg-white" : "bg-slate-50/50"}
                    >
                      <td className="soft-td sticky left-0 z-10 bg-inherit font-medium text-slate-900">
                        {bd.branchLabel}
                      </td>
                      {periods.map((p) => (
                        <td key={p} className="soft-td text-center">
                          {table.isCurrency
                            ? formatCurrency(bd.monthlyValues[p] || 0)
                            : table.isPercent
                              ? formatPercent(bd.monthlyValues[p] || 0)
                              : formatNumber(bd.monthlyValues[p] || 0)}
                        </td>
                      ))}
                      <td className="soft-td text-center font-semibold">
                        {table.isCurrency
                          ? formatCurrency(bd.total)
                          : table.isPercent
                            ? formatPercent(bd.total)
                            : formatNumber(bd.total)}
                      </td>
                    </tr>
                  ))}
                  {/* Total row */}
                  <tr className="bg-slate-100 font-semibold">
                    <td className="soft-td sticky left-0 z-10 bg-slate-100">
                      Total
                    </td>
                    {periods.map((p) => (
                      <td key={p} className="soft-td text-center">
                        {table.isCurrency
                          ? formatCurrency(table.totals[p])
                          : table.isPercent
                            ? formatPercent(table.totals[p])
                            : formatNumber(table.totals[p])}
                      </td>
                    ))}
                    <td className="soft-td text-center">
                      {table.isCurrency
                        ? formatCurrency(table.grandTotal)
                        : table.isPercent
                          ? formatPercent(table.grandTotal)
                          : formatNumber(table.grandTotal)}
                    </td>
                  </tr>
                  {/* Monthly Average row */}
                  <tr className="bg-slate-50">
                    <td className="soft-td sticky left-0 z-10 bg-slate-50 font-medium">
                      Monthly Average
                    </td>
                    {periods.map((p) => (
                      <td key={p} className="soft-td text-center">
                        -
                      </td>
                    ))}
                    <td className="soft-td text-center font-semibold">
                      {table.isCurrency
                        ? formatCurrency(table.monthlyAverage)
                        : table.isPercent
                          ? formatPercent(table.monthlyAverage)
                          : formatNumber(table.monthlyAverage)}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

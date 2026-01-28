import { PageTitle } from "@/components/PageTitle";
import { AutoRefreshQueryForm } from "@/components/AutoRefreshQueryForm";
import { prisma } from "@/lib/db";
import { getBranchId, getRole } from "@/lib/auth";
import { getLocale, t } from "@/lib/i18n";

function parseFiscalYearEndParam(value: string | undefined): number {
  const now = new Date();
  // Example: Oct 2024 - Sep 2025 => FY end year = 2025.
  const defaultFyEnd =
    now.getMonth() + 1 >= 10 ? now.getFullYear() + 1 : now.getFullYear();

  if (!value) return defaultFyEnd;
  const year = Number(value);
  if (!Number.isFinite(year) || year < 2000 || year > 3000) {
    return defaultFyEnd;
  }
  return Math.trunc(year);
}

function fiscalRangeLabel(locale: string, fyEndYear: number): string {
  const monthFmt = new Intl.DateTimeFormat(locale, { month: "short" });
  const start = monthFmt.format(new Date(fyEndYear - 1, 9, 1)); // Oct
  const end = monthFmt.format(new Date(fyEndYear, 8, 1)); // Sep
  return `${start} ${fyEndYear - 1} – ${end} ${fyEndYear}`;
}

function fiscalPeriods(
  fyEndYear: number
): Array<{
  period: string;
  label: string;
  month: number;
  year: number;
  startDate: Date;
  endDate: Date;
}> {
  // Oct (fyEndYear-1) .. Sep (fyEndYear)
  const out: Array<{
    period: string;
    label: string;
    month: number;
    year: number;
    startDate: Date;
    endDate: Date;
  }> = [];
  for (let i = 0; i < 12; i++) {
    const year = i < 3 ? fyEndYear - 1 : fyEndYear;
    const month = i < 3 ? 10 + i : i - 2; // 10,11,12 then 1..9
    const period = `${year}-${String(month).padStart(2, "0")}`;
    const startDate = new Date(year, month - 1, 1);
    const endDate = new Date(year, month, 0, 23, 59, 59, 999); // Last day of month
    out.push({ period, label: period, month, year, startDate, endDate });
  }
  return out;
}

type BranchRow = { id: string; name: string; code: string | null };

const ALL_BRANCHES = "__all__";

type MonthlyKpi = {
  period: string;
  label: string;
  hasData: boolean;
  trialDone: number;
  ticketBuyersNew: number;
  ticketBuyersRenewal: number;
  ticketBuyers: number;
  ticketBuyRatePct: number | null;
  activeMembers: number;
  conductHours: number;
  withdrawalsNotRenewed: number;
  expired: number;
  avgVisitsPerMonth: number | null;
  customerUnitPrice: number | null;
  oneSessionUnitPrice: number | null;
  totalSalesAmount: number;
};

function averageNonNull(
  values: Array<number | null | undefined>
): number | null {
  let sum = 0;
  let count = 0;
  for (const v of values) {
    if (v == null) continue;
    sum += v;
    count += 1;
  }
  if (!count) return null;
  return sum / count;
}

export const dynamic = "force-dynamic";

export default async function KpiPage({
  searchParams,
}: {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}) {
  const locale = await getLocale();
  const numberFormatInt = new Intl.NumberFormat("en-US", {
    maximumFractionDigits: 0,
  });
  const numberFormatPct = new Intl.NumberFormat("en-US", {
    maximumFractionDigits: 1,
  });
  const numberFormat1Dec = new Intl.NumberFormat("en-US", {
    maximumFractionDigits: 1,
  });
  const currencyIdr = new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 0,
  });
  const role = await getRole();
  const branchId = await getBranchId();
  const scopedBranchId = role === "cs" && branchId ? branchId : null;
  const sp = searchParams ? await searchParams : {};
  const fyParam = typeof sp.fy === "string" ? sp.fy : undefined;
  const legacyYearParam = typeof sp.year === "string" ? sp.year : undefined;

  const branchParam = typeof sp.branchId === "string" ? sp.branchId : undefined;

  const branches: BranchRow[] = await prisma.branch.findMany({
    where: {
      status: "active",
      ...(scopedBranchId ? { id: scopedBranchId } : {}),
    },
    orderBy: { name: "asc" },
    select: { id: true, name: true, code: true },
    take: 500,
  });

  const selectedBranchId =
    scopedBranchId ??
    (branchParam === ALL_BRANCHES
      ? ALL_BRANCHES
      : branchParam && branches.some((b) => b.id === branchParam)
        ? branchParam
        : ALL_BRANCHES);

  const isAllBranches =
    Boolean(!scopedBranchId) && selectedBranchId === ALL_BRANCHES;

  const selectedBranch = selectedBranchId
    ? (branches.find((b) => b.id === selectedBranchId) ?? null)
    : null;

  const branchIds = branches.map((b) => b.id);

  // ═══════════════════════════════════════════════════════════════════════════
  // Determine available fiscal years from Sale data
  // ═══════════════════════════════════════════════════════════════════════════

  const salesDateRange = await prisma.sale.aggregate({
    _min: { date: true },
    _max: { date: true },
  });

  const fyEndYearsInData = new Set<number>();
  if (salesDateRange._min.date && salesDateRange._max.date) {
    const minDate = salesDateRange._min.date;
    const maxDate = salesDateRange._max.date;
    // Generate FY options from min to max date
    const d = new Date(minDate);
    while (d <= maxDate) {
      const m = d.getMonth() + 1;
      const y = d.getFullYear();
      const fyEnd = m >= 10 ? y + 1 : y;
      if (fyEnd >= 2000 && fyEnd <= 3000) fyEndYearsInData.add(fyEnd);
      d.setMonth(d.getMonth() + 1);
    }
    // Also add next year if we have recent data
    const nowMonth = new Date().getMonth() + 1;
    const nowYear = new Date().getFullYear();
    const currentFyEnd = nowMonth >= 10 ? nowYear + 1 : nowYear;
    fyEndYearsInData.add(currentFyEnd);
  } else {
    // No data, use current FY
    const nowMonth = new Date().getMonth() + 1;
    const nowYear = new Date().getFullYear();
    fyEndYearsInData.add(nowMonth >= 10 ? nowYear + 1 : nowYear);
  }

  const fyOptions = Array.from(fyEndYearsInData).sort((a, b) => a - b);
  const defaultFyEnd = parseFiscalYearEndParam(undefined);
  const requestedFy = parseFiscalYearEndParam(fyParam ?? legacyYearParam);
  const fiscalYearEnd = fyOptions.includes(requestedFy)
    ? requestedFy
    : fyOptions.includes(defaultFyEnd)
      ? defaultFyEnd
      : (fyOptions[fyOptions.length - 1] ?? defaultFyEnd);

  const periodsToShow = fiscalPeriods(fiscalYearEnd);
  const rangeLabel = fiscalRangeLabel(locale, fiscalYearEnd);

  // Fiscal year date range
  const fyStartDate = periodsToShow[0].startDate;
  const fyEndDate = periodsToShow[periodsToShow.length - 1].endDate;

  // Build branch filter
  const branchFilter = isAllBranches
    ? { branchId: { in: branchIds } }
    : { branchId: selectedBranchId ?? undefined };

  // ═══════════════════════════════════════════════════════════════════════════
  // QUERY TRANSACTIONAL DATA
  // ═══════════════════════════════════════════════════════════════════════════

  // 1. Trial Reservations (Done) - grouped by month
  const trialReservations = await prisma.trialReservation.findMany({
    where: {
      ...branchFilter,
      status: "done",
      trialAt: { gte: fyStartDate, lte: fyEndDate },
    },
    select: { trialAt: true },
  });

  // 2. Sales data - grouped by month
  const sales = await prisma.sale.findMany({
    where: {
      ...branchFilter,
      date: { gte: fyStartDate, lte: fyEndDate },
    },
    select: {
      date: true,
      saleType: true,
      finalPrice: true,
    },
  });

  // 3. CustomerPass - for expired count
  const customerPasses = await prisma.customerPass.findMany({
    where: {
      status: "expired",
      expiresAt: { gte: fyStartDate, lte: fyEndDate },
      sale: branchFilter,
    },
    select: { expiresAt: true },
  });

  // 4. Active members at end of each month (customers with active pass)
  // We'll compute this as a point-in-time based on CustomerPass that was active during each month
  const activePasses = await prisma.customerPass.findMany({
    where: {
      sale: branchFilter,
      OR: [
        { status: "active" },
        { status: "expired", expiresAt: { gte: fyStartDate } },
      ],
    },
    select: {
      customerId: true,
      startedAt: true,
      expiresAt: true,
      status: true,
    },
  });

  // 5. ClassSession - for conduct hours
  const classSessions = await prisma.classSession.findMany({
    where: {
      ...branchFilter,
      date: { gte: fyStartDate, lte: fyEndDate },
      status: { in: ["done", "confirmed"] },
    },
    select: {
      date: true,
      startTime: true,
      endTime: true,
    },
  });

  // 6. SessionBooking - for average visits per month
  const sessionBookings = await prisma.sessionBooking.findMany({
    where: {
      session: {
        ...branchFilter,
        date: { gte: fyStartDate, lte: fyEndDate },
        status: { in: ["done", "confirmed"] },
      },
      status: "attended",
    },
    select: {
      customerId: true,
      session: { select: { date: true } },
    },
  });

  // 7. Inactive members (withdrawals) - customers who became inactive
  const inactiveCustomers = await prisma.customer.findMany({
    where: {
      globalStatus: "memberInactive",
      ...(isAllBranches
        ? { branchId: { in: branchIds } }
        : { branchId: selectedBranchId }),
    },
    select: {
      id: true,
      updatedAt: true,
    },
  });

  // ═══════════════════════════════════════════════════════════════════════════
  // AGGREGATE BY MONTH
  // ═══════════════════════════════════════════════════════════════════════════

  const getPeriod = (date: Date | null | undefined): string | null => {
    if (!date) return null;
    const y = date.getFullYear();
    const m = date.getMonth() + 1;
    return `${y}-${String(m).padStart(2, "0")}`;
  };

  const monthlyData = new Map<
    string,
    {
      trialDone: number;
      ticketBuyersNew: number;
      ticketBuyersRenewal: number;
      totalSalesAmount: number;
      expired: number;
      conductMinutes: number;
      attendedVisits: number;
      activeMembers: number;
      withdrawals: number;
    }
  >();

  // Initialize all periods
  for (const p of periodsToShow) {
    monthlyData.set(p.period, {
      trialDone: 0,
      ticketBuyersNew: 0,
      ticketBuyersRenewal: 0,
      totalSalesAmount: 0,
      expired: 0,
      conductMinutes: 0,
      attendedVisits: 0,
      activeMembers: 0,
      withdrawals: 0,
    });
  }

  // Aggregate trials
  for (const tr of trialReservations) {
    const period = getPeriod(tr.trialAt);
    if (!period) continue;
    const data = monthlyData.get(period);
    if (data) data.trialDone += 1;
  }

  // Aggregate sales
  for (const sale of sales) {
    const period = getPeriod(sale.date);
    if (!period) continue;
    const data = monthlyData.get(period);
    if (!data) continue;
    if (sale.saleType === "new") {
      data.ticketBuyersNew += 1;
    } else if (sale.saleType === "renewal") {
      data.ticketBuyersRenewal += 1;
    }
    data.totalSalesAmount += sale.finalPrice;
  }

  // Aggregate expired passes
  for (const pass of customerPasses) {
    const period = getPeriod(pass.expiresAt);
    if (!period) continue;
    const data = monthlyData.get(period);
    if (data) data.expired += 1;
  }

  // Aggregate conduct hours from ClassSession
  for (const session of classSessions) {
    const period = getPeriod(session.date);
    if (!period) continue;
    const data = monthlyData.get(period);
    if (!data) continue;
    // Calculate duration in minutes
    if (session.startTime && session.endTime) {
      const start = session.startTime;
      const end = session.endTime;
      const startMinutes = start.getHours() * 60 + start.getMinutes();
      const endMinutes = end.getHours() * 60 + end.getMinutes();
      const durationMinutes = Math.max(0, endMinutes - startMinutes);
      data.conductMinutes += durationMinutes;
    } else {
      // Default 60 minutes per session
      data.conductMinutes += 60;
    }
  }

  // Aggregate attended visits
  for (const booking of sessionBookings) {
    const period = getPeriod(booking.session.date);
    if (!period) continue;
    const data = monthlyData.get(period);
    if (data) data.attendedVisits += 1;
  }

  // Calculate active members per month (customers with active pass during that month)
  for (const p of periodsToShow) {
    const data = monthlyData.get(p.period);
    if (!data) continue;

    const uniqueActiveCustomers = new Set<string>();
    for (const pass of activePasses) {
      const passStart = pass.startedAt;
      const passEnd = pass.expiresAt ?? new Date(2099, 11, 31);

      // Check if pass was active during this month
      if (passStart <= p.endDate && passEnd >= p.startDate) {
        uniqueActiveCustomers.add(pass.customerId);
      }
    }
    data.activeMembers = uniqueActiveCustomers.size;
  }

  // Distribute inactive customers (withdrawals) - approximate by updatedAt month
  for (const customer of inactiveCustomers) {
    const period = getPeriod(customer.updatedAt);
    if (!period) continue;
    const data = monthlyData.get(period);
    if (data) data.withdrawals += 1;
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // BUILD MONTHLY KPI ARRAY
  // ═══════════════════════════════════════════════════════════════════════════

  const monthNameFmt = new Intl.DateTimeFormat(locale, { month: "short" });
  const monthly: MonthlyKpi[] = [];

  for (const p of periodsToShow) {
    const data = monthlyData.get(p.period);
    const hasData = Boolean(
      data &&
        (data.trialDone > 0 ||
          data.ticketBuyersNew > 0 ||
          data.ticketBuyersRenewal > 0 ||
          data.totalSalesAmount > 0 ||
          data.activeMembers > 0)
    );

    const trialDone = data?.trialDone ?? 0;
    const ticketBuyersNew = data?.ticketBuyersNew ?? 0;
    const ticketBuyersRenewal = data?.ticketBuyersRenewal ?? 0;
    const ticketBuyers = ticketBuyersNew + ticketBuyersRenewal;
    const ticketBuyRatePct =
      trialDone > 0 ? (ticketBuyers / trialDone) * 100 : null;
    const expired = data?.expired ?? 0;
    const conductHours = (data?.conductMinutes ?? 0) / 60;
    const activeMembers = data?.activeMembers ?? 0;
    const withdrawalsNotRenewed = data?.withdrawals ?? 0;
    const totalSalesAmount = data?.totalSalesAmount ?? 0;
    const attendedVisits = data?.attendedVisits ?? 0;

    const avgVisitsPerMonth =
      activeMembers > 0 ? attendedVisits / activeMembers : null;
    const customerUnitPrice =
      activeMembers > 0 ? totalSalesAmount / activeMembers : null;
    const oneSessionUnitPrice =
      conductHours > 0 ? totalSalesAmount / conductHours : null;

    const label = `${monthNameFmt.format(new Date(p.year, p.month - 1, 1))} '${String(p.year).slice(-2)}`;

    monthly.push({
      period: p.period,
      label,
      hasData,
      trialDone,
      ticketBuyersNew,
      ticketBuyersRenewal,
      ticketBuyers,
      ticketBuyRatePct,
      activeMembers,
      conductHours,
      withdrawalsNotRenewed,
      expired,
      avgVisitsPerMonth,
      customerUnitPrice,
      oneSessionUnitPrice,
      totalSalesAmount,
    });
  }

  const monthsWithData = monthly.filter((m) => m.hasData);
  const hasAnyDataInYear = monthsWithData.length > 0;

  // ═══════════════════════════════════════════════════════════════════════════
  // YEAR TOTALS
  // ═══════════════════════════════════════════════════════════════════════════

  const yearScore = {
    trialDone: monthsWithData.reduce((a, v) => a + v.trialDone, 0),
    ticketBuyersNew: monthsWithData.reduce((a, v) => a + v.ticketBuyersNew, 0),
    ticketBuyersRenewal: monthsWithData.reduce(
      (a, v) => a + v.ticketBuyersRenewal,
      0
    ),
    ticketBuyers: monthsWithData.reduce((a, v) => a + v.ticketBuyers, 0),
    ticketBuyRateNewPct: (() => {
      const totalTrials = monthsWithData.reduce((a, v) => a + v.trialDone, 0);
      const totalBuyers = monthsWithData.reduce((a, v) => a + v.ticketBuyers, 0);
      return totalTrials > 0 ? (totalBuyers / totalTrials) * 100 : null;
    })(),
    ticketBuyRateRenewalPct: (() => {
      const totalRenewal = monthsWithData.reduce(
        (a, v) => a + v.ticketBuyersRenewal,
        0
      );
      const totalWithdrawals = monthsWithData.reduce(
        (a, v) => a + v.withdrawalsNotRenewed,
        0
      );
      const denom = totalRenewal + totalWithdrawals;
      return denom > 0 ? (totalRenewal / denom) * 100 : null;
    })(),
    activeMembers: (() => {
      // Latest month's active members
      const latest = [...monthsWithData].reverse()[0];
      return latest?.activeMembers ?? 0;
    })(),
    conductHours: monthsWithData.reduce((a, v) => a + v.conductHours, 0),
    withdrawalsNotRenewed: monthsWithData.reduce(
      (a, v) => a + v.withdrawalsNotRenewed,
      0
    ),
    expired: monthsWithData.reduce((a, v) => a + v.expired, 0),
    totalSalesAmount: monthsWithData.reduce((a, v) => a + v.totalSalesAmount, 0),
    avgVisitsPerMonth: averageNonNull(
      monthsWithData.map((m) => m.avgVisitsPerMonth)
    ),
    customerUnitPrice: (() => {
      const totalSales = monthsWithData.reduce(
        (a, v) => a + v.totalSalesAmount,
        0
      );
      const latestActive = [...monthsWithData].reverse()[0]?.activeMembers ?? 0;
      return latestActive > 0 ? totalSales / latestActive : null;
    })(),
    oneSessionUnitPrice: (() => {
      const totalSales = monthsWithData.reduce(
        (a, v) => a + v.totalSalesAmount,
        0
      );
      const totalConduct = monthsWithData.reduce((a, v) => a + v.conductHours, 0);
      return totalConduct > 0 ? totalSales / totalConduct : null;
    })(),
  };

  return (
    <div>
      <PageTitle
        title={t(locale, "page.kpi.title")}
        description={`${t(locale, "page.kpi.desc")} · ${isAllBranches ? t(locale, "kpi.allBranches") : (selectedBranch?.code ?? selectedBranch?.name ?? "Store")} · ${rangeLabel}`}
      />

      <div className="mb-4 rounded-lg bg-white/50 p-4 shadow-sm backdrop-blur">
        <AutoRefreshQueryForm action="/kpi" className="flex flex-wrap items-end gap-3">
          <label className="block">
            <div className="text-xs text-slate-600">
              {t(locale, "kpi.period")}
            </div>
            <select
              name="fy"
              defaultValue={String(fiscalYearEnd)}
              className="soft-select mt-1"
            >
              {(fyOptions.length ? fyOptions : [fiscalYearEnd]).map((fy) => (
                <option key={fy} value={String(fy)}>
                  {fiscalRangeLabel(locale, fy)}
                </option>
              ))}
            </select>
          </label>

          <label className="block">
            <div className="text-xs text-slate-600">
              {t(locale, "table.branch")}
            </div>
            <select
              name="branchId"
              defaultValue={selectedBranchId ?? ""}
              disabled={Boolean(scopedBranchId)}
              className="soft-select mt-1"
            >
              {!scopedBranchId && (
                <option value={ALL_BRANCHES}>
                  {t(locale, "kpi.allBranches")}
                </option>
              )}
              {branches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.code ?? b.name}
                </option>
              ))}
            </select>
          </label>
        </AutoRefreshQueryForm>

        {/* KPI Total */}
        <div className="mt-4">
          <table className="w-full border-separate border-spacing-0 text-sm">
            <thead>
              <tr className="soft-thead text-left text-xs font-semibold uppercase tracking-wide">
                <th className="soft-th min-w-[180px]">
                  {isAllBranches
                    ? `${t(locale, "kpi.total")} (${rangeLabel})`
                    : selectedBranch
                      ? `${selectedBranch.code ?? selectedBranch.name} · ${t(locale, "kpi.total")} (${rangeLabel})`
                      : `Store · ${t(locale, "kpi.total")} (${rangeLabel})`}
                </th>
                <th className="soft-th" title="Trial reservation yang sudah done">
                  {t(locale, "kpi.trialBookingDone")}
                </th>
                <th
                  className="soft-th"
                  title="Pembelian tiket (New + Renewal)"
                >
                  {t(locale, "kpi.ticketBuyersNewRenew")}
                </th>
                <th className="soft-th" title="Pembelian tiket renewal">
                  {t(locale, "kpi.renewal")}
                </th>
                <th className="soft-th" title="Ticket Buyers ÷ Trial Done">
                  {t(locale, "kpi.ticketBuyRate")}
                </th>
                <th
                  className="soft-th"
                  title="Renewal ÷ (Renewal + Withdrawals)"
                >
                  {t(locale, "kpi.ticketBuyRateRenewal")}
                </th>
                <th className="soft-th" title="Member aktif (bulan terakhir)">
                  {t(locale, "kpi.membershipActive")}
                </th>
                <th className="soft-th" title="Total jam sesi (ClassSession)">
                  {t(locale, "kpi.sessionConduct")}
                </th>
                <th className="soft-th" title="Member inactive (withdrawals)">
                  {t(locale, "kpi.withdrawalsNotRenewed")}
                </th>
                <th className="soft-th" title="Visits ÷ Active Members">
                  {t(locale, "kpi.avgVisitsPerMonth")}
                </th>
                <th className="soft-th" title="Total Sales ÷ Active Members">
                  {t(locale, "kpi.customerUnitPrice")}
                </th>
                <th className="soft-th" title="Total Sales ÷ Conduct Hours">
                  {t(locale, "kpi.oneSessionUnitPrice")}
                </th>
                <th className="soft-th" title="Total sales amount">
                  {t(locale, "kpi.monthlySales")}
                </th>
              </tr>
            </thead>
            <tbody>
              <tr className="bg-white/60">
                <td className="soft-td font-semibold text-slate-900">
                  {t(locale, "kpi.score")}
                </td>
                <td className="soft-td">
                  {hasAnyDataInYear
                    ? numberFormatInt.format(yearScore.trialDone)
                    : "—"}
                </td>
                <td className="soft-td">
                  {hasAnyDataInYear
                    ? numberFormatInt.format(yearScore.ticketBuyers)
                    : "—"}
                </td>
                <td className="soft-td">
                  {hasAnyDataInYear
                    ? numberFormatInt.format(yearScore.ticketBuyersRenewal)
                    : "—"}
                </td>
                <td className="soft-td">
                  {!hasAnyDataInYear || yearScore.ticketBuyRateNewPct == null
                    ? "—"
                    : `${numberFormatPct.format(yearScore.ticketBuyRateNewPct)}%`}
                </td>
                <td className="soft-td">
                  {!hasAnyDataInYear || yearScore.ticketBuyRateRenewalPct == null
                    ? "—"
                    : `${numberFormatPct.format(yearScore.ticketBuyRateRenewalPct)}%`}
                </td>
                <td className="soft-td">
                  {hasAnyDataInYear
                    ? numberFormatInt.format(yearScore.activeMembers)
                    : "—"}
                </td>
                <td className="soft-td">
                  {hasAnyDataInYear
                    ? numberFormat1Dec.format(yearScore.conductHours)
                    : "—"}
                </td>
                <td className="soft-td">
                  {hasAnyDataInYear
                    ? numberFormatInt.format(yearScore.withdrawalsNotRenewed)
                    : "—"}
                </td>
                <td className="soft-td">
                  {!hasAnyDataInYear || yearScore.avgVisitsPerMonth == null
                    ? "—"
                    : numberFormat1Dec.format(yearScore.avgVisitsPerMonth)}
                </td>
                <td className="soft-td">
                  {!hasAnyDataInYear || yearScore.customerUnitPrice == null
                    ? "—"
                    : currencyIdr.format(Math.round(yearScore.customerUnitPrice))}
                </td>
                <td className="soft-td">
                  {!hasAnyDataInYear || yearScore.oneSessionUnitPrice == null
                    ? "—"
                    : currencyIdr.format(
                        Math.round(yearScore.oneSessionUnitPrice)
                      )}
                </td>
                <td className="soft-td">
                  {hasAnyDataInYear
                    ? currencyIdr.format(Math.round(yearScore.totalSalesAmount))
                    : "—"}
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        {/* Monthly KPI table */}
        <div className="mt-6">
          <table className="w-full border-separate border-spacing-0 text-sm">
            <thead>
              <tr className="soft-thead text-left text-xs font-semibold uppercase tracking-wide">
                <th className="soft-th sticky left-0 z-10 min-w-[260px]">
                  {t(locale, "kpi.monthly")} ({rangeLabel})
                </th>
                {monthly.map((m) => (
                  <th key={m.period} className="soft-th text-right">
                    {m.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {(
                [
                  {
                    label: "Trial Booking (Done)",
                    fmt: (v: MonthlyKpi) =>
                      v.hasData ? numberFormatInt.format(v.trialDone) : "—",
                  },
                  {
                    label: "Ticket Buyers (New+Renew)",
                    fmt: (v: MonthlyKpi) =>
                      v.hasData ? numberFormatInt.format(v.ticketBuyers) : "—",
                  },
                  {
                    label: "Ticket Buy Rate",
                    fmt: (v: MonthlyKpi) =>
                      !v.hasData || v.ticketBuyRatePct == null
                        ? "—"
                        : `${numberFormatPct.format(v.ticketBuyRatePct)}%`,
                  },
                  {
                    label: "Expired",
                    fmt: (v: MonthlyKpi) =>
                      v.hasData ? numberFormatInt.format(v.expired) : "—",
                  },
                  {
                    label: "Renewal",
                    fmt: (v: MonthlyKpi) =>
                      v.hasData
                        ? numberFormatInt.format(v.ticketBuyersRenewal)
                        : "—",
                  },
                  {
                    label: "Non Renewal",
                    fmt: (v: MonthlyKpi) =>
                      v.hasData
                        ? numberFormatInt.format(v.withdrawalsNotRenewed)
                        : "—",
                  },
                ] as const
              ).map((row) => (
                <tr key={row.label} className="bg-white/60">
                  <td className="soft-td sticky left-0 z-10 bg-[rgba(255,255,255,0.85)] font-medium text-slate-900 backdrop-blur">
                    {row.label}
                  </td>
                  {monthly.map((m) => (
                    <td
                      key={m.period}
                      className="soft-td text-right text-slate-700"
                    >
                      {row.fmt(m)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="mt-3 text-xs text-slate-600">
          All KPI metrics are calculated from transactional data: Trial Done
          from TrialReservation (status=done), Ticket Buyers from Sale
          (new/renewal), Active Members from CustomerPass, Conduct Hours from
          ClassSession, Visits from SessionBooking (attended), and Withdrawals
          from Customer (globalStatus=memberInactive).
        </div>
      </div>
    </div>
  );
}

import { PageTitle } from "@/components/PageTitle";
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
  fyEndYear: number,
): Array<{ period: string; label: string; month: number; year: number }> {
  // Oct (fyEndYear-1) .. Sep (fyEndYear)
  const out: Array<{ period: string; label: string; month: number; year: number }> = [];
  for (let i = 0; i < 12; i++) {
    const year = i < 3 ? fyEndYear - 1 : fyEndYear;
    const month = i < 3 ? 10 + i : i - 2; // 10,11,12 then 1..9
    const period = `${year}-${String(month).padStart(2, "0")}`;
    out.push({ period, label: period, month, year });
  }
  return out;
}

type BranchRow = { id: string; name: string; code: string | null };

const ALL_BRANCHES = "__all__";

type MonthlyKpi = {
  period: string; // YYYY-MM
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

function weightedAverage(
  rows: Array<{ weight: number; value: number | null | undefined }>,
): number | null {
  let weighted = 0;
  let weights = 0;
  for (const r of rows) {
    if (r.value == null) continue;
    if (!r.weight) continue;
    weighted += r.value * r.weight;
    weights += r.weight;
  }
  if (!weights) return null;
  return weighted / weights;
}

function averageNonNull(
  values: Array<number | null | undefined>,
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

function isPrismaMissingColumnError(e: unknown): boolean {
  if (!e || typeof e !== "object") return false;
  const maybe = e as { code?: unknown };
  return maybe.code === "P2022";
}

export const dynamic = "force-dynamic";

type BusinessKpiSnapshotRow = {
  branchId: string | null;
  period: string;
  trialDone: number;
  ticketBuyersNew: number;
  ticketBuyersRenew: number;
  activeMembers: number;
  conductHours: number;
  withdrawalsNotRenewed: number;
  expired: number;
  totalSalesAmount: number;
  ticketBuyRateNew: number | null;
  averageVisitsPerMonth: number | null;
  customerUnitPrice: number | null;
  oneSessionUnitPrice: number | null;
};

type BusinessKpiTargetRow = {
  branchId: string;
  period: string;
  trialDone: number;
  ticketBuyers: number;
  ticketBuyRatePct: number;
  activeMembers: number;
  conductHours: number;
  withdrawalsNotRenewed: number;
  avgVisitsPerMonth: number;
  customerUnitPrice: number;
  oneSessionUnitPrice: number;
};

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
  const debugParam = typeof sp.debug === "string" ? sp.debug : undefined;
  const showDebug =
    debugParam === "1" && (role === "admin" || role === "management");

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

  const baseWhere = isAllBranches
    ? { branchId: { in: branchIds } }
    : { branchId: selectedBranchId ?? undefined };

  const availablePeriodsSnap = await prisma.businessKpiSnapshot.findMany({
    where: baseWhere,
    select: { period: true },
    distinct: ["period"],
    take: 50_000,
  });

  const fyEndYearsInData = new Set<number>();
  for (const row of availablePeriodsSnap) {
    const match = row.period.match(/^(\d{4})-(\d{2})$/);
    if (!match) continue;
    const y = Number(match[1]);
    const m = Number(match[2]);
    if (!Number.isFinite(y) || !Number.isFinite(m)) continue;
    if (m < 1 || m > 12) continue;
    const fyEnd = m >= 10 ? y + 1 : y;
    if (fyEnd >= 2000 && fyEnd <= 3000) fyEndYearsInData.add(fyEnd);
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
  const periodList = periodsToShow.map((p) => p.period);
  const rangeLabel = fiscalRangeLabel(locale, fiscalYearEnd);

  const snapshotsInYear: BusinessKpiSnapshotRow[] = await (async () => {
    const where = {
      ...baseWhere,
      period: { in: periodList },
    };

    try {
      const rows = await prisma.businessKpiSnapshot.findMany({
        where,
        select: {
          branchId: true,
          period: true,
          trialDone: true,
          ticketBuyersNew: true,
          ticketBuyersRenew: true,
          activeMembers: true,
          conductHours: true,
          withdrawalsNotRenewed: true,
          expired: true,
          totalSalesAmount: true,
          ticketBuyRateNew: true,
          averageVisitsPerMonth: true,
          customerUnitPrice: true,
          oneSessionUnitPrice: true,
        },
        take: 50_000,
      });
      return rows as BusinessKpiSnapshotRow[];
    } catch (e: unknown) {
      // If the DB is behind the Prisma schema (e.g. column missing), retry with a smaller select.
      if (!isPrismaMissingColumnError(e)) throw e;
    }

    try {
      const rows = await prisma.businessKpiSnapshot.findMany({
        where,
        select: {
          branchId: true,
          period: true,
          trialDone: true,
          ticketBuyersNew: true,
          ticketBuyersRenew: true,
          activeMembers: true,
          conductHours: true,
          withdrawalsNotRenewed: true,
          totalSalesAmount: true,
          ticketBuyRateNew: true,
          averageVisitsPerMonth: true,
          customerUnitPrice: true,
          oneSessionUnitPrice: true,
        },
        take: 50_000,
      });
      return rows.map((r) => ({
        ...r,
        expired: 0,
      })) as BusinessKpiSnapshotRow[];
    } catch (e: unknown) {
      if (!isPrismaMissingColumnError(e)) throw e;
    }

    const rows = await prisma.businessKpiSnapshot.findMany({
      where,
      select: {
        branchId: true,
        period: true,
        trialDone: true,
        ticketBuyersNew: true,
        ticketBuyersRenew: true,
        activeMembers: true,
        conductHours: true,
        withdrawalsNotRenewed: true,
        totalSalesAmount: true,
      },
      take: 50_000,
    });
    return rows.map((r) => ({
      ...r,
      expired: 0,
      ticketBuyRateNew: null,
      averageVisitsPerMonth: null,
      customerUnitPrice: null,
      oneSessionUnitPrice: null,
    })) as BusinessKpiSnapshotRow[];
  })();

  const debugFoundPeriods = showDebug
    ? Array.from(new Set(snapshotsInYear.map((s) => s.period))).sort()
    : [];


  const snapByPeriod = new Map<string, BusinessKpiSnapshotRow>();

  if (!isAllBranches) {
    for (const s of snapshotsInYear) snapByPeriod.set(s.period, s);
  } else {
    const snapBuckets = new Map<string, (typeof snapshotsInYear)[number][]>();
    for (const s of snapshotsInYear) {
      const arr = snapBuckets.get(s.period) ?? [];
      arr.push(s);
      snapBuckets.set(s.period, arr);
    }

    for (const [period, rows] of snapBuckets.entries()) {
      const trialDone = rows.reduce((a, r) => a + (r.trialDone ?? 0), 0);
      const ticketBuyersNew = rows.reduce(
        (a, r) => a + (r.ticketBuyersNew ?? 0),
        0,
      );
      const ticketBuyersRenew = rows.reduce(
        (a, r) => a + (r.ticketBuyersRenew ?? 0),
        0,
      );
      const ticketBuyRateNew = averageNonNull(
        rows.map((r) => r.ticketBuyRateNew ?? null),
      );
      const expired = rows.reduce((a, r) => a + (r.expired ?? 0), 0);
      const activeMembers = rows.reduce((a, r) => a + (r.activeMembers ?? 0), 0);
      const conductHours = rows.reduce((a, r) => a + (r.conductHours ?? 0), 0);
      const withdrawalsNotRenewed = rows.reduce(
        (a, r) => a + (r.withdrawalsNotRenewed ?? 0),
        0,
      );
      const totalSalesAmount = rows.reduce(
        (a, r) => a + (r.totalSalesAmount ?? 0),
        0,
      );

      const avgVisitsPerMonth = weightedAverage(
        rows.map((r) => ({
          weight: r.activeMembers ?? 0,
          value: r.averageVisitsPerMonth,
        })),
      );
      const customerUnitPrice = weightedAverage(
        rows.map((r) => ({
          weight: r.activeMembers ?? 0,
          value: r.customerUnitPrice,
        })),
      );
      const oneSessionUnitPrice = weightedAverage(
        rows.map((r) => ({
          weight: r.conductHours ?? 0,
          value: r.oneSessionUnitPrice,
        })),
      );

      snapByPeriod.set(period, {
        branchId: null,
        period,
        trialDone,
        ticketBuyersNew,
        ticketBuyersRenew,
        activeMembers,
        conductHours,
        withdrawalsNotRenewed,
        expired,
        totalSalesAmount,
        ticketBuyRateNew,
        averageVisitsPerMonth: avgVisitsPerMonth,
        customerUnitPrice,
        oneSessionUnitPrice,
      });
    }
  }

  const monthly: MonthlyKpi[] = [];

  const monthNameFmt = new Intl.DateTimeFormat(locale, { month: "short" });

  for (const p of periodsToShow) {
    const period = p.period;
    const snap = snapByPeriod.get(period);
    const hasData = Boolean(snap);

    const trialDone = snap?.trialDone ?? 0;
    // ticketBuyersNew from Excel is actually the TOTAL (New+Renew combined)
    const ticketBuyersTotal = snap?.ticketBuyersNew ?? 0;
    const ticketBuyersRenewal = snap?.ticketBuyersRenew ?? 0;
    // ticketBuyers = total from Excel (already combined)
    const ticketBuyers = ticketBuyersTotal;
    // Static-from-Excel: use stored value only (no fallback computation)
    const ticketBuyRatePct =
      snap?.ticketBuyRateNew == null ? null : snap.ticketBuyRateNew * 100;
    const expired = snap?.expired ?? 0;

    const label = `${monthNameFmt.format(new Date(p.year, p.month - 1, 1))} '${String(p.year).slice(-2)}`;

    monthly.push({
      period,
      label,
      hasData,
      trialDone,
      ticketBuyersNew: ticketBuyersTotal, // Excel value is actually total (New+Renew)
      ticketBuyersRenewal,
      ticketBuyers,
      ticketBuyRatePct,
      activeMembers: snap?.activeMembers ?? 0,
      conductHours: snap?.conductHours ?? 0,
      withdrawalsNotRenewed: snap?.withdrawalsNotRenewed ?? 0,
      expired,
      avgVisitsPerMonth: snap?.averageVisitsPerMonth ?? null,
      customerUnitPrice: snap?.customerUnitPrice ?? null,
      oneSessionUnitPrice: snap?.oneSessionUnitPrice ?? null,
      totalSalesAmount: snap?.totalSalesAmount ?? 0,
    });
  }

  const monthsWithData = monthly.filter((m) => m.hasData);
  const hasAnyDataInYear = monthsWithData.length > 0;

  const targetsInYear: BusinessKpiTargetRow[] = await (async () => {
    if (!periodList.length) return [];

    if (isAllBranches) {
      const rows = await prisma.businessKpiTarget.findMany({
        where: {
          period: { in: periodList },
          ...(scopedBranchId ? { branchId: scopedBranchId } : {}),
        },
        select: {
          branchId: true,
          period: true,
          trialDone: true,
          ticketBuyers: true,
          ticketBuyRatePct: true,
          activeMembers: true,
          conductHours: true,
          withdrawalsNotRenewed: true,
          avgVisitsPerMonth: true,
          customerUnitPrice: true,
          oneSessionUnitPrice: true,
        },
      });
      return rows as BusinessKpiTargetRow[];
    }

    if (!selectedBranchId) return [];
    const rows = await prisma.businessKpiTarget.findMany({
      where: {
        branchId: selectedBranchId,
        period: { in: periodList },
      },
      select: {
        branchId: true,
        period: true,
        trialDone: true,
        ticketBuyers: true,
        ticketBuyRatePct: true,
        activeMembers: true,
        conductHours: true,
        withdrawalsNotRenewed: true,
        avgVisitsPerMonth: true,
        customerUnitPrice: true,
        oneSessionUnitPrice: true,
      },
    });
    return rows as BusinessKpiTargetRow[];
  })();

  const targetAggByPeriod = new Map<
    string,
    {
      period: string;
      trialDone: number;
      ticketBuyers: number;
      activeMembers: number;
      conductHours: number;
      withdrawalsNotRenewed: number;
      ticketBuyRatePctSum: number;
      avgVisitsPerMonthSum: number;
      customerUnitPriceSum: number;
      oneSessionUnitPriceSum: number;
      avgCount: number;
    }
  >();

  for (const r of targetsInYear) {
    const prev = targetAggByPeriod.get(r.period);
    if (!prev) {
      targetAggByPeriod.set(r.period, {
        period: r.period,
        trialDone: r.trialDone,
        ticketBuyers: r.ticketBuyers,
        activeMembers: r.activeMembers,
        conductHours: r.conductHours,
        withdrawalsNotRenewed: r.withdrawalsNotRenewed,
        ticketBuyRatePctSum: r.ticketBuyRatePct,
        avgVisitsPerMonthSum: r.avgVisitsPerMonth,
        customerUnitPriceSum: r.customerUnitPrice,
        oneSessionUnitPriceSum: r.oneSessionUnitPrice,
        avgCount: 1,
      });
      continue;
    }

    targetAggByPeriod.set(r.period, {
      period: r.period,
      trialDone: prev.trialDone + r.trialDone,
      ticketBuyers: prev.ticketBuyers + r.ticketBuyers,
      activeMembers: prev.activeMembers + r.activeMembers,
      conductHours: prev.conductHours + r.conductHours,
      withdrawalsNotRenewed: prev.withdrawalsNotRenewed + r.withdrawalsNotRenewed,
      ticketBuyRatePctSum: prev.ticketBuyRatePctSum + r.ticketBuyRatePct,
      avgVisitsPerMonthSum: prev.avgVisitsPerMonthSum + r.avgVisitsPerMonth,
      customerUnitPriceSum: prev.customerUnitPriceSum + r.customerUnitPrice,
      oneSessionUnitPriceSum: prev.oneSessionUnitPriceSum + r.oneSessionUnitPrice,
      avgCount: prev.avgCount + 1,
    });
  }

  const targetByPeriod = new Map<string, Omit<BusinessKpiTargetRow, "branchId">>();
  for (const [period, agg] of targetAggByPeriod.entries()) {
    const denom = agg.avgCount || 1;
    targetByPeriod.set(period, {
      period,
      trialDone: agg.trialDone,
      ticketBuyers: agg.ticketBuyers,
      // For all-branches we average target rates/averages across branches per month.
      ticketBuyRatePct: agg.ticketBuyRatePctSum / denom,
      activeMembers: agg.activeMembers,
      conductHours: agg.conductHours,
      withdrawalsNotRenewed: agg.withdrawalsNotRenewed,
      avgVisitsPerMonth: agg.avgVisitsPerMonthSum / denom,
      customerUnitPrice: agg.customerUnitPriceSum / denom,
      oneSessionUnitPrice: agg.oneSessionUnitPriceSum / denom,
    });
  }

  const monthsWithTarget = periodsToShow
    .map((p) => targetByPeriod.get(p.period))
    .filter(Boolean) as Array<Omit<BusinessKpiTargetRow, "branchId">>;
  const hasAnyTargetInYear = monthsWithTarget.length > 0;

  const yearTarget = {
    trialDone: monthsWithTarget.reduce((a, v) => a + v.trialDone, 0),
    ticketBuyers: monthsWithTarget.reduce((a, v) => a + v.ticketBuyers, 0),
    // Renewal target not stored
    ticketBuyersRenewal: null as number | null,
    ticketBuyRateNewPct: averageNonNull(monthsWithTarget.map((m) => m.ticketBuyRatePct)),
    // Renewal rate target not stored
    ticketBuyRateRenewalPct: null as number | null,
    activeMembers: (() => {
      const latest = [...monthsWithTarget].reverse()[0];
      return latest?.activeMembers ?? 0;
    })(),
    conductHours: monthsWithTarget.reduce((a, v) => a + v.conductHours, 0),
    withdrawalsNotRenewed: monthsWithTarget.reduce(
      (a, v) => a + v.withdrawalsNotRenewed,
      0,
    ),
    avgVisitsPerMonth: averageNonNull(monthsWithTarget.map((m) => m.avgVisitsPerMonth)),
    customerUnitPrice: averageNonNull(monthsWithTarget.map((m) => m.customerUnitPrice)),
    oneSessionUnitPrice: averageNonNull(monthsWithTarget.map((m) => m.oneSessionUnitPrice)),
    totalSalesAmount: null as number | null,
  };

  const yearScore = {
    trialDone: monthsWithData.reduce((a, v) => a + v.trialDone, 0),
    ticketBuyersNew: monthsWithData.reduce((a, v) => a + v.ticketBuyersNew, 0),
    ticketBuyersRenewal: monthsWithData.reduce(
      (a, v) => a + v.ticketBuyersRenewal,
      0,
    ),
    ticketBuyers: monthsWithData.reduce((a, v) => a + v.ticketBuyers, 0),
    // Display-only from Excel: do not re-derive rates from other columns.
    ticketBuyRatePct: averageNonNull(monthsWithData.map((m) => m.ticketBuyRatePct)),
    ticketBuyRateNewPct: averageNonNull(
      monthsWithData.map((m) => m.ticketBuyRatePct),
    ),
    // Not provided as an explicit KPI row in the Excel; keep blank for now.
    ticketBuyRateRenewalPct: null,
    activeMembers: (() => {
      // Membership is a point-in-time figure; for totals we show latest month.
      const latest = [...monthsWithData].reverse()[0];
      return latest?.activeMembers ?? 0;
    })(),
    conductHours: monthsWithData.reduce((a, v) => a + v.conductHours, 0),
    withdrawalsNotRenewed: monthsWithData.reduce(
      (a, v) => a + v.withdrawalsNotRenewed,
      0,
    ),
    expired: monthsWithData.reduce((a, v) => a + v.expired, 0),
    totalSalesAmount: monthsWithData.reduce((a, v) => a + v.totalSalesAmount, 0),
    avgVisitsPerMonth: averageNonNull(
      monthsWithData.map((m) => m.avgVisitsPerMonth),
    ),
    customerUnitPrice: averageNonNull(
      monthsWithData.map((m) => m.customerUnitPrice),
    ),
    oneSessionUnitPrice: averageNonNull(
      monthsWithData.map((m) => m.oneSessionUnitPrice),
    ),
  };

  // KPI Total follows the sheet convention: Score, Target, Gap.
  // Score uses imported snapshot values; Target uses BusinessKpiTarget.

  return (
    <div>
      <PageTitle
        title={t(locale, "page.kpi.title")}
        description={`${t(locale, "page.kpi.desc")} · ${isAllBranches ? "All Branches" : (selectedBranch?.code ?? selectedBranch?.name ?? "Store")} · ${rangeLabel}`}
      />

      <div className="soft-panel">
        <form
          action="/kpi"
          method="get"
          className="flex flex-wrap items-end gap-3"
        >
          <label className="block">
            <span className="text-xs text-slate-600">KPI Period</span>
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
            <span className="text-xs text-slate-600">Branch</span>
            <select
              name="branchId"
              defaultValue={selectedBranchId ?? ""}
              disabled={Boolean(scopedBranchId)}
              className="soft-select mt-1"
            >
              {!scopedBranchId && (
                <option value={ALL_BRANCHES}>All Branches</option>
              )}
              {branches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.code ?? b.name}
                </option>
              ))}
            </select>
          </label>

          <button type="submit" className="btn-primary">
            Refresh
          </button>
        </form>

        {showDebug && (
          <div className="mt-3 rounded-md border border-slate-200 bg-slate-50 p-3 text-xs text-slate-700">
            <div className="font-semibold">Debug</div>
            <div>selectedBranchId: {selectedBranchId ?? "(null)"}</div>
            <div>isAllBranches: {String(isAllBranches)}</div>
            <div>
              FY: {String(fiscalYearEnd)} · periodsToShow: {periodList.length} (
              {periodList[0]} … {periodList[periodList.length - 1]})
            </div>
            <div>
              availablePeriods (baseWhere): {availablePeriodsSnap.length} ·
              snapshotsInYear (after period filter): {snapshotsInYear.length}
            </div>
            <div>
              foundPeriodsInYear: {debugFoundPeriods.length}
              {debugFoundPeriods.length
                ? ` (${debugFoundPeriods[0]} … ${debugFoundPeriods[debugFoundPeriods.length - 1]})`
                : ""}
            </div>
            <div className="mt-1 text-slate-500">
              Tip: if foundPeriodsInYear is 0, the import likely wrote different
              branchId or period format, or to a different DB URL/mode.
            </div>
          </div>
        )}

        {/* KPI Total */}
        <div className="soft-table-wrap mt-4">
          <table className="w-full border-separate border-spacing-0 text-sm">
            <thead>
              <tr className="soft-thead text-left text-xs font-semibold tracking-wide uppercase">
                <th
                  className="soft-th min-w-[180px]"
                  title="Score diambil dari hasil import Excel. Target diambil dari Business KPI Target. Gap = Score - Target."
                >
                  {isAllBranches
                    ? `Total (${rangeLabel})`
                    : selectedBranch
                      ? `${selectedBranch.code ?? selectedBranch.name} · Total (${rangeLabel})`
                      : `Store · Total (${rangeLabel})`}
                </th>
                <th
                  className="soft-th"
                  title="Trial reservation yang sudah dijalankan (Trial Done)"
                >
                  Trial Booking (Done)
                </th>
                <th
                  className="soft-th"
                  title="Total pembelian tiket setelah trial (New + Renewal)"
                >
                  Ticket Buyers (New+Renew)
                </th>
                <th className="soft-th" title="Pembelian tiket renewal">
                  Renewal
                </th>
                <th className="soft-th" title="Ticket Buyers ÷ Trial Done">
                  Ticket Buy Rate
                </th>
                <th className="soft-th" title="Renewal ÷ target renewal">
                  Ticket Buy Rate – Renewal
                </th>
                <th
                  className="soft-th"
                  title="Jumlah member aktif (bulan terakhir di rentang)"
                >
                  Membership (Active)
                </th>
                <th
                  className="soft-th"
                  title="Total sesi terlaksana (1 sesi = 1 jam)"
                >
                  Session / Conduct
                </th>
                <th
                  className="soft-th"
                  title="Member yang tidak renewal (Not Renewed)"
                >
                  Withdrawals / Not Renewed
                </th>
                <th
                  className="soft-th"
                  title="Conduct ÷ Active Member"
                >
                  Average visits / month
                </th>
                <th
                  className="soft-th"
                  title="Total sales ÷ Active Member"
                >
                  Customer unit price
                </th>
                <th
                  className="soft-th"
                  title="Total sales ÷ Conduct"
                >
                  One-session unit price
                </th>
                <th className="soft-th" title="Total sales per cabang">
                  Monthly Sales
                </th>
              </tr>
            </thead>
            <tbody>
              <tr className="bg-white/60">
                <td className="soft-td font-semibold text-slate-900">Score</td>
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
                    : currencyIdr.format(Math.round(yearScore.oneSessionUnitPrice))}
                </td>
                <td className="soft-td">
                  {hasAnyDataInYear
                    ? currencyIdr.format(Math.round(yearScore.totalSalesAmount))
                    : "—"}
                </td>
              </tr>

              <tr className="bg-white/60">
                <td className="soft-td font-semibold text-slate-900">Target</td>
                <td className="soft-td">
                  {hasAnyTargetInYear
                    ? numberFormatInt.format(yearTarget.trialDone)
                    : "—"}
                </td>
                <td className="soft-td">
                  {hasAnyTargetInYear
                    ? numberFormatInt.format(yearTarget.ticketBuyers)
                    : "—"}
                </td>
                <td className="soft-td">—</td>
                <td className="soft-td">
                  {!hasAnyTargetInYear || yearTarget.ticketBuyRateNewPct == null
                    ? "—"
                    : `${numberFormatPct.format(yearTarget.ticketBuyRateNewPct)}%`}
                </td>
                <td className="soft-td">—</td>
                <td className="soft-td">
                  {hasAnyTargetInYear
                    ? numberFormatInt.format(yearTarget.activeMembers)
                    : "—"}
                </td>
                <td className="soft-td">
                  {hasAnyTargetInYear
                    ? numberFormat1Dec.format(yearTarget.conductHours)
                    : "—"}
                </td>
                <td className="soft-td">
                  {hasAnyTargetInYear
                    ? numberFormatInt.format(yearTarget.withdrawalsNotRenewed)
                    : "—"}
                </td>
                <td className="soft-td">
                  {!hasAnyTargetInYear || yearTarget.avgVisitsPerMonth == null
                    ? "—"
                    : numberFormat1Dec.format(yearTarget.avgVisitsPerMonth)}
                </td>
                <td className="soft-td">
                  {!hasAnyTargetInYear || yearTarget.customerUnitPrice == null
                    ? "—"
                    : currencyIdr.format(Math.round(yearTarget.customerUnitPrice))}
                </td>
                <td className="soft-td">
                  {!hasAnyTargetInYear || yearTarget.oneSessionUnitPrice == null
                    ? "—"
                    : currencyIdr.format(Math.round(yearTarget.oneSessionUnitPrice))}
                </td>
                <td className="soft-td">—</td>
              </tr>

              <tr className="bg-white/60">
                <td className="soft-td font-semibold text-slate-900">Gap</td>
                <td className="soft-td">
                  {!hasAnyDataInYear || !hasAnyTargetInYear
                    ? "—"
                    : numberFormatInt.format(yearScore.trialDone - yearTarget.trialDone)}
                </td>
                <td className="soft-td">
                  {!hasAnyDataInYear || !hasAnyTargetInYear
                    ? "—"
                    : numberFormatInt.format(yearScore.ticketBuyers - yearTarget.ticketBuyers)}
                </td>
                <td className="soft-td">—</td>
                <td className="soft-td">
                  {!hasAnyDataInYear ||
                  !hasAnyTargetInYear ||
                  yearScore.ticketBuyRateNewPct == null ||
                  yearTarget.ticketBuyRateNewPct == null
                    ? "—"
                    : `${numberFormatPct.format(yearScore.ticketBuyRateNewPct - yearTarget.ticketBuyRateNewPct)}%`}
                </td>
                <td className="soft-td">—</td>
                <td className="soft-td">
                  {!hasAnyDataInYear || !hasAnyTargetInYear
                    ? "—"
                    : numberFormatInt.format(yearScore.activeMembers - yearTarget.activeMembers)}
                </td>
                <td className="soft-td">
                  {!hasAnyDataInYear || !hasAnyTargetInYear
                    ? "—"
                    : numberFormat1Dec.format(yearScore.conductHours - yearTarget.conductHours)}
                </td>
                <td className="soft-td">
                  {!hasAnyDataInYear || !hasAnyTargetInYear
                    ? "—"
                    : numberFormatInt.format(
                        yearScore.withdrawalsNotRenewed -
                          yearTarget.withdrawalsNotRenewed,
                      )}
                </td>
                <td className="soft-td">
                  {!hasAnyDataInYear ||
                  !hasAnyTargetInYear ||
                  yearScore.avgVisitsPerMonth == null ||
                  yearTarget.avgVisitsPerMonth == null
                    ? "—"
                    : numberFormat1Dec.format(
                        yearScore.avgVisitsPerMonth - yearTarget.avgVisitsPerMonth,
                      )}
                </td>
                <td className="soft-td">
                  {!hasAnyDataInYear ||
                  !hasAnyTargetInYear ||
                  yearScore.customerUnitPrice == null ||
                  yearTarget.customerUnitPrice == null
                    ? "—"
                    : currencyIdr.format(
                        Math.round(yearScore.customerUnitPrice - yearTarget.customerUnitPrice),
                      )}
                </td>
                <td className="soft-td">
                  {!hasAnyDataInYear ||
                  !hasAnyTargetInYear ||
                  yearScore.oneSessionUnitPrice == null ||
                  yearTarget.oneSessionUnitPrice == null
                    ? "—"
                    : currencyIdr.format(
                        Math.round(
                          yearScore.oneSessionUnitPrice - yearTarget.oneSessionUnitPrice,
                        ),
                      )}
                </td>
                <td className="soft-td">—</td>
              </tr>
            </tbody>
          </table>
        </div>

        {/* Monthly KPI table */}
        <div className="soft-table-wrap mt-6">
          <table className="w-full border-separate border-spacing-0 text-sm">
            <thead>
              <tr className="soft-thead text-left text-xs font-semibold tracking-wide uppercase">
                <th className="soft-th sticky left-0 z-10 min-w-[260px]">
                  Monthly ({rangeLabel})
                </th>
                {monthly.map((m) => (
                  <th key={m.period} className="soft-th text-right">
                    {m.label}
                  </th>
                ))}
                <th className="soft-th text-right">Total</th>
              </tr>
            </thead>
            <tbody>
              {(
                [
                  {
                    label: "Trial Booking (Done)",
                    fmt: (v: MonthlyKpi) =>
                      v.hasData ? numberFormatInt.format(v.trialDone) : "—",
                    total: numberFormatInt.format(
                      monthsWithData.reduce((a, v) => a + v.trialDone, 0),
                    ),
                  },
                  {
                    label: "Ticket Buyers (New+Renew)",
                    fmt: (v: MonthlyKpi) =>
                      v.hasData ? numberFormatInt.format(v.ticketBuyers) : "—",
                    total: numberFormatInt.format(
                      monthsWithData.reduce((a, v) => a + v.ticketBuyers, 0),
                    ),
                  },
                  {
                    label: "Ticket Buy Rate",
                    fmt: (v: MonthlyKpi) =>
                      !v.hasData || v.ticketBuyRatePct == null
                        ? "—"
                        : `${numberFormatPct.format(v.ticketBuyRatePct)}%`,
                    total: (() => {
                      const p = averageNonNull(
                        monthsWithData.map((m) => m.ticketBuyRatePct),
                      );
                      return p == null ? "—" : `${numberFormatPct.format(p)}%`;
                    })(),
                  },
                  {
                    label: "Expired",
                    fmt: (v: MonthlyKpi) =>
                      v.hasData ? numberFormatInt.format(v.expired) : "—",
                    total: numberFormatInt.format(
                      monthsWithData.reduce((a, v) => a + v.expired, 0),
                    ),
                  },
                  {
                    label: "Renewal",
                    fmt: (v: MonthlyKpi) =>
                      v.hasData
                        ? numberFormatInt.format(v.ticketBuyersRenewal)
                        : "—",
                    total: numberFormatInt.format(
                      monthsWithData.reduce((a, v) => a + v.ticketBuyersRenewal, 0),
                    ),
                  },
                  {
                    label: "Non Renewal",
                    fmt: (v: MonthlyKpi) =>
                      v.hasData
                        ? numberFormatInt.format(v.withdrawalsNotRenewed)
                        : "—",
                    total: numberFormatInt.format(
                      monthsWithData.reduce((a, v) => a + v.withdrawalsNotRenewed, 0),
                    ),
                  },
                ] as const
              ).map((row) => (
                <tr key={row.label} className="bg-white/60">
                  <td className="soft-td sticky left-0 z-10 bg-[rgba(255,255,255,0.85)] font-medium text-slate-900 backdrop-blur">
                    {row.label}
                  </td>
                  {monthly.map((m) => (
                    <td key={m.period} className="soft-td text-right text-slate-700">
                      {row.fmt(m)}
                    </td>
                  ))}
                  <td className="soft-td text-right font-semibold text-slate-900">
                    {row.total}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="mt-3 text-xs text-slate-600">
          Notes: Ticket Buyers counts customers who bought a non-trial package
          (paid) in the month. Expired/Renewal/Non Renewal are read from the
          imported Excel KPI snapshot rows. Renewal uses snapshot Ticket Buyers
          (Renewal). Non Renewal uses snapshot Withdrawals (Not Renewed).
        </div>
      </div>
    </div>
  );
}

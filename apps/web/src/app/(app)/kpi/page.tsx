import { PageTitle } from "@/components/PageTitle";
import { prisma } from "@/lib/db";
import { getBranchId, getRole } from "@/lib/auth";
import { getLocale, t } from "@/lib/i18n";

function parseMonthParam(value: string | undefined): {
  year: number;
  month: number;
} {
  // Expect YYYY-MM
  if (!value) {
    const now = new Date();
    return { year: now.getFullYear(), month: now.getMonth() + 1 };
  }
  const match = value.match(/^(\d{4})-(\d{2})$/);
  if (!match) {
    const now = new Date();
    return { year: now.getFullYear(), month: now.getMonth() + 1 };
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  if (
    !Number.isFinite(year) ||
    !Number.isFinite(month) ||
    month < 1 ||
    month > 12
  ) {
    const now = new Date();
    return { year: now.getFullYear(), month: now.getMonth() + 1 };
  }
  return { year, month };
}

function pct(n: number, d: number): number | null {
  if (!d) return null;
  return (n / d) * 100;
}

type BranchRow = { id: string; name: string; code: string | null };

type MonthlyKpi = {
  month: number; // 1-12
  trialDone: number;
  ticketBuyers: number;
  ticketBuyRatePct: number | null;
  activeMembers: number;
  conductHours: number;
  withdrawalsNotRenewed: number;
  avgVisitsPerMonth: number | null;
  customerUnitPrice: number | null;
  oneSessionUnitPrice: number | null;
  totalSalesAmount: number;
};

type MonthlyTarget = {
  month: number; // 1-12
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

function clampMonth(m: number): number {
  if (m < 1) return 1;
  if (m > 12) return 12;
  return m;
}

function fmtGapClass(value: number | null, higherIsBetter = true): string {
  if (value == null) return "text-slate-600";
  if (value === 0) return "text-slate-600";

  const isGood = higherIsBetter ? value > 0 : value < 0;
  return isGood ? "text-emerald-600" : "text-red-600";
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
  const monthParam = typeof sp.month === "string" ? sp.month : undefined;
  const { year, month } = parseMonthParam(monthParam);
  const monthLabel = `${String(year)}-${String(month).padStart(2, "0")}`;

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
    (branchParam && branches.some((b) => b.id === branchParam)
      ? branchParam
      : (branches[0]?.id ?? null));
  const selectedBranch = selectedBranchId
    ? (branches.find((b) => b.id === selectedBranchId) ?? null)
    : null;

  const periodPrefix = `${year}-`;

  const [snapshotsInYear, targetsInYear] = await Promise.all([
    prisma.businessKpiSnapshot.findMany({
      where: {
        branchId: selectedBranchId ?? undefined,
        period: { startsWith: periodPrefix },
      },
      select: {
        period: true,
        trialDone: true,
        ticketBuyersNew: true,
        ticketBuyersRenew: true,
        activeMembers: true,
        conductHours: true,
        withdrawalsNotRenewed: true,
        totalSalesAmount: true,
        averageVisitsPerMonth: true,
        customerUnitPrice: true,
        oneSessionUnitPrice: true,
      },
      take: 50_000,
    }),
    prisma.businessKpiTarget.findMany({
      where: {
        branchId: selectedBranchId ?? "",
        period: { startsWith: periodPrefix },
      },
      select: {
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
      take: 50_000,
    }),
  ]);

  const snapByPeriod = new Map(snapshotsInYear.map((s) => [s.period, s]));
  const targetByPeriod = new Map(targetsInYear.map((t) => [t.period, t]));

  const monthly: MonthlyKpi[] = [];
  const monthlyTargets: MonthlyTarget[] = [];

  for (let m = 1; m <= 12; m += 1) {
    const period = `${year}-${String(m).padStart(2, "0")}`;
    const snap = snapByPeriod.get(period);
    const target = targetByPeriod.get(period);

    const trialDone = snap?.trialDone ?? 0;
    const ticketBuyers = (snap?.ticketBuyersNew ?? 0) + (snap?.ticketBuyersRenew ?? 0);
    const ticketBuyRatePct = pct(ticketBuyers, trialDone);

    monthly.push({
      month: m,
      trialDone,
      ticketBuyers,
      ticketBuyRatePct,
      activeMembers: snap?.activeMembers ?? 0,
      conductHours: snap?.conductHours ?? 0,
      withdrawalsNotRenewed: snap?.withdrawalsNotRenewed ?? 0,
      avgVisitsPerMonth: snap?.averageVisitsPerMonth ?? null,
      customerUnitPrice: snap?.customerUnitPrice ?? null,
      oneSessionUnitPrice: snap?.oneSessionUnitPrice ?? null,
      totalSalesAmount: snap?.totalSalesAmount ?? 0,
    });

    monthlyTargets.push({
      month: m,
      trialDone: target?.trialDone ?? 0,
      ticketBuyers: target?.ticketBuyers ?? 0,
      ticketBuyRatePct: target?.ticketBuyRatePct ?? 0,
      activeMembers: target?.activeMembers ?? 0,
      conductHours: target?.conductHours ?? 0,
      withdrawalsNotRenewed: target?.withdrawalsNotRenewed ?? 0,
      avgVisitsPerMonth: target?.avgVisitsPerMonth ?? 0,
      customerUnitPrice: target?.customerUnitPrice ?? 0,
      oneSessionUnitPrice: target?.oneSessionUnitPrice ?? 0,
    });
  }

  const summaryMonth = clampMonth(month);
  const summary = monthly[summaryMonth - 1];
  const targetSummary = monthlyTargets[summaryMonth - 1];

  const gap = {
    trialDone: summary.trialDone - targetSummary.trialDone,
    ticketBuyers: summary.ticketBuyers - targetSummary.ticketBuyers,
    ticketBuyRatePct: (summary.ticketBuyRatePct ?? 0) - targetSummary.ticketBuyRatePct,
    activeMembers: summary.activeMembers - targetSummary.activeMembers,
    conductHours: summary.conductHours - targetSummary.conductHours,
    withdrawalsNotRenewed:
      summary.withdrawalsNotRenewed - targetSummary.withdrawalsNotRenewed,
    avgVisitsPerMonth:
      (summary.avgVisitsPerMonth ?? 0) - targetSummary.avgVisitsPerMonth,
    customerUnitPrice:
      (summary.customerUnitPrice ?? 0) - targetSummary.customerUnitPrice,
    oneSessionUnitPrice:
      (summary.oneSessionUnitPrice ?? 0) - targetSummary.oneSessionUnitPrice,
  };

  return (
    <div>
      <PageTitle
        title={t(locale, "page.kpi.title")}
        description={`${t(locale, "page.kpi.desc")} · ${monthLabel}`}
      />

      <div className="soft-panel">
        <form
          action="/kpi"
          method="get"
          className="flex flex-wrap items-end gap-3"
        >
          <label className="block">
            <span className="text-xs text-slate-600">Month</span>
            <input
              type="month"
              name="month"
              defaultValue={monthLabel}
              className="soft-input mt-1"
            />
          </label>

          <label className="block">
            <span className="text-xs text-slate-600">Branch</span>
            <select
              name="branchId"
              defaultValue={selectedBranchId ?? ""}
              disabled={Boolean(scopedBranchId)}
              className="soft-select mt-1"
            >
              {branches.map((b) => (
                <option key={b.id} value={b.id}>
                  {(b.code ? `${b.code} — ` : "") + b.name}
                </option>
              ))}
            </select>
          </label>

          <button type="submit" className="btn-primary">
            Refresh
          </button>
        </form>

        {/* KPI Total (Score / Target / Gap) */}
        <div className="soft-table-wrap mt-4">
          <table className="w-full border-separate border-spacing-0 text-sm">
            <thead>
              <tr className="soft-thead text-left text-xs font-semibold tracking-wide uppercase">
                <th className="soft-th min-w-[180px]">
                  {selectedBranch
                    ? `${selectedBranch.code ?? ""} ${selectedBranch.name}`.trim()
                    : "Store"}
                </th>
                <th className="soft-th">Trial Booking</th>
                <th className="soft-th">Ticket Buyers</th>
                <th className="soft-th">Ticket Buy Rate</th>
                <th className="soft-th">Membership</th>
                <th className="soft-th">Session</th>
                <th className="soft-th">Withdrawals</th>
                <th className="soft-th">Avg visits / month</th>
                <th className="soft-th">Customer unit price</th>
                <th className="soft-th">One-session unit price</th>
              </tr>
            </thead>
            <tbody>
              <tr className="bg-white/60">
                <td className="soft-td font-semibold text-slate-900">
                  Score
                </td>
                <td className="soft-td">{summary.trialDone}</td>
                <td className="soft-td">{summary.ticketBuyers}</td>
                <td className="soft-td">
                  {summary.ticketBuyRatePct == null
                    ? "—"
                    : `${numberFormatPct.format(summary.ticketBuyRatePct)}%`}
                </td>
                <td className="soft-td">{summary.activeMembers}</td>
                <td className="soft-td">
                  {numberFormat1Dec.format(summary.conductHours)}
                </td>
                <td className="soft-td">{summary.withdrawalsNotRenewed}</td>
                <td className="soft-td">
                  {summary.avgVisitsPerMonth == null
                    ? "—"
                    : summary.avgVisitsPerMonth.toFixed(1)}
                </td>
                <td className="soft-td">
                  {summary.customerUnitPrice == null
                    ? "—"
                    : currencyIdr.format(Math.round(summary.customerUnitPrice))}
                </td>
                <td className="soft-td">
                  {summary.oneSessionUnitPrice == null
                    ? "—"
                    : currencyIdr.format(
                        Math.round(summary.oneSessionUnitPrice),
                      )}
                </td>
              </tr>

              <tr className="bg-slate-50/40">
                <td className="soft-td font-semibold text-slate-700">
                  Target
                </td>
                <td className="soft-td">{targetSummary.trialDone}</td>
                <td className="soft-td">{targetSummary.ticketBuyers}</td>
                <td className="soft-td">
                  {numberFormatPct.format(targetSummary.ticketBuyRatePct)}%
                </td>
                <td className="soft-td">{targetSummary.activeMembers}</td>
                <td className="soft-td">{targetSummary.conductHours}</td>
                <td className="soft-td">{targetSummary.withdrawalsNotRenewed}</td>
                <td className="soft-td">
                  {targetSummary.avgVisitsPerMonth.toFixed(1)}
                </td>
                <td className="soft-td">
                  {currencyIdr.format(targetSummary.customerUnitPrice)}
                </td>
                <td className="soft-td">
                  {currencyIdr.format(targetSummary.oneSessionUnitPrice)}
                </td>
              </tr>

              <tr className="bg-white/60">
                <td className="soft-td font-semibold text-slate-700">
                  Gap
                </td>
                <td
                  className={`soft-td ${fmtGapClass(gap.trialDone)}`}
                >
                  {gap.trialDone}
                </td>
                <td
                  className={`soft-td ${fmtGapClass(gap.ticketBuyers)}`}
                >
                  {gap.ticketBuyers}
                </td>
                <td
                  className={`soft-td ${fmtGapClass(gap.ticketBuyRatePct)}`}
                >
                  {numberFormatPct.format(gap.ticketBuyRatePct)}%
                </td>
                <td
                  className={`soft-td ${fmtGapClass(gap.activeMembers)}`}
                >
                  {gap.activeMembers}
                </td>
                <td
                  className={`soft-td ${fmtGapClass(gap.conductHours)}`}
                >
                  {numberFormat1Dec.format(gap.conductHours)}
                </td>
                <td
                  className={`soft-td ${fmtGapClass(gap.withdrawalsNotRenewed, false)}`}
                >
                  {gap.withdrawalsNotRenewed}
                </td>
                <td
                  className={`soft-td ${fmtGapClass(gap.avgVisitsPerMonth)}`}
                >
                  {numberFormat1Dec.format(gap.avgVisitsPerMonth)}
                </td>
                <td
                  className={`soft-td ${fmtGapClass(gap.customerUnitPrice)}`}
                >
                  {currencyIdr.format(Math.round(gap.customerUnitPrice))}
                </td>
                <td
                  className={`soft-td ${fmtGapClass(gap.oneSessionUnitPrice)}`}
                >
                  {currencyIdr.format(Math.round(gap.oneSessionUnitPrice))}
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        {/* Monthly KPI table */}
        <div className="soft-table-wrap mt-6">
          <table className="w-full border-separate border-spacing-0 text-sm">
            <thead>
              <tr className="soft-thead text-left text-xs font-semibold tracking-wide uppercase">
                <th className="soft-th sticky left-0 z-10 min-w-[260px] bg-slate-900/90 backdrop-blur">
                  Monthly ({year})
                </th>
                {monthly.map((m) => (
                  <th
                    key={m.month}
                    className="soft-th text-right"
                  >
                    {m.month}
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
                    fmt: (v: MonthlyKpi) => String(v.trialDone),
                    total: numberFormatInt.format(
                      monthly.reduce((a, v) => a + v.trialDone, 0),
                    ),
                  },
                  {
                    label: "Ticket Buyers (New + Renew)",
                    fmt: (v: MonthlyKpi) => String(v.ticketBuyers),
                    total: numberFormatInt.format(
                      monthly.reduce((a, v) => a + v.ticketBuyers, 0),
                    ),
                  },
                  {
                    label: "Ticket Buy Rate",
                    fmt: (v: MonthlyKpi) =>
                      v.ticketBuyRatePct == null
                        ? "—"
                        : `${numberFormatPct.format(v.ticketBuyRatePct)}%`,
                    total: (() => {
                      const totalBuyers = monthly.reduce(
                        (a, v) => a + v.ticketBuyers,
                        0,
                      );
                      const totalTrials = monthly.reduce(
                        (a, v) => a + v.trialDone,
                        0,
                      );
                      const p = pct(totalBuyers, totalTrials);
                      return p == null ? "—" : `${numberFormatPct.format(p)}%`;
                    })(),
                  },
                  {
                    label: "Membership (Active)",
                    fmt: (v: MonthlyKpi) => String(v.activeMembers),
                    total: "—",
                  },
                  {
                    label: "Session (Hours)",
                    fmt: (v: MonthlyKpi) =>
                      numberFormat1Dec.format(v.conductHours),
                    total: numberFormat1Dec.format(
                      monthly.reduce((a, v) => a + v.conductHours, 0),
                    ),
                  },
                  {
                    label: "Withdrawals (Not Renewed)",
                    fmt: (v: MonthlyKpi) => String(v.withdrawalsNotRenewed),
                    total: numberFormatInt.format(
                      monthly.reduce((a, v) => a + v.withdrawalsNotRenewed, 0),
                    ),
                  },
                  {
                    label: "Average visits / month",
                    fmt: (v: MonthlyKpi) =>
                      v.avgVisitsPerMonth == null
                        ? "—"
                        : numberFormat1Dec.format(v.avgVisitsPerMonth),
                    total: "—",
                  },
                  {
                    label: "Customer unit price",
                    fmt: (v: MonthlyKpi) =>
                      v.customerUnitPrice == null
                        ? "—"
                        : currencyIdr.format(Math.round(v.customerUnitPrice)),
                    total: (() => {
                      const totalSales = monthly.reduce(
                        (a, v) => a + v.totalSalesAmount,
                        0,
                      );
                      const lastMembers =
                        monthly[monthly.length - 1]?.activeMembers ?? 0;
                      return lastMembers
                        ? currencyIdr.format(
                            Math.round(totalSales / lastMembers),
                          )
                        : "—";
                    })(),
                  },
                  {
                    label: "One-session unit price",
                    fmt: (v: MonthlyKpi) =>
                      v.oneSessionUnitPrice == null
                        ? "—"
                        : currencyIdr.format(Math.round(v.oneSessionUnitPrice)),
                    total: "—",
                  },
                ] as const
              ).map((row) => (
                <tr key={row.label} className="bg-white/60">
                  <td className="soft-td sticky left-0 z-10 bg-[rgba(255,255,255,0.85)] font-medium text-slate-900 backdrop-blur">
                    {row.label}
                  </td>
                  {monthly.map((m) => (
                    <td
                      key={m.month}
                      className="soft-td text-right text-slate-700"
                    >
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
          (paid) in the month. Membership (Active) is computed from Membership
          records active as-of month end.
        </div>
      </div>
    </div>
  );
}

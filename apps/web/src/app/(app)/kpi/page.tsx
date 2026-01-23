import { PageTitle } from "@/components/PageTitle";
import { prisma } from "@/lib/db";
import { getBranchId, getRole } from "@/lib/auth";
import { getLocale, t } from "@/lib/i18n";

type PassExpiryRow = {
  customerId: string;
  expiresAt: Date | null;
  sale: { branchId: string; package: { name: string } };
};

function parseMonthParam(value: string | undefined): { year: number; month: number } {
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
  if (!Number.isFinite(year) || !Number.isFinite(month) || month < 1 || month > 12) {
    const now = new Date();
    return { year: now.getFullYear(), month: now.getMonth() + 1 };
  }
  return { year, month };
}

function startOfMonthUtc(year: number, month: number): Date {
  const d = new Date(Date.UTC(year, month - 1, 1, 0, 0, 0, 0));
  return d;
}

function startOfNextMonthUtc(year: number, month: number): Date {
  const d = new Date(Date.UTC(year, month, 1, 0, 0, 0, 0));
  return d;
}

function pct(n: number, d: number): number | null {
  if (!d) return null;
  return (n / d) * 100;
}

function hoursBetween(startTime: Date, endTime: Date): number {
  const ms = endTime.getTime() - startTime.getTime();
  if (!Number.isFinite(ms) || ms <= 0) return 0;
  return ms / (1000 * 60 * 60);
}

type BranchRow = { id: string; name: string; code: string | null };

type KpiRow = {
  branch: string;
  trialDone: number;
  ticketBuyersNew: number;
  ticketBuyersRenewal: number;
  ticketBuyRateNewPct: number | null;
  ticketBuyRateRenewalPct: number | null;
  activeMembers: number;
  conductHours: number;
  withdrawalsNotRenewed: number;
  avgVisitsPerMonth: number | null;
  customerUnitPrice: number | null;
  oneSessionUnitPrice: number | null;
  totalSalesAmount: number;
};

export const dynamic = "force-dynamic";

export default async function KpiPage({
  searchParams,
}: {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}) {
  const locale = await getLocale();
  const numberFormatIntEn = new Intl.NumberFormat("en-US", {
    maximumFractionDigits: 0,
  });
  const role = await getRole();
  const branchId = await getBranchId();
  const scopedBranchId = role === "cs" && branchId ? branchId : null;
  const sp = searchParams ? await searchParams : {};
  const monthParam = typeof sp.month === "string" ? sp.month : undefined;
  const { year, month } = parseMonthParam(monthParam);
  const monthStart = startOfMonthUtc(year, month);
  const monthEndExclusive = startOfNextMonthUtc(year, month);
  const monthLabel = `${String(year)}-${String(month).padStart(2, "0")}`;

  const branches: BranchRow[] = await prisma.branch.findMany({
    where: { status: "active", ...(scopedBranchId ? { id: scopedBranchId } : {}) },
    orderBy: { name: "asc" },
    select: { id: true, name: true, code: true },
    take: 500,
  });

  const [
    trialsDoneInMonth,
    trialsDoneUpToMonthEnd,
    salesInMonth,
    activeMembersByBranch,
    membershipsNotRenewedInMonth,
    passesExpiringInMonth,
    attendedBookingsInMonth,
  ] = await Promise.all([
    prisma.trialReservation.findMany({
      where: {
        status: "done",
        ...(scopedBranchId ? { branchId: scopedBranchId } : {}),
        OR: [
          { trialAt: { gte: monthStart, lt: monthEndExclusive } },
          { trialAt: null, bookingDate: { gte: monthStart, lt: monthEndExclusive } },
        ],
      },
      select: { id: true, branchId: true },
    }),
    prisma.trialReservation.findMany({
      where: {
        status: "done",
        customerId: { not: null },
        OR: [{ trialAt: { lt: monthEndExclusive } }, { trialAt: null, bookingDate: { lt: monthEndExclusive } }],
      },
      select: { customerId: true, trialAt: true, bookingDate: true },
    }),
    prisma.sale.findMany({
      where: {
        date: { gte: monthStart, lt: monthEndExclusive },
        paymentStatus: "paid",
        ...(scopedBranchId ? { branchId: scopedBranchId } : {}),
      },
      select: {
        id: true,
        branchId: true,
        customerId: true,
        saleType: true,
        finalPrice: true,
        date: true,
        package: { select: { name: true } },
      },
      take: 50_000,
    }),
    prisma.customer.groupBy({
      by: ["branchId"],
      where: { globalStatus: "memberActive", ...(scopedBranchId ? { branchId: scopedBranchId } : {}) },
      _count: { _all: true },
    }),
    prisma.membership.findMany({
      where: {
        status: { in: ["withdrawn", "notRenewed"] },
        ...(scopedBranchId ? { branchId: scopedBranchId } : {}),
        OR: [
          { endedAt: { gte: monthStart, lt: monthEndExclusive } },
          { updatedAt: { gte: monthStart, lt: monthEndExclusive } },
        ],
      },
      select: { id: true, branchId: true },
      take: 50_000,
    }),
    (typeof (prisma as unknown as { customerPass?: unknown }).customerPass !== "undefined"
      ? prisma.customerPass.findMany({
          where: {
            expiresAt: { gte: monthStart, lt: monthEndExclusive },
            ...(scopedBranchId ? { sale: { branchId: scopedBranchId } } : {}),
          },
          select: {
            customerId: true,
            expiresAt: true,
            sale: { select: { branchId: true, package: { select: { name: true } } } },
          },
          take: 50_000,
        })
      : Promise.resolve([] as PassExpiryRow[])),
    prisma.sessionBooking.findMany({
      where: {
        status: "attended",
        session: {
          date: { gte: monthStart, lt: monthEndExclusive },
          ...(scopedBranchId ? { branchId: scopedBranchId } : {}),
        },
      },
      select: {
        id: true,
        customerId: true,
        session: { select: { branchId: true, startTime: true, endTime: true } },
      },
      take: 100_000,
    }),
  ]);

  // Earliest trial done per customer (used to determine "after trial" for ticket buyers new).
  const earliestTrialDoneAt = new Map<string, Date>();
  for (const tr of trialsDoneUpToMonthEnd) {
    const customerId = tr.customerId;
    if (!customerId) continue;
    const when = tr.trialAt ?? tr.bookingDate;
    const existing = earliestTrialDoneAt.get(customerId);
    if (!existing || when < existing) {
      earliestTrialDoneAt.set(customerId, when);
    }
  }

  const trialDoneCountByBranch = new Map<string, number>();
  for (const tr of trialsDoneInMonth) {
    const b = tr.branchId;
    if (!b) continue;
    trialDoneCountByBranch.set(b, (trialDoneCountByBranch.get(b) ?? 0) + 1);
  }

  const activeMembersCountByBranch = new Map<string, number>();
  for (const row of activeMembersByBranch) {
    const b = row.branchId;
    if (!b) continue;
    activeMembersCountByBranch.set(b, row._count._all);
  }

  const withdrawalsNotRenewedByBranch = new Map<string, number>();
  for (const m of membershipsNotRenewedInMonth) {
    const b = m.branchId;
    if (!b) continue;
    withdrawalsNotRenewedByBranch.set(b, (withdrawalsNotRenewedByBranch.get(b) ?? 0) + 1);
  }

  const totalSalesAmountByBranch = new Map<string, number>();
  const renewalCustomersByBranch = new Map<string, Set<string>>();
  const newTicketCustomersByBranch = new Map<string, Set<string>>();

  for (const s of salesInMonth) {
    const isTrial = s.package.name.toLowerCase().includes("trial");
    totalSalesAmountByBranch.set(s.branchId, (totalSalesAmountByBranch.get(s.branchId) ?? 0) + s.finalPrice);

    if (!isTrial && s.saleType === "renewal") {
      const set = renewalCustomersByBranch.get(s.branchId) ?? new Set<string>();
      set.add(s.customerId);
      renewalCustomersByBranch.set(s.branchId, set);
    }

    if (!isTrial && s.saleType === "new") {
      const trialAt = earliestTrialDoneAt.get(s.customerId);
      if (trialAt && trialAt <= s.date) {
        const set = newTicketCustomersByBranch.get(s.branchId) ?? new Set<string>();
        set.add(s.customerId);
        newTicketCustomersByBranch.set(s.branchId, set);
      }
    }
  }

  // Target renewal: customers whose (non-trial) pass expires this month.
  const targetRenewalCustomersByBranch = new Map<string, Set<string>>();
  for (const p of passesExpiringInMonth) {
    const isTrial = p.sale.package.name.toLowerCase().includes("trial");
    if (isTrial) continue;
    const b = p.sale.branchId;
    const set = targetRenewalCustomersByBranch.get(b) ?? new Set<string>();
    set.add(p.customerId);
    targetRenewalCustomersByBranch.set(b, set);
  }

  const conductHoursByBranch = new Map<string, number>();
  const conductVisitsByBranch = new Map<string, number>();
  for (const b of attendedBookingsInMonth) {
    const branchId = b.session.branchId;
    const hrs = hoursBetween(b.session.startTime, b.session.endTime);
    conductHoursByBranch.set(branchId, (conductHoursByBranch.get(branchId) ?? 0) + (hrs || 1));
    conductVisitsByBranch.set(branchId, (conductVisitsByBranch.get(branchId) ?? 0) + 1);
  }

  const rows: KpiRow[] = branches.map((b) => {
    const trialDone = trialDoneCountByBranch.get(b.id) ?? 0;
    const ticketBuyersNew = newTicketCustomersByBranch.get(b.id)?.size ?? 0;
    const ticketBuyersRenewal = renewalCustomersByBranch.get(b.id)?.size ?? 0;
    const targetRenewal = targetRenewalCustomersByBranch.get(b.id)?.size ?? 0;
    const activeMembers = activeMembersCountByBranch.get(b.id) ?? 0;
    const conductHours = Math.round((conductHoursByBranch.get(b.id) ?? 0) * 10) / 10;
    const conductVisits = conductVisitsByBranch.get(b.id) ?? 0;
    const withdrawalsNotRenewed = withdrawalsNotRenewedByBranch.get(b.id) ?? 0;
    const totalSalesAmount = totalSalesAmountByBranch.get(b.id) ?? 0;

    const ticketBuyRateNewPct = pct(ticketBuyersNew, trialDone);
    const ticketBuyRateRenewalPct = pct(ticketBuyersRenewal, targetRenewal);
    const avgVisitsPerMonth = activeMembers ? conductVisits / activeMembers : null;
    const customerUnitPrice = activeMembers ? totalSalesAmount / activeMembers : null;
    const oneSessionUnitPrice = conductVisits ? totalSalesAmount / conductVisits : null;

    return {
      branch: `${b.code ?? ""} ${b.name}`.trim(),
      trialDone,
      ticketBuyersNew,
      ticketBuyersRenewal,
      ticketBuyRateNewPct,
      ticketBuyRateRenewalPct,
      activeMembers,
      conductHours,
      withdrawalsNotRenewed,
      avgVisitsPerMonth,
      customerUnitPrice,
      oneSessionUnitPrice,
      totalSalesAmount,
    };
  });

  const overall = rows.reduce<KpiRow>(
    (acc, r) => {
      acc.trialDone += r.trialDone;
      acc.ticketBuyersNew += r.ticketBuyersNew;
      acc.ticketBuyersRenewal += r.ticketBuyersRenewal;
      acc.activeMembers += r.activeMembers;
      acc.conductHours += r.conductHours;
      acc.withdrawalsNotRenewed += r.withdrawalsNotRenewed;
      acc.totalSalesAmount += r.totalSalesAmount;
      return acc;
    },
    {
      branch: "ALL",
      trialDone: 0,
      ticketBuyersNew: 0,
      ticketBuyersRenewal: 0,
      ticketBuyRateNewPct: null,
      ticketBuyRateRenewalPct: null,
      activeMembers: 0,
      conductHours: 0,
      withdrawalsNotRenewed: 0,
      avgVisitsPerMonth: null,
      customerUnitPrice: null,
      oneSessionUnitPrice: null,
      totalSalesAmount: 0,
    },
  );

  overall.ticketBuyRateNewPct = pct(overall.ticketBuyersNew, overall.trialDone);
  // For overall renewal rate, compute from raw sets to avoid "sum of rates".
  const overallRenewalCustomers = new Set<string>();
  for (const set of renewalCustomersByBranch.values()) for (const id of set) overallRenewalCustomers.add(id);
  const overallTargetRenewalCustomers = new Set<string>();
  for (const set of targetRenewalCustomersByBranch.values()) for (const id of set) overallTargetRenewalCustomers.add(id);
  overall.ticketBuyersRenewal = overallRenewalCustomers.size;
  overall.ticketBuyRateRenewalPct = pct(overall.ticketBuyersRenewal, overallTargetRenewalCustomers.size);
  overall.avgVisitsPerMonth = overall.activeMembers ? (attendedBookingsInMonth.length / overall.activeMembers) : null;
  overall.customerUnitPrice = overall.activeMembers ? overall.totalSalesAmount / overall.activeMembers : null;
  overall.oneSessionUnitPrice = attendedBookingsInMonth.length ? overall.totalSalesAmount / attendedBookingsInMonth.length : null;

  return (
    <div>
      <PageTitle
        title={t(locale, "page.kpi.title")}
        description={`${t(locale, "page.kpi.desc")} · ${monthLabel}`}
      />

      <div className="rounded-lg border border-zinc-200 bg-white p-4">
        <form action="/kpi" method="get" className="flex flex-wrap items-end gap-3">
          <label className="block">
            <span className="text-xs text-zinc-600">Month</span>
            <input
              type="month"
              name="month"
              defaultValue={monthLabel}
              className="mt-1 rounded-md border border-zinc-200 bg-white px-3 py-2 text-sm"
            />
          </label>
          <button
            type="submit"
            className="rounded-md bg-zinc-900 px-4 py-2 text-sm font-medium text-white"
          >
            Refresh
          </button>
        </form>

        <div className="mt-4 overflow-x-auto rounded-lg border border-zinc-200">
          <table className="w-full border-separate border-spacing-0">
            <thead>
              <tr className="text-left text-xs text-zinc-600">
                <th className="border-b border-zinc-200 px-3 py-2">Branch</th>
                <th className="border-b border-zinc-200 px-3 py-2">Trial Done</th>
                <th className="border-b border-zinc-200 px-3 py-2">Ticket Buyers (New)</th>
                <th className="border-b border-zinc-200 px-3 py-2">Ticket Buyers (Renewal)</th>
                <th className="border-b border-zinc-200 px-3 py-2">Buy Rate (New)</th>
                <th className="border-b border-zinc-200 px-3 py-2">Buy Rate (Renewal)</th>
                <th className="border-b border-zinc-200 px-3 py-2">Active Members</th>
                <th className="border-b border-zinc-200 px-3 py-2">Conduct (hrs)</th>
                <th className="border-b border-zinc-200 px-3 py-2">Withdraw/Not Renew</th>
                <th className="border-b border-zinc-200 px-3 py-2">Avg Visits / Month</th>
                <th className="border-b border-zinc-200 px-3 py-2">Customer Unit Price</th>
                <th className="border-b border-zinc-200 px-3 py-2">One-session Unit Price</th>
                <th className="border-b border-zinc-200 px-3 py-2">Monthly Sales</th>
              </tr>
            </thead>
            <tbody>
              {[overall, ...rows].map((r) => (
                <tr key={r.branch} className="text-sm">
                  <td className="border-b border-zinc-100 px-3 py-3 font-medium text-zinc-900">
                    {r.branch}
                  </td>
                  <td className="border-b border-zinc-100 px-3 py-3 text-zinc-700">{r.trialDone}</td>
                  <td className="border-b border-zinc-100 px-3 py-3 text-zinc-700">{r.ticketBuyersNew}</td>
                  <td className="border-b border-zinc-100 px-3 py-3 text-zinc-700">{r.ticketBuyersRenewal}</td>
                  <td className="border-b border-zinc-100 px-3 py-3 text-zinc-700">
                    {r.ticketBuyRateNewPct == null ? "—" : `${r.ticketBuyRateNewPct.toFixed(1)}%`}
                  </td>
                  <td className="border-b border-zinc-100 px-3 py-3 text-zinc-700">
                    {r.ticketBuyRateRenewalPct == null
                      ? "—"
                      : `${r.ticketBuyRateRenewalPct.toFixed(1)}%`}
                  </td>
                  <td className="border-b border-zinc-100 px-3 py-3 text-zinc-700">{r.activeMembers}</td>
                  <td className="border-b border-zinc-100 px-3 py-3 text-zinc-700">{r.conductHours.toFixed(1)}</td>
                  <td className="border-b border-zinc-100 px-3 py-3 text-zinc-700">{r.withdrawalsNotRenewed}</td>
                  <td className="border-b border-zinc-100 px-3 py-3 text-zinc-700">
                    {r.avgVisitsPerMonth == null ? "—" : r.avgVisitsPerMonth.toFixed(2)}
                  </td>
                  <td className="border-b border-zinc-100 px-3 py-3 text-zinc-700">
                    {r.customerUnitPrice == null
                      ? "—"
                      : numberFormatIntEn.format(Math.round(r.customerUnitPrice))}
                  </td>
                  <td className="border-b border-zinc-100 px-3 py-3 text-zinc-700">
                    {r.oneSessionUnitPrice == null
                      ? "—"
                      : numberFormatIntEn.format(Math.round(r.oneSessionUnitPrice))}
                  </td>
                  <td className="border-b border-zinc-100 px-3 py-3 text-zinc-700">
                    {numberFormatIntEn.format(r.totalSalesAmount)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="mt-3 text-xs text-zinc-500">
          Notes: Ticket Buyers (New) counts customers who bought a non-trial package in this month with a prior Trial Done. Buy Rate (Renewal) uses pass expiries in this month as the renewal target.
        </div>
      </div>
    </div>
  );
}

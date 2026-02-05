import { PageTitle } from "@/components/PageTitle";
import { AutoRefreshQueryForm } from "@/components/AutoRefreshQueryForm";
import { BranchPill } from "@/components/BranchPill";
import { prisma } from "@/lib/db";
import { getBranchId, getRole } from "@/lib/auth";
import { getLocale, t } from "@/lib/i18n";
import { upsertBusinessKpiYearTargetAction } from "./actions";
import Link from "next/link";
import { ConfirmingYearTargetForm } from "./ConfirmingYearTargetForm";
import { DownloadCsvButton } from "../../../components/DownloadCsvButton";

function parseFiscalYearEndParam(value: string | undefined): number {
  const now = new Date();
  // Calendar year: Jan-Dec of the same year
  const defaultYear = now.getFullYear();

  if (!value) return defaultYear;
  const year = Number(value);
  if (!Number.isFinite(year) || year < 2000 || year > 3000) {
    return defaultYear;
  }
  return Math.trunc(year);
}

function fiscalRangeLabel(locale: string, year: number): string {
  const monthFmt = new Intl.DateTimeFormat(locale, { month: "short" });
  const start = monthFmt.format(new Date(year, 0, 1)); // Jan
  const end = monthFmt.format(new Date(year, 11, 1)); // Dec
  return `${start} – ${end} ${year}`;
}

function fiscalPeriods(year: number): Array<{
  period: string;
  label: string;
  month: number;
  year: number;
  startDate: Date;
  endDate: Date;
}> {
  // Calendar year: Jan (month 1) .. Dec (month 12)
  const out: Array<{
    period: string;
    label: string;
    month: number;
    year: number;
    startDate: Date;
    endDate: Date;
  }> = [];
  for (let month = 1; month <= 12; month++) {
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
  ticketBuyRateNewPct: number | null; // Ticket new ÷ Trial Done
  ticketBuyRateRenewalPct: number | null; // Renewal ÷ Member inactive
  activeMembers: number;
  conductHours: number;
  withdrawalsNotRenewed: number;
  expired: number;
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
  const scopedBranchId =
    role === "cs" && branchId ? branchId : null;
  const isTrainerView = role === "trainer";
  const canSeeTrainerConduct =
    role === "trainer" || role === "admin" || role === "management" || role === "cs";
  const sp = searchParams ? await searchParams : {};
  const fyParam = typeof sp.fy === "string" ? sp.fy : undefined;
  const legacyYearParam = typeof sp.year === "string" ? sp.year : undefined;

  const branchParam = typeof sp.branchId === "string" ? sp.branchId : undefined;

  const trainerModeParam =
    typeof sp.trainerMode === "string" ? sp.trainerMode : undefined;

  const trainerMonthParam =
    typeof sp.trainerMonth === "string" ? sp.trainerMonth : undefined;

  const editYearTarget =
    typeof sp.editYearTarget === "string" ? sp.editYearTarget === "1" : false;

  const trainerMode: "branch" | "salary" =
    trainerModeParam === "salary" ? "salary" : "branch";
  const periodMode: "monthly" | "yearly" = isTrainerView ? "monthly" : "yearly";

  const buildKpiHref = (
    overrides: Record<string, string | null | undefined>,
  ): string => {
    const usp = new URLSearchParams();
    for (const [k, v] of Object.entries(sp)) {
      if (k === "period" || k === "month") continue;
      if (typeof v === "string" && v.length) usp.set(k, v);
    }
    for (const [k, v] of Object.entries(overrides)) {
      if (v == null) usp.delete(k);
      else usp.set(k, v);
    }
    const qs = usp.toString();
    return qs ? `/kpi?${qs}` : "/kpi";
  };

  const branches: BranchRow[] = await prisma.branch.findMany({
    where: {
      status: "active",
      ...(scopedBranchId ? { id: scopedBranchId } : {}),
    },
    orderBy: { name: "asc" },
    select: { id: true, name: true, code: true },
    take: 500,
  });

  const defaultBranchIdForRole =
    !scopedBranchId &&
    !branchParam &&
    role === "management" &&
    branches.length > 0
      ? branches[0].id
      : null;

  const selectedBranchId =
    scopedBranchId ??
    (branchParam === ALL_BRANCHES
      ? ALL_BRANCHES
      : branchParam && branches.some((b) => b.id === branchParam)
        ? branchParam
        : (defaultBranchIdForRole ?? ALL_BRANCHES));

  const isAllBranches =
    Boolean(!scopedBranchId) && selectedBranchId === ALL_BRANCHES;

  const selectedBranch =
    selectedBranchId && selectedBranchId !== ALL_BRANCHES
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
    // Generate calendar year options from min to max date
    const d = new Date(minDate);
    while (d <= maxDate) {
      const y = d.getFullYear();
      if (y >= 2000 && y <= 3000) fyEndYearsInData.add(y);
      d.setMonth(d.getMonth() + 1);
    }
    // Also add current year
    const nowYear = new Date().getFullYear();
    fyEndYearsInData.add(nowYear);
  } else {
    // No data, use current year
    const nowYear = new Date().getFullYear();
    fyEndYearsInData.add(nowYear);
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

  const canSeeYearTargetEdit = role === "admin" || role === "management";
  const canEditYearTarget =
    canSeeYearTargetEdit &&
    !isAllBranches &&
    Boolean(selectedBranchId) &&
    selectedBranchId !== ALL_BRANCHES;

  // Trainer KPI window (separate from FY table):
  // - branch mode: calendar month (1..end) or last 4 weeks
  // - salary mode: payroll month (16..15), optionally shown weekly within that payroll range
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  const clampToFy = (d: Date): Date => {
    if (d < fyStartDate) return new Date(fyStartDate);
    if (d > fyEndDate) return new Date(fyEndDate);
    return d;
  };

  const endOfMonth = (d: Date): Date => {
    const end = new Date(d.getFullYear(), d.getMonth() + 1, 0);
    end.setHours(23, 59, 59, 999);
    return end;
  };

  const startOfMonth = (d: Date): Date => {
    const start = new Date(d.getFullYear(), d.getMonth(), 1);
    start.setHours(0, 0, 0, 0);
    return start;
  };

  const parseYearMonth = (
    value: string | undefined,
  ): { year: number; monthIndex: number } | null => {
    if (!value) return null;
    const m = /^([0-9]{4})-([0-9]{2})$/.exec(value);
    if (!m) return null;
    const year = Number(m[1]);
    const month = Number(m[2]);
    if (!Number.isFinite(year) || !Number.isFinite(month)) return null;
    if (year < 2000 || year > 3000) return null;
    if (month < 1 || month > 12) return null;
    return { year, monthIndex: month - 1 };
  };

  const selectedTrainerMonth = (() => {
    const parsed = parseYearMonth(trainerMonthParam);
    if (parsed) return new Date(parsed.year, parsed.monthIndex, 1);
    return new Date(today.getFullYear(), today.getMonth(), 1);
  })();

  const trainerMonthValue = `${selectedTrainerMonth.getFullYear()}-${String(
    selectedTrainerMonth.getMonth() + 1,
  ).padStart(2, "0")}`;

  const payrollRangeForMonth = (
    monthDate: Date,
  ): { start: Date; end: Date; label: string } => {
    const y = monthDate.getFullYear();
    const mi = monthDate.getMonth();
    const start = new Date(y, mi - 1, 16);
    start.setHours(0, 0, 0, 0);
    const end = new Date(y, mi, 15);
    end.setHours(23, 59, 59, 999);
    const df = new Intl.DateTimeFormat(locale, {
      day: "2-digit",
      month: "short",
      year: "numeric",
    });
    return {
      start,
      end,
      label: `${df.format(start)} – ${df.format(end)} (Salary 16–15)`,
    };
  };

  const trainerWindow = (() => {
    if (trainerMode === "salary") {
      const { start, end, label } = payrollRangeForMonth(selectedTrainerMonth);
      return {
        start: clampToFy(start),
        end: clampToFy(end),
        label,
      };
    }

    const start = startOfMonth(selectedTrainerMonth);
    const end = endOfMonth(selectedTrainerMonth);
    const monthFmt = new Intl.DateTimeFormat(locale, {
      month: "long",
      year: "numeric",
    });
    return {
      start: clampToFy(start),
      end: clampToFy(end),
      label: `${monthFmt.format(selectedTrainerMonth)} (Calendar month)`,
    };
  })();

  // Trainer Conduct KPI should not be affected by the Company KPI branch filter.
  // For CS role, branches are already scoped to a single branch.
  const conductBranchIds = branchIds;
  const conductBranchFilter = { branchId: { in: conductBranchIds } };
  const conductBranchFilterNullable = {
    OR: [{ branchId: null }, { branchId: { in: conductBranchIds } }],
  };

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
    select: { trialAt: true, customerId: true },
  });

  // 2. Sales data - grouped by month
  const sales = await prisma.sale.findMany({
    where: {
      ...branchFilter,
      date: { gte: fyStartDate, lte: fyEndDate },
    },
    select: {
      date: true,
      customerId: true,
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

  const yearTarget =
    !isAllBranches &&
    selectedBranchId &&
    selectedBranchId !== ALL_BRANCHES &&
    // In Next.js dev, Prisma Client can become stale across HMR after `prisma generate`.
    // Guard to avoid crashing the whole app when a delegate is temporarily missing.
    prisma.businessKpiYearTarget
      ? await prisma.businessKpiYearTarget.findUnique({
          where: {
            branchId_fyEndYear: {
              branchId: selectedBranchId,
              fyEndYear: fiscalYearEnd,
            },
          },
        })
      : null;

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

  // 5b. ClassSession per trainer (for per-trainer KPI)
  const [trainerTrialReservations, trainerMemberReservations, trainerClassSessions] =
    await Promise.all([
      prisma.trialReservation.findMany({
        where: {
          ...conductBranchFilterNullable,
          trialAt: { gte: trainerWindow.start, lte: trainerWindow.end },
          status: "done",
          trainerId: { not: null },
        },
        select: {
          trainerId: true,
          trialType: true,
        },
        take: 200_000,
      }),
      prisma.memberReservation.findMany({
        where: {
          ...conductBranchFilter,
          date: { gte: trainerWindow.start, lte: trainerWindow.end },
          status: "done",
          trainerId: { not: null },
        },
        select: {
          trainerId: true,
          startTime: true,
          endTime: true,
        },
        take: 200_000,
      }),
      prisma.classSession.findMany({
        where: {
          ...conductBranchFilter,
          date: { gte: trainerWindow.start, lte: trainerWindow.end },
          status: "done",
          trainerId: { not: null },
        },
        select: {
          trainerId: true,
          startTime: true,
          endTime: true,
          kind: true,
        },
        take: 200_000,
      }),
    ]);

  const trainerIdSet = new Set<string>();
  for (const r of trainerTrialReservations) {
    if (r.trainerId) trainerIdSet.add(r.trainerId);
  }
  for (const r of trainerMemberReservations) {
    if (r.trainerId) trainerIdSet.add(r.trainerId);
  }
  for (const r of trainerClassSessions) {
    if (r.trainerId) trainerIdSet.add(r.trainerId);
  }
  const trainerIdsUnique = Array.from(trainerIdSet);

  const trainerMeta =
    trainerIdsUnique.length > 0
      ? await prisma.employee.findMany({
          where: { id: { in: trainerIdsUnique } },
          select: {
            id: true,
            name: true,
            branch: { select: { id: true, name: true, code: true, color: true, status: true } },
          },
          take: 10_000,
        })
      : [];

  const trainerById = new Map(
    trainerMeta.map((t) => [t.id, t] as const),
  );

  const conductUnitsFromSession = (s: {
    startTime: Date;
    endTime: Date;
  }): number => {
    const startMins = s.startTime.getHours() * 60 + s.startTime.getMinutes();
    const endMins = s.endTime.getHours() * 60 + s.endTime.getMinutes();
    const mins = Math.max(0, endMins - startMins);
    if (mins <= 0) return 1;
    // 60 minutes = 1 session; allow halves like 0.5 for 30 minutes.
    return mins / 60;
  };

  const trainerStats = new Map<
    string,
    {
      name: string;
      branchId: string | null;
      branchName: string | null;
      branchCode: string | null;
      branchColor: string | null;
      branchStatus: "active" | "inactive" | null;
      freeTrialUnits: number;
      paidTrialUnits: number;
      paidSessionUnits: number;
      groupSessionUnits: number;
    }
  >();

  const ensureTrainerStats = (trainerId: string) => {
    if (trainerStats.has(trainerId)) return trainerStats.get(trainerId)!;
    const meta = trainerById.get(trainerId) ?? null;
    const trainerBranch = meta?.branch ?? null;
    const row = {
      name: meta?.name ?? "Unknown",
      branchId: trainerBranch?.id ?? null,
      branchName: trainerBranch?.name ?? null,
      branchCode: trainerBranch?.code ?? null,
      branchColor: trainerBranch?.color ?? null,
      branchStatus: trainerBranch?.status ?? null,
      freeTrialUnits: 0,
      paidTrialUnits: 0,
      paidSessionUnits: 0,
      groupSessionUnits: 0,
    };
    trainerStats.set(trainerId, row);
    return row;
  };

  for (const r of trainerTrialReservations) {
    if (!r.trainerId) continue;
    const stats = ensureTrainerStats(r.trainerId);
    if (r.trialType === "paid") stats.paidTrialUnits += 1;
    else stats.freeTrialUnits += 1;
  }

  for (const r of trainerMemberReservations) {
    if (!r.trainerId) continue;
    const stats = ensureTrainerStats(r.trainerId);
    const units =
      r.startTime && r.endTime
        ? conductUnitsFromSession({ startTime: r.startTime, endTime: r.endTime })
        : 1;
    stats.paidSessionUnits += units;
  }

  for (const r of trainerClassSessions) {
    if (!r.trainerId) continue;
    const stats = ensureTrainerStats(r.trainerId);
    const units =
      r.startTime && r.endTime
        ? conductUnitsFromSession({ startTime: r.startTime, endTime: r.endTime })
        : 1;

    if (r.kind === "freeTrial") stats.freeTrialUnits += units;
    else if (r.kind === "paidTrial") stats.paidTrialUnits += units;
    else if (r.kind === "groupSession") stats.groupSessionUnits += units;
    else stats.paidSessionUnits += units;
  }

  const nf1 = new Intl.NumberFormat(locale, {
    maximumFractionDigits: 1,
    minimumFractionDigits: 0,
  });

  const trainerKpiList = Array.from(trainerStats.entries())
    .map(([id, stats]) => {
      const total =
        stats.freeTrialUnits +
        stats.paidTrialUnits +
        stats.paidSessionUnits +
        stats.groupSessionUnits;
      return {
        id,
        name: stats.name,
        branchId: stats.branchId,
        branchName: stats.branchName,
        branchCode: stats.branchCode,
        branchColor: stats.branchColor,
        branchStatus: stats.branchStatus,
        freeTrialUnits: stats.freeTrialUnits,
        paidTrialUnits: stats.paidTrialUnits,
        paidSessionUnits: stats.paidSessionUnits,
        groupSessionUnits: stats.groupSessionUnits,
        totalUnits: total,
        totalUnitsLabel: nf1.format(total),
      };
    })
    .sort((a, b) => b.totalUnits - a.totalUnits);

  type ConductTotals = {
    freeTrialUnits: number;
    paidTrialUnits: number;
    paidSessionUnits: number;
    groupSessionUnits: number;
    totalUnits: number;
  };

  const emptyConductTotals = (): ConductTotals => ({
    freeTrialUnits: 0,
    paidTrialUnits: 0,
    paidSessionUnits: 0,
    groupSessionUnits: 0,
    totalUnits: 0,
  });

  const addConductTotals = (
    totals: ConductTotals,
    row: {
      freeTrialUnits: number;
      paidTrialUnits: number;
      paidSessionUnits: number;
      groupSessionUnits: number;
      totalUnits: number;
    },
  ) => {
    totals.freeTrialUnits += row.freeTrialUnits;
    totals.paidTrialUnits += row.paidTrialUnits;
    totals.paidSessionUnits += row.paidSessionUnits;
    totals.groupSessionUnits += row.groupSessionUnits;
    totals.totalUnits += row.totalUnits;
  };

  const trainerConductByBranch = (() => {
    const map = new Map<
      string,
      {
        key: string;
        branchId: string | null;
        branchName: string | null;
        branchCode: string | null;
        branchColor: string | null;
        branchStatus: "active" | "inactive" | null;
        rows: typeof trainerKpiList;
        totals: ConductTotals;
      }
    >();

    for (const row of trainerKpiList) {
      const key = row.branchId ?? "__no_branch__";
      if (!map.has(key)) {
        map.set(key, {
          key,
          branchId: row.branchId,
          branchName: row.branchName,
          branchCode: row.branchCode,
          branchColor: row.branchColor,
          branchStatus: row.branchStatus,
          rows: [],
          totals: emptyConductTotals(),
        });
      }
      const group = map.get(key)!;
      group.rows.push(row);
      addConductTotals(group.totals, row);
    }

    const groups = Array.from(map.values());
    for (const g of groups) g.rows.sort((a, b) => b.totalUnits - a.totalUnits);
    groups.sort((a, b) => {
      const an = a.branchName ?? "";
      const bn = b.branchName ?? "";
      return an.localeCompare(bn);
    });
    return groups;
  })();

  const trainerConductGrandTotal = (() => {
    const totals = emptyConductTotals();
    for (const g of trainerConductByBranch) addConductTotals(totals, g.totals);
    return totals;
  })();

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

  // 7. Inactive passes - passes that became inactive (expired or sessions exhausted) within FY
  // This is used to calculate "Not Renewed" / "Inactive Members" for renewal rate calculation
  const inactivePasses = await prisma.customerPass.findMany({
    where: {
      status: "expired",
      sale: branchFilter,
      OR: [
        // Expired by date within FY
        { expiresAt: { gte: fyStartDate, lte: fyEndDate } },
        // Or sessions exhausted (remainingSessions = 0) and updated within FY
        { 
          remainingSessions: 0, 
          updatedAt: { gte: fyStartDate, lte: fyEndDate } 
        },
      ],
    },
    select: {
      customerId: true,
      expiresAt: true,
      remainingSessions: true,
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

  // CVR definition (per request): unique customers who buy a package AFTER doing a trial.
  // We attribute a conversion to the month of the customer's FIRST done trial within the FY.
  const firstDoneTrialAtByCustomer = new Map<string, Date>();
  for (const tr of trialReservations) {
    if (!tr.customerId || !tr.trialAt) continue;
    const prev = firstDoneTrialAtByCustomer.get(tr.customerId);
    if (!prev || tr.trialAt < prev) firstDoneTrialAtByCustomer.set(tr.customerId, tr.trialAt);
  }

  const trialCustomersByPeriod = new Map<string, number>();
  for (const firstTrialAt of firstDoneTrialAtByCustomer.values()) {
    const period = getPeriod(firstTrialAt);
    if (!period) continue;
    trialCustomersByPeriod.set(period, (trialCustomersByPeriod.get(period) ?? 0) + 1);
  }

  const convertedCustomersByPeriod = new Map<string, Set<string>>();
  const convertedCustomersInYear = new Set<string>();
  for (const sale of sales) {
    if (sale.saleType !== "new") continue;
    if (!sale.customerId) continue;
    const firstTrialAt = firstDoneTrialAtByCustomer.get(sale.customerId);
    if (!firstTrialAt) continue;
    if (sale.date < firstTrialAt) continue;

    convertedCustomersInYear.add(sale.customerId);
    const period = getPeriod(firstTrialAt);
    if (!period) continue;
    if (!convertedCustomersByPeriod.has(period)) {
      convertedCustomersByPeriod.set(period, new Set());
    }
    convertedCustomersByPeriod.get(period)!.add(sale.customerId);
  }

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

  // Distribute inactive passes by month - count unique customers who became inactive
  // Inactive = pass expired by date OR sessions exhausted (remainingSessions = 0)
  for (const pass of inactivePasses) {
    // Determine the inactive date:
    // - If sessions exhausted (remainingSessions = 0), use updatedAt
    // - Otherwise use expiresAt (expired by date)
    const inactiveDate = pass.remainingSessions === 0 
      ? pass.updatedAt 
      : pass.expiresAt;
    
    const period = getPeriod(inactiveDate);
    if (!period) continue;
    const data = monthlyData.get(period);
    if (data) data.withdrawals += 1;
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // BUILD MONTHLY KPI ARRAY
  // ═══════════════════════════════════════════════════════════════════════════

  const monthNameFmt = new Intl.DateTimeFormat(locale, { month: "short" });
  const monthly: MonthlyKpi[] = [];
  const now = new Date();
  const currentMonthEnd = new Date(
    now.getFullYear(),
    now.getMonth() + 1,
    0,
    23,
    59,
    59,
    999,
  );

  for (const p of periodsToShow) {
    const isFuturePeriod = p.startDate > currentMonthEnd;
    const data = monthlyData.get(p.period);
    const hasData = !isFuturePeriod &&
      Boolean(
      data &&
      (data.trialDone > 0 ||
        data.ticketBuyersNew > 0 ||
        data.ticketBuyersRenewal > 0 ||
        data.totalSalesAmount > 0 ||
        data.activeMembers > 0),
      );

    const trialDone = data?.trialDone ?? 0;
    const ticketBuyersNew = data?.ticketBuyersNew ?? 0;
    const ticketBuyersRenewal = data?.ticketBuyersRenewal ?? 0;
    const ticketBuyers = ticketBuyersNew + ticketBuyersRenewal;
    const expired = data?.expired ?? 0;
    const conductHours = (data?.conductMinutes ?? 0) / 60;
    const activeMembers = data?.activeMembers ?? 0;
    const withdrawalsNotRenewed = data?.withdrawals ?? 0;
    const totalSalesAmount = data?.totalSalesAmount ?? 0;

    // Ticket Buy Rate – New (CVR): Ticket new ÷ Trial Done
    const ticketBuyRateNewPct =
      trialDone > 0 ? (ticketBuyersNew / trialDone) * 100 : null;

    // Ticket Buy Rate – Renewal: Renewal ÷ Member inactive bulan itu
    const ticketBuyRateRenewalPct =
      withdrawalsNotRenewed > 0 ? (ticketBuyersRenewal / withdrawalsNotRenewed) * 100 : null;

    // Average Visits: Conduct ÷ Active Member
    const avgVisitsPerMonth =
      activeMembers > 0 ? conductHours / activeMembers : null;

    // Customer Unit Price: Total sales ÷ Total ticket buyers
    const customerUnitPrice =
      ticketBuyers > 0 ? totalSalesAmount / ticketBuyers : null;

    // One-session Unit Price: Total sales ÷ Total Conduct
    const oneSessionUnitPrice =
      conductHours > 0 ? totalSalesAmount / conductHours : null;

    const label = `${monthNameFmt.format(new Date(p.year, p.month - 1, 1))}`;

    monthly.push({
      period: p.period,
      label,
      hasData,
      trialDone,
      ticketBuyersNew,
      ticketBuyersRenewal,
      ticketBuyers,
      ticketBuyRateNewPct,
      ticketBuyRateRenewalPct,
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

  const monthlyDisplay = monthly;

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
      0,
    ),
    ticketBuyers: monthsWithData.reduce((a, v) => a + v.ticketBuyers, 0),
    ticketBuyRateNewPct: (() => {
      // Ticket Buy Rate – New (CVR): Ticket new ÷ Trial Done
      const totalTrialDone = monthsWithData.reduce((a, v) => a + v.trialDone, 0);
      const totalTicketNew = monthsWithData.reduce((a, v) => a + v.ticketBuyersNew, 0);
      return totalTrialDone > 0 ? (totalTicketNew / totalTrialDone) * 100 : null;
    })(),
    ticketBuyRateRenewalPct: (() => {
      // Ticket Buy Rate – Renewal: Renewal ÷ Member inactive bulan itu
      const totalRenewal = monthsWithData.reduce(
        (a, v) => a + v.ticketBuyersRenewal,
        0,
      );
      const totalWithdrawals = monthsWithData.reduce(
        (a, v) => a + v.withdrawalsNotRenewed,
        0,
      );
      return totalWithdrawals > 0 ? (totalRenewal / totalWithdrawals) * 100 : null;
    })(),
    activeMembers: (() => {
      // Latest month's active members
      const latest = [...monthsWithData].reverse()[0];
      return latest?.activeMembers ?? 0;
    })(),
    conductHours: monthsWithData.reduce((a, v) => a + v.conductHours, 0),
    withdrawalsNotRenewed: monthsWithData.reduce(
      (a, v) => a + v.withdrawalsNotRenewed,
      0,
    ),
    expired: monthsWithData.reduce((a, v) => a + v.expired, 0),
    totalSalesAmount: monthsWithData.reduce(
      (a, v) => a + v.totalSalesAmount,
      0,
    ),
    avgVisitsPerMonth: (() => {
      // Average Visits: Conduct ÷ Active Member
      const totalConduct = monthsWithData.reduce((a, v) => a + v.conductHours, 0);
      const latestActive = [...monthsWithData].reverse()[0]?.activeMembers ?? 0;
      return latestActive > 0 ? totalConduct / latestActive : null;
    })(),
    customerUnitPrice: (() => {
      // Customer Unit Price: Total sales ÷ Total ticket buyers
      const totalSales = monthsWithData.reduce(
        (a, v) => a + v.totalSalesAmount,
        0,
      );
      const totalTicketBuyers = monthsWithData.reduce((a, v) => a + v.ticketBuyers, 0);
      return totalTicketBuyers > 0 ? totalSales / totalTicketBuyers : null;
    })(),
    oneSessionUnitPrice: (() => {
      // One-session Unit Price: Total sales ÷ Total Conduct
      const totalSales = monthsWithData.reduce(
        (a, v) => a + v.totalSalesAmount,
        0,
      );
      const totalConduct = monthsWithData.reduce(
        (a, v) => a + v.conductHours,
        0,
      );
      return totalConduct > 0 ? totalSales / totalConduct : null;
    })(),
  };

  const fmtGap = (args: {
    kind: "int" | "pct" | "currency" | "float1";
    actual: number | null | undefined;
    target: number | null | undefined;
  }): string => {
    const { kind, actual, target } = args;
    if (actual == null || target == null) return "—";
    const diff = actual - target;
    const sign = diff > 0 ? "+" : diff < 0 ? "-" : "";
    if (kind === "int") return `${diff > 0 ? "+" : ""}${numberFormatInt.format(diff)}`;
    if (kind === "pct") return `${diff > 0 ? "+" : ""}${numberFormatPct.format(diff)}%`;
    if (kind === "float1")
      return `${diff > 0 ? "+" : ""}${numberFormat1Dec.format(diff)}`;
    return `${sign}${fmtIdrCompactNoSymbol(Math.abs(Math.round(diff)))}`;
  };

  const fmtValue = (
    kind: "int" | "pct" | "currency" | "float1",
    value: number | null | undefined,
  ): string => {
    if (value == null) return "—";
    if (kind === "int") return numberFormatInt.format(value);
    if (kind === "pct") return `${numberFormatPct.format(value)}%`;
    if (kind === "float1") return numberFormat1Dec.format(value);
    const sign = value < 0 ? "-" : "";
    return `${sign}${fmtIdrNoSymbol(Math.abs(Math.round(value)))}`;
  };

  const numberFormatCompactInt = new Intl.NumberFormat("en-US", {
    maximumFractionDigits: 1,
    notation: "compact",
    compactDisplay: "short",
  });
  const currencyIdrCompact = new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    notation: "compact",
    compactDisplay: "short",
    maximumFractionDigits: 1,
  });

  const stripIdrSymbol = (s: string): string =>
    s.replace(/^\s*Rp[\s\u00A0]*/i, "");

  const fmtIdrNoSymbol = (value: number): string =>
    stripIdrSymbol(currencyIdr.format(value));

  const fmtIdrCompactNoSymbol = (value: number): string =>
    stripIdrSymbol(currencyIdrCompact.format(value));

  const fmtValueTight = (
    kind: "int" | "pct" | "currency" | "float1",
    value: number | null | undefined,
  ): string => {
    if (value == null) return "—";
    if (kind === "pct") return `${numberFormatPct.format(value)}%`;
    if (kind === "float1") return numberFormat1Dec.format(value);
    if (kind === "int") {
      return Math.abs(value) >= 10000
        ? numberFormatCompactInt.format(value)
        : numberFormatInt.format(value);
    }
    const sign = value < 0 ? "-" : "";
    return `${sign}${fmtIdrCompactNoSymbol(Math.abs(value))}`;
  };

  const monthlyRenewalRate = (m: MonthlyKpi): number | null => {
    // Ticket Buy Rate – Renewal: Renewal ÷ Member inactive
    if (!m.hasData) return null;
    if (m.withdrawalsNotRenewed <= 0) return null;
    return (m.ticketBuyersRenewal / m.withdrawalsNotRenewed) * 100;
  };

  const kpiMatrixRows = [
    {
      key: "trialDone",
      label: t(locale, "kpi.trialBookingDone"),
      title: "Trial reservation yang sudah done",
      colClassName: "w-[6%]",
      invertGap: false,
      kind: "int",
      targetField: "target.trialDone",
      inputMode: "numeric",
      getMonth: (m: MonthlyKpi) => (m.hasData ? m.trialDone : null),
      getScore: () => (hasAnyDataInYear ? yearScore.trialDone : null),
      getTarget: () => yearTarget?.trialDone ?? null,
    },
    {
      key: "ticketBuyersNew",
      label: t(locale, "kpi.ticketBuyersNew"),
      title: "Pembelian tiket baru (New)",
      colClassName: "w-[7%]",
      invertGap: false,
      kind: "int",
      targetField: null, // No target field for ticketBuyersNew
      inputMode: "numeric",
      getMonth: (m: MonthlyKpi) => (m.hasData ? m.ticketBuyersNew : null),
      getScore: () => (hasAnyDataInYear ? yearScore.ticketBuyersNew : null),
      getTarget: () => null, // No target for ticketBuyersNew
    },
    {
      key: "buyRateNew",
      label: t(locale, "kpi.ticketBuyRate"),
      title: "New Ticket Buy Rate (CVR): Ticket New ÷ Trial Done",
      colClassName: "w-[7%]",
      invertGap: false,
      kind: "pct",
      targetField: "target.ticketBuyRateNewPct",
      inputMode: "decimal",
      getMonth: (m: MonthlyKpi) =>
        m.hasData ? m.ticketBuyRateNewPct : null,
      getScore: () =>
        hasAnyDataInYear ? yearScore.ticketBuyRateNewPct : null,
      getTarget: () => yearTarget?.ticketBuyRateNewPct ?? null,
    },
    {
      key: "renewal",
      label: t(locale, "kpi.renewal"),
      title: "Pembelian tiket renewal",
      colClassName: "w-[5%]",
      invertGap: false,
      kind: "int",
      targetField: "target.ticketBuyersRenewal",
      inputMode: "numeric",
      getMonth: (m: MonthlyKpi) =>
        m.hasData ? m.ticketBuyersRenewal : null,
      getScore: () =>
        hasAnyDataInYear ? yearScore.ticketBuyersRenewal : null,
      getTarget: () => yearTarget?.ticketBuyersRenewal ?? null,
    },
    {
      key: "renewalRate",
      label: t(locale, "kpi.ticketBuyRateRenewal"),
      title: "Renewal Rate: Renewal ÷ Member Inactive",
      colClassName: "w-[9%]",
      invertGap: false,
      kind: "pct",
      targetField: "target.ticketBuyRateRenewalPct",
      inputMode: "decimal",
      getMonth: (m: MonthlyKpi) => monthlyRenewalRate(m),
      getScore: () =>
        hasAnyDataInYear ? yearScore.ticketBuyRateRenewalPct : null,
      getTarget: () => yearTarget?.ticketBuyRateRenewalPct ?? null,
    },
    {
      key: "activeMembers",
      label: t(locale, "kpi.membershipActive"),
      title: "Member aktif (bulan terakhir)",
      colClassName: "w-[7%]",
      invertGap: false,
      kind: "int",
      targetField: "target.activeMembers",
      inputMode: "numeric",
      getMonth: (m: MonthlyKpi) => (m.hasData ? m.activeMembers : null),
      getScore: () => (hasAnyDataInYear ? yearScore.activeMembers : null),
      getTarget: () => yearTarget?.activeMembers ?? null,
    },
    {
      key: "sessionHrs",
      label: t(locale, "kpi.sessionConduct"),
      title: "Total jam sesi (ClassSession)",
      colClassName: "w-[7%]",
      invertGap: false,
      kind: "float1",
      targetField: "target.conductHours",
      inputMode: "decimal",
      getMonth: (m: MonthlyKpi) => (m.hasData ? m.conductHours : null),
      getScore: () => (hasAnyDataInYear ? yearScore.conductHours : null),
      getTarget: () => yearTarget?.conductHours ?? null,
    },
    {
      key: "withdrawals",
      label: t(locale, "kpi.withdrawalsNotRenewed"),
      title: "Member inactive (withdrawals)",
      colClassName: "w-[10%]",
      invertGap: true,
      kind: "int",
      targetField: "target.withdrawalsNotRenewed",
      inputMode: "numeric",
      getMonth: (m: MonthlyKpi) =>
        m.hasData ? m.withdrawalsNotRenewed : null,
      getScore: () =>
        hasAnyDataInYear ? yearScore.withdrawalsNotRenewed : null,
      getTarget: () => yearTarget?.withdrawalsNotRenewed ?? null,
    },
    {
      key: "avgVisits",
      label: t(locale, "kpi.avgVisitsPerMonth"),
      title: "Average Visits: Conduct ÷ Active Members",
      colClassName: "w-[7%]",
      invertGap: false,
      kind: "float1",
      targetField: "target.avgVisitsPerMonth",
      inputMode: "decimal",
      getMonth: (m: MonthlyKpi) =>
        m.hasData ? m.avgVisitsPerMonth : null,
      getScore: () => (hasAnyDataInYear ? yearScore.avgVisitsPerMonth : null),
      getTarget: () => yearTarget?.avgVisitsPerMonth ?? null,
    },
    {
      key: "custUnit",
      label: t(locale, "kpi.customerUnitPrice"),
      title: "Customer Unit Price: Total Sales ÷ Total Ticket Buyers",
      colClassName: "w-[9%]",
      invertGap: false,
      kind: "currency",
      targetField: "target.customerUnitPrice",
      inputMode: "numeric",
      getMonth: (m: MonthlyKpi) => (m.hasData ? m.customerUnitPrice : null),
      getScore: () => (hasAnyDataInYear ? yearScore.customerUnitPrice : null),
      getTarget: () => yearTarget?.customerUnitPrice ?? null,
    },
    {
      key: "sessionUnit",
      label: t(locale, "kpi.oneSessionUnitPrice"),
      title: "One-session Unit Price: Total Sales ÷ Conduct Hours",
      colClassName: "w-[10%]",
      invertGap: false,
      kind: "currency",
      targetField: "target.oneSessionUnitPrice",
      inputMode: "numeric",
      getMonth: (m: MonthlyKpi) => (m.hasData ? m.oneSessionUnitPrice : null),
      getScore: () => (hasAnyDataInYear ? yearScore.oneSessionUnitPrice : null),
      getTarget: () => yearTarget?.oneSessionUnitPrice ?? null,
    },
    {
      key: "sales",
      label: t(locale, "kpi.monthlySales"),
      title: "Monthly Sales per Branch",
      colClassName: "w-[7%]",
      invertGap: false,
      kind: "currency",
      targetField: "target.totalSalesAmount",
      inputMode: "numeric",
      getMonth: (m: MonthlyKpi) => (m.hasData ? m.totalSalesAmount : null),
      getScore: () => (hasAnyDataInYear ? yearScore.totalSalesAmount : null),
      getTarget: () => yearTarget?.totalSalesAmount ?? null,
    },
  ] as const;

  const gapNumber = (kpi: (typeof kpiMatrixRows)[number]): number | null => {
    const actual = kpi.getScore();
    const target = kpi.getTarget();
    if (actual == null || target == null) return null;
    return actual - target;
  };

  const gapCellClassName = (
    kpi: (typeof kpiMatrixRows)[number],
  ): string => {
    const gap = gapNumber(kpi);
    if (gap == null) return "";
    if (gap === 0) return "bg-slate-50/60 text-slate-700";
    const isGood = kpi.invertGap ? gap < 0 : gap > 0;
    return isGood
      ? "bg-emerald-100/60 text-emerald-900"
      : "bg-rose-100/60 text-rose-900";
  };

  const csvHeaders = [
    t(locale, "kpi.period"),
    ...kpiMatrixRows.map((row) => row.label),
  ];

  const csvRows = [
    ...monthlyDisplay.map((m) => [
      m.label,
      ...kpiMatrixRows.map((row) => fmtValue(row.kind, row.getMonth(m))),
    ]),
    [
      t(locale, "kpi.score"),
      ...kpiMatrixRows.map((row) => fmtValue(row.kind, row.getScore())),
    ],
    [
      t(locale, "kpi.target"),
      ...kpiMatrixRows.map((row) => fmtValue(row.kind, row.getTarget())),
    ],
    [
      t(locale, "kpi.gap"),
      ...kpiMatrixRows.map((row) =>
        fmtGap({
          kind: row.kind,
          actual: row.getScore(),
          target: row.getTarget(),
        }),
      ),
    ],
  ];

  const csvBranchSlug = (selectedBranch?.code ?? selectedBranch?.name ?? "all")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "");
  const csvFileName = `kpi-${fiscalYearEnd}-${csvBranchSlug || "branch"}.csv`;

  // Trainer Conduct CSV
  const conductCsvBranchSlug = (
    scopedBranchId && branches.length === 1
      ? (branches[0].code ?? branches[0].name ?? "branch")
      : "all"
  )
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "");
  const conductCsvFileName = `kpi-conduct-${trainerMonthValue}-${trainerMode}-${conductCsvBranchSlug || "branch"}.csv`;
  const conductCsvHeaders = [
    "Trainer",
    "Branch",
    "Free Trial",
    "Paid Trial",
    "Paid Session",
    "Group Class",
    "Total",
  ];
  const conductCsvRows = trainerKpiList.map((row) => [
    row.name,
    row.branchCode ?? row.branchName ?? "",
    nf1.format(row.freeTrialUnits),
    nf1.format(row.paidTrialUnits),
    nf1.format(row.paidSessionUnits),
    nf1.format(row.groupSessionUnits),
    nf1.format(row.totalUnits),
  ]);

  return (
    <div>
      <PageTitle
        title={t(locale, "page.kpi.title")}
        description={`${t(locale, "page.kpi.desc")}`}
      />

      <div>
        {/* Trainer Conduct KPI - full content with collapsible branches */}
        {canSeeTrainerConduct ? (
          scopedBranchId ? (
            <details className="group mt-4 rounded-xl bg-white/60 shadow-sm" open>
              <summary className="flex cursor-pointer list-none items-center justify-between gap-3 rounded-xl p-4 hover:bg-white/80 transition-colors [&::-webkit-details-marker]:hidden">
                <div className="flex items-center gap-3">
                  <svg
                    className="h-4 w-4 text-slate-500 transition-transform group-open:rotate-90"
                    fill="none"
                    viewBox="0 0 24 24"
                    stroke="currentColor"
                    strokeWidth={2}
                  >
                    <path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" />
                  </svg>
                  <div>
                    <div className="text-sm font-semibold text-slate-900">
                      🧑‍🏫 Trainer Conduct KPI
                    </div>
                    <div className="mt-0.5 text-xs text-slate-600">
                      {trainerWindow.label}
                    </div>
                  </div>
                </div>
              </summary>

              <div className="border-t border-slate-100 px-4 pb-4 pt-3">
                <div className="flex flex-wrap items-end justify-between gap-3">
                <AutoRefreshQueryForm
                  action="/kpi"
                  className="flex flex-wrap items-end gap-3"
                >
                  <input type="hidden" name="fy" value={String(fiscalYearEnd)} />
                  <input type="hidden" name="branchId" value={scopedBranchId} />
                  <label className="block">
                    <div className="text-xs text-slate-600">Month</div>
                    <input
                      name="trainerMonth"
                      type="month"
                      defaultValue={trainerMonthValue}
                      className="soft-input mt-1"
                    />
                  </label>

                  <label className="block">
                    <div className="text-xs text-slate-600">Period</div>
                    <select
                      name="trainerMode"
                      defaultValue={trainerMode}
                      className="soft-select mt-1"
                    >
                      <option value="branch">Calendar month</option>
                      <option value="salary">Salary (16–15)</option>
                    </select>
                  </label>
                </AutoRefreshQueryForm>

                <DownloadCsvButton
                  fileName={conductCsvFileName}
                  headers={conductCsvHeaders}
                  rows={conductCsvRows}
                  label="Download CSV"
                />
                </div>

                <div className="mt-4">
                {trainerKpiList.length === 0 ? (
                  <div className="rounded-lg bg-white/70 p-4 text-sm text-slate-700">
                    No trainer conduct data for this period.
                  </div>
                ) : (
                  <>
                    <div className="overflow-x-auto rounded-xl bg-white/60 shadow-sm">
                      <table className="min-w-[800px] w-full border-separate border-spacing-0 text-sm">
                        <thead>
                          <tr className="soft-thead text-left text-xs font-semibold tracking-wide uppercase">
                            <th className="soft-th">Trainer</th>
                            <th className="soft-th !text-center tabular-nums">Free Trial</th>
                            <th className="soft-th !text-center tabular-nums">Paid Trial</th>
                            <th className="soft-th !text-center tabular-nums">Paid Session</th>
                            <th className="soft-th !text-center tabular-nums">Group Class</th>
                            <th className="soft-th !text-center tabular-nums">Total</th>
                            <th className="soft-th w-28 min-w-[120px] !text-center">Detail</th>
                          </tr>
                        </thead>
                        <tbody>
                          {(trainerConductByBranch[0]?.rows ?? []).map((trainer) => {
                            const qs = new URLSearchParams();
                            qs.set("trainerMonth", trainerMonthValue);
                            qs.set("trainerMode", trainerMode);
                            const historyHref = `/kpi/conduct/${trainer.id}?${qs.toString()}`;

                            return (
                              <tr
                                key={trainer.id}
                                className="bg-white/60 hover:bg-slate-50/80 transition-colors"
                              >
                                <td className="soft-td font-medium text-slate-900">
                                  <a href={`/employees/${trainer.id}`} className="soft-link">
                                    {trainer.name}
                                  </a>
                                </td>
                                <td className="soft-td !text-center tabular-nums">
                                  {nf1.format(trainer.freeTrialUnits)}
                                </td>
                                <td className="soft-td !text-center tabular-nums">
                                  {nf1.format(trainer.paidTrialUnits)}
                                </td>
                                <td className="soft-td !text-center tabular-nums">
                                  {nf1.format(trainer.paidSessionUnits)}
                                </td>
                                <td className="soft-td !text-center tabular-nums">
                                  {nf1.format(trainer.groupSessionUnits)}
                                </td>
                                <td className="soft-td !text-center tabular-nums font-semibold">
                                  {trainer.totalUnitsLabel}
                                </td>
                                <td className="soft-td text-center">
                                  <Link
                                    href={historyHref}
                                    className="inline-flex items-center gap-2 whitespace-nowrap rounded-md px-2.5 py-1 text-slate-500 hover:bg-slate-100 hover:text-slate-700"
                                    title="View detail"
                                    aria-label={`View detail for ${trainer.name}`}
                                  >
                                    <svg
                                      xmlns="http://www.w3.org/2000/svg"
                                      viewBox="0 0 24 24"
                                      fill="none"
                                      stroke="currentColor"
                                      strokeWidth="2"
                                      strokeLinecap="round"
                                      strokeLinejoin="round"
                                      className="h-4 w-4"
                                    >
                                      <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7Z" />
                                      <path d="M14 12a2 2 0 1 1-4 0 2 2 0 0 1 4 0Z" />
                                    </svg>
                                    <span className="text-xs font-medium whitespace-nowrap">view detail</span>
                                  </Link>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>

                    <div className="mt-3">
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <span className="text-sm font-semibold text-slate-800">Grand Total</span>
                        <div className="flex flex-wrap items-center gap-4 text-sm font-semibold text-slate-700 tabular-nums">
                          <span>Free Trial: {nf1.format(trainerConductGrandTotal.freeTrialUnits)}</span>
                          <span>Paid Trial: {nf1.format(trainerConductGrandTotal.paidTrialUnits)}</span>
                          <span>Paid Session: {nf1.format(trainerConductGrandTotal.paidSessionUnits)}</span>
                          <span>Group Class: {nf1.format(trainerConductGrandTotal.groupSessionUnits)}</span>
                          <span className="text-base text-slate-900">Total: {nf1.format(trainerConductGrandTotal.totalUnits)}</span>
                        </div>
                      </div>
                    </div>
                  </>
                )}
                </div>
              </div>
            </details>
          ) : (
            <details className="group mt-4 rounded-xl bg-white/60 shadow-sm">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-3 rounded-xl p-4 hover:bg-white/80 transition-colors [&::-webkit-details-marker]:hidden">
                <div className="flex items-center gap-3">
                  <svg
                    className="h-4 w-4 text-slate-500 transition-transform group-open:rotate-90"
                    fill="none"
                    viewBox="0 0 24 24"
                    stroke="currentColor"
                    strokeWidth={2}
                  >
                    <path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" />
                  </svg>
                  <div>
                    <div className="text-sm font-semibold text-slate-900">
                      🧑‍🏫 Trainer Conduct KPI
                    </div>
                    <div className="mt-0.5 text-xs text-slate-600">
                      {trainerWindow.label}
                    </div>
                  </div>
                </div>
              </summary>

              <div className="border-t border-slate-100 px-4 pb-4 pt-3">
                <div className="flex flex-wrap items-end justify-between gap-3">
                  <AutoRefreshQueryForm
                    action="/kpi"
                    className="flex flex-wrap items-end gap-3"
                  >
                    {/* Preserve other params */}
                    <input type="hidden" name="fy" value={String(fiscalYearEnd)} />
                    {selectedBranchId && selectedBranchId !== ALL_BRANCHES && (
                      <input type="hidden" name="branchId" value={selectedBranchId} />
                    )}
                    <label className="block">
                      <div className="text-xs text-slate-600">Month</div>
                      <input
                        name="trainerMonth"
                        type="month"
                        defaultValue={trainerMonthValue}
                        className="soft-input mt-1"
                      />
                    </label>

                    <label className="block">
                      <div className="text-xs text-slate-600">Period</div>
                      <select
                        name="trainerMode"
                        defaultValue={trainerMode}
                        className="soft-select mt-1"
                      >
                        <option value="branch">Calendar month</option>
                        <option value="salary">Salary (16–15)</option>
                      </select>
                    </label>
                  </AutoRefreshQueryForm>

                  <DownloadCsvButton
                    fileName={conductCsvFileName}
                    headers={conductCsvHeaders}
                    rows={conductCsvRows}
                    label="Download CSV"
                  />
                </div>

                <div className="mt-4 space-y-3">
                  {trainerKpiList.length === 0 ? (
                    <div className="rounded-lg bg-white/70 p-4 text-sm text-slate-700">
                      No trainer conduct data for this period.
                    </div>
                  ) : (
                    <>
                      {trainerConductByBranch.map((group) => {
                        const branchLabel = group.branchName ?? "No branch";
                        return (
                          <details key={group.key} className="group/branch rounded-xl bg-white/60 shadow-sm">
                            <summary className="flex cursor-pointer list-none items-center justify-between gap-3 rounded-xl p-4 hover:bg-white/80 transition-colors [&::-webkit-details-marker]:hidden">
                              <div className="flex items-center gap-3">
                                <svg
                                  className="h-4 w-4 text-slate-500 transition-transform group-open/branch:rotate-90"
                                  fill="none"
                                  viewBox="0 0 24 24"
                                  stroke="currentColor"
                                  strokeWidth={2}
                                >
                                  <path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" />
                                </svg>
                                <div className="flex flex-wrap items-center gap-2">
                                  <span className="text-sm font-semibold text-slate-900">{branchLabel}</span>
                                  {group.branchId ? (
                                    <BranchPill
                                      code={group.branchCode}
                                      name={group.branchName}
                                      color={group.branchColor}
                                      status={group.branchStatus}
                                      className="text-[10px]"
                                    />
                                  ) : null}
                                </div>
                              </div>
                              <div className="flex items-center gap-3">
                                <span className="text-sm font-semibold text-slate-700 tabular-nums">
                                  {nf1.format(group.totals.totalUnits)} units
                                </span>
                              </div>
                            </summary>

                            <div className="border-t border-slate-100 overflow-x-auto">
                              <table className="min-w-[800px] w-full border-separate border-spacing-0 text-sm">
                                <thead>
                                  <tr className="soft-thead text-left text-xs font-semibold tracking-wide uppercase">
                                    <th className="soft-th">Trainer</th>
                                    <th className="soft-th !text-center tabular-nums">Free Trial</th>
                                    <th className="soft-th !text-center tabular-nums">Paid Trial</th>
                                    <th className="soft-th !text-center tabular-nums">Paid Session</th>
                                    <th className="soft-th !text-center tabular-nums">Group Class</th>
                                    <th className="soft-th !text-center tabular-nums">Total</th>
                                    <th className="soft-th w-28 min-w-[120px] !text-center">Detail</th>
                                  </tr>
                                </thead>
                                <tbody>
                                  {group.rows.map((trainer) => {
                                    const qs = new URLSearchParams();
                                    qs.set("trainerMonth", trainerMonthValue);
                                    qs.set("trainerMode", trainerMode);
                                    const historyHref = `/kpi/conduct/${trainer.id}?${qs.toString()}`;

                                    return (
                                      <tr
                                        key={trainer.id}
                                        className="bg-white/60 hover:bg-slate-50/80 transition-colors"
                                      >
                                        <td className="soft-td font-medium text-slate-900">
                                          <a href={`/employees/${trainer.id}`} className="soft-link">
                                            {trainer.name}
                                          </a>
                                        </td>
                                        <td className="soft-td !text-center tabular-nums">
                                          {nf1.format(trainer.freeTrialUnits)}
                                        </td>
                                        <td className="soft-td !text-center tabular-nums">
                                          {nf1.format(trainer.paidTrialUnits)}
                                        </td>
                                        <td className="soft-td !text-center tabular-nums">
                                          {nf1.format(trainer.paidSessionUnits)}
                                        </td>
                                        <td className="soft-td !text-center tabular-nums">
                                          {nf1.format(trainer.groupSessionUnits)}
                                        </td>
                                        <td className="soft-td !text-center tabular-nums font-semibold">
                                          {trainer.totalUnitsLabel}
                                        </td>
                                        <td className="soft-td text-center">
                                          <Link
                                            href={historyHref}
                                            className="inline-flex items-center gap-2 whitespace-nowrap rounded-md px-2.5 py-1 text-slate-500 hover:bg-slate-100 hover:text-slate-700"
                                            title="View detail"
                                            aria-label={`View detail for ${trainer.name}`}
                                          >
                                            <svg
                                              xmlns="http://www.w3.org/2000/svg"
                                              viewBox="0 0 24 24"
                                              fill="none"
                                              stroke="currentColor"
                                              strokeWidth="2"
                                              strokeLinecap="round"
                                              strokeLinejoin="round"
                                              className="h-4 w-4"
                                            >
                                              <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7Z" />
                                              <path d="M14 12a2 2 0 1 1-4 0 2 2 0 0 1 4 0Z" />
                                            </svg>
                                            <span className="text-xs font-medium whitespace-nowrap">view detail</span>
                                          </Link>
                                        </td>
                                      </tr>
                                    );
                                  })}
                                  <tr className="bg-slate-50/70">
                                    <td className="soft-td font-semibold text-slate-800">
                                      Total {branchLabel}
                                    </td>
                                    <td className="soft-td !text-center tabular-nums font-semibold">
                                      {nf1.format(group.totals.freeTrialUnits)}
                                    </td>
                                    <td className="soft-td !text-center tabular-nums font-semibold">
                                      {nf1.format(group.totals.paidTrialUnits)}
                                    </td>
                                    <td className="soft-td !text-center tabular-nums font-semibold">
                                      {nf1.format(group.totals.paidSessionUnits)}
                                    </td>
                                    <td className="soft-td !text-center tabular-nums font-semibold">
                                      {nf1.format(group.totals.groupSessionUnits)}
                                    </td>
                                    <td className="soft-td !text-center tabular-nums font-semibold">
                                      {nf1.format(group.totals.totalUnits)}
                                    </td>
                                    <td className="soft-td" />
                                  </tr>
                                </tbody>
                              </table>
                            </div>
                          </details>
                        );
                      })}

                      <div className="mt-2 border-t border-slate-200 pt-3">
                        <div className="flex flex-wrap items-center justify-between gap-3">
                          <span className="text-sm font-semibold text-slate-800">Grand Total</span>
                          <div className="flex flex-wrap items-center gap-4 text-sm font-semibold text-slate-700 tabular-nums">
                            <span>Free Trial: {nf1.format(trainerConductGrandTotal.freeTrialUnits)}</span>
                            <span>Paid Trial: {nf1.format(trainerConductGrandTotal.paidTrialUnits)}</span>
                            <span>Paid Session: {nf1.format(trainerConductGrandTotal.paidSessionUnits)}</span>
                            <span>Group Class: {nf1.format(trainerConductGrandTotal.groupSessionUnits)}</span>
                            <span className="text-base text-slate-900">Total: {nf1.format(trainerConductGrandTotal.totalUnits)}</span>
                          </div>
                        </div>
                      </div>
                    </>
                  )}
                </div>
              </div>
            </details>
          )
        ) : null}

        {!isTrainerView && periodMode === "yearly" ? (
          <details className="group mt-6 rounded-xl bg-white/60 shadow-sm" open>
            <summary className="flex cursor-pointer list-none items-center justify-between gap-3 rounded-xl p-4 hover:bg-white/80 transition-colors [&::-webkit-details-marker]:hidden">
              <div className="flex items-center gap-3">
                <svg
                  className="h-4 w-4 text-slate-500 transition-transform group-open:rotate-90"
                  fill="none"
                  viewBox="0 0 24 24"
                  stroke="currentColor"
                  strokeWidth={2}
                >
                  <path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" />
                </svg>
                <div>
                  <div className="text-sm font-semibold text-slate-900">
                    {isAllBranches
                      ? "🏢 Company KPI"
                      : selectedBranch
                        ? `🏬 Branch KPI (${selectedBranch.code ?? selectedBranch.name})`
                        : "🏬 Branch KPI"}
                  </div>
                  <div className="mt-0.5 text-xs text-slate-600">{rangeLabel}</div>
                </div>
              </div>
            </summary>

            <div className="border-t border-slate-100 px-4 pb-4 pt-3">
              <div className="flex flex-wrap items-end justify-between gap-3">
                <AutoRefreshQueryForm
                  action="/kpi"
                  className="flex flex-wrap items-end gap-3"
                >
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
                          {fy}
                        </option>
                      ))}
                    </select>
                  </label>

                  {scopedBranchId ? (
                    <input type="hidden" name="branchId" value={scopedBranchId} />
                  ) : (
                    <label className="block">
                      <div className="text-xs text-slate-600">
                        {t(locale, "table.branch")}
                      </div>
                      <select
                        name="branchId"
                        defaultValue={selectedBranchId ?? ""}
                        className="soft-select mt-1"
                      >
                        <option value={ALL_BRANCHES}>
                          {t(locale, "kpi.allBranches")}
                        </option>
                        {branches.map((b) => (
                          <option key={b.id} value={b.id}>
                            {b.code ?? b.name}
                          </option>
                        ))}
                      </select>
                    </label>
                  )}
                </AutoRefreshQueryForm>

                <DownloadCsvButton
                  fileName={csvFileName}
                  headers={csvHeaders}
                  rows={csvRows}
                  label="Download CSV"
                />
              </div>

              {!isTrainerView &&
              periodMode === "yearly" &&
              canSeeYearTargetEdit &&
              !canEditYearTarget ? (
                <div className="mt-2 text-xs text-slate-600">
                  Pilih branch (bukan All Branches) untuk edit target.
                </div>
              ) : null}

              {/* KPI Company (monthly rows + FY summary) */}
              <div className="soft-table-wrap mt-4 overflow-x-auto">
            {canEditYearTarget && editYearTarget ? (
              <ConfirmingYearTargetForm
                action={upsertBusinessKpiYearTargetAction}
                cancelHref={buildKpiHref({
                  editYearTarget: null,
                  branchId: selectedBranchId,
                })}
                confirmMessage="Save yearly KPI targets?"
                successMessage="Yearly KPI targets saved."
              >
                <input type="hidden" name="branchId" value={selectedBranchId} />
                <input
                  type="hidden"
                  name="fyEndYear"
                  value={String(fiscalYearEnd)}
                />

                <div className="mb-2 flex items-center justify-end gap-2">
                  <Link
                    href={buildKpiHref({
                      editYearTarget: null,
                      branchId: selectedBranchId,
                    })}
                    className="soft-button-compact"
                  >
                    Cancel
                  </Link>
                  <button type="submit" className="btn-primary">
                    Save
                  </button>
                </div>

                <table className="min-w-[980px] w-full table-fixed border-separate border-spacing-0 text-[11px]">
                  <colgroup>
                    <col className="w-[8%]" />
                    {kpiMatrixRows.map((kpi) => (
                      <col
                        key={kpi.key}
                        className={kpi.colClassName ?? "w-[7%]"}
                      />
                    ))}
                  </colgroup>
                  <thead>
                    <tr className="soft-thead text-left text-[10px] font-semibold tracking-wide uppercase">
                      <th className="soft-th sticky left-0 z-10 min-w-[72px] bg-[rgba(226,232,240,0.9)] px-2 py-2 backdrop-blur">
                        {t(locale, "kpi.period")}
                      </th>
                      {kpiMatrixRows.map((kpi) => (
                        <th
                          key={kpi.key}
                          className="soft-th whitespace-normal break-words px-2 py-2 text-center leading-snug"
                          title={kpi.title}
                        >
                          {kpi.label}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {monthlyDisplay.map((m) => (
                      <tr key={m.period} className="bg-white/60">
                        <td className="soft-td sticky left-0 z-10 min-w-[72px] bg-[rgba(255,255,255,0.85)] px-2 py-2 font-medium text-slate-900 backdrop-blur">
                          {m.label}
                        </td>
                        {kpiMatrixRows.map((kpi) => (
                          <td
                            key={kpi.key}
                            className="soft-td px-2 py-2 text-center tabular-nums text-slate-700"
                            title={fmtValue(kpi.kind, kpi.getMonth(m))}
                          >
                            <div className="truncate">
                              {fmtValueTight(kpi.kind, kpi.getMonth(m))}
                            </div>
                          </td>
                        ))}
                      </tr>
                    ))}

                    <tr className="bg-emerald-50/70">
                      <td className="soft-td sticky left-0 z-10 min-w-[72px] bg-[rgba(236,253,245,0.92)] px-2 py-2 font-semibold text-emerald-900 backdrop-blur">
                        {t(locale, "kpi.score")}
                      </td>
                      {kpiMatrixRows.map((kpi) => (
                        <td
                          key={kpi.key}
                          className="soft-td px-2 py-2 text-center tabular-nums font-medium text-emerald-900"
                          title={fmtValue(kpi.kind, kpi.getScore())}
                        >
                          <div className="truncate">
                            {fmtValueTight(kpi.kind, kpi.getScore())}
                          </div>
                        </td>
                      ))}
                    </tr>

                    <tr className="bg-indigo-50/70">
                      <td className="soft-td sticky left-0 z-10 min-w-[72px] bg-[rgba(224,231,255,0.92)] px-2 py-2 font-semibold text-indigo-900 backdrop-blur">
                        {t(locale, "kpi.target")}
                      </td>
                      {kpiMatrixRows.map((kpi) => (
                        <td
                          key={kpi.key}
                          className="soft-td px-2 py-2 text-center tabular-nums"
                        >
                          {kpi.targetField ? (
                            <input
                              className="soft-input h-7 w-full px-1 py-1 text-center text-[11px]"
                              inputMode={kpi.inputMode}
                              name={kpi.targetField}
                              defaultValue={kpi.getTarget() ?? ""}
                            />
                          ) : (
                            <span className="text-gray-400">—</span>
                          )}
                        </td>
                      ))}
                    </tr>

                    <tr className="bg-amber-50/70">
                      <td className="soft-td sticky left-0 z-10 min-w-[72px] bg-[rgba(255,251,235,0.92)] px-2 py-2 font-semibold text-amber-900 backdrop-blur">
                        {t(locale, "kpi.gap")}
                      </td>
                      {kpiMatrixRows.map((kpi) => (
                        <td
                          key={kpi.key}
                          className={`soft-td px-2 py-2 text-center tabular-nums font-medium ${gapCellClassName(kpi)}`}
                          title={fmtGap({
                            kind: kpi.kind,
                            actual: kpi.getScore(),
                            target: kpi.getTarget(),
                          })}
                        >
                          <div className="truncate">
                            {fmtGap({
                              kind: kpi.kind,
                              actual: kpi.getScore(),
                              target: kpi.getTarget(),
                            })}
                          </div>
                        </td>
                      ))}
                    </tr>
                  </tbody>
                </table>
              </ConfirmingYearTargetForm>
            ) : (
              <div>
              <table className="min-w-[980px] w-full table-fixed border-separate border-spacing-0 text-[11px]">
                <colgroup>
                  <col className="w-[8%]" />
                  {kpiMatrixRows.map((kpi) => (
                    <col
                      key={kpi.key}
                      className={kpi.colClassName ?? "w-[7%]"}
                    />
                  ))}
                </colgroup>
                <thead>
                  <tr className="soft-thead text-left text-[10px] font-semibold tracking-wide uppercase">
                    <th className="soft-th sticky left-0 z-10 min-w-[72px] bg-[rgba(226,232,240,0.9)] px-2 py-2 backdrop-blur">
                      {t(locale, "kpi.period")}
                    </th>
                    {kpiMatrixRows.map((kpi) => (
                      <th
                        key={kpi.key}
                        className="soft-th whitespace-normal break-words px-2 py-2 text-center leading-snug"
                        title={kpi.title}
                      >
                        {kpi.label}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {monthlyDisplay.map((m) => (
                    <tr key={m.period} className="bg-white/60">
                      <td className="soft-td sticky left-0 z-10 min-w-[72px] bg-[rgba(255,255,255,0.85)] px-2 py-2 font-medium text-slate-900 backdrop-blur">
                        {m.label}
                      </td>
                      {kpiMatrixRows.map((kpi) => (
                        <td
                          key={kpi.key}
                          className="soft-td px-2 py-2 text-center tabular-nums text-slate-700"
                          title={fmtValue(kpi.kind, kpi.getMonth(m))}
                        >
                          <div className="truncate">
                            {fmtValueTight(kpi.kind, kpi.getMonth(m))}
                          </div>
                        </td>
                      ))}
                    </tr>
                  ))}

                  <tr className="bg-emerald-50/70">
                    <td className="soft-td sticky left-0 z-10 min-w-[72px] bg-[rgba(236,253,245,0.92)] px-2 py-2 font-semibold text-emerald-900 backdrop-blur">
                      {t(locale, "kpi.score")}
                    </td>
                    {kpiMatrixRows.map((kpi) => (
                      <td
                        key={kpi.key}
                        className="soft-td px-2 py-2 text-center tabular-nums font-medium text-emerald-900"
                        title={fmtValue(kpi.kind, kpi.getScore())}
                      >
                        <div className="truncate">
                          {fmtValueTight(kpi.kind, kpi.getScore())}
                        </div>
                      </td>
                    ))}
                  </tr>

                  <tr className="bg-indigo-50/70">
                    <td className="soft-td sticky left-0 z-10 min-w-[72px] bg-[rgba(224,231,255,0.92)] px-2 py-2 font-semibold text-indigo-900 backdrop-blur">
                      <div className="flex items-center justify-center gap-1">
                        <span>{t(locale, "kpi.target")}</span>
                        {canSeeYearTargetEdit ? (
                          canEditYearTarget ? (
                            <Link
                              href={buildKpiHref({
                                editYearTarget: "1",
                                branchId: selectedBranchId,
                              })}
                              className="inline-flex h-5 w-5 items-center justify-center rounded-md border border-indigo-200 bg-white/70 text-[10px] text-indigo-800 hover:bg-white"
                              title="Edit yearly KPI target"
                              aria-label="Edit yearly KPI target"
                            >
                              ✎
                            </Link>
                          ) : (
                            <span
                              className="inline-flex h-5 w-5 items-center justify-center rounded-md border border-indigo-200 bg-white/40 text-[10px] text-indigo-300"
                              title="Select a specific branch to edit targets"
                              aria-label="Select a specific branch to edit targets"
                            >
                              ✎
                            </span>
                          )
                        ) : null}
                      </div>
                    </td>
                    {kpiMatrixRows.map((kpi) => (
                      <td
                        key={kpi.key}
                        className="soft-td px-2 py-2 text-center tabular-nums font-medium text-indigo-900"
                        title={fmtValue(kpi.kind, kpi.getTarget())}
                      >
                        <div className="truncate">
                          {fmtValueTight(kpi.kind, kpi.getTarget())}
                        </div>
                      </td>
                    ))}
                  </tr>

                  <tr className="bg-amber-50/70">
                    <td className="soft-td sticky left-0 z-10 min-w-[72px] bg-[rgba(255,251,235,0.92)] px-2 py-2 font-semibold text-amber-900 backdrop-blur">
                      {t(locale, "kpi.gap")}
                    </td>
                    {kpiMatrixRows.map((kpi) => (
                      <td
                        key={kpi.key}
                        className={`soft-td px-2 py-2 text-center tabular-nums font-medium ${gapCellClassName(kpi)}`}
                        title={fmtGap({
                          kind: kpi.kind,
                          actual: kpi.getScore(),
                          target: kpi.getTarget(),
                        })}
                      >
                        <div className="truncate">
                          {fmtGap({
                            kind: kpi.kind,
                            actual: kpi.getScore(),
                            target: kpi.getTarget(),
                          })}
                        </div>
                      </td>
                    ))}
                  </tr>
                </tbody>
              </table>
              </div>
            )}
              </div>
            </div>
          </details>
        ) : null}

        {!isTrainerView ? (
          <div className="mt-3 text-xs text-slate-600">
            All KPI metrics are calculated from transactional data: Trial Done
            from TrialReservation (status=done), Ticket Buyers from Sale
            (new/renewal), CVR from unique customers who have a Sale (saleType=new)
            on/after their first done trial within the FY, Active Members from
            CustomerPass, Conduct Hours from ClassSession, Visits from
            SessionBooking (attended), and Withdrawals from Customer
            (globalStatus=memberInactive).
          </div>
        ) : null}
      </div>
    </div>
  );
}

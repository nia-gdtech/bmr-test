import { PageTitle } from "@/components/PageTitle";
import { AutoRefreshQueryForm } from "@/components/AutoRefreshQueryForm";
import { prisma } from "@/lib/db";
import { getBranchId, getRole } from "@/lib/auth";
import { getLocale, t } from "@/lib/i18n";
import { upsertBusinessKpiYearTargetAction } from "./actions";
import Link from "next/link";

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

function fiscalPeriods(fyEndYear: number): Array<{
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
  const shortDateFmt = new Intl.DateTimeFormat(locale, {
    day: "2-digit",
    month: "short",
  });
  const currencyIdr = new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 0,
  });
  const role = await getRole();
  const branchId = await getBranchId();
  const scopedBranchId =
    (role === "cs" || role === "trainer") && branchId ? branchId : null;
  const isTrainerView = role === "trainer";
  const sp = searchParams ? await searchParams : {};
  const fyParam = typeof sp.fy === "string" ? sp.fy : undefined;
  const legacyYearParam = typeof sp.year === "string" ? sp.year : undefined;

  const branchParam = typeof sp.branchId === "string" ? sp.branchId : undefined;

  const trainerModeParam =
    typeof sp.trainerMode === "string" ? sp.trainerMode : undefined;
  const trainerViewParam =
    typeof sp.trainerView === "string" ? sp.trainerView : undefined;

  const editYearTarget =
    typeof sp.editYearTarget === "string" ? sp.editYearTarget === "1" : false;

  const trainerMode: "branch" | "salary" =
    trainerModeParam === "salary" ? "salary" : "branch";
  const trainerView: "monthly" | "weekly" =
    trainerViewParam === "weekly" ? "weekly" : "monthly";

  const buildKpiHref = (
    overrides: Record<string, string | null | undefined>,
  ): string => {
    const usp = new URLSearchParams();
    for (const [k, v] of Object.entries(sp)) {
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

  const selectedBranchId =
    scopedBranchId ??
    (branchParam === ALL_BRANCHES
      ? ALL_BRANCHES
      : branchParam && branches.some((b) => b.id === branchParam)
        ? branchParam
        : ALL_BRANCHES);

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

  const canEditTargets = role === "admin";
  const canEditYearTarget =
    canEditTargets &&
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

  const payrollRangeFor = (d: Date): { start: Date; end: Date } => {
    const day = d.getDate();
    if (day >= 16) {
      const start = new Date(d.getFullYear(), d.getMonth(), 16);
      start.setHours(0, 0, 0, 0);
      const end = new Date(d.getFullYear(), d.getMonth() + 1, 15);
      end.setHours(23, 59, 59, 999);
      return { start, end };
    }
    const start = new Date(d.getFullYear(), d.getMonth() - 1, 16);
    start.setHours(0, 0, 0, 0);
    const end = new Date(d.getFullYear(), d.getMonth(), 15);
    end.setHours(23, 59, 59, 999);
    return { start, end };
  };

  const weekStartMonday = (d: Date): Date => {
    const out = new Date(d);
    out.setHours(0, 0, 0, 0);
    const day = out.getDay(); // 0=Sun
    const diff = (day + 6) % 7; // Mon=0
    out.setDate(out.getDate() - diff);
    return out;
  };

  const weekEndSunday = (d: Date): Date => {
    const start = weekStartMonday(d);
    const end = new Date(start);
    end.setDate(end.getDate() + 6);
    end.setHours(23, 59, 59, 999);
    return end;
  };

  const trainerWindow = (() => {
    if (trainerMode === "salary") {
      const { start, end } = payrollRangeFor(today);
      return {
        start: clampToFy(start),
        end: clampToFy(end),
        label: `${start.toLocaleDateString(locale)} – ${end.toLocaleDateString(locale)} (Payroll 16–15)`,
      };
    }

    if (trainerView === "weekly") {
      const end = weekEndSunday(today);
      const start = new Date(weekStartMonday(today));
      start.setDate(start.getDate() - 21); // last 4 weeks incl current
      start.setHours(0, 0, 0, 0);
      return {
        start: clampToFy(start),
        end: clampToFy(end),
        label: `${start.toLocaleDateString(locale)} – ${end.toLocaleDateString(locale)} (Last 4 weeks)`,
      };
    }

    const start = startOfMonth(today);
    const end = endOfMonth(today);
    const monthFmt = new Intl.DateTimeFormat(locale, {
      month: "long",
      year: "numeric",
    });
    return {
      start: clampToFy(start),
      end: clampToFy(end),
      label: `${monthFmt.format(today)} (Calendar month)`,
    };
  })();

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
  const trainerSessions = !isAllBranches
    ? await prisma.classSession.findMany({
        where: {
          ...branchFilter,
          date: { gte: trainerWindow.start, lte: trainerWindow.end },
          status: { in: ["done"] },
          trainerId: { not: null },
        },
        select: {
          id: true,
          trainerId: true,
          date: true,
          startTime: true,
          endTime: true,
          kind: true,
          groupName: true,
          trainer: { select: { id: true, name: true } },
          bookings: { select: { customerId: true, status: true } },
        },
      })
    : [];

  // 5c. Trial reservations per trainer
  const trialsPerTrainer = !isAllBranches
    ? await prisma.trialReservation.findMany({
        where: {
          ...branchFilter,
          status: "done",
          trialAt: { gte: trainerWindow.start, lte: trainerWindow.end },
          trainerId: { not: null },
        },
        select: {
          trainerId: true,
          trialAt: true,
          trainer: { select: { id: true, name: true } },
        },
      })
    : [];

  // Aggregate per-trainer stats
  const attendedStatuses = new Set(["attended", "late"]);

  const trainerStats = new Map<
    string,
    {
      name: string;
      conductMinutes: number;
      sessionsCount: number;
      trialsDone: number;
      freeTrialConducts: number;
      paidTrialConducts: number;
      paidConducts: number;
      memberConducts: number;
      groupConducts: number;
    }
  >();

  const trainerWeekStats = new Map<
    string,
    {
      trainerId: string;
      name: string;
      weekStart: Date;
      weekEnd: Date;
      conductMinutes: number;
      sessionsCount: number;
      trialsDone: number;
      freeTrialConducts: number;
      paidTrialConducts: number;
      paidConducts: number;
      memberConducts: number;
      groupConducts: number;
    }
  >();

  const getTrainerWeekStat = (trainerId: string, name: string, date: Date) => {
    const ws = weekStartMonday(date);
    const weekKey = ws.toISOString().slice(0, 10);
    const key = `${trainerId}|${weekKey}`;
    if (!trainerWeekStats.has(key)) {
      const we = new Date(ws);
      we.setDate(we.getDate() + 6);
      we.setHours(23, 59, 59, 999);
      trainerWeekStats.set(key, {
        trainerId,
        name,
        weekStart: ws,
        weekEnd: we,
        conductMinutes: 0,
        sessionsCount: 0,
        trialsDone: 0,
        freeTrialConducts: 0,
        paidTrialConducts: 0,
        paidConducts: 0,
        memberConducts: 0,
        groupConducts: 0,
      });
    }
    return trainerWeekStats.get(key)!;
  };

  const allCustomerIds: string[] = [];
  for (const s of trainerSessions) {
    for (const b of s.bookings) allCustomerIds.push(b.customerId);
  }
  const uniqueCustomerIds = Array.from(new Set(allCustomerIds));

  const memberPasses =
    !isAllBranches &&
    selectedBranchId &&
    selectedBranchId !== ALL_BRANCHES &&
    uniqueCustomerIds.length > 0
      ? await prisma.customerPass.findMany({
          where: {
            customerId: { in: uniqueCustomerIds },
            status: { in: ["active", "expired"] },
            startedAt: { lte: trainerWindow.end },
            OR: [
              { expiresAt: null },
              { expiresAt: { gte: trainerWindow.start } },
            ],
            sale: { branchId: selectedBranchId },
          },
          select: {
            customerId: true,
            startedAt: true,
            expiresAt: true,
            status: true,
          },
          take: 100_000,
        })
      : [];

  const passesByCustomer = new Map<
    string,
    Array<{ startedAt: Date; expiresAt: Date | null; status: string }>
  >();
  for (const p of memberPasses) {
    if (!passesByCustomer.has(p.customerId))
      passesByCustomer.set(p.customerId, []);
    passesByCustomer.get(p.customerId)!.push({
      startedAt: p.startedAt,
      expiresAt: p.expiresAt,
      status: p.status,
    });
  }

  const isMemberAt = (customerId: string, date: Date): boolean => {
    const passes = passesByCustomer.get(customerId);
    if (!passes || passes.length === 0) return false;
    for (const pass of passes) {
      const passEnd = pass.expiresAt ?? new Date(2099, 11, 31);
      if (pass.startedAt <= date && passEnd >= date) return true;
    }
    return false;
  };

  for (const session of trainerSessions) {
    if (!session.trainerId) continue;
    if (!trainerStats.has(session.trainerId)) {
      trainerStats.set(session.trainerId, {
        name: session.trainer?.name ?? "Unknown",
        conductMinutes: 0,
        sessionsCount: 0,
        trialsDone: 0,
        freeTrialConducts: 0,
        paidTrialConducts: 0,
        paidConducts: 0,
        memberConducts: 0,
        groupConducts: 0,
      });
    }
    const stats = trainerStats.get(session.trainerId)!;
    const weekStats = getTrainerWeekStat(
      session.trainerId,
      stats.name,
      session.date,
    );
    stats.sessionsCount += 1;
    weekStats.sessionsCount += 1;

    if (session.startTime && session.endTime) {
      const startMins =
        session.startTime.getHours() * 60 + session.startTime.getMinutes();
      const endMins =
        session.endTime.getHours() * 60 + session.endTime.getMinutes();
      const mins = Math.max(0, endMins - startMins);
      stats.conductMinutes += mins;
      weekStats.conductMinutes += mins;
    } else {
      stats.conductMinutes += 60;
      weekStats.conductMinutes += 60;
    }

    for (const booking of session.bookings) {
      if (!attendedStatuses.has(String(booking.status))) continue;

      if (session.kind === "freeTrial") {
        stats.freeTrialConducts += 1;
        weekStats.freeTrialConducts += 1;
      } else if (session.kind === "paidTrial") {
        stats.paidTrialConducts += 1;
        weekStats.paidTrialConducts += 1;
      } else if (session.kind === "groupSession" || session.groupName) {
        stats.groupConducts += 1;
        weekStats.groupConducts += 1;
      } else {
        // paidSession: split member vs paid by pass coverage on that date
        if (isMemberAt(booking.customerId, session.date)) {
          stats.memberConducts += 1;
          weekStats.memberConducts += 1;
        } else {
          stats.paidConducts += 1;
          weekStats.paidConducts += 1;
        }
      }
    }
  }

  for (const trial of trialsPerTrainer) {
    if (!trial.trainerId) continue;
    if (!trainerStats.has(trial.trainerId)) {
      trainerStats.set(trial.trainerId, {
        name: trial.trainer?.name ?? "Unknown",
        conductMinutes: 0,
        sessionsCount: 0,
        trialsDone: 0,
        freeTrialConducts: 0,
        paidTrialConducts: 0,
        paidConducts: 0,
        memberConducts: 0,
        groupConducts: 0,
      });
    }
    trainerStats.get(trial.trainerId)!.trialsDone += 1;

    if (trial.trialAt) {
      const name = trainerStats.get(trial.trainerId)!.name;
      const weekStats = getTrainerWeekStat(
        trial.trainerId,
        name,
        trial.trialAt,
      );
      weekStats.trialsDone += 1;
    }
  }

  const trainerKpiList = Array.from(trainerStats.entries())
    .map(([id, stats]) => ({
      id,
      name: stats.name,
      conductHours: stats.conductMinutes / 60,
      sessionsCount: stats.sessionsCount,
      trialsDone: stats.trialsDone,
      freeTrialConducts: stats.freeTrialConducts,
      paidTrialConducts: stats.paidTrialConducts,
      paidConducts: stats.paidConducts,
      memberConducts: stats.memberConducts,
      groupConducts: stats.groupConducts,
    }))
    .sort((a, b) => b.conductHours - a.conductHours);

  const trainerWeeklyList = Array.from(trainerWeekStats.values())
    .map((stats) => ({
      trainerId: stats.trainerId,
      name: stats.name,
      weekStart: stats.weekStart,
      weekEnd: stats.weekEnd,
      conductHours: stats.conductMinutes / 60,
      sessionsCount: stats.sessionsCount,
      trialsDone: stats.trialsDone,
      freeTrialConducts: stats.freeTrialConducts,
      paidTrialConducts: stats.paidTrialConducts,
      paidConducts: stats.paidConducts,
      memberConducts: stats.memberConducts,
      groupConducts: stats.groupConducts,
    }))
    .sort((a, b) => {
      if (a.weekStart.getTime() !== b.weekStart.getTime()) {
        return b.weekStart.getTime() - a.weekStart.getTime();
      }
      return b.conductHours - a.conductHours;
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
        data.activeMembers > 0),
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
      0,
    ),
    ticketBuyers: monthsWithData.reduce((a, v) => a + v.ticketBuyers, 0),
    ticketBuyRateNewPct: (() => {
      const totalTrials = monthsWithData.reduce((a, v) => a + v.trialDone, 0);
      const totalBuyers = monthsWithData.reduce(
        (a, v) => a + v.ticketBuyers,
        0,
      );
      return totalTrials > 0 ? (totalBuyers / totalTrials) * 100 : null;
    })(),
    ticketBuyRateRenewalPct: (() => {
      const totalRenewal = monthsWithData.reduce(
        (a, v) => a + v.ticketBuyersRenewal,
        0,
      );
      const totalWithdrawals = monthsWithData.reduce(
        (a, v) => a + v.withdrawalsNotRenewed,
        0,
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
      0,
    ),
    expired: monthsWithData.reduce((a, v) => a + v.expired, 0),
    totalSalesAmount: monthsWithData.reduce(
      (a, v) => a + v.totalSalesAmount,
      0,
    ),
    avgVisitsPerMonth: averageNonNull(
      monthsWithData.map((m) => m.avgVisitsPerMonth),
    ),
    customerUnitPrice: (() => {
      const totalSales = monthsWithData.reduce(
        (a, v) => a + v.totalSalesAmount,
        0,
      );
      const latestActive = [...monthsWithData].reverse()[0]?.activeMembers ?? 0;
      return latestActive > 0 ? totalSales / latestActive : null;
    })(),
    oneSessionUnitPrice: (() => {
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
    const sign = diff > 0 ? "+" : "";
    if (kind === "int") return `${sign}${numberFormatInt.format(diff)}`;
    if (kind === "pct") return `${sign}${numberFormatPct.format(diff)}%`;
    if (kind === "float1") return `${sign}${numberFormat1Dec.format(diff)}`;
    return `${sign}${currencyIdr.format(Math.round(diff))}`;
  };

  const totalMetrics: Array<{
    label: string;
    title?: string;
    value: string;
  }> = [
    {
      label: t(locale, "kpi.trialBookingDone"),
      title: "Trial reservation yang sudah done",
      value: hasAnyDataInYear
        ? numberFormatInt.format(yearScore.trialDone)
        : "—",
    },
    {
      label: t(locale, "kpi.ticketBuyersNewRenew"),
      title: "Pembelian tiket (New + Renewal)",
      value: hasAnyDataInYear
        ? numberFormatInt.format(yearScore.ticketBuyers)
        : "—",
    },
    {
      label: t(locale, "kpi.renewal"),
      title: "Pembelian tiket renewal",
      value: hasAnyDataInYear
        ? numberFormatInt.format(yearScore.ticketBuyersRenewal)
        : "—",
    },
    {
      label: t(locale, "kpi.ticketBuyRate"),
      title: "Ticket Buyers ÷ Trial Done",
      value:
        !hasAnyDataInYear || yearScore.ticketBuyRateNewPct == null
          ? "—"
          : `${numberFormatPct.format(yearScore.ticketBuyRateNewPct)}%`,
    },
    {
      label: t(locale, "kpi.ticketBuyRateRenewal"),
      title: "Renewal ÷ (Renewal + Withdrawals)",
      value:
        !hasAnyDataInYear || yearScore.ticketBuyRateRenewalPct == null
          ? "—"
          : `${numberFormatPct.format(yearScore.ticketBuyRateRenewalPct)}%`,
    },
    {
      label: t(locale, "kpi.membershipActive"),
      title: "Member aktif (bulan terakhir)",
      value: hasAnyDataInYear
        ? numberFormatInt.format(yearScore.activeMembers)
        : "—",
    },
    {
      label: t(locale, "kpi.sessionConduct"),
      title: "Total jam sesi (ClassSession)",
      value: hasAnyDataInYear
        ? numberFormat1Dec.format(yearScore.conductHours)
        : "—",
    },
    {
      label: t(locale, "kpi.withdrawalsNotRenewed"),
      title: "Member inactive (withdrawals)",
      value: hasAnyDataInYear
        ? numberFormatInt.format(yearScore.withdrawalsNotRenewed)
        : "—",
    },
    {
      label: t(locale, "kpi.avgVisitsPerMonth"),
      title: "Visits ÷ Active Members",
      value:
        !hasAnyDataInYear || yearScore.avgVisitsPerMonth == null
          ? "—"
          : numberFormat1Dec.format(yearScore.avgVisitsPerMonth),
    },
    {
      label: t(locale, "kpi.customerUnitPrice"),
      title: "Total Sales ÷ Active Members",
      value:
        !hasAnyDataInYear || yearScore.customerUnitPrice == null
          ? "—"
          : currencyIdr.format(Math.round(yearScore.customerUnitPrice)),
    },
    {
      label: t(locale, "kpi.oneSessionUnitPrice"),
      title: "Total Sales ÷ Conduct Hours",
      value:
        !hasAnyDataInYear || yearScore.oneSessionUnitPrice == null
          ? "—"
          : currencyIdr.format(Math.round(yearScore.oneSessionUnitPrice)),
    },
    {
      label: t(locale, "kpi.monthlySales"),
      title: "Total sales amount",
      value: hasAnyDataInYear
        ? currencyIdr.format(Math.round(yearScore.totalSalesAmount))
        : "—",
    },
  ];

  const monthlyRows = [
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
        v.hasData ? numberFormatInt.format(v.ticketBuyersRenewal) : "—",
    },
    {
      label: "Non Renewal",
      fmt: (v: MonthlyKpi) =>
        v.hasData ? numberFormatInt.format(v.withdrawalsNotRenewed) : "—",
    },
  ] as const;

  const kpiHeaderShort = (key: string): string => {
    const map: Record<string, Record<string, string>> = {
      id: {
        "kpi.trialBookingDone": "Trial Done",
        "kpi.ticketBuyersNewRenew": "Ticket Buyers",
        "kpi.renewal": "Renewal",
        "kpi.ticketBuyRate": "Buy Rate",
        "kpi.ticketBuyRateRenewal": "Renewal Rate",
        "kpi.membershipActive": "Active Members",
        "kpi.sessionConduct": "Conduct Hrs",
        "kpi.withdrawalsNotRenewed": "Withdrawals",
        "kpi.avgVisitsPerMonth": "Avg Visits/mo",
        "kpi.customerUnitPrice": "Cust Unit",
        "kpi.oneSessionUnitPrice": "Session Unit",
        "kpi.monthlySales": "Sales",
      },
      en: {
        "kpi.trialBookingDone": "Trial Done",
        "kpi.ticketBuyersNewRenew": "Ticket Buyers",
        "kpi.renewal": "Renewal",
        "kpi.ticketBuyRate": "Buy Rate",
        "kpi.ticketBuyRateRenewal": "Renewal Rate",
        "kpi.membershipActive": "Active Members",
        "kpi.sessionConduct": "Conduct Hrs",
        "kpi.withdrawalsNotRenewed": "Withdrawals",
        "kpi.avgVisitsPerMonth": "Avg Visits/mo",
        "kpi.customerUnitPrice": "Cust Unit",
        "kpi.oneSessionUnitPrice": "Session Unit",
        "kpi.monthlySales": "Sales",
      },
      jp: {
        "kpi.trialBookingDone": "体験",
        "kpi.ticketBuyersNewRenew": "購入(新+更)",
        "kpi.renewal": "更新",
        "kpi.ticketBuyRate": "購入率",
        "kpi.ticketBuyRateRenewal": "購入率(更)",
        "kpi.membershipActive": "有効会員",
        "kpi.sessionConduct": "実施時間",
        "kpi.withdrawalsNotRenewed": "退会",
        "kpi.avgVisitsPerMonth": "平均/月",
        "kpi.customerUnitPrice": "顧客単価",
        "kpi.oneSessionUnitPrice": "1回単価",
        "kpi.monthlySales": "売上",
      },
    };

    return map[locale]?.[key] ?? t(locale, key as never);
  };

  return (
    <div>
      <PageTitle
        title={t(locale, "page.kpi.title")}
        description={`${t(locale, "page.kpi.desc")} · ${isAllBranches ? t(locale, "kpi.allBranches") : (selectedBranch?.code ?? selectedBranch?.name ?? "Store")} · ${rangeLabel}`}
      />

      <div>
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

        {!isTrainerView ? (
          /* KPI Total (mobile) */
          <div className="mt-4 grid gap-2 lg:hidden">
            <div className="rounded-lg bg-white/70 p-3 shadow-sm">
              <div className="text-sm font-semibold text-slate-900">
                {isAllBranches
                  ? `${t(locale, "kpi.total")} (${rangeLabel})`
                  : selectedBranch
                    ? `${selectedBranch.code ?? selectedBranch.name} · ${t(locale, "kpi.total")} (${rangeLabel})`
                    : `Store · ${t(locale, "kpi.total")} (${rangeLabel})`}
              </div>
              <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
                {totalMetrics.map((m) => (
                  <div
                    key={m.label}
                    className="rounded-md bg-white/80 p-2"
                    title={m.title}
                  >
                    <div className="text-[11px] font-semibold tracking-wide text-slate-500 uppercase">
                      {m.label}
                    </div>
                    <div className="mt-1 text-base font-semibold text-slate-900">
                      {m.value}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        ) : null}

        {!isTrainerView ? (
          /* KPI Total (desktop table) */
          <div className="soft-table-wrap mt-4 hidden lg:block">
            <table className="w-full border-separate border-spacing-0 text-sm">
              <thead>
                <tr className="soft-thead text-left text-xs font-semibold tracking-wide uppercase">
                  <th className="soft-th min-w-[180px]">
                    {isAllBranches
                      ? `${t(locale, "kpi.total")} (${rangeLabel})`
                      : selectedBranch
                        ? `${selectedBranch.code ?? selectedBranch.name} · ${t(locale, "kpi.total")} (${rangeLabel})`
                        : `Store · ${t(locale, "kpi.total")} (${rangeLabel})`}
                  </th>
                  <th
                    className="soft-th"
                    title={t(locale, "kpi.trialBookingDone")}
                  >
                    {kpiHeaderShort("kpi.trialBookingDone")}
                  </th>
                  <th
                    className="soft-th"
                    title={t(locale, "kpi.ticketBuyersNewRenew")}
                  >
                    {kpiHeaderShort("kpi.ticketBuyersNewRenew")}
                  </th>
                  <th className="soft-th" title={t(locale, "kpi.renewal")}>
                    {kpiHeaderShort("kpi.renewal")}
                  </th>
                  <th
                    className="soft-th"
                    title={t(locale, "kpi.ticketBuyRate")}
                  >
                    {kpiHeaderShort("kpi.ticketBuyRate")}
                  </th>
                  <th
                    className="soft-th"
                    title={t(locale, "kpi.ticketBuyRateRenewal")}
                  >
                    {kpiHeaderShort("kpi.ticketBuyRateRenewal")}
                  </th>
                  <th
                    className="soft-th"
                    title={t(locale, "kpi.membershipActive")}
                  >
                    {kpiHeaderShort("kpi.membershipActive")}
                  </th>
                  <th
                    className="soft-th"
                    title={t(locale, "kpi.sessionConduct")}
                  >
                    {kpiHeaderShort("kpi.sessionConduct")}
                  </th>
                  <th
                    className="soft-th"
                    title={t(locale, "kpi.withdrawalsNotRenewed")}
                  >
                    {kpiHeaderShort("kpi.withdrawalsNotRenewed")}
                  </th>
                  <th
                    className="soft-th"
                    title={t(locale, "kpi.avgVisitsPerMonth")}
                  >
                    {kpiHeaderShort("kpi.avgVisitsPerMonth")}
                  </th>
                  <th
                    className="soft-th"
                    title={t(locale, "kpi.customerUnitPrice")}
                  >
                    {kpiHeaderShort("kpi.customerUnitPrice")}
                  </th>
                  <th
                    className="soft-th"
                    title={t(locale, "kpi.oneSessionUnitPrice")}
                  >
                    {kpiHeaderShort("kpi.oneSessionUnitPrice")}
                  </th>
                  <th className="soft-th" title={t(locale, "kpi.monthlySales")}>
                    {kpiHeaderShort("kpi.monthlySales")}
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
                    {!hasAnyDataInYear ||
                    yearScore.ticketBuyRateRenewalPct == null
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
                      : currencyIdr.format(
                          Math.round(yearScore.customerUnitPrice),
                        )}
                  </td>
                  <td className="soft-td">
                    {!hasAnyDataInYear || yearScore.oneSessionUnitPrice == null
                      ? "—"
                      : currencyIdr.format(
                          Math.round(yearScore.oneSessionUnitPrice),
                        )}
                  </td>
                  <td className="soft-td">
                    {hasAnyDataInYear
                      ? currencyIdr.format(
                          Math.round(yearScore.totalSalesAmount),
                        )
                      : "—"}
                  </td>
                </tr>

                <tr className="bg-white/60">
                  <td className="soft-td font-semibold text-slate-900">
                    <div className="flex items-center gap-2">
                      <span>Target</span>
                      {canEditYearTarget ? (
                        <Link
                          href={buildKpiHref({ editYearTarget: "1" })}
                          className="inline-flex h-6 w-6 items-center justify-center rounded-md border border-slate-200 bg-white/70 text-xs text-slate-700 hover:bg-white"
                          title="Edit yearly KPI target"
                          aria-label="Edit yearly KPI target"
                        >
                          ✎
                        </Link>
                      ) : null}
                    </div>
                  </td>
                  <td className="soft-td">
                    {yearTarget
                      ? numberFormatInt.format(yearTarget.trialDone)
                      : "—"}
                  </td>
                  <td className="soft-td">
                    {yearTarget
                      ? numberFormatInt.format(yearTarget.ticketBuyers)
                      : "—"}
                  </td>
                  <td className="soft-td">
                    {yearTarget
                      ? numberFormatInt.format(yearTarget.ticketBuyersRenewal)
                      : "—"}
                  </td>
                  <td className="soft-td">
                    {yearTarget
                      ? `${numberFormatPct.format(yearTarget.ticketBuyRateNewPct)}%`
                      : "—"}
                  </td>
                  <td className="soft-td">
                    {yearTarget
                      ? `${numberFormatPct.format(yearTarget.ticketBuyRateRenewalPct)}%`
                      : "—"}
                  </td>
                  <td className="soft-td">
                    {yearTarget
                      ? numberFormatInt.format(yearTarget.activeMembers)
                      : "—"}
                  </td>
                  <td className="soft-td">
                    {yearTarget
                      ? numberFormat1Dec.format(yearTarget.conductHours)
                      : "—"}
                  </td>
                  <td className="soft-td">
                    {yearTarget
                      ? numberFormatInt.format(yearTarget.withdrawalsNotRenewed)
                      : "—"}
                  </td>
                  <td className="soft-td">
                    {yearTarget
                      ? numberFormat1Dec.format(yearTarget.avgVisitsPerMonth)
                      : "—"}
                  </td>
                  <td className="soft-td">
                    {yearTarget
                      ? currencyIdr.format(
                          Math.round(yearTarget.customerUnitPrice),
                        )
                      : "—"}
                  </td>
                  <td className="soft-td">
                    {yearTarget
                      ? currencyIdr.format(
                          Math.round(yearTarget.oneSessionUnitPrice),
                        )
                      : "—"}
                  </td>
                  <td className="soft-td">
                    {yearTarget
                      ? currencyIdr.format(
                          Math.round(yearTarget.totalSalesAmount),
                        )
                      : "—"}
                  </td>
                </tr>

                <tr className="bg-white/60">
                  <td className="soft-td font-semibold text-slate-900">Gap</td>
                  <td className="soft-td">
                    {fmtGap({
                      kind: "int",
                      actual: hasAnyDataInYear ? yearScore.trialDone : null,
                      target: yearTarget?.trialDone,
                    })}
                  </td>
                  <td className="soft-td">
                    {fmtGap({
                      kind: "int",
                      actual: hasAnyDataInYear ? yearScore.ticketBuyers : null,
                      target: yearTarget?.ticketBuyers,
                    })}
                  </td>
                  <td className="soft-td">
                    {fmtGap({
                      kind: "int",
                      actual: hasAnyDataInYear
                        ? yearScore.ticketBuyersRenewal
                        : null,
                      target: yearTarget?.ticketBuyersRenewal,
                    })}
                  </td>
                  <td className="soft-td">
                    {fmtGap({
                      kind: "pct",
                      actual: hasAnyDataInYear
                        ? yearScore.ticketBuyRateNewPct
                        : null,
                      target: yearTarget?.ticketBuyRateNewPct,
                    })}
                  </td>
                  <td className="soft-td">
                    {fmtGap({
                      kind: "pct",
                      actual: hasAnyDataInYear
                        ? yearScore.ticketBuyRateRenewalPct
                        : null,
                      target: yearTarget?.ticketBuyRateRenewalPct,
                    })}
                  </td>
                  <td className="soft-td">
                    {fmtGap({
                      kind: "int",
                      actual: hasAnyDataInYear ? yearScore.activeMembers : null,
                      target: yearTarget?.activeMembers,
                    })}
                  </td>
                  <td className="soft-td">
                    {fmtGap({
                      kind: "float1",
                      actual: hasAnyDataInYear ? yearScore.conductHours : null,
                      target: yearTarget?.conductHours,
                    })}
                  </td>
                  <td className="soft-td">
                    {fmtGap({
                      kind: "int",
                      actual: hasAnyDataInYear
                        ? yearScore.withdrawalsNotRenewed
                        : null,
                      target: yearTarget?.withdrawalsNotRenewed,
                    })}
                  </td>
                  <td className="soft-td">
                    {fmtGap({
                      kind: "float1",
                      actual: hasAnyDataInYear
                        ? yearScore.avgVisitsPerMonth
                        : null,
                      target: yearTarget?.avgVisitsPerMonth,
                    })}
                  </td>
                  <td className="soft-td">
                    {fmtGap({
                      kind: "currency",
                      actual: hasAnyDataInYear
                        ? yearScore.customerUnitPrice
                        : null,
                      target: yearTarget?.customerUnitPrice,
                    })}
                  </td>
                  <td className="soft-td">
                    {fmtGap({
                      kind: "currency",
                      actual: hasAnyDataInYear
                        ? yearScore.oneSessionUnitPrice
                        : null,
                      target: yearTarget?.oneSessionUnitPrice,
                    })}
                  </td>
                  <td className="soft-td">
                    {fmtGap({
                      kind: "currency",
                      actual: hasAnyDataInYear
                        ? yearScore.totalSalesAmount
                        : null,
                      target: yearTarget?.totalSalesAmount,
                    })}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        ) : null}

        {canEditYearTarget && editYearTarget ? (
          <div className="soft-panel mt-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-sm font-medium">KPI Target (Year)</div>
              <Link
                href={buildKpiHref({ editYearTarget: null })}
                className="soft-button-compact"
              >
                Cancel
              </Link>
            </div>
            <div className="mt-1 text-xs text-slate-600">
              Admin-only. Saved for the selected fiscal year and branch.
            </div>

            <form action={upsertBusinessKpiYearTargetAction} className="mt-4">
              <input type="hidden" name="branchId" value={selectedBranchId} />
              <input
                type="hidden"
                name="fyEndYear"
                value={String(fiscalYearEnd)}
              />

              <div className="grid gap-3 md:grid-cols-4">
                <label className="block">
                  <div className="text-xs text-slate-600">Trial Done</div>
                  <input
                    className="soft-input mt-1 w-full text-right"
                    inputMode="numeric"
                    name="target.trialDone"
                    defaultValue={yearTarget?.trialDone ?? 0}
                  />
                </label>

                <label className="block">
                  <div className="text-xs text-slate-600">Ticket Buyers</div>
                  <input
                    className="soft-input mt-1 w-full text-right"
                    inputMode="numeric"
                    name="target.ticketBuyers"
                    defaultValue={yearTarget?.ticketBuyers ?? 0}
                  />
                </label>

                <label className="block">
                  <div className="text-xs text-slate-600">Renewal</div>
                  <input
                    className="soft-input mt-1 w-full text-right"
                    inputMode="numeric"
                    name="target.ticketBuyersRenewal"
                    defaultValue={yearTarget?.ticketBuyersRenewal ?? 0}
                  />
                </label>

                <label className="block">
                  <div className="text-xs text-slate-600">Buy Rate %</div>
                  <input
                    className="soft-input mt-1 w-full text-right"
                    inputMode="decimal"
                    name="target.ticketBuyRateNewPct"
                    defaultValue={yearTarget?.ticketBuyRateNewPct ?? 0}
                  />
                </label>

                <label className="block">
                  <div className="text-xs text-slate-600">Renewal Rate %</div>
                  <input
                    className="soft-input mt-1 w-full text-right"
                    inputMode="decimal"
                    name="target.ticketBuyRateRenewalPct"
                    defaultValue={yearTarget?.ticketBuyRateRenewalPct ?? 0}
                  />
                </label>

                <label className="block">
                  <div className="text-xs text-slate-600">Active Members</div>
                  <input
                    className="soft-input mt-1 w-full text-right"
                    inputMode="numeric"
                    name="target.activeMembers"
                    defaultValue={yearTarget?.activeMembers ?? 0}
                  />
                </label>

                <label className="block">
                  <div className="text-xs text-slate-600">Conduct Hrs</div>
                  <input
                    className="soft-input mt-1 w-full text-right"
                    inputMode="decimal"
                    name="target.conductHours"
                    defaultValue={yearTarget?.conductHours ?? 0}
                  />
                </label>

                <label className="block">
                  <div className="text-xs text-slate-600">Withdrawals</div>
                  <input
                    className="soft-input mt-1 w-full text-right"
                    inputMode="numeric"
                    name="target.withdrawalsNotRenewed"
                    defaultValue={yearTarget?.withdrawalsNotRenewed ?? 0}
                  />
                </label>

                <label className="block">
                  <div className="text-xs text-slate-600">Avg Visits/mo</div>
                  <input
                    className="soft-input mt-1 w-full text-right"
                    inputMode="decimal"
                    name="target.avgVisitsPerMonth"
                    defaultValue={yearTarget?.avgVisitsPerMonth ?? 0}
                  />
                </label>

                <label className="block">
                  <div className="text-xs text-slate-600">Cust Unit (IDR)</div>
                  <input
                    className="soft-input mt-1 w-full text-right"
                    inputMode="numeric"
                    name="target.customerUnitPrice"
                    defaultValue={yearTarget?.customerUnitPrice ?? 0}
                  />
                </label>

                <label className="block">
                  <div className="text-xs text-slate-600">
                    Session Unit (IDR)
                  </div>
                  <input
                    className="soft-input mt-1 w-full text-right"
                    inputMode="numeric"
                    name="target.oneSessionUnitPrice"
                    defaultValue={yearTarget?.oneSessionUnitPrice ?? 0}
                  />
                </label>

                <label className="block">
                  <div className="text-xs text-slate-600">Sales (IDR)</div>
                  <input
                    className="soft-input mt-1 w-full text-right"
                    inputMode="numeric"
                    name="target.totalSalesAmount"
                    defaultValue={yearTarget?.totalSalesAmount ?? 0}
                  />
                </label>
              </div>

              <div className="mt-4 flex justify-end">
                <button type="submit" className="btn-primary">
                  Save Year Target
                </button>
              </div>
            </form>
          </div>
        ) : null}

        {/* Per-Trainer KPI (only when a specific branch is selected) */}
        {!isAllBranches ? (
          <div className="mt-6 rounded-xl bg-white/60 p-4 shadow-sm">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div>
                <div className="text-sm font-semibold text-slate-900">
                  Trainer Conduct KPI
                </div>
                <div className="mt-1 text-xs text-slate-600">
                  {selectedBranch?.name ?? "This branch"} ·{" "}
                  {trainerWindow.label}
                </div>
              </div>

              <AutoRefreshQueryForm
                action="/kpi"
                className="flex items-end gap-2"
              >
                <label className="block">
                  <div className="text-[11px] text-slate-600">Mode</div>
                  <select
                    name="trainerMode"
                    defaultValue={trainerMode}
                    className="soft-select mt-1"
                  >
                    <option value="branch">Branch (1–end)</option>
                    <option value="salary">Salary (16–15)</option>
                  </select>
                </label>

                <label className="block">
                  <div className="text-[11px] text-slate-600">View</div>
                  <select
                    name="trainerView"
                    defaultValue={trainerView}
                    className="soft-select mt-1"
                    disabled={trainerMode === "salary"}
                    title={
                      trainerMode === "salary"
                        ? "Salary mode uses payroll range; weekly breakdown is shown within it."
                        : undefined
                    }
                  >
                    <option value="monthly">Monthly</option>
                    <option value="weekly">Weekly</option>
                  </select>
                </label>
              </AutoRefreshQueryForm>
            </div>

            <div className="mt-4 overflow-x-auto">
              {trainerKpiList.length === 0 ? (
                <div className="rounded-lg bg-white/70 p-4 text-sm text-slate-700">
                  No trainer conduct data for this period.
                </div>
              ) : (
                <table className="w-full border-separate border-spacing-0 text-sm">
                  <thead>
                    <tr className="soft-thead text-left text-xs font-semibold tracking-wide uppercase">
                      <th className="soft-th">Trainer</th>
                      <th className="soft-th text-right">Sessions</th>
                      <th className="soft-th text-right">Hours</th>
                      <th className="soft-th text-right">Trials Done</th>
                      <th className="soft-th text-right">Free</th>
                      <th className="soft-th text-right">Paid Trial</th>
                      <th className="soft-th text-right">Paid</th>
                      <th className="soft-th text-right">Member</th>
                      <th className="soft-th text-right">Group</th>
                    </tr>
                  </thead>
                  <tbody>
                    {trainerKpiList.map((trainer) => (
                      <tr key={trainer.id} className="bg-white/60">
                        <td className="soft-td font-medium text-slate-900">
                          <a
                            href={`/employees/${trainer.id}`}
                            className="soft-link"
                          >
                            {trainer.name}
                          </a>
                        </td>
                        <td className="soft-td text-right">
                          {trainer.sessionsCount}
                        </td>
                        <td className="soft-td text-right">
                          {trainer.conductHours.toFixed(1)}
                        </td>
                        <td className="soft-td text-right">
                          {trainer.trialsDone}
                        </td>
                        <td className="soft-td text-right">
                          {trainer.freeTrialConducts}
                        </td>
                        <td className="soft-td text-right">
                          {trainer.paidTrialConducts}
                        </td>
                        <td className="soft-td text-right">
                          {trainer.paidConducts}
                        </td>
                        <td className="soft-td text-right">
                          {trainer.memberConducts}
                        </td>
                        <td className="soft-td text-right">
                          {trainer.groupConducts}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>

            {trainerMode === "salary" || trainerView === "weekly" ? (
              <div className="mt-4">
                <div className="text-xs font-semibold tracking-wide text-slate-700 uppercase">
                  Weekly breakdown
                </div>
                <div className="mt-2 overflow-x-auto">
                  {trainerWeeklyList.length === 0 ? (
                    <div className="rounded-lg bg-white/70 p-4 text-sm text-slate-700">
                      No weekly trainer conduct data for this period.
                    </div>
                  ) : (
                    <table className="w-full border-separate border-spacing-0 text-sm">
                      <thead>
                        <tr className="soft-thead text-left text-xs font-semibold tracking-wide uppercase">
                          <th className="soft-th">Week</th>
                          <th className="soft-th">Trainer</th>
                          <th className="soft-th text-right">Sessions</th>
                          <th className="soft-th text-right">Hours</th>
                          <th className="soft-th text-right">Trials Done</th>
                          <th className="soft-th text-right">Free</th>
                          <th className="soft-th text-right">Paid Trial</th>
                          <th className="soft-th text-right">Paid</th>
                          <th className="soft-th text-right">Member</th>
                          <th className="soft-th text-right">Group</th>
                        </tr>
                      </thead>
                      <tbody>
                        {trainerWeeklyList.map((row) => (
                          <tr
                            key={`${row.trainerId}-${row.weekStart.toISOString()}`}
                            className="bg-white/60"
                          >
                            <td className="soft-td font-medium whitespace-nowrap text-slate-900">
                              {shortDateFmt.format(row.weekStart)} –{" "}
                              {shortDateFmt.format(row.weekEnd)}
                            </td>
                            <td className="soft-td font-medium text-slate-900">
                              <a
                                href={`/employees/${row.trainerId}`}
                                className="soft-link"
                              >
                                {row.name}
                              </a>
                            </td>
                            <td className="soft-td text-right">
                              {row.sessionsCount}
                            </td>
                            <td className="soft-td text-right">
                              {row.conductHours.toFixed(1)}
                            </td>
                            <td className="soft-td text-right">
                              {row.trialsDone}
                            </td>
                            <td className="soft-td text-right">
                              {row.freeTrialConducts}
                            </td>
                            <td className="soft-td text-right">
                              {row.paidTrialConducts}
                            </td>
                            <td className="soft-td text-right">
                              {row.paidConducts}
                            </td>
                            <td className="soft-td text-right">
                              {row.memberConducts}
                            </td>
                            <td className="soft-td text-right">
                              {row.groupConducts}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </div>
              </div>
            ) : null}
          </div>
        ) : null}

        {!isTrainerView ? (
          /* Monthly KPI (mobile) */
          <div className="mt-6 grid gap-3 lg:hidden">
            {monthly.map((m) => (
              <div
                key={m.period}
                className="rounded-lg bg-white/70 p-3 shadow-sm"
              >
                <div className="text-sm font-semibold text-slate-900">
                  {m.label}
                </div>
                <div className="mt-2 grid grid-cols-2 gap-x-3 gap-y-2">
                  {monthlyRows.map((row) => (
                    <div
                      key={row.label}
                      className="col-span-2 grid grid-cols-2"
                    >
                      <div className="text-xs text-slate-600">{row.label}</div>
                      <div className="text-right text-sm font-medium text-slate-900">
                        {row.fmt(m)}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        ) : null}

        {!isTrainerView ? (
          /* Monthly KPI (desktop table) */
          <div className="soft-table-wrap mt-6 hidden lg:block">
            <table className="w-full border-separate border-spacing-0 text-sm">
              <thead>
                <tr className="soft-thead text-left text-xs font-semibold tracking-wide uppercase">
                  <th className="soft-th sticky left-0 z-10 min-w-[260px] bg-[rgba(226,232,240,0.9)] backdrop-blur">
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
                {monthlyRows.map((row) => (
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
        ) : null}

        {!isTrainerView ? (
          <div className="mt-3 text-xs text-slate-600">
            All KPI metrics are calculated from transactional data: Trial Done
            from TrialReservation (status=done), Ticket Buyers from Sale
            (new/renewal), Active Members from CustomerPass, Conduct Hours from
            ClassSession, Visits from SessionBooking (attended), and Withdrawals
            from Customer (globalStatus=memberInactive).
          </div>
        ) : null}
      </div>
    </div>
  );
}

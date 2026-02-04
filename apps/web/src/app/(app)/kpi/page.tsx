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
  const trainerSessions = await prisma.classSession.findMany({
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
      trainer: {
        select: {
          id: true,
          name: true,
          branchId: true,
          branch: { select: { id: true, name: true, code: true, color: true, status: true } },
        },
      },
      bookings: { select: { customerId: true, status: true } },
    },
  });

  // 5c. Trial reservations per trainer
  const trialsPerTrainer = await prisma.trialReservation.findMany({
    where: {
      ...branchFilter,
      status: "done",
      trialAt: { gte: trainerWindow.start, lte: trainerWindow.end },
      trainerId: { not: null },
    },
    select: {
      trainerId: true,
      trialAt: true,
      trainer: {
        select: {
          id: true,
          name: true,
          branchId: true,
          branch: { select: { id: true, name: true, code: true, color: true, status: true } },
        },
      },
    },
  });

  // Aggregate per-trainer stats
  const attendedStatuses = new Set(["attended", "late"]);

  const trainerStats = new Map<
    string,
    {
      name: string;
      branchId: string | null;
      branchName: string | null;
      branchCode: string | null;
      branchColor: string | null;
      branchStatus: "active" | "inactive" | null;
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
      branchId: string | null;
      branchName: string | null;
      branchCode: string | null;
      branchColor: string | null;
      branchStatus: "active" | "inactive" | null;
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

  const getTrainerWeekStat = (
    trainerId: string,
    name: string,
    date: Date,
    branch?: {
      id?: string | null;
      name?: string | null;
      code?: string | null;
      color?: string | null;
      status?: "active" | "inactive" | null;
    },
  ) => {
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
        branchId: branch?.id ?? null,
        branchName: branch?.name ?? null,
        branchCode: branch?.code ?? null,
        branchColor: branch?.color ?? null,
        branchStatus: branch?.status ?? null,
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
            sale: branchFilter,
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
    const trainerBranch = session.trainer?.branch ?? null;
    if (!trainerStats.has(session.trainerId)) {
      trainerStats.set(session.trainerId, {
        name: session.trainer?.name ?? "Unknown",
        branchId: trainerBranch?.id ?? null,
        branchName: trainerBranch?.name ?? null,
        branchCode: trainerBranch?.code ?? null,
        branchColor: trainerBranch?.color ?? null,
        branchStatus: trainerBranch?.status ?? null,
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
    if (!stats.branchId && trainerBranch?.id) {
      stats.branchId = trainerBranch.id;
      stats.branchName = trainerBranch.name ?? null;
      stats.branchCode = trainerBranch.code ?? null;
      stats.branchColor = trainerBranch.color ?? null;
      stats.branchStatus = trainerBranch.status ?? null;
    }
    const weekStats = getTrainerWeekStat(
      session.trainerId,
      stats.name,
      session.date,
      trainerBranch ?? undefined,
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
    const trainerBranch = trial.trainer?.branch ?? null;
    if (!trainerStats.has(trial.trainerId)) {
      trainerStats.set(trial.trainerId, {
        name: trial.trainer?.name ?? "Unknown",
        branchId: trainerBranch?.id ?? null,
        branchName: trainerBranch?.name ?? null,
        branchCode: trainerBranch?.code ?? null,
        branchColor: trainerBranch?.color ?? null,
        branchStatus: trainerBranch?.status ?? null,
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
    const stats = trainerStats.get(trial.trainerId)!;
    if (!stats.branchId && trainerBranch?.id) {
      stats.branchId = trainerBranch.id;
      stats.branchName = trainerBranch.name ?? null;
      stats.branchCode = trainerBranch.code ?? null;
      stats.branchColor = trainerBranch.color ?? null;
      stats.branchStatus = trainerBranch.status ?? null;
    }
    stats.trialsDone += 1;

    if (trial.trialAt) {
      const name = stats.name;
      const weekStats = getTrainerWeekStat(
        trial.trainerId,
        name,
        trial.trialAt,
        trainerBranch ?? undefined,
      );
      weekStats.trialsDone += 1;
    }
  }

  const trainerKpiList = Array.from(trainerStats.entries())
    .map(([id, stats]) => ({
      id,
      name: stats.name,
      branchId: stats.branchId,
      branchName: stats.branchName,
      branchCode: stats.branchCode,
      branchColor: stats.branchColor,
      branchStatus: stats.branchStatus,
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
      branchId: stats.branchId,
      branchName: stats.branchName,
      branchCode: stats.branchCode,
      branchColor: stats.branchColor,
      branchStatus: stats.branchStatus,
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

    const label = `${monthNameFmt.format(new Date(p.year, p.month - 1, 1))}`;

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
    if (!m.hasData) return null;
    const denom = m.ticketBuyersRenewal + m.withdrawalsNotRenewed;
    if (denom <= 0) return null;
    return (m.ticketBuyersRenewal / denom) * 100;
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
      key: "ticketBuyers",
      label: t(locale, "kpi.ticketBuyersNewRenew"),
      title: "Pembelian tiket (New + Renewal)",
      colClassName: "w-[9%]",
      invertGap: false,
      kind: "int",
      targetField: "target.ticketBuyers",
      inputMode: "numeric",
      getMonth: (m: MonthlyKpi) => (m.hasData ? m.ticketBuyers : null),
      getScore: () => (hasAnyDataInYear ? yearScore.ticketBuyers : null),
      getTarget: () => yearTarget?.ticketBuyers ?? null,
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
      key: "buyRate",
      label: t(locale, "kpi.ticketBuyRate"),
      title: "Ticket Buyers ÷ Trial Done",
      colClassName: "w-[6%]",
      invertGap: false,
      kind: "pct",
      targetField: "target.ticketBuyRateNewPct",
      inputMode: "decimal",
      getMonth: (m: MonthlyKpi) =>
        m.hasData && m.ticketBuyRatePct != null ? m.ticketBuyRatePct : null,
      getScore: () =>
        hasAnyDataInYear ? yearScore.ticketBuyRateNewPct : null,
      getTarget: () => yearTarget?.ticketBuyRateNewPct ?? null,
    },
    {
      key: "renewalRate",
      label: t(locale, "kpi.ticketBuyRateRenewal"),
      title: "Renewal ÷ (Renewal + Withdrawals)",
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
      title: "Visits ÷ Active Members",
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
      label: `${t(locale, "kpi.customerUnitPrice")} (Rp)`,
      title: "Total Sales ÷ Active Members",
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
      label: `${t(locale, "kpi.oneSessionUnitPrice")} (Rp)`,
      title: "Total Sales ÷ Conduct Hours",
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
      label: `${t(locale, "kpi.monthlySales")} (Rp)`,
      title: "Total sales amount",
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

  return (
    <div>
      <PageTitle
        title={t(locale, "page.kpi.title")}
        description={`${t(locale, "page.kpi.desc")} · ${isAllBranches ? t(locale, "kpi.allBranches") : (selectedBranch?.code ?? selectedBranch?.name ?? "Store")} · ${rangeLabel}`}
        right={
          !isTrainerView && periodMode === "yearly" ? (
            <DownloadCsvButton
              fileName={csvFileName}
              headers={csvHeaders}
              rows={csvRows}
            />
          ) : null
        }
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
                  {fy}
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

        {!isTrainerView &&
        periodMode === "yearly" &&
        canSeeYearTargetEdit &&
        !canEditYearTarget ? (
          <div className="mt-2 text-xs text-slate-600">
            Pilih branch (bukan All Branches) untuk edit target.
          </div>
        ) : null}

        {!isTrainerView && periodMode === "monthly" ? (
          /* Monthly KPI (mobile) */
          <div className="mt-4 grid gap-3 lg:hidden">
            {monthlyDisplay.map((m) => (
              <div
                key={m.period}
                className="rounded-lg bg-white/70 p-3 shadow-sm"
              >
                <div className="text-sm font-semibold text-slate-900">
                  {m.label}
                </div>
                <div className="mt-2 grid grid-cols-2 gap-x-3 gap-y-2">
                  {kpiMatrixRows.map((row) => (
                    <div
                      key={row.key}
                      className="col-span-2 grid grid-cols-2"
                    >
                      <div className="text-xs text-slate-600">{row.label}</div>
                      <div className="text-right text-sm font-medium text-slate-900">
                        {fmtValue(row.kind, row.getMonth(m))}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        ) : null}

        {!isTrainerView && periodMode === "monthly" ? (
          /* Monthly KPI (desktop table) */
          <div className="soft-table-wrap mt-4 hidden lg:block">
            <table className="w-full border-separate border-spacing-0 text-sm">
              <thead>
                <tr className="soft-thead text-left text-xs font-semibold tracking-wide uppercase">
                  <th className="soft-th sticky left-0 z-10 min-w-[260px] bg-[rgba(226,232,240,0.9)] backdrop-blur">
                    {t(locale, "kpi.monthly")}
                  </th>
                  {monthlyDisplay.map((m) => (
                    <th
                      key={m.period}
                      className="soft-th min-w-[72px] whitespace-nowrap text-center"
                    >
                      {m.label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {kpiMatrixRows.map((row) => (
                  <tr key={row.key} className="bg-white/60">
                    <td className="soft-td sticky left-0 z-10 bg-[rgba(255,255,255,0.85)] font-medium text-slate-900 backdrop-blur">
                      {row.label}
                    </td>
                    {monthlyDisplay.map((m) => (
                      <td
                        key={m.period}
                        className="soft-td whitespace-nowrap text-center tabular-nums text-slate-700"
                      >
                        {fmtValue(row.kind, row.getMonth(m))}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : null}

        {/* Per-Trainer KPI */}
        {periodMode === "monthly" ? (
          <div className="mt-6 rounded-xl bg-white/60 p-4 shadow-sm">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div>
                <div className="text-sm font-semibold text-slate-900">
                  Trainer Conduct KPI
                </div>
                <div className="mt-1 text-xs text-slate-600">
                  {isAllBranches
                    ? t(locale, "kpi.allBranches")
                    : (selectedBranch?.name ?? "This branch")} ·{" "}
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
                    disabled={periodMode === "monthly"}
                    title={
                      periodMode === "monthly"
                        ? "Monthly view uses calendar month."
                        : undefined
                    }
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
                    disabled={periodMode === "monthly" || trainerMode === "salary"}
                    title={
                      periodMode === "monthly"
                        ? "Monthly view uses calendar month."
                        : trainerMode === "salary"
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
                          <div className="flex flex-wrap items-center gap-2">
                            <a
                              href={`/employees/${trainer.id}`}
                              className="soft-link"
                            >
                              {trainer.name}
                            </a>
                            {trainer.branchId ? (
                              <BranchPill
                                code={trainer.branchCode}
                                name={trainer.branchName}
                                color={trainer.branchColor}
                                status={trainer.branchStatus}
                                className="text-[10px]"
                              />
                            ) : null}
                          </div>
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

            {periodMode !== "monthly" &&
            (trainerMode === "salary" || trainerView === "weekly") ? (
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
                              <div className="flex flex-wrap items-center gap-2">
                                <a
                                  href={`/employees/${row.trainerId}`}
                                  className="soft-link"
                                >
                                  {row.name}
                                </a>
                                {row.branchId ? (
                                  <BranchPill
                                    code={row.branchCode}
                                    name={row.branchName}
                                    color={row.branchColor}
                                    status={row.branchStatus}
                                    className="text-[10px]"
                                  />
                                ) : null}
                              </div>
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

        {!isTrainerView && periodMode === "yearly" ? (
          /* KPI Yearly (single table) */
          <div className="soft-table-wrap mt-4" style={{ overflowX: "hidden" }}>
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

                <table className="w-full table-fixed border-separate border-spacing-0 text-[11px]">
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
                          <input
                            className="soft-input h-7 w-full px-1 py-1 text-center text-[11px]"
                            inputMode={kpi.inputMode}
                            name={kpi.targetField}
                            defaultValue={kpi.getTarget() ?? ""}
                          />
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
              <table className="w-full table-fixed border-separate border-spacing-0 text-[11px]">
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

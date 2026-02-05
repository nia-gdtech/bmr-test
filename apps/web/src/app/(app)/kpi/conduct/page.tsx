import { PageTitle } from "@/components/PageTitle";
import { AutoRefreshQueryForm } from "@/components/AutoRefreshQueryForm";
import { BranchPill } from "@/components/BranchPill";
import { DownloadCsvButton } from "@/components/DownloadCsvButton";
import { getBranchId, getRole } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { getLocale, t } from "@/lib/i18n";
import Link from "next/link";

export const dynamic = "force-dynamic";

type BranchRow = { id: string; name: string; code: string | null };

const ALL_BRANCHES = "__all__";

function parseYearMonth(
  value: string | undefined,
): { year: number; monthIndex: number } | null {
  if (!value) return null;
  const m = /^([0-9]{4})-([0-9]{2})$/.exec(value);
  if (!m) return null;
  const year = Number(m[1]);
  const month = Number(m[2]);
  if (!Number.isFinite(year) || !Number.isFinite(month)) return null;
  if (year < 2000 || year > 3000) return null;
  if (month < 1 || month > 12) return null;
  return { year, monthIndex: month - 1 };
}

function startOfMonth(d: Date): Date {
  const start = new Date(d.getFullYear(), d.getMonth(), 1);
  start.setHours(0, 0, 0, 0);
  return start;
}

function endOfMonth(d: Date): Date {
  const end = new Date(d.getFullYear(), d.getMonth() + 1, 0);
  end.setHours(23, 59, 59, 999);
  return end;
}

function payrollRangeForMonth(
  locale: string,
  monthDate: Date,
): { start: Date; end: Date; label: string } {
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
}

function conductUnitsFromSession(s: { startTime: Date; endTime: Date }): number {
  const startMins = s.startTime.getHours() * 60 + s.startTime.getMinutes();
  const endMins = s.endTime.getHours() * 60 + s.endTime.getMinutes();
  const mins = Math.max(0, endMins - startMins);
  if (mins <= 0) return 1;
  return mins / 60;
}

type ConductTotals = {
  freeTrialUnits: number;
  paidTrialUnits: number;
  paidSessionUnits: number;
  groupSessionUnits: number;
  totalUnits: number;
};

function emptyConductTotals(): ConductTotals {
  return {
    freeTrialUnits: 0,
    paidTrialUnits: 0,
    paidSessionUnits: 0,
    groupSessionUnits: 0,
    totalUnits: 0,
  };
}

function addConductTotals(
  totals: ConductTotals,
  row: {
    freeTrialUnits: number;
    paidTrialUnits: number;
    paidSessionUnits: number;
    groupSessionUnits: number;
    totalUnits: number;
  },
) {
  totals.freeTrialUnits += row.freeTrialUnits;
  totals.paidTrialUnits += row.paidTrialUnits;
  totals.paidSessionUnits += row.paidSessionUnits;
  totals.groupSessionUnits += row.groupSessionUnits;
  totals.totalUnits += row.totalUnits;
}

export default async function KpiConductPage({
  searchParams,
}: {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}) {
  const sp = searchParams ? await searchParams : {};

  const locale = await getLocale();
  const role = await getRole();
  const branchId = await getBranchId();

  const scopedBranchId = role === "cs" && branchId ? branchId : null;

  const branchParam = typeof sp.branchId === "string" ? sp.branchId : undefined;
  const trainerModeParam =
    typeof sp.trainerMode === "string" ? sp.trainerMode : undefined;
  const trainerMonthParam =
    typeof sp.trainerMonth === "string" ? sp.trainerMonth : undefined;

  const trainerMode: "branch" | "salary" =
    trainerModeParam === "salary" ? "salary" : "branch";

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

  const isAllBranches = Boolean(!scopedBranchId) && selectedBranchId === ALL_BRANCHES;

  const selectedBranch =
    selectedBranchId && selectedBranchId !== ALL_BRANCHES
      ? (branches.find((b) => b.id === selectedBranchId) ?? null)
      : null;

  const branchIds = branches.map((b) => b.id);

  const selectedMonth = (() => {
    const parsed = parseYearMonth(trainerMonthParam);
    if (parsed) return new Date(parsed.year, parsed.monthIndex, 1);
    const today = new Date();
    return new Date(today.getFullYear(), today.getMonth(), 1);
  })();

  const trainerMonthValue = `${selectedMonth.getFullYear()}-${String(
    selectedMonth.getMonth() + 1,
  ).padStart(2, "0")}`;

  const windowInfo =
    trainerMode === "salary"
      ? payrollRangeForMonth(locale, selectedMonth)
      : {
          start: startOfMonth(selectedMonth),
          end: endOfMonth(selectedMonth),
          label: new Intl.DateTimeFormat(locale, {
            month: "long",
            year: "numeric",
          }).format(selectedMonth),
        };

  const branchFilter = isAllBranches
    ? { branchId: { in: branchIds } }
    : selectedBranchId && selectedBranchId !== ALL_BRANCHES
      ? { branchId: selectedBranchId }
      : { branchId: { in: branchIds } };

  const branchFilterNullable = isAllBranches
    ? { OR: [{ branchId: null }, { branchId: { in: branchIds } }] }
    : selectedBranchId && selectedBranchId !== ALL_BRANCHES
      ? { branchId: selectedBranchId }
      : { OR: [{ branchId: null }, { branchId: { in: branchIds } }] };

  const [trainerTrialReservations, trainerMemberReservations, trainerClassSessions] =
    await Promise.all([
      prisma.trialReservation.findMany({
        where: {
          ...branchFilterNullable,
          trialAt: { gte: windowInfo.start, lte: windowInfo.end },
          status: "done",
          trainerId: { not: null },
        },
        select: { trainerId: true, trialType: true },
        take: 200_000,
      }),
      prisma.memberReservation.findMany({
        where: {
          ...branchFilter,
          date: { gte: windowInfo.start, lte: windowInfo.end },
          status: "done",
          trainerId: { not: null },
        },
        select: { trainerId: true, startTime: true, endTime: true },
        take: 200_000,
      }),
      prisma.classSession.findMany({
        where: {
          ...branchFilter,
          date: { gte: windowInfo.start, lte: windowInfo.end },
          status: "done",
          trainerId: { not: null },
        },
        select: { trainerId: true, startTime: true, endTime: true, kind: true },
        take: 200_000,
      }),
    ]);

  const trainerIdSet = new Set<string>();
  for (const r of trainerTrialReservations) if (r.trainerId) trainerIdSet.add(r.trainerId);
  for (const r of trainerMemberReservations) if (r.trainerId) trainerIdSet.add(r.trainerId);
  for (const r of trainerClassSessions) if (r.trainerId) trainerIdSet.add(r.trainerId);
  const trainerIdsUnique = Array.from(trainerIdSet);

  const trainerMeta =
    trainerIdsUnique.length > 0
      ? await prisma.employee.findMany({
          where: { id: { in: trainerIdsUnique } },
          select: {
            id: true,
            name: true,
            branch: {
              select: { id: true, name: true, code: true, color: true, status: true },
            },
          },
          take: 10_000,
        })
      : [];

  const trainerById = new Map(trainerMeta.map((t) => [t.id, t] as const));

  const trainerConductItemsCount =
    trainerTrialReservations.length +
    trainerMemberReservations.length +
    trainerClassSessions.length;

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

  const csvBranchSlug = (selectedBranch?.code ?? selectedBranch?.name ?? "all")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "");
  const csvFileName = `kpi-conduct-${trainerMonthValue}-${trainerMode}-${csvBranchSlug || "branch"}.csv`;
  const csvHeaders = [
    "Trainer",
    "Branch",
    "Free Trial",
    "Paid Trial",
    "Paid Session",
    "Group Class",
    "Total",
  ];
  const csvRows = trainerKpiList.map((row) => [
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
        description={`Conduct · ${windowInfo.label}`}
      />

      <div className="flex flex-wrap items-end justify-between gap-3">
        <AutoRefreshQueryForm
          action="/kpi/conduct"
          className="flex flex-wrap items-end gap-3"
        >
          <label className="block">
            <div className="text-xs text-[#666]">Month</div>
            <input
              name="trainerMonth"
              type="month"
              defaultValue={trainerMonthValue}
              className="soft-input mt-1"
            />
          </label>

          <label className="block">
            <div className="text-xs text-[#6b4f4f]">Period</div>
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
          fileName={csvFileName}
          headers={csvHeaders}
          rows={csvRows}
          label="Download CSV"
        />
      </div>

      <div className="mt-4 rounded-xl bg-white/60 p-4 text-sm text-[#333] shadow-sm">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <div>
            <span className="text-[#999]">Done items:</span>{" "}
            <span className="font-semibold text-[#222]">
              {trainerConductItemsCount}
            </span>
          </div>
          <div>
            <span className="text-[#8b6b6b]">Total units:</span>{" "}
            <span className="font-semibold text-[#390002]">
              {nf1.format(trainerConductGrandTotal.totalUnits)}
            </span>
          </div>
        </div>
      </div>

      <div className="mt-4 space-y-3">
        {trainerKpiList.length === 0 ? (
          <div className="rounded-lg bg-white/70 p-4 text-sm text-[#4a3535]">
            No trainer conduct data for this period.
          </div>
        ) : (
          <>
            {trainerConductByBranch.map((group) => {
              const branchLabel = group.branchName ?? "No branch";
              return (
                <details key={group.key} className="group rounded-lg border border-slate-200 bg-white shadow-sm overflow-hidden" open>
                  <summary className="flex cursor-pointer list-none items-center justify-between gap-3 bg-slate-50 p-4 transition-colors hover:bg-slate-100 [&::-webkit-details-marker]:hidden border-b border-transparent group-open:border-slate-200">
                    <div className="flex items-center gap-3">
                      <svg
                        className="h-4 w-4 text-[#8b6b6b] transition-transform group-open:rotate-90"
                        fill="none"
                        viewBox="0 0 24 24"
                        stroke="currentColor"
                        strokeWidth={2}
                      >
                        <path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" />
                      </svg>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-semibold text-[#390002]">{branchLabel}</span>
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
                      <span className="text-sm font-semibold text-[#4a3535] tabular-nums">
                        {nf1.format(group.totals.totalUnits)} units
                      </span>
                      <span className="text-xs text-[#8b6b6b] group-open:hidden">Click to expand</span>
                    </div>
                  </summary>

                  <div className="w-full overflow-x-auto">
                    <table className="min-w-[800px] w-full border-separate border-spacing-0 text-sm">
                      <thead>
                        <tr className="soft-thead text-left text-xs font-bold tracking-wide uppercase">
                          <th className="soft-th">Trainer</th>
                          <th className="soft-th text-center">Free Trial</th>
                          <th className="soft-th text-center">Paid Trial</th>
                          <th className="soft-th text-center">Paid Session</th>
                          <th className="soft-th text-center">Group Class</th>
                          <th className="soft-th text-center">Total</th>
                          <th className="soft-th w-16 text-center">Detail</th>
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
                              className="bg-white/60 hover:bg-[#f5f5f5]/80 transition-colors"
                            >
                              <td className="soft-td font-medium text-[#390002]">
                                <a href={`/employees/${trainer.id}`} className="soft-link">
                                  {trainer.name}
                                </a>
                              </td>
                              <td className="soft-td text-center tabular-nums">
                                {nf1.format(trainer.freeTrialUnits)}
                              </td>
                              <td className="soft-td text-center tabular-nums">
                                {nf1.format(trainer.paidTrialUnits)}
                              </td>
                              <td className="soft-td text-center tabular-nums">
                                {nf1.format(trainer.paidSessionUnits)}
                              </td>
                              <td className="soft-td text-center tabular-nums">
                                {nf1.format(trainer.groupSessionUnits)}
                              </td>
                              <td className="soft-td text-center tabular-nums font-semibold">
                                {trainer.totalUnitsLabel}
                              </td>
                              <td className="soft-td text-center">
                                <Link href={historyHref} className="soft-link">
                                  View
                                </Link>
                              </td>
                            </tr>
                          );
                        })}
                        <tr className="bg-[#f5f0f0]/70">
                          <td className="soft-td font-semibold text-[#3a2828]">
                            Total {branchLabel}
                          </td>
                          <td className="soft-td text-center tabular-nums font-semibold">
                            {nf1.format(group.totals.freeTrialUnits)}
                          </td>
                          <td className="soft-td text-center tabular-nums font-semibold">
                            {nf1.format(group.totals.paidTrialUnits)}
                          </td>
                          <td className="soft-td text-center tabular-nums font-semibold">
                            {nf1.format(group.totals.paidSessionUnits)}
                          </td>
                          <td className="soft-td text-center tabular-nums font-semibold">
                            {nf1.format(group.totals.groupSessionUnits)}
                          </td>
                          <td className="soft-td text-center tabular-nums font-semibold">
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

            <div className="rounded-xl bg-emerald-50/70 p-4 shadow-sm">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <span className="text-sm font-bold text-emerald-900">Grand Total</span>
                <div className="flex items-center gap-4 text-sm font-semibold text-emerald-900 tabular-nums">
                  <span>Free Trial: {nf1.format(trainerConductGrandTotal.freeTrialUnits)}</span>
                  <span>Paid Trial: {nf1.format(trainerConductGrandTotal.paidTrialUnits)}</span>
                  <span>Paid Session: {nf1.format(trainerConductGrandTotal.paidSessionUnits)}</span>
                  <span>Group Class: {nf1.format(trainerConductGrandTotal.groupSessionUnits)}</span>
                  <span className="text-base">Total: {nf1.format(trainerConductGrandTotal.totalUnits)}</span>
                </div>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

import Link from "next/link";
import { redirect } from "next/navigation";

import { PageTitle } from "@/components/PageTitle";
import { AutoRefreshQueryForm } from "@/components/AutoRefreshQueryForm";
import { DownloadCsvButton } from "@/components/DownloadCsvButton";
import { getBranchId, getRole } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { getLocale, t } from "@/lib/i18n";

type SearchParams = Record<string, string | string[] | undefined>;

function getFirst(searchParams: SearchParams, key: string): string | undefined {
  const value = searchParams[key];
  if (Array.isArray(value)) return value[0];
  return value;
}

export const dynamic = "force-dynamic";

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

function conductUnitsFromSession(s: {
  startTime: Date | null;
  endTime: Date | null;
}): number {
  if (!s.startTime || !s.endTime) return 1;
  const startMins = s.startTime.getHours() * 60 + s.startTime.getMinutes();
  const endMins = s.endTime.getHours() * 60 + s.endTime.getMinutes();
  const mins = Math.max(0, endMins - startMins);
  if (mins <= 0) return 1;
  return mins / 60;
}

export default async function MyConductPage({
  searchParams,
}: {
  searchParams?: Promise<SearchParams>;
}) {
  const locale = await getLocale();
  const role = await getRole();
  const branchId = await getBranchId();

  // The app does not currently store the logged-in employee id, only role + branch.
  // So /me behaves as a picker (and auto-redirects when unambiguous).
  if (!role) redirect("/login");
  if (role !== "trainer" && role !== "admin" && role !== "cs") {
    redirect("/forbidden");
  }

  const sp = searchParams ? await searchParams : {};
  const trainerMonth = getFirst(sp, "trainerMonth");
  const trainerMode = getFirst(sp, "trainerMode");
  const trainerBranchId =
    getFirst(sp, "branchId") ??
    getFirst(sp, "trainerBranchId") ??
    branchId ??
    undefined;

  const selectedTrainerId = getFirst(sp, "trainerId");

  const selectedMonth = (() => {
    const parsed = parseYearMonth(trainerMonth);
    if (parsed) return new Date(parsed.year, parsed.monthIndex, 1);
    const today = new Date();
    return new Date(today.getFullYear(), today.getMonth(), 1);
  })();

  const trainerMonthValue = `${selectedMonth.getFullYear()}-${String(
    selectedMonth.getMonth() + 1,
  ).padStart(2, "0")}`;

  const mode: "branch" | "salary" =
    trainerMode === "salary" ? "salary" : "branch";

  const windowInfo =
    mode === "salary"
      ? payrollRangeForMonth(locale, selectedMonth)
      : {
          start: startOfMonth(selectedMonth),
          end: endOfMonth(selectedMonth),
          label: new Intl.DateTimeFormat(locale, {
            month: "long",
            year: "numeric",
          }).format(selectedMonth),
        };

  const qs = new URLSearchParams();
  qs.set("trainerMonth", trainerMonthValue);
  qs.set("trainerMode", mode);
  const suffix = qs.toString() ? `?${qs.toString()}` : "";

  const scopedBranchId = (role === "trainer" || role === "cs") && branchId ? branchId : null;

  const selectedBranchId = scopedBranchId ?? trainerBranchId ?? null;

  const branchMeta = selectedBranchId
    ? await prisma.branch.findUnique({
        where: { id: selectedBranchId },
        select: { code: true, name: true, color: true, status: true },
      })
    : null;

  if (selectedTrainerId) {
    const selected = await prisma.employee.findFirst({
      where: {
        id: selectedTrainerId,
        status: "active",
        ...(selectedBranchId ? { branchId: selectedBranchId } : {}),
        roleLabel: { contains: "trainer", mode: "insensitive" },
      },
      select: { id: true },
    });

    if (selected) {
      redirect(`/kpi/conduct/${selected.id}${suffix}`);
    }
  }

  const trainers = await prisma.employee.findMany({
    where: {
      status: "active",
      ...(selectedBranchId ? { branchId: selectedBranchId } : {}),
      roleLabel: { contains: "trainer", mode: "insensitive" },
    },
    select: {
      id: true,
      name: true,
      roleLabel: true,
      branch: { select: { id: true, name: true, code: true, color: true } },
    },
    orderBy: [{ name: "asc" }],
    take: 500,
  });

  if (trainers.length === 1) {
    redirect(`/kpi/conduct/${trainers[0]!.id}${suffix}`);
  }

  const trainerIds = trainers.map((tr) => tr.id);

  const [trainerTrialReservations, trainerMemberReservations, trainerClassSessions] =
    trainerIds.length
      ? await Promise.all([
          prisma.trialReservation.findMany({
            where: {
              trainerId: { in: trainerIds },
              status: "done",
              trialAt: { gte: windowInfo.start, lte: windowInfo.end },
              ...(selectedBranchId ? { branchId: selectedBranchId } : {}),
            },
            select: {
              trainerId: true,
              trialType: true,
            },
            take: 50_000,
          }),
          prisma.memberReservation.findMany({
            where: {
              trainerId: { in: trainerIds },
              status: "done",
              date: { gte: windowInfo.start, lte: windowInfo.end },
              ...(selectedBranchId ? { branchId: selectedBranchId } : {}),
            },
            select: {
              trainerId: true,
              startTime: true,
              endTime: true,
            },
            take: 50_000,
          }),
          prisma.classSession.findMany({
            where: {
              trainerId: { in: trainerIds },
              status: "done",
              date: { gte: windowInfo.start, lte: windowInfo.end },
              ...(selectedBranchId ? { branchId: selectedBranchId } : {}),
            },
            select: {
              trainerId: true,
              startTime: true,
              endTime: true,
              kind: true,
            },
            take: 50_000,
          }),
        ])
      : [[], [], []];

  const trainerById = new Map(trainers.map((tr) => [tr.id, tr] as const));
  const trainerStats = new Map<
    string,
    {
      name: string;
      freeTrialUnits: number;
      paidTrialUnits: number;
      paidSessionUnits: number;
      groupSessionUnits: number;
    }
  >();

  const ensureTrainerStats = (trainerId: string) => {
    if (trainerStats.has(trainerId)) return trainerStats.get(trainerId)!;
    const meta = trainerById.get(trainerId);
    const row = {
      name: meta?.name ?? "Unknown",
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
    stats.paidSessionUnits += conductUnitsFromSession({
      startTime: r.startTime ?? null,
      endTime: r.endTime ?? null,
    });
  }

  for (const r of trainerClassSessions) {
    if (!r.trainerId) continue;
    const stats = ensureTrainerStats(r.trainerId);
    const units = conductUnitsFromSession({
      startTime: r.startTime ?? null,
      endTime: r.endTime ?? null,
    });

    if (r.kind === "freeTrial") stats.freeTrialUnits += units;
    else if (r.kind === "paidTrial") stats.paidTrialUnits += units;
    else if (r.kind === "groupSession") stats.groupSessionUnits += units;
    else stats.paidSessionUnits += units;
  }

  const nf1 = new Intl.NumberFormat(locale, {
    maximumFractionDigits: 1,
    minimumFractionDigits: 0,
  });

  const rows = Array.from(trainerStats.entries())
    .map(([id, stats]) => {
      const total =
        stats.freeTrialUnits +
        stats.paidTrialUnits +
        stats.paidSessionUnits +
        stats.groupSessionUnits;
      return {
        id,
        name: stats.name,
        freeTrialUnits: stats.freeTrialUnits,
        paidTrialUnits: stats.paidTrialUnits,
        paidSessionUnits: stats.paidSessionUnits,
        groupSessionUnits: stats.groupSessionUnits,
        totalUnits: total,
        totalUnitsLabel: nf1.format(total),
      };
    })
    .sort((a, b) => b.totalUnits - a.totalUnits);

  const grand = rows.reduce(
    (acc, r) => {
      acc.freeTrialUnits += r.freeTrialUnits;
      acc.paidTrialUnits += r.paidTrialUnits;
      acc.paidSessionUnits += r.paidSessionUnits;
      acc.groupSessionUnits += r.groupSessionUnits;
      acc.totalUnits += r.totalUnits;
      return acc;
    },
    {
      freeTrialUnits: 0,
      paidTrialUnits: 0,
      paidSessionUnits: 0,
      groupSessionUnits: 0,
      totalUnits: 0,
    },
  );

  const csvBranchSlug = (branchMeta?.code ?? branchMeta?.name ?? "branch")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "");
  const fileName = `kpi-conduct-${trainerMonthValue}-${mode}-${csvBranchSlug || "branch"}.csv`;
  const headers = [
    "Trainer",
    "Free Trial",
    "Paid Trial",
    "Paid Session",
    "Group Class",
    "Total",
  ];
  const csvRows = rows.map((r) => [
    r.name,
    nf1.format(r.freeTrialUnits),
    nf1.format(r.paidTrialUnits),
    nf1.format(r.paidSessionUnits),
    nf1.format(r.groupSessionUnits),
    nf1.format(r.totalUnits),
  ]);

  return (
    <div className="space-y-6">
      <PageTitle title={t(locale, "nav.kpi")} />

      <div className="soft-panel">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <div className="text-sm font-semibold text-[#390002]">Trainer Conduct KPI</div>
            <div className="mt-1 text-xs text-[#6b4f4f]">
              {windowInfo.label}
            </div>
          </div>

          <DownloadCsvButton
            fileName={fileName}
            headers={headers}
            rows={csvRows}
            label="Download CSV"
          />
        </div>

        <div className="mt-3 flex flex-wrap items-end justify-between gap-3">
          <AutoRefreshQueryForm action="/kpi/conduct/me" className="flex flex-wrap items-end gap-3">
            <label className="block">
              <div className="text-xs text-[#6b4f4f]">Month</div>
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
                defaultValue={mode}
                className="soft-select mt-1"
              >
                <option value="branch">Calendar month</option>
                <option value="salary">Salary (16–15)</option>
              </select>
            </label>

            {selectedBranchId ? (
              <input type="hidden" name="branchId" value={selectedBranchId} />
            ) : null}
          </AutoRefreshQueryForm>
        </div>

        {rows.length === 0 ? (
          <div className="mt-4 rounded-lg bg-white/70 p-4 text-sm text-[#4a3535]">
            No trainer conduct data for this period.
          </div>
        ) : (
          <div className="mt-4 overflow-x-auto">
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
                {rows.map((r) => {
                  const historyHref = `/kpi/conduct/${r.id}${suffix}`;
                  return (
                    <tr
                      key={r.id}
                      className="bg-white/60 hover:bg-[#f5f0f0]/80 transition-colors"
                    >
                      <td className="soft-td font-medium text-[#390002]">
                        {r.name}
                      </td>
                      <td className="soft-td !text-center tabular-nums">
                        {nf1.format(r.freeTrialUnits)}
                      </td>
                      <td className="soft-td !text-center tabular-nums">
                        {nf1.format(r.paidTrialUnits)}
                      </td>
                      <td className="soft-td !text-center tabular-nums">
                        {nf1.format(r.paidSessionUnits)}
                      </td>
                      <td className="soft-td !text-center tabular-nums">
                        {nf1.format(r.groupSessionUnits)}
                      </td>
                      <td className="soft-td !text-center tabular-nums font-semibold">
                        {r.totalUnitsLabel}
                      </td>
                      <td className="soft-td text-center">
                        <Link
                          href={historyHref}
                          className="inline-flex items-center gap-2 whitespace-nowrap rounded-md px-2.5 py-1 text-[#8b6b6b] hover:bg-[#ebe4e4] hover:text-[#4a3535]"
                          title="View detail"
                          aria-label={`View detail for ${r.name}`}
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
                <tr className="bg-[#f5f0f0]/70">
                  <td className="soft-td font-semibold text-[#3a2828]">Grand Total</td>
                  <td className="soft-td !text-center tabular-nums font-semibold">
                    {nf1.format(grand.freeTrialUnits)}
                  </td>
                  <td className="soft-td !text-center tabular-nums font-semibold">
                    {nf1.format(grand.paidTrialUnits)}
                  </td>
                  <td className="soft-td !text-center tabular-nums font-semibold">
                    {nf1.format(grand.paidSessionUnits)}
                  </td>
                  <td className="soft-td !text-center tabular-nums font-semibold">
                    {nf1.format(grand.groupSessionUnits)}
                  </td>
                  <td className="soft-td !text-center tabular-nums font-semibold">
                    {nf1.format(grand.totalUnits)}
                  </td>
                  <td className="soft-td" />
                </tr>
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

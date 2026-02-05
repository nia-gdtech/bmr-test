import { AutoRefreshQueryForm } from "@/components/AutoRefreshQueryForm";
import { BranchPill } from "@/components/BranchPill";
import { getBranchId, getRole } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { getLocale } from "@/lib/i18n";
import { AssessmentModalButton } from "@/app/(app)/employees/[id]/_components/AssessmentModal";
import Link from "next/link";
import { redirect } from "next/navigation";
import { isAllowed } from "@/lib/routeAccess";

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

function conductUnitsFromSession(s: { startTime: Date; endTime: Date }): number {
  const startMins = s.startTime.getHours() * 60 + s.startTime.getMinutes();
  const endMins = s.endTime.getHours() * 60 + s.endTime.getMinutes();
  const mins = Math.max(0, endMins - startMins);
  if (mins <= 0) return 1;
  return mins / 60;
}

function durationMinsFromSession(s: { startTime: Date; endTime: Date }): number {
  const startMins = s.startTime.getHours() * 60 + s.startTime.getMinutes();
  const endMins = s.endTime.getHours() * 60 + s.endTime.getMinutes();
  return Math.max(0, endMins - startMins);
}

function BackIcon({ className }: { className?: string }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width="24"
      height="24"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
    >
      <path d="M15 18l-6-6 6-6" />
    </svg>
  );
}

function kindLabel(
  kind: "freeTrial" | "paidTrial" | "paidSession" | "groupSession",
): string {
  if (kind === "freeTrial") return "Free Trial";
  if (kind === "paidTrial") return "Paid Trial";
  if (kind === "groupSession") return "Group Class";
  return "Paid Session";
}

type HistoryRow = {
  id: string;
  date: Date;
  startTime: Date | null;
  endTime: Date | null;
  branch: {
    id: string;
    name: string;
    code: string | null;
    color: string | null;
    status: "active" | "inactive";
  };
  kind: "freeTrial" | "paidTrial" | "paidSession" | "groupSession";
  kindLabel: string;
  durationMins: number | null;
  customer: { id: string; name: string } | null;
  packageName: string | null;
};

function packageBadge(kind: HistoryRow["kind"]): {
  letter: "M" | "T" | "G";
  typeColorClass: string;
  dotClassName: string;
  dotTitle: string;
} {
  if (kind === "freeTrial") {
    return {
      letter: "T",
      typeColorClass: "bg-orange-500",
      dotClassName: "bg-amber-400",
      dotTitle: "Free",
    };
  }
  if (kind === "paidTrial") {
    return {
      letter: "T",
      typeColorClass: "bg-orange-500",
      dotClassName: "bg-emerald-500",
      dotTitle: "Paid",
    };
  }
  if (kind === "paidSession") {
    return {
      letter: "M",
      typeColorClass: "bg-[#B11226]",
      dotClassName: "bg-emerald-500",
      dotTitle: "Paid",
    };
  }
  return {
    letter: "G",
    typeColorClass: "bg-purple-500",
    dotClassName: "bg-emerald-500",
    dotTitle: "Paid",
  };
}

export default async function KpiConductTrainerHistoryPage({
  params,
  searchParams,
}: {
  params: Promise<{ trainerId: string }>;
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { trainerId } = await params;
  const sp = searchParams ? await searchParams : {};

  const locale = await getLocale();
  const role = await getRole();
  const branchId = await getBranchId();

  if (!role) redirect("/forbidden");

  const trainerMonthParam =
    typeof sp.trainerMonth === "string" ? sp.trainerMonth : undefined;
  const trainerModeParam =
    typeof sp.trainerMode === "string" ? sp.trainerMode : undefined;
  const branchParam = typeof sp.branchId === "string" ? sp.branchId : undefined;
  const fyParam = typeof sp.fy === "string" ? sp.fy : undefined;

  const scopedBranchId =
    (role === "cs" || role === "trainer") && branchId ? branchId : null;
  const selectedBranchId =
    scopedBranchId ?? (branchParam && branchParam !== "__all__" ? branchParam : null);

  const selectedMonth = (() => {
    const parsed = parseYearMonth(trainerMonthParam);
    if (parsed) return new Date(parsed.year, parsed.monthIndex, 1);
    const today = new Date();
    return new Date(today.getFullYear(), today.getMonth(), 1);
  })();

  const trainerMonthValue = `${selectedMonth.getFullYear()}-${String(
    selectedMonth.getMonth() + 1,
  ).padStart(2, "0")}`;

  const trainerMode: "branch" | "salary" =
    trainerModeParam === "salary" ? "salary" : "branch";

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

  const nf1 = new Intl.NumberFormat(locale, {
    maximumFractionDigits: 1,
    minimumFractionDigits: 0,
  });

  const trainer = await prisma.employee.findUnique({
    where: { id: trainerId },
    select: {
      id: true,
      name: true,
      branch: {
        select: {
          id: true,
          name: true,
          code: true,
          color: true,
          status: true,
        },
      },
    },
  });

  if (!trainer) {
    return (
      <div className="p-6">
        <h1 className="text-xl font-semibold text-[#390002]">Trainer not found</h1>
        <Link href="/kpi/conduct" className="soft-link mt-2 inline-block">
          Back to KPI
        </Link>
      </div>
    );
  }

  const [trialRows, memberRows, classRows] = await Promise.all([
    prisma.trialReservation.findMany({
      where: {
        trainerId,
        status: "done",
        trialAt: { gte: windowInfo.start, lte: windowInfo.end },
        ...(selectedBranchId
          ? { branchId: selectedBranchId }
          : {}),
      },
      orderBy: [{ trialAt: "asc" }, { createdAt: "desc" }],
      select: {
        id: true,
        trialAt: true,
        trialType: true,
        fullName: true,
        customerId: true,
        customer: { select: { id: true, fullName: true } },
        branch: {
          select: {
            id: true,
            name: true,
            code: true,
            color: true,
            status: true,
          },
        },
      },
      take: 5000,
    }),
    prisma.memberReservation.findMany({
      where: {
        trainerId,
        status: "done",
        date: { gte: windowInfo.start, lte: windowInfo.end },
        ...(selectedBranchId ? { branchId: selectedBranchId } : {}),
      },
      orderBy: [{ date: "asc" }, { startTime: "asc" }, { createdAt: "desc" }],
      select: {
        id: true,
        date: true,
        startTime: true,
        endTime: true,
        branch: {
          select: {
            id: true,
            name: true,
            code: true,
            color: true,
            status: true,
          },
        },
        customer: {
          select: {
            id: true,
            fullName: true,
            passes: {
              where: { status: "active" },
              orderBy: { createdAt: "desc" },
              take: 1,
              select: {
                sale: { select: { package: { select: { name: true } } } },
              },
            },
          },
        },
      },
      take: 5000,
    }),
    prisma.classSession.findMany({
      where: {
        trainerId,
        status: "done",
        date: { gte: windowInfo.start, lte: windowInfo.end },
        ...(selectedBranchId ? { branchId: selectedBranchId } : {}),
      },
      orderBy: [{ date: "asc" }, { startTime: "asc" }],
      select: {
        id: true,
        date: true,
        startTime: true,
        endTime: true,
        kind: true,
        groupName: true,
        branch: {
          select: {
            id: true,
            name: true,
            code: true,
            color: true,
            status: true,
          },
        },
        bookings: {
          select: {
            id: true,
            customer: {
              select: { id: true, fullName: true },
            },
          },
        },
      },
      take: 5000,
    }),
  ]);

  const rows: HistoryRow[] = [];

  const totals = (() => {
    const trialDone = {
      freeTrial: trialRows.filter((r) => r.trialType === "free").length,
      paidTrial: trialRows.filter((r) => r.trialType === "paid").length,
    };

    const paidSession = memberRows.reduce((sum, r) => {
      const units =
        r.startTime && r.endTime
          ? conductUnitsFromSession({ startTime: r.startTime, endTime: r.endTime })
          : 1;
      return sum + units;
    }, 0);

    const groupSession = classRows.reduce((sum, s) => {
      const units = conductUnitsFromSession({ startTime: s.startTime, endTime: s.endTime });
      return sum + units;
    }, 0);

    const total = trialDone.freeTrial + trialDone.paidTrial + paidSession + groupSession;
    return {
      freeTrial: trialDone.freeTrial,
      paidTrial: trialDone.paidTrial,
      paidSession,
      groupSession,
      total,
    };
  })();

  for (const r of trialRows) {
    if (!r.trialAt || !r.branch) continue;
    const customerId = r.customer?.id ?? r.customerId;
    const customerName = r.customer?.fullName ?? r.fullName;
    rows.push({
      id: r.id,
      date: r.trialAt,
      startTime: r.trialAt,
      endTime: null,
      branch: {
        id: r.branch.id,
        name: r.branch.name,
        code: r.branch.code,
        color: r.branch.color,
        status: r.branch.status,
      },
      kind: r.trialType === "paid" ? "paidTrial" : "freeTrial",
      kindLabel: r.trialType === "paid" ? "Paid Trial" : "Free Trial",
      durationMins: null,
      customer:
        customerId && customerName ? { id: customerId, name: customerName } : null,
      packageName: null,
    });
  }

  for (const r of memberRows) {
    const durationMins =
      r.startTime && r.endTime
        ? durationMinsFromSession({ startTime: r.startTime, endTime: r.endTime })
        : null;
    const activePass = r.customer?.passes?.[0];
    const packageName = activePass?.sale?.package?.name ?? null;
    rows.push({
      id: r.id,
      date: r.date,
      startTime: r.startTime,
      endTime: r.endTime,
      branch: {
        id: r.branch.id,
        name: r.branch.name,
        code: r.branch.code,
        color: r.branch.color,
        status: r.branch.status,
      },
      kind: "paidSession",
      kindLabel: "Paid Session",
      durationMins,
      customer: r.customer?.id && r.customer.fullName ? { id: r.customer.id, name: r.customer.fullName } : null,
      packageName,
    });
  }

  for (const s of classRows) {
    const durationMins = durationMinsFromSession({ startTime: s.startTime, endTime: s.endTime });
    const kindText =
      kindLabel(s.kind) +
      (s.kind === "groupSession" && s.groupName ? ` · ${s.groupName}` : "");

    if (!s.bookings.length) {
      rows.push({
        id: s.id,
        date: s.date,
        startTime: s.startTime,
        endTime: s.endTime,
        branch: {
          id: s.branch.id,
          name: s.branch.name,
          code: s.branch.code,
          color: s.branch.color,
          status: s.branch.status,
        },
        kind: s.kind,
        kindLabel: kindText,
        durationMins,
        customer: null,
        packageName: null,
      });
      continue;
    }

    for (const b of s.bookings) {
      const customer = b.customer?.id && b.customer.fullName ? { id: b.customer.id, name: b.customer.fullName } : null;
      rows.push({
        id: b.id,
        date: s.date,
        startTime: s.startTime,
        endTime: s.endTime,
        branch: {
          id: s.branch.id,
          name: s.branch.name,
          code: s.branch.code,
          color: s.branch.color,
          status: s.branch.status,
        },
        kind: s.kind,
        kindLabel: kindText,
        durationMins,
        customer,
        packageName: null,
      });
    }
  }

  const windowStartMs = windowInfo.start.getTime();
  const windowEndMs = windowInfo.end.getTime();
  const rowsInWindow = rows.filter((r) => {
    const ms = r.date.getTime();
    return ms >= windowStartMs && ms <= windowEndMs;
  });

  rowsInWindow.sort((a, b) => {
    const d = a.date.getTime() - b.date.getTime();
    if (d !== 0) return d;
    const at = a.startTime?.getTime() ?? 0;
    const bt = b.startTime?.getTime() ?? 0;
    return at - bt;
  });

  const backQs = new URLSearchParams();
  backQs.set("trainerMonth", trainerMonthValue);
  backQs.set("trainerMode", trainerMode);
  if (fyParam) backQs.set("fy", fyParam);
  if (branchParam) backQs.set("branchId", branchParam);

  const backToKpiHref = `/kpi?${backQs.toString()}`;
  const backHref =
    role === "trainer"
      ? "/kpi/conduct/me"
      : isAllowed("/kpi", role)
        ? backToKpiHref
        : "/kpi/conduct";
  const backTitle = isAllowed("/kpi", role) ? "Back to KPI" : "Back";

  const timeFmt = new Intl.DateTimeFormat(locale, {
    hour: "2-digit",
    minute: "2-digit",
  });
  const dateFmt = new Intl.DateTimeFormat(locale, {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });

  return (
    <div>
      <div className="rounded-xl bg-white/60 p-4 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <Link
              href={backHref}
              className="rounded-md p-1 text-[#8b6b6b] hover:bg-[#ebe4e4] hover:text-[#4a3535]"
              title={backTitle}
            >
              <BackIcon className="h-6 w-6" />
            </Link>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-xl font-semibold text-[#]900">
                  {trainer.name}
                </h1>
                {trainer.branch ? (
                  <BranchPill
                    code={trainer.branch.code}
                    name={trainer.branch.name}
                    color={trainer.branch.color}
                    status={trainer.branch.status}
                    className="text-[10px]"
                  />
                ) : null}
              </div>
              <p className="text-sm text-[#8b6b6b]">
                {trainerMode === "salary" ? "Salary 16–15" : "Calendar month"} ·{" "}
                {dateFmt.format(windowInfo.start)} – {dateFmt.format(windowInfo.end)}
              </p>
            </div>
          </div>

          <AutoRefreshQueryForm
            action={`/kpi/conduct/${trainerId}`}
            className="flex flex-wrap items-end gap-3"
          >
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
                defaultValue={trainerMode}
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

        <div className="mt-4 grid gap-3 sm:grid-cols-5">
          <div className="rounded-lg bg-white/60 p-3 text-center">
            <div className="flex items-center justify-center gap-1.5 text-xs font-medium tracking-wide text-[#8b6b6b] uppercase">
              <span className="flex h-4 w-4 items-center justify-center rounded-full bg-emerald-500 text-[8px] font-bold text-white">T</span>
              Free Trial
            </div>
            <div className="mt-1 text-xl font-bold text-[#390002]">{nf1.format(totals.freeTrial)}</div>
          </div>
          <div className="rounded-lg bg-white/60 p-3 text-center">
            <div className="flex items-center justify-center gap-1.5 text-xs font-medium tracking-wide text-[#8b6b6b] uppercase">
              <span className="flex h-4 w-4 items-center justify-center rounded-full bg-orange-500 text-[8px] font-bold text-white">T</span>
              Paid Trial
            </div>
            <div className="mt-1 text-xl font-bold text-[#390002]">{nf1.format(totals.paidTrial)}</div>
          </div>
          <div className="rounded-lg bg-white/60 p-3 text-center">
            <div className="flex items-center justify-center gap-1.5 text-xs font-medium tracking-wide text-[#8b6b6b] uppercase">
              <span className="flex h-4 w-4 items-center justify-center rounded-full bg-[#B11226] text-[8px] font-bold text-white">M</span>
              Paid Session
            </div>
            <div className="mt-1 text-xl font-bold text-[#390002]">{nf1.format(totals.paidSession)}</div>
          </div>
          <div className="rounded-lg bg-white/60 p-3 text-center">
            <div className="flex items-center justify-center gap-1.5 text-xs font-medium tracking-wide text-[#8b6b6b] uppercase">
              <span className="flex h-4 w-4 items-center justify-center rounded-full bg-violet-500 text-[8px] font-bold text-white">G</span>
              Group Class
            </div>
            <div className="mt-1 text-xl font-bold text-[#390002]">{nf1.format(totals.groupSession)}</div>
          </div>
          <div className="rounded-lg bg-white/60 p-3 text-center">
            <div className="text-xs font-medium tracking-wide text-[#8b6b6b] uppercase">Total Sessions</div>
            <div className="mt-1 text-xl font-bold text-[#390002]">{nf1.format(totals.total)}</div>
          </div>
        </div>

        <div className="mt-4 overflow-x-auto">
          {rowsInWindow.length === 0 ? (
            <div className="rounded-lg bg-white/70 p-4 text-sm text-[#4a3535]">
              No sessions for this period.
            </div>
          ) : (
            <table id="history" className="w-full border-separate border-spacing-0 text-sm">
              <thead>
                <tr className="soft-thead text-left text-xs font-semibold tracking-wide uppercase">
                  <th className="soft-th">Date</th>
                  <th className="soft-th">Time</th>
                  <th className="soft-th">Branch</th>
                  <th className="soft-th">Kind</th>
                  <th className="soft-th text-center">Duration (min)</th>
                  <th className="soft-th">Customer</th>
                  <th className="soft-th">Package</th>
                  <th className="soft-th">Assessment</th>
                </tr>
              </thead>
              <tbody>
                {rowsInWindow.map((s) => {
                  const badge = packageBadge(s.kind);
                  const packageText =
                    s.kind === "paidSession"
                      ? s.packageName ?? "Member"
                      : s.kind === "freeTrial" || s.kind === "paidTrial"
                        ? "Trial"
                        : "Group";
                  return (
                    <tr key={s.id} className="bg-white/60">
                      <td className="soft-td whitespace-nowrap font-medium text-[#390002]">
                        {dateFmt.format(s.date)}
                      </td>
                      <td className="soft-td whitespace-nowrap text-[#4a3535]">
                        {s.startTime ? timeFmt.format(s.startTime) : "—"}
                        {s.endTime ? ` – ${timeFmt.format(s.endTime)}` : ""}
                      </td>
                      <td className="soft-td">
                        <BranchPill
                          code={s.branch.code}
                          name={s.branch.name}
                          color={s.branch.color}
                          status={s.branch.status}
                          className="text-[10px]"
                        />
                      </td>
                      <td className="soft-td text-[#4a3535]">
                        {s.kindLabel}
                      </td>
                      <td className="soft-td text-center font-medium tabular-nums text-[#390002]">
                        {typeof s.durationMins === "number" ? s.durationMins : "—"}
                      </td>
                      <td className="soft-td text-[#4a3535]">
                        {s.customer ? (
                          <Link
                            href={`/customers/${s.customer.id}`}
                            className="soft-link text-slate-900 hover:text-[#390002]"
                          >
                            {s.customer.name}
                          </Link>
                        ) : (
                          "—"
                        )}
                      </td>
                      <td className="soft-td text-[#4a3535]">
                        <div className="flex min-w-0 items-center gap-2">
                          <span
                            className={`h-2 w-2 rounded-full ${badge.dotClassName}`}
                            title={badge.dotTitle}
                          />
                          <span
                            className={`${badge.typeColorClass} mt-0.5 flex h-3 w-3 flex-shrink-0 items-center justify-center rounded text-[0.5rem] font-bold text-white`}
                            title={badge.letter}
                          >
                            {badge.letter}
                          </span>
                          <span className="min-w-0 truncate text-[#4a3535]" title={packageText}>
                            {packageText}
                          </span>
                        </div>
                      </td>
                      <td className="soft-td">
                        {s.customer ? (
                          <div className="flex justify-start">
                            <AssessmentModalButton
                              customerId={s.customer.id}
                              customerName={s.customer.name}
                            />
                          </div>
                        ) : (
                          <span className="text-xs text-[#a89090]">—</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  );
}

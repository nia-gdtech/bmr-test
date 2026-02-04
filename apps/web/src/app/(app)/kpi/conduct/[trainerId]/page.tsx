import { PageTitle } from "@/components/PageTitle";
import { AutoRefreshQueryForm } from "@/components/AutoRefreshQueryForm";
import { BranchPill } from "@/components/BranchPill";
import { getBranchId, getRole } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { getLocale } from "@/lib/i18n";
import Link from "next/link";
import { redirect } from "next/navigation";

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
  kindLabel: string;
  units: number;
  customers: string[];
};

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
  const canSee = role === "trainer" || role === "management" || role === "admin" || role === "cs";
  if (!canSee) redirect("/forbidden");

  const trainerMonthParam =
    typeof sp.trainerMonth === "string" ? sp.trainerMonth : undefined;
  const trainerModeParam =
    typeof sp.trainerMode === "string" ? sp.trainerMode : undefined;
  const branchParam = typeof sp.branchId === "string" ? sp.branchId : undefined;

  const scopedBranchId = role === "cs" && branchId ? branchId : null;
  const selectedBranchId = scopedBranchId ?? (branchParam && branchParam !== "__all__" ? branchParam : null);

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
        <PageTitle title="Trainer not found" description="" />
        <Link href="/kpi" className="soft-link">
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
        customer: { select: { fullName: true } },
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
        customer: { select: { fullName: true } },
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

  for (const r of trialRows) {
    if (!r.trialAt || !r.branch) continue;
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
      kindLabel: r.trialType === "paid" ? "Paid Trial" : "Free Trial",
      units: 1,
      customers: customerName ? [customerName] : [],
    });
  }

  for (const r of memberRows) {
    const units =
      r.startTime && r.endTime
        ? conductUnitsFromSession({ startTime: r.startTime, endTime: r.endTime })
        : 1;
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
      kindLabel: "Paid Session",
      units,
      customers: r.customer?.fullName ? [r.customer.fullName] : [],
    });
  }

  for (const s of classRows) {
    const units = conductUnitsFromSession({ startTime: s.startTime, endTime: s.endTime });
    const customers = s.bookings
      .map((b) => b.customer.fullName)
      .filter(Boolean);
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
      kindLabel:
        kindLabel(s.kind) +
        (s.kind === "groupSession" && s.groupName ? ` · ${s.groupName}` : ""),
      units,
      customers,
    });
  }

  rows.sort((a, b) => {
    const d = a.date.getTime() - b.date.getTime();
    if (d !== 0) return d;
    const at = a.startTime?.getTime() ?? 0;
    const bt = b.startTime?.getTime() ?? 0;
    return at - bt;
  });

  const totalUnits = rows.reduce((sum, r) => sum + r.units, 0);

  const backQs = new URLSearchParams();
  backQs.set("trainerMonth", trainerMonthValue);
  backQs.set("trainerMode", trainerMode);
  if (selectedBranchId) backQs.set("branchId", selectedBranchId);
  const backHref = `/kpi?${backQs.toString()}`;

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
      <PageTitle
        title={`Conduct History · ${trainer.name}`}
        description={`${windowInfo.label} · ${rows.length} items · ${nf1.format(totalUnits)} units`}
        right={
          <Link href={backHref} className="btn-secondary">
            Back
          </Link>
        }
      />

      <div className="mt-3 rounded-xl bg-white/60 p-4 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="text-sm text-slate-700">
            <div className="font-semibold text-slate-900">{trainer.name}</div>
            <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-600">
              {trainer.branch ? (
                <BranchPill
                  code={trainer.branch.code}
                  name={trainer.branch.name}
                  color={trainer.branch.color}
                  status={trainer.branch.status}
                  className="text-[10px]"
                />
              ) : null}
              <span>{trainerMode === "salary" ? "Salary 16–15" : "Calendar month"}</span>
              <span>·</span>
              <span>
                {dateFmt.format(windowInfo.start)} – {dateFmt.format(windowInfo.end)}
              </span>
            </div>
          </div>

          <AutoRefreshQueryForm
            action={`/kpi/conduct/${trainerId}`}
            className="flex flex-wrap items-end gap-2"
          >
            <label className="block">
              <div className="text-[11px] text-slate-600">Month</div>
              <input
                name="trainerMonth"
                type="month"
                defaultValue={trainerMonthValue}
                className="soft-input mt-1"
              />
            </label>
            <label className="block">
              <div className="text-[11px] text-slate-600">Period</div>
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

        <div className="mt-4 overflow-x-auto">
          {rows.length === 0 ? (
            <div className="rounded-lg bg-white/70 p-4 text-sm text-slate-700">
              No sessions for this period.
            </div>
          ) : (
            <table className="w-full border-separate border-spacing-0 text-sm">
              <thead>
                <tr className="soft-thead text-left text-xs font-semibold tracking-wide uppercase">
                  <th className="soft-th">Date</th>
                  <th className="soft-th">Time</th>
                  <th className="soft-th">Branch</th>
                  <th className="soft-th">Kind</th>
                  <th className="soft-th text-right">Units</th>
                  <th className="soft-th">Customers</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((s) => {
                  const customers = s.customers;
                  return (
                    <tr key={s.id} className="bg-white/60">
                      <td className="soft-td whitespace-nowrap font-medium text-slate-900">
                        {dateFmt.format(s.date)}
                      </td>
                      <td className="soft-td whitespace-nowrap text-slate-700">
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
                      <td className="soft-td text-slate-700">
                        {s.kindLabel}
                      </td>
                      <td className="soft-td text-right font-medium tabular-nums text-slate-900">
                        {nf1.format(s.units)}
                      </td>
                      <td className="soft-td text-slate-700">
                        {customers.length ? customers.join(", ") : "—"}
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

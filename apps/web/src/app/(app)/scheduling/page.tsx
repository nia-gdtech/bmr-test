import Link from "next/link";
import { PageTitle } from "@/components/PageTitle";
import { prisma } from "@/lib/db";
import { getLocale, t } from "@/lib/i18n";

function toDateInput(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function startOfWeek(d: Date): Date {
  const date = new Date(d);
  const day = date.getDay(); // 0=Sun
  const diff = (day === 0 ? -6 : 1) - day; // Monday-based
  date.setDate(date.getDate() + diff);
  date.setHours(0, 0, 0, 0);
  return date;
}

function endOfWeek(d: Date): Date {
  const start = startOfWeek(d);
  const end = new Date(start);
  end.setDate(end.getDate() + 6);
  end.setHours(0, 0, 0, 0);
  return end;
}

export default async function SchedulingPage() {
  const locale = await getLocale();

  const today = new Date();
  const dateDefault = toDateInput(today);
  const weekStart = startOfWeek(today);
  const weekEnd = endOfWeek(today);

  const [branches, weekSessions] = await Promise.all([
    prisma.branch.findMany({
      where: { status: "active" },
      orderBy: [{ code: "asc" }, { name: "asc" }],
      select: { id: true, name: true, code: true },
    }),
    prisma.classSession.findMany({
      where: { date: { gte: weekStart, lte: weekEnd } },
      select: { branchId: true },
    }),
  ]);

  const sessionsByBranchId = new Map<string, number>();
  for (const s of weekSessions) {
    sessionsByBranchId.set(s.branchId, (sessionsByBranchId.get(s.branchId) ?? 0) + 1);
  }

  return (
    <div>
      <PageTitle
        title={t(locale, "page.scheduling.title")}
        description={t(locale, "page.scheduling.desc")}
      />

      <div className="rounded-lg border border-zinc-200 bg-white p-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <div className="text-sm font-medium text-zinc-900">Daily scheduling</div>
            <div className="mt-1 text-xs text-zinc-500">
              Pick a branch to view the daily grid, plus weekly/monthly recap.
            </div>
          </div>
          <div className="flex items-center gap-2 text-xs text-zinc-600">
            <span>This week sessions:</span>
            <span className="rounded-full bg-zinc-100 px-2 py-1 text-zinc-800">
              {weekSessions.length}
            </span>
          </div>
        </div>

        <div className="mt-4 grid gap-3 md:grid-cols-2 lg:grid-cols-3">
          {branches.map((b) => {
            const code = b.code ?? "";
            const href = code
              ? `/scheduling/${code}?date=${encodeURIComponent(dateDefault)}`
              : "/scheduling";

            return (
              <Link
                key={b.id}
                href={href}
                className="rounded-lg border border-zinc-200 p-4 hover:bg-zinc-50"
              >
                <div className="text-sm font-medium text-zinc-900">{b.name}</div>
                <div className="mt-1 text-xs text-zinc-500">Code: {b.code ?? "—"}</div>
                <div className="mt-3 text-xs text-zinc-700">
                  Sessions this week: {sessionsByBranchId.get(b.id) ?? 0}
                </div>
              </Link>
            );
          })}
        </div>

        {branches.length === 0 ? (
          <div className="mt-3 text-xs text-zinc-500">No branches found.</div>
        ) : null}
      </div>
    </div>
  );
}

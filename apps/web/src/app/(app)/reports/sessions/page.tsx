import { PageTitle } from "@/components/PageTitle";
import { AutoRefreshQueryForm } from "@/components/AutoRefreshQueryForm";
import { BranchPill } from "@/components/BranchPill";
import { prisma } from "@/lib/db";
import { getLocale, t } from "@/lib/i18n";
import Link from "next/link";

export const dynamic = "force-dynamic";

function toIsoDate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function parseIsoDateOnly(value: string | undefined): Date | null {
  if (!value) return null;
  const match = value.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return null;
  const y = Number(match[1]);
  const m = Number(match[2]);
  const d = Number(match[3]);
  if (!Number.isFinite(y) || !Number.isFinite(m) || !Number.isFinite(d)) {
    return null;
  }
  const date = new Date(y, m - 1, d);
  date.setHours(0, 0, 0, 0);
  return date;
}

function addDays(d: Date, days: number): Date {
  const next = new Date(d);
  next.setDate(next.getDate() + days);
  next.setHours(0, 0, 0, 0);
  return next;
}

function formatTimeHHMM(d: Date | null | undefined): string {
  if (!d) return "—";
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

function normalizeBranchCode(codeOrName: string | null | undefined): string {
  const raw = String(codeOrName ?? "").trim().toUpperCase();
  if (raw === "KG" || raw.includes("KELAPA")) return "KG";
  if (raw === "PI" || raw.includes("PONDOK")) return "PI";
  if (raw === "PIK" || raw.includes("PIK")) return "PIK";
  return raw || "—";
}

export default async function SessionsReportPage({
  searchParams,
}: {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}) {
  const locale = await getLocale();
  const sp = searchParams ? await searchParams : {};

  const today = new Date();
  today.setHours(0, 0, 0, 0);

  const start =
    parseIsoDateOnly(typeof sp.start === "string" ? sp.start : undefined) ??
    addDays(today, -7);
  const end =
    parseIsoDateOnly(typeof sp.end === "string" ? sp.end : undefined) ?? today;

  const startDate = new Date(start);
  startDate.setHours(0, 0, 0, 0);
  const endDate = new Date(end);
  endDate.setHours(0, 0, 0, 0);
  const endExclusive = addDays(endDate, 1);

  const branchId = typeof sp.branchId === "string" ? sp.branchId.trim() : "";

  const [branches, sessions] = await Promise.all([
    prisma.branch.findMany({
      where: { status: "active" },
      orderBy: [{ code: "asc" }, { name: "asc" }],
      select: { id: true, name: true, code: true },
      take: 500,
    }),
    prisma.classSession.findMany({
      where: {
        date: { gte: startDate, lt: endExclusive },
        ...(branchId ? { branchId } : {}),
      },
      orderBy: [{ date: "asc" }, { startTime: "asc" }],
      include: {
        branch: { select: { id: true, name: true, code: true } },
        trainer: { select: { id: true, name: true } },
        bookings: { select: { id: true, status: true } },
      },
      take: 2000,
    }),
  ]);

  const counts = (bookings: Array<{ status: string }>) => {
    const res = {
      registered: 0,
      attended: 0,
      noShow: 0,
      canceled: 0,
      late: 0,
    };
    for (const b of bookings) {
      const key = String(b.status);
      if (key === "registered") res.registered += 1;
      else if (key === "attended") res.attended += 1;
      else if (key === "noShow") res.noShow += 1;
      else if (key === "canceled") res.canceled += 1;
      else if (key === "late") res.late += 1;
    }
    return res;
  };

  const preferredByCode = new Map<string, (typeof branches)[number]>();
  const score = (b: (typeof branches)[number]) =>
    (b.code ? 1 : 0) + (b.code && b.name === b.code ? 1 : 0);
  for (const b of branches) {
    const code = normalizeBranchCode(b.code ?? b.name);
    if (code === "—") continue;
    const existing = preferredByCode.get(code);
    if (!existing || score(b) > score(existing)) preferredByCode.set(code, b);
  }
  const branchOptions = Array.from(preferredByCode.entries())
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([code, b]) => ({ code, id: b.id }));

  const hasSessions = sessions.length > 0;

  return (
    <div>
      <div className="mb-3">
        <Link href="/reports" className="text-sm text-slate-600 hover:text-slate-900">
          ← Back to Reports
        </Link>
      </div>

      <PageTitle
        title="Sessions"
        description="Class sessions and attendance (ClassSession / SessionBooking)."
      />

      <AutoRefreshQueryForm
        action="/reports/sessions"
        className="mb-6 grid grid-cols-1 gap-3 md:grid-cols-4"
      >
        <label className="soft-panel">
          <div className="text-xs text-slate-600">{t(locale, "filters.start")}</div>
          <input
            className="mt-1 w-full rounded-md border border-slate-200 px-3 py-2 text-sm"
            type="date"
            name="start"
            defaultValue={toIsoDate(startDate)}
          />
        </label>

        <label className="soft-panel">
          <div className="text-xs text-slate-600">{t(locale, "filters.end")}</div>
          <input
            className="mt-1 w-full rounded-md border border-slate-200 px-3 py-2 text-sm"
            type="date"
            name="end"
            defaultValue={toIsoDate(endDate)}
          />
        </label>

        <label className="soft-panel">
          <div className="text-xs text-slate-600">{t(locale, "table.branch")}</div>
          <select
            className="mt-1 w-full rounded-md border border-slate-200 px-3 py-2 text-sm"
            name="branchId"
            defaultValue={branchId}
          >
            <option value="">{t(locale, "common.all")}</option>
            {branchOptions.map((b) => (
              <option key={b.id} value={b.id}>
                {b.code}
              </option>
            ))}
          </select>
        </label>
      </AutoRefreshQueryForm>

      {!hasSessions ? (
        <div className="rounded-md border border-slate-200 bg-white p-4 text-sm text-slate-700">
          No sessions found in this date range.
        </div>
      ) : (
        <div className="overflow-hidden rounded-md border border-slate-200 bg-white">
          <table className="w-full table-auto">
            <thead className="bg-slate-50 text-left text-xs text-slate-600">
              <tr>
                <th className="px-3 py-2">{t(locale, "table.date")}</th>
                <th className="px-3 py-2">{t(locale, "table.time")}</th>
                <th className="px-3 py-2">{t(locale, "table.branch")}</th>
                <th className="px-3 py-2">{t(locale, "table.trainer")}</th>
                <th className="px-3 py-2">{t(locale, "table.title")}</th>
                <th className="px-3 py-2">{t(locale, "table.kind")}</th>
                <th className="px-3 py-2">{t(locale, "common.status")}</th>
                <th className="px-3 py-2">{t(locale, "table.attendance")}</th>
              </tr>
            </thead>
            <tbody className="text-sm">
              {sessions.map((s) => {
                const c = counts(s.bookings);
                const branchCode = normalizeBranchCode(s.branch.code ?? s.branch.name);
                return (
                  <tr key={s.id} className="border-t border-slate-100">
                    <td className="px-3 py-2 text-slate-700">
                      {toIsoDate(s.date)}
                    </td>
                    <td className="px-3 py-2 text-slate-700">
                      {formatTimeHHMM(s.startTime)}–{formatTimeHHMM(s.endTime)}
                    </td>
                    <td className="px-3 py-2 text-slate-700">
                      <BranchPill code={branchCode} name={s.branch.name} />
                    </td>
                    <td className="px-3 py-2 text-slate-700">
                      {s.trainer?.name ?? "Unassigned"}
                    </td>
                    <td className="px-3 py-2 text-slate-900">{s.title}</td>
                    <td className="px-3 py-2 text-slate-700">{s.kind}</td>
                    <td className="px-3 py-2 text-slate-700">{s.status}</td>
                    <td className="px-3 py-2 text-slate-700">
                      {c.attended}/{s.bookings.length} (noShow {c.noShow})
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

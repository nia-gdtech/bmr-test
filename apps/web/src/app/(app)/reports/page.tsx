import { PageTitle } from "@/components/PageTitle";
import { prisma } from "@/lib/db";
import { getLocale, t } from "@/lib/i18n";
import { ReportsCharts, type MonthlyRow } from "./_components/ReportsCharts";
import Link from "next/link";

function ym(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  return `${y}-${m}`;
}

function monthStart(year: number, month1to12: number): Date {
  const d = new Date(year, month1to12 - 1, 1);
  d.setHours(0, 0, 0, 0);
  return d;
}

function isSenior(dob: Date | null | undefined, asOf: Date): boolean {
  if (!dob) return false;
  const cutoff = new Date(asOf);
  cutoff.setFullYear(cutoff.getFullYear() - 50);
  return dob <= cutoff;
}

function makeDummyRows(year: number): MonthlyRow[] {
  const rows: MonthlyRow[] = [];
  let seed = year % 97;
  const rand = (min: number, max: number) => {
    seed = (seed * 9301 + 49297) % 233280;
    const r = seed / 233280;
    return Math.floor(min + r * (max - min + 1));
  };

  for (let m = 1; m <= 12; m += 1) {
    const month = `${year}-${String(m).padStart(2, "0")}`;
    const newSenior = rand(0, 8);
    const newNonSenior = rand(2, 18);
    const renewalSenior = rand(0, 6);
    const renewalNonSenior = rand(1, 14);
    const notRenewSenior = rand(0, 5);
    const notRenewNonSenior = rand(0, 10);
    rows.push({
      month,
      newSenior,
      newNonSenior,
      renewalSenior,
      renewalNonSenior,
      notRenewSenior,
      notRenewNonSenior,
    });
  }
  return rows;
}

function sumRows(rows: MonthlyRow[]) {
  return rows.reduce(
    (acc, r) => {
      acc.newSenior += r.newSenior;
      acc.newNonSenior += r.newNonSenior;
      acc.renewalSenior += r.renewalSenior;
      acc.renewalNonSenior += r.renewalNonSenior;
      acc.notRenewSenior += r.notRenewSenior;
      acc.notRenewNonSenior += r.notRenewNonSenior;
      return acc;
    },
    {
      newSenior: 0,
      newNonSenior: 0,
      renewalSenior: 0,
      renewalNonSenior: 0,
      notRenewSenior: 0,
      notRenewNonSenior: 0,
    },
  );
}

export const dynamic = "force-dynamic";

export default async function ReportsPage() {
  const locale = await getLocale();

  const now = new Date();
  const year = now.getFullYear();
  const start = monthStart(year, 1);
  const endExclusive = monthStart(year + 1, 1);

  const [branches, customers, sales, passes] = await Promise.all([
    prisma.branch.findMany({
      where: { status: "active" },
      orderBy: [{ code: "asc" }, { name: "asc" }],
      select: { id: true, name: true, code: true },
      take: 500,
    }),
    prisma.customer.findMany({
      where: {
        status: "active",
        createdAt: { gte: start, lt: endExclusive },
      },
      select: { id: true, branchId: true, createdAt: true, dateOfBirth: true },
      take: 200_000,
    }),
    prisma.sale.findMany({
      where: { date: { gte: start, lt: endExclusive } },
      select: {
        id: true,
        branchId: true,
        customerId: true,
        saleType: true,
        date: true,
      },
      take: 200_000,
    }),
    prisma.customerPass.findMany({
      where: { expiresAt: { gte: start, lt: endExclusive } },
      select: { id: true, customerId: true, expiresAt: true },
      take: 200_000,
    }),
  ]);

  const hasRealData =
    customers.length > 0 || sales.length > 0 || passes.length > 0;

  // Map customerId -> dob for senior classification.
  const dobByCustomer = new Map(customers.map((c) => [c.id, c.dateOfBirth]));

  // month -> counts
  const rowsByMonth = new Map<string, MonthlyRow>();
  const getRow = (month: string): MonthlyRow => {
    const existing = rowsByMonth.get(month);
    if (existing) return existing;
    const next: MonthlyRow = {
      month,
      newSenior: 0,
      newNonSenior: 0,
      renewalSenior: 0,
      renewalNonSenior: 0,
      notRenewSenior: 0,
      notRenewNonSenior: 0,
    };
    rowsByMonth.set(month, next);
    return next;
  };

  // New clients (based on Customer.createdAt)
  for (const c of customers) {
    if (!c.branchId) continue;
    const month = ym(c.createdAt);
    const row = getRow(month);
    const senior = isSenior(c.dateOfBirth, now);
    if (senior) row.newSenior += 1;
    else row.newNonSenior += 1;
  }

  // Renewal vs New (based on Sale.saleType)
  for (const s of sales) {
    const month = ym(s.date);
    const row = getRow(month);
    const senior = isSenior(dobByCustomer.get(s.customerId) ?? null, now);
    if (s.saleType === "renewal") {
      if (senior) row.renewalSenior += 1;
      else row.renewalNonSenior += 1;
    }
  }

  // Not renew (approx): pass expires in month and there is no renewal sale in the same month.
  const renewalByCustomerMonth = new Set<string>();
  for (const s of sales) {
    if (s.saleType !== "renewal") continue;
    renewalByCustomerMonth.add(`${s.customerId}:${ym(s.date)}`);
  }
  const notRenewCustomersByMonth = new Map<string, Set<string>>();
  for (const p of passes) {
    if (!p.expiresAt) continue;
    const month = ym(p.expiresAt);
    const key = `${p.customerId}:${month}`;
    if (renewalByCustomerMonth.has(key)) continue;
    const set = notRenewCustomersByMonth.get(month) ?? new Set<string>();
    set.add(p.customerId);
    notRenewCustomersByMonth.set(month, set);
  }
  for (const [month, set] of notRenewCustomersByMonth.entries()) {
    const row = getRow(month);
    for (const customerId of set) {
      const senior = isSenior(dobByCustomer.get(customerId) ?? null, now);
      if (senior) row.notRenewSenior += 1;
      else row.notRenewNonSenior += 1;
    }
  }

  let monthlyRows: MonthlyRow[] = [];
  for (let m = 1; m <= 12; m += 1) {
    const month = `${year}-${String(m).padStart(2, "0")}`;
    monthlyRows.push(
      rowsByMonth.get(month) ?? {
        month,
        newSenior: 0,
        newNonSenior: 0,
        renewalSenior: 0,
        renewalNonSenior: 0,
        notRenewSenior: 0,
        notRenewNonSenior: 0,
      },
    );
  }

  if (!hasRealData) {
    monthlyRows = makeDummyRows(year);
  }

  const totals = sumRows(monthlyRows);

  return (
    <div>
      <PageTitle
        title={t(locale, "page.reports.title")}
        description={t(locale, "page.reports.desc")}
      />

      <div className="mb-6 grid grid-cols-1 gap-3 md:grid-cols-3">
        <Link
          href="/reports/sessions"
          className="soft-panel block hover:border-slate-300"
        >
          <div className="text-xs text-slate-600">Sessions</div>
          <div className="mt-1 text-sm font-semibold text-slate-900">
            View class sessions + attendance
          </div>
          <div className="mt-1 text-xs text-slate-600">
            Uses ClassSession / SessionBooking data.
          </div>
        </Link>
      </div>

      {!hasRealData ? (
        <div className="mb-4 rounded-md border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
          Demo data is shown because no transactions were found for {year}.
        </div>
      ) : null}

      <div className="mb-6 grid grid-cols-1 gap-3 md:grid-cols-3">
        <div className="soft-panel">
          <div className="text-xs text-slate-600">New Clients (Total)</div>
          <div className="mt-1 text-2xl font-semibold">
            {totals.newSenior + totals.newNonSenior}
          </div>
          <div className="mt-1 text-xs text-slate-600">
            Senior: {totals.newSenior} · Non-senior: {totals.newNonSenior}
          </div>
        </div>
        <div className="soft-panel">
          <div className="text-xs text-slate-600">Renewals (Total)</div>
          <div className="mt-1 text-2xl font-semibold">
            {totals.renewalSenior + totals.renewalNonSenior}
          </div>
          <div className="mt-1 text-xs text-slate-600">
            Senior: {totals.renewalSenior} · Non-senior:{" "}
            {totals.renewalNonSenior}
          </div>
        </div>
        <div className="soft-panel">
          <div className="text-xs text-slate-600">
            Not Renew (Approx, Total)
          </div>
          <div className="mt-1 text-2xl font-semibold">
            {totals.notRenewSenior + totals.notRenewNonSenior}
          </div>
          <div className="mt-1 text-xs text-slate-600">
            Senior: {totals.notRenewSenior} · Non-senior:{" "}
            {totals.notRenewNonSenior}
          </div>
        </div>
      </div>

      <div className="mb-6">
        <ReportsCharts rows={monthlyRows} />
      </div>

      <div className="soft-panel">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="text-sm font-medium text-slate-900">
              Customer Analysis (Monthly)
            </div>
            <div className="text-xs text-slate-600">
              Senior = age ≥ 50 (based on date of birth). Renewal = sales with
              saleType=renewal.
            </div>
          </div>
          <div className="text-xs text-slate-600">
            Branches:{" "}
            {branches.map((b) => b.code || b.name).join(", ") || "(none)"}
          </div>
        </div>

        <div className="soft-table-wrap">
          <table className="w-full border-separate border-spacing-0">
            <thead className="soft-thead">
              <tr>
                <th className="soft-th">Month</th>
                <th className="soft-th">New (Senior)</th>
                <th className="soft-th">New (Non)</th>
                <th className="soft-th">Renewal (Senior)</th>
                <th className="soft-th">Renewal (Non)</th>
                <th className="soft-th">Not Renew (Senior)</th>
                <th className="soft-th">Not Renew (Non)</th>
              </tr>
            </thead>
            <tbody>
              {monthlyRows.map((r) => (
                <tr key={r.month}>
                  <td className="soft-td font-medium text-slate-900">
                    {r.month}
                  </td>
                  <td className="soft-td">{r.newSenior}</td>
                  <td className="soft-td">{r.newNonSenior}</td>
                  <td className="soft-td">{r.renewalSenior}</td>
                  <td className="soft-td">{r.renewalNonSenior}</td>
                  <td className="soft-td">{r.notRenewSenior}</td>
                  <td className="soft-td">{r.notRenewNonSenior}</td>
                </tr>
              ))}
              <tr>
                <td className="soft-td font-semibold">Total</td>
                <td className="soft-td font-semibold">{totals.newSenior}</td>
                <td className="soft-td font-semibold">{totals.newNonSenior}</td>
                <td className="soft-td font-semibold">
                  {totals.renewalSenior}
                </td>
                <td className="soft-td font-semibold">
                  {totals.renewalNonSenior}
                </td>
                <td className="soft-td font-semibold">
                  {totals.notRenewSenior}
                </td>
                <td className="soft-td font-semibold">
                  {totals.notRenewNonSenior}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

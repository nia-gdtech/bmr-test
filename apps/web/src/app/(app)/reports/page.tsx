import { PageTitle } from "@/components/PageTitle";
import { prisma } from "@/lib/db";
import { getLocale, t } from "@/lib/i18n";
import { getBranchId, getRole } from "@/lib/auth";
import { AutoRefreshQueryForm } from "@/components/AutoRefreshQueryForm";
import { ReportsCharts, type MonthlyRow } from "./_components/ReportsCharts";
import { DemographicsCharts } from "./_components/DemographicsCharts";
import { ExportPDFButton } from "./_components/ExportPDFButton";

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

// Generate year options (current year and 5 years back)
function getYearOptions(): number[] {
  const currentYear = new Date().getFullYear();
  const years: number[] = [];
  for (let y = currentYear; y >= currentYear - 5; y--) {
    years.push(y);
  }
  return years;
}

export const dynamic = "force-dynamic";

const ALL_BRANCHES = "__all__";

export default async function ReportsPage({
  searchParams,
}: {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}) {
  const locale = await getLocale();
  const role = await getRole();
  const userBranchId = await getBranchId();
  const scopedBranchId =
    (role === "cs" || role === "trainer") && userBranchId ? userBranchId : null;

  const cardLabels = {
    month: t(locale, "reports.month"),
    allBranches: t(locale, "reports.allBranches"),
    exportCsv: t(locale, "reports.exportCsv"),
    csv: t(locale, "reports.csv"),
    chartLine: t(locale, "reports.chartLine"),
    chartBar: t(locale, "reports.chartBar"),
    chartPie: t(locale, "reports.chartPie"),
    show: t(locale, "reports.show"),
    hide: t(locale, "reports.hide"),
  };

  const reportsLabels = {
    monthlyTrendAnalysis: t(locale, "reports.monthlyTrendAnalysis"),
    newClientsTrend: t(locale, "reports.newClientsTrend"),
    renewalTrend: t(locale, "reports.renewalTrend"),
    notRenewedTrend: t(locale, "reports.notRenewedTrend"),
    monthlyOverviewComparison: t(locale, "reports.monthlyOverviewComparison"),
    senior: t(locale, "reports.senior"),
    nonSenior: t(locale, "reports.nonSenior"),
    newClients: t(locale, "reports.newClients"),
    renewals: t(locale, "reports.renewals"),
    notRenewed: t(locale, "reports.notRenewed"),
  };

  const demographicsLabels = {
    demoNoDemographics: t(locale, "reports.demoNoDemographics"),
    demographicsTitle: t(locale, "reports.demographicsTitle"),
    totalMembers: t(locale, "reports.totalMembers"),
    maleFemale: t(locale, "reports.maleFemale"),
    under40: t(locale, "reports.under40"),
    age40Plus: t(locale, "reports.age40Plus"),
    genderComposition: t(locale, "reports.genderComposition"),
    ageDistribution: t(locale, "reports.ageDistribution"),
    newMembersByGenderMonthly: t(locale, "reports.newMembersByGenderMonthly"),
    youngVsSenior: t(locale, "reports.youngVsSenior"),
    male: t(locale, "reports.male"),
    female: t(locale, "reports.female"),
    ageUnder30: t(locale, "reports.ageUnder30"),
    age30to39: t(locale, "reports.age30to39"),
    age40to49: t(locale, "reports.age40to49"),
    age50plus: t(locale, "reports.age50plus"),
    ageGroups: t(locale, "reports.ageGroups"),
    total: t(locale, "reports.total"),
  };

  const sp = searchParams ? await searchParams : {};
  const branchParam = typeof sp.branchId === "string" ? sp.branchId : undefined;
  const yearParam = typeof sp.year === "string" ? parseInt(sp.year, 10) : NaN;

  const now = new Date();
  const currentYear = now.getFullYear();
  const year = !isNaN(yearParam) && yearParam >= 2000 && yearParam <= currentYear + 1 ? yearParam : currentYear;
  const yearOptions = getYearOptions();

  const start = monthStart(year, 1);
  const endExclusive = monthStart(year + 1, 1);

  // Query branches first for selector
  const branches = await prisma.branch.findMany({
    where: {
      status: "active",
      ...(scopedBranchId ? { id: scopedBranchId } : {}),
    },
    orderBy: [{ code: "asc" }, { name: "asc" }],
    select: { id: true, name: true, code: true },
    take: 500,
  });

  const branchIds = branches.map((b) => b.id);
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

  // Build branch filter for queries
  const branchFilter = isAllBranches
    ? { branchId: { in: branchIds } }
    : { branchId: selectedBranchId };

  const [customers, sales, passes] = await Promise.all([
    prisma.customer.findMany({
      where: {
        status: "active",
        createdAt: { gte: start, lt: endExclusive },
        ...branchFilter,
      },
      select: { id: true, branchId: true, createdAt: true, dateOfBirth: true, gender: true },
      take: 200_000,
    }),
    prisma.sale.findMany({
      where: { date: { gte: start, lt: endExclusive }, ...branchFilter },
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
      where: {
        expiresAt: { gte: start, lt: endExclusive },
        sale: branchFilter,
      },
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

  // --- Build per-branch monthly rows for chart filtering ---
  const rowsByBranch: Record<string, MonthlyRow[]> = {};
  
  // Only compute per-branch if we have branches and real data
  if (hasRealData && branches.length > 0) {
    for (const branch of branches) {
      const branchRowsMap = new Map<string, MonthlyRow>();
      
      // Initialize all months
      for (let m = 1; m <= 12; m += 1) {
        const month = `${year}-${String(m).padStart(2, "0")}`;
        branchRowsMap.set(month, {
          month,
          newSenior: 0,
          newNonSenior: 0,
          renewalSenior: 0,
          renewalNonSenior: 0,
          notRenewSenior: 0,
          notRenewNonSenior: 0,
        });
      }
      
      // New clients for this branch
      for (const c of customers) {
        if (c.branchId !== branch.id) continue;
        const month = ym(c.createdAt);
        const row = branchRowsMap.get(month);
        if (!row) continue;
        const senior = isSenior(c.dateOfBirth, now);
        if (senior) row.newSenior += 1;
        else row.newNonSenior += 1;
      }
      
      // Renewals for this branch
      for (const s of sales) {
        if (s.branchId !== branch.id) continue;
        const month = ym(s.date);
        const row = branchRowsMap.get(month);
        if (!row) continue;
        const senior = isSenior(dobByCustomer.get(s.customerId) ?? null, now);
        if (s.saleType === "renewal") {
          if (senior) row.renewalSenior += 1;
          else row.renewalNonSenior += 1;
        }
      }
      
      // Not renew for this branch (simplified - using overall not renew data)
      // Since passes don't have branchId directly, we use sales to track
      for (const [month, set] of notRenewCustomersByMonth.entries()) {
        const row = branchRowsMap.get(month);
        if (!row) continue;
        for (const customerId of set) {
          // Check if customer belongs to this branch
          const cust = customers.find(c => c.id === customerId && c.branchId === branch.id);
          if (!cust) continue;
          const senior = isSenior(dobByCustomer.get(customerId) ?? null, now);
          if (senior) row.notRenewSenior += 1;
          else row.notRenewNonSenior += 1;
        }
      }
      
      rowsByBranch[branch.id] = Array.from(branchRowsMap.values());
    }
  }

  // --- Demographics Analysis ---
  // Query active member customers for demographics (globalStatus, gender, dateOfBirth)
  const customerDemographics = await prisma.customer.findMany({
    where: {
      status: "active",
      globalStatus: "memberActive",
      ...(isAllBranches
        ? { branchId: { in: branchIds } }
        : { branchId: selectedBranchId }),
    },
    select: {
      id: true,
      branchId: true,
      gender: true,
      dateOfBirth: true,
      age: true,
      createdAt: true,
    },
    take: 200_000,
  });

  // Monthly demographics breakdown (for time-series charts)
  type MonthlyDemographic = {
    month: string;
    male: number;
    female: number;
    under30: number;
    "30to39": number;
    "40to49": number;
    "50plus": number;
  };
  const monthlyDemoMap = new Map<string, MonthlyDemographic>();
  
  // Initialize all months for the year
  for (let m = 1; m <= 12; m += 1) {
    const month = `${year}-${String(m).padStart(2, "0")}`;
    monthlyDemoMap.set(month, {
      month,
      male: 0,
      female: 0,
      under30: 0,
      "30to39": 0,
      "40to49": 0,
      "50plus": 0,
    });
  }

  // Count new members per month by gender and age
  for (const c of customerDemographics) {
    if (!c.createdAt) continue;
    const createdYear = c.createdAt.getFullYear();
    if (createdYear !== year) continue; // Only count members created in selected year
    
    const month = ym(c.createdAt);
    const md = monthlyDemoMap.get(month);
    if (!md) continue;
    
    // Gender
    const g = (c.gender ?? "").toLowerCase();
    if (g === "male" || g === "m" || g === "laki-laki") md.male += 1;
    else if (g === "female" || g === "f" || g === "perempuan") md.female += 1;
    
    // Age
    let age = c.age ?? null;
    if (age === null && c.dateOfBirth) {
      const dob = new Date(c.dateOfBirth);
      const diff = now.getTime() - dob.getTime();
      age = Math.floor(diff / (365.25 * 24 * 60 * 60 * 1000));
    }
    if (age !== null) {
      if (age < 30) md.under30 += 1;
      else if (age < 40) md["30to39"] += 1;
      else if (age < 50) md["40to49"] += 1;
      else md["50plus"] += 1;
    }
  }
  
  const monthlyDemographics = Array.from(monthlyDemoMap.values());

  // Per-branch monthly demographics
  const monthlyDemoByBranch: Record<string, MonthlyDemographic[]> = {};
  if (branches.length > 0) {
    for (const branch of branches) {
      const branchMonthlyMap = new Map<string, MonthlyDemographic>();
      for (let m = 1; m <= 12; m += 1) {
        const month = `${year}-${String(m).padStart(2, "0")}`;
        branchMonthlyMap.set(month, {
          month,
          male: 0,
          female: 0,
          under30: 0,
          "30to39": 0,
          "40to49": 0,
          "50plus": 0,
        });
      }
      
      for (const c of customerDemographics) {
        if (c.branchId !== branch.id || !c.createdAt) continue;
        const createdYear = c.createdAt.getFullYear();
        if (createdYear !== year) continue;
        
        const month = ym(c.createdAt);
        const md = branchMonthlyMap.get(month);
        if (!md) continue;
        
        const g = (c.gender ?? "").toLowerCase();
        if (g === "male" || g === "m" || g === "laki-laki") md.male += 1;
        else if (g === "female" || g === "f" || g === "perempuan") md.female += 1;
        
        let age = c.age ?? null;
        if (age === null && c.dateOfBirth) {
          const dob = new Date(c.dateOfBirth);
          const diff = now.getTime() - dob.getTime();
          age = Math.floor(diff / (365.25 * 24 * 60 * 60 * 1000));
        }
        if (age !== null) {
          if (age < 30) md.under30 += 1;
          else if (age < 40) md["30to39"] += 1;
          else if (age < 50) md["40to49"] += 1;
          else md["50plus"] += 1;
        }
      }
      
      monthlyDemoByBranch[branch.id] = Array.from(branchMonthlyMap.values());
    }
  }

  // Gender counts
  const genderCounts = { male: 0, female: 0 };
  for (const c of customerDemographics) {
    const g = (c.gender ?? "").toLowerCase();
    if (g === "male" || g === "m" || g === "laki-laki") genderCounts.male += 1;
    else if (g === "female" || g === "f" || g === "perempuan")
      genderCounts.female += 1;
  }
  const totalGender = genderCounts.male + genderCounts.female;

  // Age groups
  const ageGroups = { under30: 0, "30to39": 0, "40to49": 0, "50plus": 0 };
  for (const c of customerDemographics) {
    let age = c.age ?? null;
    if (age === null && c.dateOfBirth) {
      const dob = new Date(c.dateOfBirth);
      const diff = now.getTime() - dob.getTime();
      age = Math.floor(diff / (365.25 * 24 * 60 * 60 * 1000));
    }
    if (age === null) continue;
    if (age < 30) ageGroups.under30 += 1;
    else if (age < 40) ageGroups["30to39"] += 1;
    else if (age < 50) ageGroups["40to49"] += 1;
    else ageGroups["50plus"] += 1;
  }
  const totalAge =
    ageGroups.under30 +
    ageGroups["30to39"] +
    ageGroups["40to49"] +
    ageGroups["50plus"];

  // Per-branch demographics
  type BranchDemographic = {
    branchId: string;
    code: string;
    name: string;
    male: number;
    female: number;
    under30: number;
    "30to39": number;
    "40to49": number;
    "50plus": number;
    total: number;
  };
  const branchDemoMap = new Map<string, BranchDemographic>();
  for (const branch of branches) {
    branchDemoMap.set(branch.id, {
      branchId: branch.id,
      code: branch.code ?? "",
      name: branch.name ?? "",
      male: 0,
      female: 0,
      under30: 0,
      "30to39": 0,
      "40to49": 0,
      "50plus": 0,
      total: 0,
    });
  }
  for (const c of customerDemographics) {
    if (!c.branchId) continue;
    const bd = branchDemoMap.get(c.branchId);
    if (!bd) continue;
    bd.total += 1;
    const g = (c.gender ?? "").toLowerCase();
    if (g === "male" || g === "m" || g === "laki-laki") bd.male += 1;
    else if (g === "female" || g === "f" || g === "perempuan") bd.female += 1;
    let age = c.age ?? null;
    if (age === null && c.dateOfBirth) {
      const dob = new Date(c.dateOfBirth);
      const diff = now.getTime() - dob.getTime();
      age = Math.floor(diff / (365.25 * 24 * 60 * 60 * 1000));
    }
    if (age !== null) {
      if (age < 30) bd.under30 += 1;
      else if (age < 40) bd["30to39"] += 1;
      else if (age < 50) bd["40to49"] += 1;
      else bd["50plus"] += 1;
    }
  }
  const branchDemographicsList = Array.from(branchDemoMap.values()).filter(
    (b) => b.total > 0,
  );
  branchDemographicsList.sort((a, b) => a.code.localeCompare(b.code));

  return (
    <>
      <PageTitle
        title={t(locale, "page.reports.title")}
        description={t(locale, "page.reports.desc")}
        right={
          <ExportPDFButton
            targetId="analysis-dashboard-content"
            filename={`analysis-dashboard-${year}`}
          />
        }
      />

      {/* Filters: Year and Branch */}
      <div className="mb-6">
        <AutoRefreshQueryForm
          action="/reports"
          className="flex flex-wrap items-end gap-3"
        >
          {/* Year Filter */}
          <div>
            <label
              htmlFor="year"
              className="mb-1 block text-sm font-medium text-slate-700"
            >
              {t(locale, "reports.year")}
            </label>
            <select
              id="year"
              name="year"
              defaultValue={year}
              className="rounded-md border border-slate-300 px-3 py-1.5 text-sm"
            >
              {yearOptions.map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </select>
          </div>

          {/* Branch Filter */}
          <div>
            <label
              htmlFor="branchId"
              className="mb-1 block text-sm font-medium text-slate-700"
            >
              {t(locale, "reports.branch")}
            </label>
            <select
              id="branchId"
              name="branchId"
              defaultValue={selectedBranchId ?? ALL_BRANCHES}
              className="rounded-md border border-slate-300 px-3 py-1.5 text-sm"
              disabled={Boolean(scopedBranchId)}
            >
              {!scopedBranchId && (
                <option value={ALL_BRANCHES}>
                  {t(locale, "reports.allBranches")}
                </option>
              )}
              {branches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.code || b.name}
                </option>
              ))}
            </select>
          </div>

          {selectedBranch && (
            <div className="text-sm text-slate-600">
              {t(locale, "reports.viewing")}: {" "}
              <span className="font-medium">
                {selectedBranch.code || selectedBranch.name}
              </span>
            </div>
          )}
        </AutoRefreshQueryForm>
      </div>

      {/* Content to export as PDF */}
      <div id="analysis-dashboard-content">
        {!hasRealData ? (
          <div className="mb-4 rounded-md border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
            {t(locale, "reports.demoNoTransactions")}
          </div>
        ) : null}

        {/* Year indicator */}
        <div className="mb-4 text-lg font-semibold text-slate-700">
          {t(locale, "reports.analysisForYear")} {year}
        </div>

        <div className="mb-6 grid grid-cols-1 gap-3 md:grid-cols-3">
          <div className="soft-panel">
            <div className="text-xs text-slate-600">
              {t(locale, "reports.newClientsTotal")}
            </div>
            <div className="mt-1 text-2xl font-semibold">
              {totals.newSenior + totals.newNonSenior}
            </div>
            <div className="mt-1 text-xs text-slate-600">
              {t(locale, "reports.senior")}: {totals.newSenior} · {" "}
              {t(locale, "reports.nonSenior")}: {totals.newNonSenior}
            </div>
          </div>
          <div className="soft-panel">
            <div className="text-xs text-slate-600">
              {t(locale, "reports.renewalsTotal")}
            </div>
            <div className="mt-1 text-2xl font-semibold">
              {totals.renewalSenior + totals.renewalNonSenior}
            </div>
            <div className="mt-1 text-xs text-slate-600">
              {t(locale, "reports.senior")}: {totals.renewalSenior} · {" "}
              {t(locale, "reports.nonSenior")}:{" "}
              {totals.renewalNonSenior}
            </div>
          </div>
          <div className="soft-panel">
            <div className="text-xs text-slate-600">
              {t(locale, "reports.notRenewApproxTotal")}
            </div>
            <div className="mt-1 text-2xl font-semibold">
              {totals.notRenewSenior + totals.notRenewNonSenior}
            </div>
            <div className="mt-1 text-xs text-slate-600">
              {t(locale, "reports.senior")}: {totals.notRenewSenior} · {" "}
              {t(locale, "reports.nonSenior")}:{" "}
              {totals.notRenewNonSenior}
            </div>
          </div>
        </div>

        <div className="mb-6">
          <ReportsCharts
            rows={monthlyRows}
            branches={branches}
            rowsByBranch={rowsByBranch}
            labels={reportsLabels}
            cardLabels={cardLabels}
          />
        </div>

        {/* Demographics Charts Section */}
        <div className="mt-8">
          <DemographicsCharts
            genderCounts={genderCounts}
            ageGroups={ageGroups}
            totalGender={totalGender}
            totalAge={totalAge}
            branches={branches}
            branchDemographicsList={branchDemographicsList}
            monthlyDemographics={monthlyDemographics}
            monthlyDemoByBranch={monthlyDemoByBranch}
            hasRealData={customerDemographics.length > 0}
            labels={demographicsLabels}
            cardLabels={cardLabels}
          />
        </div>
      </div>
    </>
  );
}

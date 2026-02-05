import { prisma } from "@/lib/db";
import { getLocale } from "@/lib/i18n";
import ExcelJS from "exceljs";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function parseYear(value: string | null | undefined): number {
  const now = new Date();
  const defaultYear = now.getFullYear();
  if (!value) return defaultYear;
  const year = Number(value);
  if (!Number.isFinite(year) || year < 2000 || year > 3000) return defaultYear;
  return Math.trunc(year);
}

function getMonthPeriods(year: number): string[] {
  const periods: string[] = [];
  for (let month = 1; month <= 12; month++) {
    periods.push(`${year}-${String(month).padStart(2, "0")}`);
  }
  return periods;
}

function sheetSafeName(raw: string): string {
  return raw
    .replace(/[\\/\?\*\[\]:]/g, "-")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 31);
}

function uniqueSheetName(base: string, used: Set<string>): string {
  const name = sheetSafeName(base) || "Sheet";
  if (!used.has(name)) {
    used.add(name);
    return name;
  }

  for (let i = 2; i < 1000; i++) {
    const suffix = ` ${i}`;
    const trimmed = name.slice(0, Math.max(1, 31 - suffix.length));
    const candidate = `${trimmed}${suffix}`;
    if (!used.has(candidate)) {
      used.add(candidate);
      return candidate;
    }
  }

  // Fallback (should never happen)
  const fallback = `${name.slice(0, 28)}...`;
  used.add(fallback);
  return fallback;
}

type BranchPeriodData = Record<string, Record<string, number>>;

type MetricTable = {
  title: string;
  isCurrency?: boolean;
  isPercent?: boolean;
  noTotal?: boolean;
  branchLabels: Array<{ branchId: string; label: string }>;
  byBranch: BranchPeriodData;
};

function addTableSheet(params: {
  workbook: ExcelJS.Workbook;
  usedSheetNames: Set<string>;
  locale: string;
  year: number;
  periods: string[];
  table: MetricTable;
}): void {
  const { workbook, usedSheetNames, locale, year, periods, table } = params;
  const sheetName = uniqueSheetName(table.title, usedSheetNames);
  const ws = workbook.addWorksheet(sheetName);

  const monthHeaders = periods.map((p) => {
    const monthNum = parseInt(p.split("-")[1] ?? "1", 10);
    const monthName = new Date(year, monthNum - 1, 1).toLocaleDateString(locale, {
      month: "short",
    });
    return monthName.toUpperCase();
  });

  const header = ["Branch", ...monthHeaders];
  if (!table.noTotal) header.push("Total");
  ws.addRow(header);

  const currencyFmt = "\"Rp\"#,##0;[Red]\"Rp\"#,##0";
  const numberFmt = "#,##0.0";
  const percentFmt = "0.0\\%";

  const formatForValue = () => {
    if (table.isCurrency) return currencyFmt;
    if (table.isPercent) return percentFmt;
    return numberFmt;
  };

  const valueFmt = formatForValue();

  const branchRows = table.branchLabels.map(({ branchId, label }) => {
    const monthlyValues = periods.map((p) => table.byBranch[branchId]?.[p] ?? 0);
    const total = monthlyValues.reduce((a, b) => a + b, 0);
    return { label, monthlyValues, total };
  });

  for (const row of branchRows) {
    const values: Array<string | number> = [row.label, ...row.monthlyValues];
    if (!table.noTotal) values.push(row.total);
    ws.addRow(values);
  }

  // Totals row (skip for noTotal tables like %/unit price)
  if (!table.noTotal) {
    const totalsByMonth = periods.map((p) =>
      branchRows.reduce((sum, r, idx) => sum + (table.byBranch[table.branchLabels[idx].branchId]?.[p] ?? 0), 0),
    );
    const grandTotal = totalsByMonth.reduce((a, b) => a + b, 0);
    ws.addRow(["Total", ...totalsByMonth, grandTotal]);
  }

  // Basic formatting
  ws.columns.forEach((col, idx) => {
    col.width = idx === 0 ? 22 : 12;
  });

  // Apply number formats to value cells
  const startDataRow = 2;
  const endDataRow = ws.rowCount;
  const startCol = 2;
  const endCol = table.noTotal ? 1 + periods.length : 2 + periods.length;

  for (let r = startDataRow; r <= endDataRow; r++) {
    for (let c = startCol; c <= endCol; c++) {
      const cell = ws.getCell(r, c);
      if (typeof cell.value === "number") {
        // Ticket counts are integers; keep others one-decimal.
        cell.numFmt = valueFmt;
      }
    }
  }

  // Header style
  ws.getRow(1).font = { bold: true };
  ws.views = [{ state: "frozen", ySplit: 1, xSplit: 1 }];
}

export async function GET(req: Request) {
  const url = new URL(req.url);
  const year = parseYear(url.searchParams.get("year"));
  const format = (url.searchParams.get("format") ?? "xlsx").toLowerCase();

  if (format !== "xlsx") {
    return new Response("Only format=xlsx is supported for now.", { status: 400 });
  }

  const locale = await getLocale();
  const periods = getMonthPeriods(year);
  const startDate = new Date(year, 0, 1);
  const endDate = new Date(year + 1, 0, 1);

  const branches = await prisma.branch.findMany({
    where: { status: "active" },
    orderBy: [{ code: "asc" }, { name: "asc" }],
    select: { id: true, name: true, code: true },
    take: 500,
  });

  const branchIds = branches.map((b) => b.id);

  const trainers = await prisma.employee.findMany({
    where: {
      status: "active",
      roleLabel: { contains: "trainer", mode: "insensitive" },
    },
    select: { id: true, name: true, branchId: true },
    take: 2000,
  });

  const initBranchPeriodData = (): BranchPeriodData => {
    const data: BranchPeriodData = {};
    for (const b of branches) {
      data[b.id] = {};
      for (const p of periods) data[b.id][p] = 0;
    }
    return data;
  };

  const revenueByBranch = initBranchPeriodData();
  const newTicketSalesByBranch = initBranchPeriodData();
  const renewalTicketSalesByBranch = initBranchPeriodData();
  const trialDoneByBranch = initBranchPeriodData();
  const inquiryByBranch = initBranchPeriodData();
  const ticketBuyerByBranch = initBranchPeriodData();
  const trialCustomerDoneByBranch = initBranchPeriodData();
  const convertedAfterTrialByBranch = initBranchPeriodData();
  const sessionCountByBranch = initBranchPeriodData();
  const renewalCountByBranch = initBranchPeriodData();
  const nonRenewalCountByBranch = initBranchPeriodData();
  const membershipPersonByBranch = initBranchPeriodData();

  // Package-wise ticket counts per branch
  type PackageSalesData = Record<string, Record<string, Record<string, number>>>;
  const ticketDetailsByBranch: PackageSalesData = {};
  for (const b of branches) ticketDetailsByBranch[b.id] = {};

  // Trainer session hours per trainer per month
  type TrainerPeriodData = Record<string, Record<string, number>>;
  const trainerSessionHours: TrainerPeriodData = {};
  for (const t of trainers) {
    trainerSessionHours[t.id] = {};
    for (const p of periods) trainerSessionHours[t.id][p] = 0;
  }

  const getPeriod = (date: Date): string => {
    const y = date.getFullYear();
    const m = date.getMonth() + 1;
    return `${y}-${String(m).padStart(2, "0")}`;
  };

  const [sales, trialReservations, memberReservations, customerPasses, packages, memberships] =
    await Promise.all([
      prisma.sale.findMany({
        where: { date: { gte: startDate, lt: endDate }, branchId: { in: branchIds } },
        select: {
          id: true,
          branchId: true,
          customerId: true,
          saleType: true,
          date: true,
          finalPrice: true,
          packageId: true,
          package: { select: { name: true } },
        },
        take: 200_000,
      }),
      prisma.trialReservation.findMany({
        where: { bookingDate: { gte: startDate, lt: endDate }, branchId: { in: branchIds } },
        select: {
          id: true,
          branchId: true,
          bookingDate: true,
          trialAt: true,
          status: true,
          customerId: true,
        },
        take: 200_000,
      }),
      prisma.memberReservation.findMany({
        where: {
          bookingDate: { gte: startDate, lt: endDate },
          status: "done",
          branchId: { in: branchIds },
        },
        select: {
          id: true,
          branchId: true,
          trainerId: true,
          bookingDate: true,
          startTime: true,
          endTime: true,
        },
        take: 200_000,
      }),
      prisma.customerPass.findMany({
        where: {
          expiresAt: { gte: startDate, lt: endDate },
          sale: { branchId: { in: branchIds } },
        },
        select: {
          id: true,
          customerId: true,
          expiresAt: true,
          status: true,
          sale: { select: { branchId: true, saleType: true } },
        },
        take: 200_000,
      }),
      prisma.package.findMany({
        where: { status: "active" },
        select: { id: true, name: true },
        take: 500,
      }),
      prisma.membership.findMany({
        where: {
          branchId: { in: branchIds },
          startedAt: { lt: endDate },
          OR: [{ endedAt: null }, { endedAt: { gte: startDate } }],
        },
        select: {
          id: true,
          branchId: true,
          customerId: true,
          status: true,
          startedAt: true,
          endedAt: true,
        },
        take: 200_000,
      }),
    ]);

  // Unique ticket buyers per branch per period
  const ticketBuyersSet: Record<string, Record<string, Set<string>>> = {};
  for (const b of branches) {
    ticketBuyersSet[b.id] = {};
    for (const p of periods) ticketBuyersSet[b.id][p] = new Set();
  }

  for (const sale of sales) {
    if (!sale.branchId) continue;
    const period = getPeriod(sale.date);
    if (!periods.includes(period)) continue;

    revenueByBranch[sale.branchId][period] += Number(sale.finalPrice) || 0;

    if (sale.customerId) ticketBuyersSet[sale.branchId][period].add(sale.customerId);

    if (sale.saleType === "new") newTicketSalesByBranch[sale.branchId][period] += 1;
    else if (sale.saleType === "renewal") renewalTicketSalesByBranch[sale.branchId][period] += 1;

    if (sale.packageId && sale.package?.name) {
      if (!ticketDetailsByBranch[sale.branchId][sale.packageId]) {
        ticketDetailsByBranch[sale.branchId][sale.packageId] = {};
        for (const p of periods) ticketDetailsByBranch[sale.branchId][sale.packageId][p] = 0;
      }
      ticketDetailsByBranch[sale.branchId][sale.packageId][period] += 1;
    }
  }

  for (const b of branches) {
    for (const p of periods) {
      ticketBuyerByBranch[b.id][p] = ticketBuyersSet[b.id][p].size;
    }
  }

  const firstDoneTrialAtByBranchCustomer: Record<string, Map<string, Date>> = {};
  for (const b of branches) firstDoneTrialAtByBranchCustomer[b.id] = new Map();

  for (const trial of trialReservations) {
    if (!trial.branchId) continue;
    const period = getPeriod(trial.bookingDate);
    if (!periods.includes(period)) continue;

    inquiryByBranch[trial.branchId][period] += 1;
    if (trial.status === "done") trialDoneByBranch[trial.branchId][period] += 1;

    if (
      trial.status === "done" &&
      trial.trialAt &&
      trial.customerId &&
      firstDoneTrialAtByBranchCustomer[trial.branchId]
    ) {
      if (trial.trialAt >= startDate && trial.trialAt < endDate) {
        const existing = firstDoneTrialAtByBranchCustomer[trial.branchId].get(trial.customerId);
        if (!existing || trial.trialAt < existing) {
          firstDoneTrialAtByBranchCustomer[trial.branchId].set(trial.customerId, trial.trialAt);
        }
      }
    }
  }

  // Denominator for CVR: unique trial customers by month of first done trial (per branch)
  for (const b of branches) {
    for (const firstTrialAt of firstDoneTrialAtByBranchCustomer[b.id].values()) {
      const p = getPeriod(firstTrialAt);
      if (!periods.includes(p)) continue;
      trialCustomerDoneByBranch[b.id][p] += 1;
    }
  }

  // Numerator for CVR: unique customers who buy NEW on/after their first done trial (same branch)
  const convertedSets: Record<string, Record<string, Set<string>>> = {};
  for (const b of branches) {
    convertedSets[b.id] = {};
    for (const p of periods) convertedSets[b.id][p] = new Set<string>();
  }
  for (const sale of sales) {
    if (!sale.branchId || !sale.customerId) continue;
    if (sale.saleType !== "new") continue;

    const firstTrialAt = firstDoneTrialAtByBranchCustomer[sale.branchId]?.get(sale.customerId);
    if (!firstTrialAt) continue;
    if (sale.date < firstTrialAt) continue;

    const p = getPeriod(firstTrialAt);
    if (!periods.includes(p)) continue;
    convertedSets[sale.branchId][p].add(sale.customerId);
  }
  for (const b of branches) {
    for (const p of periods) {
      convertedAfterTrialByBranch[b.id][p] = convertedSets[b.id][p].size;
    }
  }

  for (const res of memberReservations) {
    if (!res.branchId) continue;
    const period = getPeriod(res.bookingDate);
    if (!periods.includes(period)) continue;

    sessionCountByBranch[res.branchId][period] += 1;

    let durationHours = 1;
    if (res.startTime && res.endTime) {
      const start = new Date(res.startTime);
      const end = new Date(res.endTime);
      const diffMs = end.getTime() - start.getTime();
      durationHours = diffMs / (1000 * 60 * 60);
      if (durationHours <= 0) durationHours = 1;
    }

    if (res.trainerId && trainerSessionHours[res.trainerId]) {
      trainerSessionHours[res.trainerId][period] += durationHours;
    }
  }

  for (const pass of customerPasses) {
    if (!pass.expiresAt || !pass.sale?.branchId) continue;
    const period = getPeriod(pass.expiresAt);
    if (!periods.includes(period)) continue;

    if (pass.sale.saleType === "renewal") renewalCountByBranch[pass.sale.branchId][period] += 1;
    else nonRenewalCountByBranch[pass.sale.branchId][period] += 1;
  }

  // Membership Person: active at end-of-month
  for (const membership of memberships) {
    if (!membership.branchId) continue;

    const mStart = membership.startedAt ? new Date(membership.startedAt) : null;
    const mEnd = membership.endedAt ? new Date(membership.endedAt) : null;
    if (!mStart) continue;

    for (const period of periods) {
      const [yearStr, monthStr] = period.split("-");
      const periodYear = parseInt(yearStr, 10);
      const periodMonth = parseInt(monthStr, 10);
      const endOfMonth = new Date(periodYear, periodMonth, 0);

      const isActiveAtEndOfMonth = mStart <= endOfMonth && (!mEnd || mEnd >= endOfMonth);
      if (isActiveAtEndOfMonth) {
        membershipPersonByBranch[membership.branchId][period] += 1;
      }
    }
  }

  // Derived metrics
  const newTicketSalesPercentByBranch = initBranchPeriodData();
  const ticketBuyCVRByBranch = initBranchPeriodData();
  const renewalPercentByBranch = initBranchPeriodData();
  const customerUnitPriceByBranch = initBranchPeriodData();

  for (const b of branches) {
    for (const p of periods) {
      const newSales = newTicketSalesByBranch[b.id][p];
      const renewalSales = renewalTicketSalesByBranch[b.id][p];
      const totalSales = newSales + renewalSales;
      if (totalSales > 0) newTicketSalesPercentByBranch[b.id][p] = (newSales / totalSales) * 100;

      const buyers = ticketBuyerByBranch[b.id][p];
      const trialCustomers = trialCustomerDoneByBranch[b.id][p];
      const converted = convertedAfterTrialByBranch[b.id][p];
      if (trialCustomers > 0) ticketBuyCVRByBranch[b.id][p] = (converted / trialCustomers) * 100;

      const renewals = renewalCountByBranch[b.id][p];
      const nonRenewals = nonRenewalCountByBranch[b.id][p];
      const totalExpired = renewals + nonRenewals;
      if (totalExpired > 0) renewalPercentByBranch[b.id][p] = (renewals / totalExpired) * 100;

      const revenue = revenueByBranch[b.id][p];
      if (buyers > 0) customerUnitPriceByBranch[b.id][p] = revenue / buyers;
    }
  }

  // Build workbook
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "BeMore";
  workbook.created = new Date();

  const usedSheetNames = new Set<string>();

  // Summary sheet
  {
    const ws = workbook.addWorksheet(uniqueSheetName("Summary", usedSheetNames));
    ws.addRow(["Business Report", year]);
    ws.addRow([]);

    const totalRevenue = branches.reduce(
      (sum, b) => sum + periods.reduce((s, p) => s + (revenueByBranch[b.id]?.[p] ?? 0), 0),
      0,
    );
    const totalNewTickets = branches.reduce(
      (sum, b) => sum + periods.reduce((s, p) => s + (newTicketSalesByBranch[b.id]?.[p] ?? 0), 0),
      0,
    );
    const totalRenewals = branches.reduce(
      (sum, b) => sum + periods.reduce((s, p) => s + (renewalTicketSalesByBranch[b.id]?.[p] ?? 0), 0),
      0,
    );
    const totalTrialDone = branches.reduce(
      (sum, b) => sum + periods.reduce((s, p) => s + (trialDoneByBranch[b.id]?.[p] ?? 0), 0),
      0,
    );
    const totalSessions = branches.reduce(
      (sum, b) => sum + periods.reduce((s, p) => s + (sessionCountByBranch[b.id]?.[p] ?? 0), 0),
      0,
    );

    ws.addRow(["Metric", "Value"]);
    ws.addRow(["Total Revenue", totalRevenue]);
    ws.addRow(["New Tickets", totalNewTickets]);
    ws.addRow(["Renewals", totalRenewals]);
    ws.addRow(["Trial Done", totalTrialDone]);
    ws.addRow(["Total Sessions", totalSessions]);

    ws.getRow(3).font = { bold: true };
    ws.columns = [{ width: 22 }, { width: 18 }];
    ws.getColumn(2).numFmt = "#,##0.0";
    ws.getCell(4, 2).numFmt = "\"Rp\"#,##0;[Red]\"Rp\"#,##0";
  }

  const branchLabels = branches.map((b) => ({ branchId: b.id, label: b.code || b.name }));

  const tables: MetricTable[] = [
    { title: "Monthly Revenue", isCurrency: true, branchLabels, byBranch: revenueByBranch },
    { title: "Monthly New Ticket Sales", branchLabels, byBranch: newTicketSalesByBranch },
    { title: "Monthly Renewal Ticket Sales", branchLabels, byBranch: renewalTicketSalesByBranch },
    { title: "Monthly New Ticket Sales Percentage", isPercent: true, noTotal: true, branchLabels, byBranch: newTicketSalesPercentByBranch },
    { title: "Monthly Customer Unit Price", isCurrency: true, noTotal: true, branchLabels, byBranch: customerUnitPriceByBranch },
    { title: "Monthly Inquiry", branchLabels, byBranch: inquiryByBranch },
    { title: "Monthly Trial Booking (Done)", branchLabels, byBranch: trialDoneByBranch },
    { title: "Monthly Ticket Buyer", branchLabels, byBranch: ticketBuyerByBranch },
    { title: "Monthly Ticket Buy CVR", isPercent: true, noTotal: true, branchLabels, byBranch: ticketBuyCVRByBranch },
    { title: "Monthly Renewal", branchLabels, byBranch: renewalCountByBranch },
    { title: "Monthly Non-Renewal", branchLabels, byBranch: nonRenewalCountByBranch },
    { title: "Monthly Renewal Percentage", isPercent: true, noTotal: true, branchLabels, byBranch: renewalPercentByBranch },
    { title: "Membership Person", noTotal: true, branchLabels, byBranch: membershipPersonByBranch },
    { title: "Monthly Total Session", branchLabels, byBranch: sessionCountByBranch },
  ];

  for (const t of tables) {
    addTableSheet({ workbook, usedSheetNames, locale, year, periods, table: t });
  }

  // Trainer sessions sheet
  {
    const ws = workbook.addWorksheet(uniqueSheetName("Personal Session Time", usedSheetNames));
    const monthHeaders = periods.map((p) => {
      const monthNum = parseInt(p.split("-")[1] ?? "1", 10);
      const monthName = new Date(year, monthNum - 1, 1).toLocaleDateString(locale, {
        month: "short",
      });
      return monthName.toUpperCase();
    });

    ws.addRow(["Trainer", ...monthHeaders, "Total"]);

    const trainersWithData = trainers.map((t) => {
      const monthly = periods.map((p) => trainerSessionHours[t.id]?.[p] ?? 0);
      const total = monthly.reduce((a, b) => a + b, 0);
      return { name: t.name, monthly, total };
    }).filter((t) => t.total > 0);

    for (const t of trainersWithData) {
      ws.addRow([t.name, ...t.monthly, t.total]);
    }

    ws.columns.forEach((col, idx) => {
      col.width = idx === 0 ? 24 : 12;
    });

    ws.getRow(1).font = { bold: true };
    ws.views = [{ state: "frozen", ySplit: 1, xSplit: 1 }];
    for (let c = 2; c <= 2 + periods.length; c++) {
      ws.getColumn(c).numFmt = "#,##0.0";
    }
  }

  // Ticket details per branch sheets
  for (const b of branches) {
    const pkgData = ticketDetailsByBranch[b.id] || {};
    const entries = Object.entries(pkgData);
    if (entries.length === 0) continue;

    const ws = workbook.addWorksheet(
      uniqueSheetName(`Ticket Details - ${b.code || b.name}`, usedSheetNames),
    );

    const monthHeaders = periods.map((p) => {
      const monthNum = parseInt(p.split("-")[1] ?? "1", 10);
      const monthName = new Date(year, monthNum - 1, 1).toLocaleDateString(locale, {
        month: "short",
      });
      return monthName.toUpperCase();
    });

    ws.addRow(["Package", ...monthHeaders, "Total"]);

    const rows = entries
      .map(([pkgId, per]) => {
        const pkg = packages.find((p) => p.id === pkgId);
        const monthly = periods.map((p) => per[p] ?? 0);
        const total = monthly.reduce((a, b) => a + b, 0);
        return { name: pkg?.name ?? "Unknown", monthly, total };
      })
      .filter((r) => r.total > 0)
      .sort((a, b) => b.total - a.total);

    for (const r of rows) {
      ws.addRow([r.name, ...r.monthly, r.total]);
    }

    ws.columns.forEach((col, idx) => {
      col.width = idx === 0 ? 34 : 12;
    });
    ws.getRow(1).font = { bold: true };
    ws.views = [{ state: "frozen", ySplit: 1, xSplit: 1 }];
    for (let c = 2; c <= 2 + periods.length + 1; c++) {
      ws.getColumn(c).numFmt = "#,##0";
    }
  }

  const buf = await workbook.xlsx.writeBuffer();
  const filename = `business-report-${year}.xlsx`;

  return new Response(buf, {
    headers: {
      "Content-Type":
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename=\"${filename}\"`,
      "Cache-Control": "no-store",
    },
  });
}

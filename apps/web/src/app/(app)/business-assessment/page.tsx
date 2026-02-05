import { PageTitle } from "@/components/PageTitle";
import { AutoRefreshQueryForm } from "@/components/AutoRefreshQueryForm";
import { prisma } from "@/lib/db";
import { getLocale, t, type Locale } from "@/lib/i18n";

export const dynamic = "force-dynamic";

// Clean SVG Icon
function FileDownIcon({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8z" />
      <polyline points="14,2 14,8 20,8" />
      <path d="M12 18v-6" />
      <path d="M9 15l3 3 3-3" />
    </svg>
  );
}

// Clean soft color theme - BeMore Red
const theme = {
  tableHeader: "bg-gradient-to-r from-[#fce8ea] to-[#fef5f6]",
  tableHeaderText: "text-[#4a3535]",
  rowEven: "bg-white",
  rowOdd: "bg-[#f5f0f0]/30",
  totalRow: "bg-gradient-to-r from-[#fce8ea] to-[#fef5f6]",
  totalRowText: "text-[#740000]",
  avgRow: "bg-gradient-to-r from-[#fef5f6] to-[#fce8ea]",
  avgRowText: "text-[#920012]",
};

// Localized labels for business report
function getBizLabels(locale: Locale) {
  const labels: Record<Locale, Record<string, string>> = {
    id: {
      "Monthly Revenue": "Pendapatan Bulanan",
      "Monthly New Ticket Sales": "Penjualan Tiket Baru",
      "Monthly Renewal Ticket Sales": "Perpanjangan Tiket",
      "Monthly New Ticket Sales Percentage": "% Penjualan Tiket Baru",
      "Monthly Customer Unit Price": "Harga Satuan Pelanggan",
      "Monthly Inquiry": "Pertanyaan Masuk",
      "Monthly Trial Booking (Done)": "Trial Booking (Selesai)",
      "Monthly Ticket Buyer": "Pembeli Tiket",
      "Monthly Ticket Buy CVR": "CVR Pembelian Tiket",
      "Monthly Renewal": "Perpanjangan",
      "Monthly Non-Renewal": "Tidak Diperpanjang",
      "Monthly Renewal Percentage": "% Perpanjangan",
      "Membership Person": "Jumlah Member",
      "Monthly Total Session": "Total Sesi",
      "Monthly Personal Session Time (Hours)": "Jam Sesi Personal",
      "Monthly Ticket Details": "Detail Tiket",
      "Summary": "Ringkasan",
      "Total": "Total",
      "Average": "Rata-rata",
      "Branch": "Cabang",
      "Trainer": "Trainer",
      "Total Revenue": "Total Pendapatan",
      "New Tickets": "Tiket Baru",
      "Renewals": "Perpanjangan",
      "Trial Done": "Trial Selesai",
      "Total Sessions": "Total Sesi",
      "Fiscal Year": "Tahun Fiskal",
      "Export": "Ekspor",
    },
    en: {
      "Monthly Revenue": "Monthly Revenue",
      "Monthly New Ticket Sales": "Monthly New Ticket Sales",
      "Monthly Renewal Ticket Sales": "Monthly Renewal Ticket Sales",
      "Monthly New Ticket Sales Percentage": "Monthly New Ticket Sales %",
      "Monthly Customer Unit Price": "Monthly Customer Unit Price",
      "Monthly Inquiry": "Monthly Inquiry",
      "Monthly Trial Booking (Done)": "Monthly Trial Booking (Done)",
      "Monthly Ticket Buyer": "Monthly Ticket Buyer",
      "Monthly Ticket Buy CVR": "Monthly Ticket Buy CVR",
      "Monthly Renewal": "Monthly Renewal",
      "Monthly Non-Renewal": "Monthly Non-Renewal",
      "Monthly Renewal Percentage": "Monthly Renewal %",
      "Membership Person": "Membership Person",
      "Monthly Total Session": "Monthly Total Session",
      "Monthly Personal Session Time (Hours)": "Monthly Personal Session (Hours)",
      "Monthly Ticket Details": "Monthly Ticket Details",
      "Summary": "Summary",
      "Total": "Total",
      "Average": "Average",
      "Branch": "Branch",
      "Trainer": "Trainer",
      "Total Revenue": "Total Revenue",
      "New Tickets": "New Tickets",
      "Renewals": "Renewals",
      "Trial Done": "Trial Done",
      "Total Sessions": "Total Sessions",
      "Fiscal Year": "Fiscal Year",
      "Export": "Export",
    },
    jp: {
      "Monthly Revenue": "月間収益",
      "Monthly New Ticket Sales": "月間新規チケット販売",
      "Monthly Renewal Ticket Sales": "月間更新チケット販売",
      "Monthly New Ticket Sales Percentage": "月間新規チケット販売%",
      "Monthly Customer Unit Price": "月間顧客単価",
      "Monthly Inquiry": "月間問い合わせ",
      "Monthly Trial Booking (Done)": "月間体験予約（完了）",
      "Monthly Ticket Buyer": "月間チケット購入者",
      "Monthly Ticket Buy CVR": "月間チケット購入CVR",
      "Monthly Renewal": "月間更新",
      "Monthly Non-Renewal": "月間未更新",
      "Monthly Renewal Percentage": "月間更新%",
      "Membership Person": "会員数",
      "Monthly Total Session": "月間総セッション",
      "Monthly Personal Session Time (Hours)": "月間パーソナルセッション時間",
      "Monthly Ticket Details": "月間チケット詳細",
      "Summary": "サマリー",
      "Total": "合計",
      "Average": "平均",
      "Branch": "支店",
      "Trainer": "トレーナー",
      "Total Revenue": "総収益",
      "New Tickets": "新規チケット",
      "Renewals": "更新",
      "Trial Done": "体験完了",
      "Total Sessions": "総セッション",
      "Fiscal Year": "会計年度",
      "Export": "エクスポート",
    },
  };
  return (key: string) => labels[locale][key] ?? key;
}

function getTitleEmoji(title: string): string {
  const map: Record<string, string> = {
    "Monthly Revenue": "💰",
    "Monthly New Ticket Sales": "🎫",
    "Monthly Renewal Ticket Sales": "🔄",
    "Monthly New Ticket Sales Percentage": "📈",
    "Monthly Customer Unit Price": "🏷️",
    "Monthly Inquiry": "💬",
    "Monthly Trial Booking (Done)": "✅",
    "Monthly Ticket Buyer": "👥",
    "Monthly Ticket Buy CVR": "🎯",
    "Monthly Renewal": "🔁",
    "Monthly Non-Renewal": "⚠️",
    "Monthly Renewal Percentage": "📊",
    "Membership Person": "🧍",
    "Monthly Total Session": "⏱️",
    "Monthly Personal Session Time (Hours)": "⏰",
    "Monthly Ticket Details": "📦",
    "Summary": "📌",
  };

  return map[title] ?? "📌";
}

function parseFiscalYearParam(value: string | undefined): number {
  const now = new Date();
  const defaultYear = now.getFullYear();
  if (!value) return defaultYear;
  const year = Number(value);
  if (!Number.isFinite(year) || year < 2000 || year > 3000) {
    return defaultYear;
  }
  return Math.trunc(year);
}

function getMonthPeriods(year: number): string[] {
  const periods: string[] = [];
  for (let month = 1; month <= 12; month++) {
    periods.push(`${year}-${String(month).padStart(2, "0")}`);
  }
  return periods;
}

function formatNumber(value: number | null | undefined): string {
  if (value == null) return "-";
  return new Intl.NumberFormat("en-US", {
    maximumFractionDigits: 1,
  }).format(value);
}

function formatCurrency(value: number | null | undefined): string {
  if (value == null) return "-";
  return new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(value);
}

function formatCurrencyNoPrefix(value: number | null | undefined): string {
  if (value == null) return "-";
  return new Intl.NumberFormat("id-ID", {
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(value);
}

function formatPercent(value: number | null | undefined): string {
  if (value == null) return "-";
  return `${value.toFixed(1)}%`;
}

// Branch badge component with color from DB
function BranchBadge({ branchLabel, color }: { branchLabel: string; color?: string }) {
  const accent = color && /^#[0-9A-Fa-f]{6}$/.test(color) ? color : "#9E9E9E";

  return (
    <span
      className="inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold border"
      style={{
        backgroundColor: "#E0E0E0",
        borderColor: "#D6D6D6",
        borderLeftWidth: 3,
        borderLeftStyle: "solid",
        borderLeftColor: accent,
        color: "#1F1F1F",
      }}
    >
      {branchLabel}
    </span>
  );
}

// Get description for a table title (English)
function getTableDescription(title: string): string {
  const descriptions: Record<string, string> = {
    "Monthly Revenue": "Total revenue from ticket sales per branch (from Sale.finalPrice).",
    "Monthly New Ticket Sales": "Number of new ticket sales per branch (Sale with saleType='new').",
    "Monthly Renewal Ticket Sales": "Number of ticket renewals per branch (Sale with saleType='renewal').",
    "Monthly New Ticket Sales Percentage": "Percentage of new tickets from total sales (New / (New+Renewal) × 100).",
    "Monthly Customer Unit Price": "Average price per customer (Revenue / Unique Buyers).",
    "Monthly Inquiry": "Number of trial reservations received (all statuses).",
    "Monthly Trial Booking (Done)": "Number of completed trials (status='done').",
    "Monthly Ticket Buyer": "Number of unique customers who bought tickets.",
    "Monthly Ticket Buy CVR": "Conversion rate: Unique customers who buy a new package on/after their first done trial ÷ unique trial customers × 100.",
    "Monthly Renewal": "Number of passes renewed (from expired CustomerPass + renewal sale).",
    "Monthly Non-Renewal": "Number of passes not renewed.",
    "Monthly Renewal Percentage": "Renewal percentage from total expired passes (Renewal / Total Expired × 100).",
    "Membership Person": "Number of active members at end of month (Membership with startedAt ≤ end of month and endedAt null or ≥ end of month).",
    "Monthly Total Session": "Number of completed member sessions (MemberReservation with status='done').",
    "Monthly Session Per Trainer": "Completed sessions per trainer (MemberReservation with status='done').",
  };
  return descriptions[title] || "";
}

type BranchMetricData = {
  branchId: string;
  branchLabel: string;
  branchColor: string;
  monthlyValues: Record<string, number>;
  total: number;
};

type MetricTableData = {
  title: string;
  isCurrency?: boolean;
  isPercent?: boolean;
  noTotal?: boolean;
  branchData: BranchMetricData[];
  totals: Record<string, number>;
  grandTotal: number;
  monthlyAverage: number;
};

type TicketDetailData = {
  packageName: string;
  monthlyValues: Record<string, number>;
  total: number;
};

type TicketDetailTableData = {
  branchLabel: string;
  branchColor: string;
  packages: TicketDetailData[];
};

type TrainerSessionData = {
  trainerId: string;
  trainerName: string;
  monthlyValues: Record<string, number>;
  total: number;
};

export default async function BusinessAssessmentPage({
  searchParams,
}: {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}) {
  const locale = await getLocale();
  const lbl = getBizLabels(locale);

  const sp = searchParams ? await searchParams : {};
  const yearParam = typeof sp.year === "string" ? sp.year : undefined;

  const year = parseFiscalYearParam(yearParam);
  const periods = getMonthPeriods(year);

  // Fetch all active branches
  const branches = await prisma.branch.findMany({
    where: { status: "active" },
    orderBy: [{ code: "asc" }, { name: "asc" }],
    select: { id: true, name: true, code: true, color: true },
    take: 500,
  });

  // Fetch trainers for personal session time (include branch for display)
  const trainers = await prisma.employee.findMany({
    where: { 
      status: "active",
      roleLabel: { contains: "trainer", mode: "insensitive" },
    },
    select: { id: true, name: true, branchId: true, branch: { select: { code: true, name: true } } },
    orderBy: [{ branch: { code: "asc" } }, { name: "asc" }],
    take: 500,
  });

  const branchIds = branches.map((b) => b.id);

  // Date range for the year
  const startDate = new Date(year, 0, 1);
  const endDate = new Date(year + 1, 0, 1);

  // Fetch all data
  const [sales, trialReservations, memberReservations, customerPasses, packages, memberships] = await Promise.all([
    prisma.sale.findMany({
      where: {
        date: { gte: startDate, lt: endDate },
        branchId: { in: branchIds },
      },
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
      where: {
        bookingDate: { gte: startDate, lt: endDate },
        branchId: { in: branchIds },
      },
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
        sale: { select: { branchId: true, saleType: true } } 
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
      select: { id: true, branchId: true, customerId: true, status: true, startedAt: true, endedAt: true },
      take: 200_000,
    }),
  ]);

  // Helper to get period from date
  const getPeriod = (date: Date): string => {
    const y = date.getFullYear();
    const m = date.getMonth() + 1;
    return `${y}-${String(m).padStart(2, "0")}`;
  };

  // Initialize per-branch, per-period data structures
  type BranchPeriodData = Record<string, Record<string, number>>;
  
  const initBranchPeriodData = (): BranchPeriodData => {
    const data: BranchPeriodData = {};
    for (const branch of branches) {
      data[branch.id] = {};
      for (const period of periods) {
        data[branch.id][period] = 0;
      }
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
  
  // Package-wise sales per branch
  type PackageSalesData = Record<string, Record<string, Record<string, number>>>;
  const ticketDetailsByBranch: PackageSalesData = {};
  for (const branch of branches) {
    ticketDetailsByBranch[branch.id] = {};
  }

  // Trainer session hours
  type TrainerPeriodData = Record<string, Record<string, number>>;
  const trainerSessionHours: TrainerPeriodData = {};
  for (const trainer of trainers) {
    trainerSessionHours[trainer.id] = {};
    for (const period of periods) {
      trainerSessionHours[trainer.id][period] = 0;
    }
  }

  // Track unique ticket buyers per branch per period
  const ticketBuyersSet: Record<string, Record<string, Set<string>>> = {};
  for (const branch of branches) {
    ticketBuyersSet[branch.id] = {};
    for (const period of periods) {
      ticketBuyersSet[branch.id][period] = new Set();
    }
  }

  // Process sales
  for (const sale of sales) {
    if (!sale.branchId) continue;
    const period = getPeriod(sale.date);
    if (!periods.includes(period)) continue;
    
    revenueByBranch[sale.branchId][period] += Number(sale.finalPrice) || 0;
    
    if (sale.customerId) {
      ticketBuyersSet[sale.branchId][period].add(sale.customerId);
    }
    
    if (sale.saleType === "new") {
      newTicketSalesByBranch[sale.branchId][period] += 1;
    } else if (sale.saleType === "renewal") {
      renewalTicketSalesByBranch[sale.branchId][period] += 1;
    }
    
    // Track package details
    if (sale.packageId && sale.package?.name) {
      if (!ticketDetailsByBranch[sale.branchId][sale.packageId]) {
        ticketDetailsByBranch[sale.branchId][sale.packageId] = {};
        for (const p of periods) {
          ticketDetailsByBranch[sale.branchId][sale.packageId][p] = 0;
        }
      }
      ticketDetailsByBranch[sale.branchId][sale.packageId][period] += 1;
    }
  }

  // Convert buyer sets to counts
  for (const branch of branches) {
    for (const period of periods) {
      ticketBuyerByBranch[branch.id][period] = ticketBuyersSet[branch.id][period].size;
    }
  }

  // Process trial reservations
  // Also prepare the data needed for CVR (trial -> purchase conversion):
  // - Denominator: unique customers who completed their FIRST done trial in the year (per branch)
  // - Numerator: those customers who later purchased a NEW package at the same branch
  const firstDoneTrialAtByBranchCustomer: Record<string, Map<string, Date>> = {};
  for (const branch of branches) firstDoneTrialAtByBranchCustomer[branch.id] = new Map();

  for (const trial of trialReservations) {
    if (!trial.branchId) continue;
    const period = getPeriod(trial.bookingDate);
    if (!periods.includes(period)) continue;
    
    inquiryByBranch[trial.branchId][period] += 1;
    
    if (trial.status === "done") {
      trialDoneByBranch[trial.branchId][period] += 1;
    }

    if (
      trial.status === "done" &&
      trial.trialAt &&
      trial.customerId &&
      firstDoneTrialAtByBranchCustomer[trial.branchId]
    ) {
      // Use trialAt to determine the actual month of trial completion.
      if (trial.trialAt >= startDate && trial.trialAt < endDate) {
        const existing = firstDoneTrialAtByBranchCustomer[trial.branchId].get(trial.customerId);
        if (!existing || trial.trialAt < existing) {
          firstDoneTrialAtByBranchCustomer[trial.branchId].set(trial.customerId, trial.trialAt);
        }
      }
    }
  }

  // Build denominator: unique trial customers by the month of their first done trial
  for (const branch of branches) {
    const map = firstDoneTrialAtByBranchCustomer[branch.id];
    for (const firstTrialAt of map.values()) {
      const p = getPeriod(firstTrialAt);
      if (!periods.includes(p)) continue;
      trialCustomerDoneByBranch[branch.id][p] += 1;
    }
  }

  // Build numerator: unique customers who purchase NEW after trial (same branch)
  const convertedSets: Record<string, Record<string, Set<string>>> = {};
  for (const branch of branches) {
    convertedSets[branch.id] = {};
    for (const p of periods) convertedSets[branch.id][p] = new Set<string>();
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

  for (const branch of branches) {
    for (const p of periods) {
      convertedAfterTrialByBranch[branch.id][p] = convertedSets[branch.id][p].size;
    }
  }

  // Process member reservations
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

  // Process expired passes for renewal/non-renewal
  for (const pass of customerPasses) {
    if (!pass.expiresAt || !pass.sale?.branchId) continue;
    const period = getPeriod(pass.expiresAt);
    if (!periods.includes(period)) continue;
    
    if (pass.sale.saleType === "renewal") {
      renewalCountByBranch[pass.sale.branchId][period] += 1;
    } else {
      nonRenewalCountByBranch[pass.sale.branchId][period] += 1;
    }
  }

  // Calculate membership person per month (active memberships at end of each month)
  for (const membership of memberships) {
    if (!membership.branchId) continue;
    
    for (const period of periods) {
      const [yearStr, monthStr] = period.split("-");
      const periodYear = parseInt(yearStr, 10);
      const periodMonth = parseInt(monthStr, 10);
      const endOfMonth = new Date(periodYear, periodMonth, 0); // Last day of month
      
      const mStartDate = membership.startedAt ? new Date(membership.startedAt) : null;
      const mEndDate = membership.endedAt ? new Date(membership.endedAt) : null;

      // Active at end-of-month: started on/before EOM and not ended before EOM.
      // Avoid using current `status` alone, otherwise future/late-starting memberships
      // would be counted for every month.
      const isActiveAtEndOfMonth =
        !!mStartDate && mStartDate <= endOfMonth && (!mEndDate || mEndDate >= endOfMonth);

      if (isActiveAtEndOfMonth) {
        membershipPersonByBranch[membership.branchId][period] += 1;
      }
    }
  }

  // Helper to build table data from branch period data
  const buildTableData = (
    title: string,
    data: BranchPeriodData,
    options?: { isCurrency?: boolean; isPercent?: boolean; noTotal?: boolean }
  ): MetricTableData => {
    const branchData: BranchMetricData[] = branches.map((branch) => {
      const monthlyValues = data[branch.id] || {};
      const total = Object.values(monthlyValues).reduce((a, b) => a + b, 0);
      return {
        branchId: branch.id,
        branchLabel: branch.code || branch.name,
        branchColor: branch.color ?? "#E2E8F0",
        monthlyValues,
        total,
      };
    });

    const totals: Record<string, number> = {};
    for (const period of periods) {
      totals[period] = branchData.reduce((sum, bd) => sum + (bd.monthlyValues[period] || 0), 0);
    }

    const grandTotal = branchData.reduce((sum, bd) => sum + bd.total, 0);
    const monthlyAverage = grandTotal / periods.length;

    return {
      title,
      isCurrency: options?.isCurrency,
      isPercent: options?.isPercent,
      noTotal: options?.noTotal,
      branchData,
      totals,
      grandTotal,
      monthlyAverage,
    };
  };

  // Calculate percentage data
  const newTicketSalesPercentByBranch = initBranchPeriodData();
  const ticketBuyCVRByBranch = initBranchPeriodData();
  const renewalPercentByBranch = initBranchPeriodData();
  const customerUnitPriceByBranch = initBranchPeriodData();
  
  for (const branch of branches) {
    for (const period of periods) {
      const newSales = newTicketSalesByBranch[branch.id][period];
      const renewalSales = renewalTicketSalesByBranch[branch.id][period];
      const totalSales = newSales + renewalSales;
      
      if (totalSales > 0) {
        newTicketSalesPercentByBranch[branch.id][period] = (newSales / totalSales) * 100;
      }
      
      const trialCustomers = trialCustomerDoneByBranch[branch.id][period];
      const converted = convertedAfterTrialByBranch[branch.id][period];
      if (trialCustomers > 0) {
        ticketBuyCVRByBranch[branch.id][period] = (converted / trialCustomers) * 100;
      }
      
      const renewals = renewalCountByBranch[branch.id][period];
      const nonRenewals = nonRenewalCountByBranch[branch.id][period];
      const totalExpired = renewals + nonRenewals;
      if (totalExpired > 0) {
        renewalPercentByBranch[branch.id][period] = (renewals / totalExpired) * 100;
      }
      
      const revenue = revenueByBranch[branch.id][period];
      const buyers = ticketBuyerByBranch[branch.id][period];
      if (buyers > 0) {
        customerUnitPriceByBranch[branch.id][period] = revenue / buyers;
      }
    }
  }

  // Build all metric tables
  const tables: MetricTableData[] = [
    buildTableData("Monthly Revenue", revenueByBranch, { isCurrency: true }),
    buildTableData("Monthly New Ticket Sales", newTicketSalesByBranch),
    buildTableData("Monthly Renewal Ticket Sales", renewalTicketSalesByBranch),
    buildTableData("Monthly New Ticket Sales Percentage", newTicketSalesPercentByBranch, { isPercent: true, noTotal: true }),
    buildTableData("Monthly Customer Unit Price", customerUnitPriceByBranch, { isCurrency: true, noTotal: true }),
    buildTableData("Monthly Inquiry", inquiryByBranch),
    buildTableData("Monthly Trial Booking (Done)", trialDoneByBranch),
    buildTableData("Monthly Ticket Buyer", ticketBuyerByBranch),
    buildTableData("Monthly Ticket Buy CVR", ticketBuyCVRByBranch, { isPercent: true, noTotal: true }),
    buildTableData("Monthly Renewal", renewalCountByBranch),
    buildTableData("Monthly Non-Renewal", nonRenewalCountByBranch),
    buildTableData("Monthly Renewal Percentage", renewalPercentByBranch, { isPercent: true, noTotal: true }),
    buildTableData("Membership Person", membershipPersonByBranch, { noTotal: true }),
    buildTableData("Monthly Total Session", sessionCountByBranch),
  ];

  // Build trainer session time table (include branch code in name to distinguish trainers)
  const trainerSessionData: TrainerSessionData[] = trainers.map(trainer => {
    const monthlyValues = trainerSessionHours[trainer.id] || {};
    const total = Object.values(monthlyValues).reduce((a, b) => a + b, 0);
    const branchCode = trainer.branch?.code || trainer.branch?.name || "";
    const displayName = branchCode ? `${trainer.name} (${branchCode})` : trainer.name;
    return {
      trainerId: trainer.id,
      trainerName: displayName,
      monthlyValues,
      total,
    };
  });

  // Build ticket details per branch
  const ticketDetailsPerBranch: TicketDetailTableData[] = branches.map(branch => {
    const packageData = ticketDetailsByBranch[branch.id] || {};
    const packagesList: TicketDetailData[] = Object.entries(packageData).map(([pkgId, periodData]) => {
      const pkg = packages.find(p => p.id === pkgId);
      const total = Object.values(periodData).reduce((a, b) => a + b, 0);
      return {
        packageName: pkg?.name || "Unknown",
        monthlyValues: periodData,
        total,
      };
    }).filter(p => p.total > 0).sort((a, b) => b.total - a.total);
    
    return {
      branchLabel: branch.code || branch.name,
      branchColor: branch.color ?? "#E2E8F0",
      packages: packagesList,
    };
  });

  // Calculate overall stats
  const totalRevenue = tables[0].grandTotal;
  const totalNewTickets = tables[1].grandTotal;
  const totalRenewals = tables[2].grandTotal;
  const totalTrialDone = tables[6].grandTotal;
  const totalSessions = tables[13].grandTotal;

  // Generate year options
  const currentYear = new Date().getFullYear();
  const yearOptions = [
    currentYear - 2,
    currentYear - 1,
    currentYear,
    currentYear + 1,
  ];

  // Trainer session totals
  const trainerTotals: Record<string, number> = {};
  for (const period of periods) {
    trainerTotals[period] = trainerSessionData.reduce((sum, t) => sum + (t.monthlyValues[period] || 0), 0);
  }
  const trainerGrandTotal = trainerSessionData.reduce((sum, t) => sum + t.total, 0);
  const trainerMonthlyAvg = trainerGrandTotal / periods.length;

  // Render a metric table
  const renderMetricTable = (table: MetricTableData, index: number) => {
    return (
      <details
        key={table.title}
        className="group rounded-xl border border-[#dfd6d6] bg-white/60 shadow-sm"
      >
        <summary className="flex cursor-pointer list-none items-center justify-between gap-3 rounded-xl px-4 py-3 hover:bg-white/70 [&::-webkit-details-marker]:hidden">
          <div className="min-w-0">
            <div className="truncate text-sm font-semibold text-[#3a2828]">
              {getTitleEmoji(table.title)} {index + 1}. {lbl(table.title)}
            </div>
            <div className="mt-0.5 truncate text-xs text-[#8b6b6b] italic">
              {getTableDescription(table.title)}
            </div>
          </div>

          <svg
            className="h-4 w-4 flex-none text-[#8b6b6b] transition-transform group-open:rotate-90"
            fill="none"
            viewBox="0 0 24 24"
            stroke="currentColor"
            strokeWidth={2}
            aria-hidden="true"
          >
            <path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" />
          </svg>
        </summary>

        <div className="border-t border-[#dfd6d6] px-4 pb-4 pt-3">
          <div className="overflow-x-auto">
            <div className="rounded-lg overflow-hidden border border-[#dfd6d6]">
              <table className="w-full border-collapse text-xs">
            <thead>
              <tr className={theme.tableHeader}>
                <th className={`px-3 py-2 text-left font-semibold ${theme.tableHeaderText} sticky left-0 z-10 ${theme.tableHeader} min-w-[100px] border-b border-[#dfd6d6]`}>
                  {lbl("Branch")}
                </th>
                {periods.map((p) => {
                  const monthNum = parseInt(p.split("-")[1], 10);
                  const monthName = new Date(year, monthNum - 1, 1).toLocaleDateString(
                    locale,
                    { month: "short" },
                  );
                  return (
                    <th
                      key={p}
                      className={`px-2 py-2 text-center font-semibold ${theme.tableHeaderText} whitespace-nowrap min-w-[60px] border-b border-[#dfd6d6]`}
                    >
                      {monthName.toUpperCase()}{table.isCurrency ? " (Rp)" : ""}
                    </th>
                  );
                })}
                {!table.noTotal && (
                  <th className={`px-3 py-2 text-center font-bold ${theme.tableHeaderText} min-w-[70px] border-b border-[#dfd6d6]`}>
                    {lbl("Total")}{table.isCurrency ? " (Rp)" : ""}
                  </th>
                )}
              </tr>
            </thead>
            <tbody>
              {table.branchData.map((bd, idx) => (
                <tr
                  key={bd.branchId}
                  className={idx % 2 === 0 ? theme.rowEven : theme.rowOdd}
                >
                  <td className={`px-3 py-2 sticky left-0 z-10 ${idx % 2 === 0 ? theme.rowEven : theme.rowOdd} border-b border-[#e8dede]`}>
                    <BranchBadge branchLabel={bd.branchLabel} color={bd.branchColor} />
                  </td>
                  {periods.map((p) => (
                    <td key={p} className="px-2 py-2 text-center text-[#6b4f4f] border-b border-[#e8dede]">
                      {table.isCurrency
                        ? formatCurrencyNoPrefix(bd.monthlyValues[p] || 0)
                        : table.isPercent
                          ? formatPercent(bd.monthlyValues[p] || 0)
                          : formatNumber(bd.monthlyValues[p] || 0)}
                    </td>
                  ))}
                  {!table.noTotal && (
                    <td className="px-3 py-2 text-center font-semibold text-[#4a3535] border-b border-[#e8dede]">
                      {table.isCurrency
                        ? formatCurrencyNoPrefix(bd.total)
                        : table.isPercent
                          ? formatPercent(bd.total / periods.length)
                          : formatNumber(bd.total)}
                    </td>
                  )}
                </tr>
              ))}
              {!table.noTotal && (
                <tr className={theme.totalRow}>
                  <td className={`px-3 py-2 sticky left-0 z-10 font-semibold ${theme.totalRowText} ${theme.totalRow} border-b border-[#dfd6d6]`}>
                    {lbl("Total")}
                  </td>
                  {periods.map((p) => (
                    <td key={p} className={`px-2 py-2 text-center font-medium ${theme.totalRowText} border-b border-[#dfd6d6]`}>
                      {table.isCurrency
                        ? formatCurrencyNoPrefix(table.totals[p])
                        : formatNumber(table.totals[p])}
                    </td>
                  ))}
                  <td className={`px-3 py-2 text-center font-bold ${theme.totalRowText} border-b border-slate-200`}>
                    {table.isCurrency
                      ? formatCurrencyNoPrefix(table.grandTotal)
                      : formatNumber(table.grandTotal)}
                  </td>
                </tr>
              )}
              <tr className={theme.avgRow}>
                <td className={`px-3 py-2 sticky left-0 z-10 font-medium ${theme.avgRowText} ${theme.avgRow}`}>
                  {lbl("Average")}
                </td>
                {periods.map((p) => {
                  const branchCount = branches.length;
                  if (branchCount === 0) {
                    return (
                      <td key={p} className={`px-2 py-2 text-center ${theme.avgRowText}`}>
                        -
                      </td>
                    );
                  }

                  const monthlyAvg = table.totals[p] / branchCount;
                  return (
                    <td key={p} className={`px-2 py-2 text-center ${theme.avgRowText}`}>
                      {table.isCurrency
                        ? formatCurrencyNoPrefix(monthlyAvg)
                        : table.isPercent
                          ? formatPercent(monthlyAvg)
                          : formatNumber(monthlyAvg)}
                    </td>
                  );
                })}
                {!table.noTotal && (
                  <td className={`px-3 py-2 text-center font-semibold ${theme.avgRowText}`}>
                    {table.isCurrency
                      ? formatCurrencyNoPrefix(table.monthlyAverage)
                      : table.isPercent
                        ? formatPercent(table.monthlyAverage)
                        : formatNumber(table.monthlyAverage)}
                  </td>
                )}
              </tr>
            </tbody>
          </table>
            </div>
          </div>
        </div>
      </details>
    );
  };

  return (
    <div className="min-h-screen pb-8">
      <PageTitle
        title={t(locale, "page.bizReport.title")}
        description={t(locale, "page.bizReport.desc")}
        right={
          <div className="flex items-center gap-4">
            <AutoRefreshQueryForm
              action="/business-assessment"
              className="flex items-center gap-2"
            >
              <label
                htmlFor="year"
                className="text-sm font-medium text-[#4a3535]"
              >
                {lbl("Fiscal Year")}
              </label>
              <select
                id="year"
                name="year"
                defaultValue={year}
                className="rounded-md border border-[#c9bebe] bg-white px-3 py-1.5 text-sm shadow-sm focus:border-[#B11226] focus:ring-1 focus:ring-[#B11226]"
              >
                {yearOptions.map((y) => (
                  <option key={y} value={y}>
                    {y}
                  </option>
                ))}
              </select>
            </AutoRefreshQueryForm>
            <a
              href={`/api/business-assessment/export?year=${year}&format=xlsx`}
              className="btn-primary flex items-center gap-2 text-sm"
            >
              <FileDownIcon className="h-4 w-4" />
              Export as CSV
            </a>
          </div>
        }
      />

      {/* Summary Stats */}
      <div className="mb-6 grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-5">
        <div className="rounded-xl border border-[#e8c5c9] bg-gradient-to-br from-[#fef5f6] to-[#fce8ea] p-4 shadow-sm">
          <div className="text-xs font-medium text-[#B11226]">💰 {lbl("Total Revenue")}</div>
          <div className="mt-1 text-lg font-bold text-blue-900">
            {formatCurrency(totalRevenue)}
          </div>
        </div>
        <div className="rounded-xl border border-emerald-100 bg-gradient-to-br from-emerald-50 to-teal-50 p-4 shadow-sm">
          <div className="text-xs font-medium text-emerald-600">🎫 {lbl("New Tickets")}</div>
          <div className="mt-1 text-lg font-bold text-emerald-900">
            {formatNumber(totalNewTickets)}
          </div>
        </div>
        <div className="rounded-xl border border-violet-100 bg-gradient-to-br from-violet-50 to-purple-50 p-4 shadow-sm">
          <div className="text-xs font-medium text-violet-600">🔄 {lbl("Renewals")}</div>
          <div className="mt-1 text-lg font-bold text-violet-900">
            {formatNumber(totalRenewals)}
          </div>
        </div>
        <div className="rounded-xl border border-amber-100 bg-gradient-to-br from-amber-50 to-orange-50 p-4 shadow-sm">
          <div className="text-xs font-medium text-amber-600">✅ {lbl("Trial Done")}</div>
          <div className="mt-1 text-lg font-bold text-amber-900">
            {formatNumber(totalTrialDone)}
          </div>
        </div>
        <div className="rounded-xl border border-rose-100 bg-gradient-to-br from-rose-50 to-pink-50 p-4 shadow-sm">
          <div className="text-xs font-medium text-rose-600">🏋️ {lbl("Total Sessions")}</div>
          <div className="mt-1 text-lg font-bold text-rose-900">
            {formatNumber(totalSessions)}
          </div>
        </div>
      </div>

      {/* Main Metric Tables */}
      <div className="space-y-4">
        {tables.map((table, idx) => renderMetricTable(table, idx))}

        {/* Monthly Personal Session Time */}
        <details className="group rounded-xl border border-slate-200 bg-white/60 shadow-sm">
          <summary className="flex cursor-pointer list-none items-center justify-between gap-3 rounded-xl px-4 py-3 hover:bg-white/70 [&::-webkit-details-marker]:hidden">
            <div className="min-w-0">
              <div className="truncate text-sm font-semibold text-[#3a2828]">
                {getTitleEmoji("Monthly Personal Session Time (Hours)")} {tables.length + 1}. {lbl("Monthly Personal Session Time (Hours)")}
              </div>
              <div className="mt-0.5 truncate text-xs text-[#8b6b6b] italic">
                Total personal session hours per trainer per month. Calculated from MemberReservation duration (status=done). Trainers are shown with branch code to distinguish those with the same name at different branches.
              </div>
            </div>
            <svg
              className="h-4 w-4 flex-none text-[#8b6b6b] transition-transform group-open:rotate-90"
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
              strokeWidth={2}
              aria-hidden="true"
            >
              <path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" />
            </svg>
          </summary>

          <div className="border-t border-slate-200 px-4 pb-4 pt-3">
            <div className="overflow-x-auto">
              <div className="rounded-lg overflow-hidden border border-slate-200">
                <table className="w-full border-collapse text-xs">
              <thead>
                <tr className={theme.tableHeader}>
                  <th className={`px-3 py-2 text-left font-semibold ${theme.tableHeaderText} sticky left-0 z-10 ${theme.tableHeader} min-w-[140px] border-b border-slate-200`}>
                    {lbl("Trainer")}
                  </th>
                  {periods.map((p) => {
                    const monthNum = parseInt(p.split("-")[1], 10);
                    const monthName = new Date(year, monthNum - 1, 1).toLocaleDateString(
                      locale,
                      { month: "short" },
                    );
                    return (
                      <th
                        key={p}
                        className={`px-2 py-2 text-center font-semibold ${theme.tableHeaderText} whitespace-nowrap min-w-[60px] border-b border-slate-200`}
                      >
                        {monthName.toUpperCase()}
                      </th>
                    );
                  })}
                  <th className={`px-3 py-2 text-center font-bold ${theme.tableHeaderText} min-w-[70px] border-b border-slate-200`}>
                    {lbl("Total")}
                  </th>
                </tr>
              </thead>
              <tbody>
                {trainerSessionData.filter(t => t.total > 0).map((trainer, idx) => (
                  <tr
                    key={trainer.trainerId}
                    className={idx % 2 === 0 ? theme.rowEven : theme.rowOdd}
                  >
                    <td className={`px-3 py-2 sticky left-0 z-10 font-medium text-[#3a2828] ${idx % 2 === 0 ? theme.rowEven : theme.rowOdd} border-b border-[#e8dede]`}>
                      {trainer.trainerName}
                    </td>
                    {periods.map((p) => (
                      <td key={p} className="px-2 py-2 text-center text-[#6b4f4f] border-b border-slate-100">
                        {formatNumber(trainer.monthlyValues[p] || 0)}
                      </td>
                    ))}
                    <td className="px-3 py-2 text-center font-semibold text-[#4a3535] border-b border-slate-100">
                      {formatNumber(trainer.total)}
                    </td>
                  </tr>
                ))}
                <tr className={theme.totalRow}>
                  <td className={`px-3 py-2 sticky left-0 z-10 font-semibold ${theme.totalRowText} ${theme.totalRow} border-b border-slate-200`}>
                    {lbl("Total")}
                  </td>
                  {periods.map((p) => (
                    <td key={p} className={`px-2 py-2 text-center font-medium ${theme.totalRowText} border-b border-slate-200`}>
                      {formatNumber(trainerTotals[p])}
                    </td>
                  ))}
                  <td className={`px-3 py-2 text-center font-bold ${theme.totalRowText} border-b border-slate-200`}>
                    {formatNumber(trainerGrandTotal)}
                  </td>
                </tr>
                <tr className={theme.avgRow}>
                  <td className={`px-3 py-2 sticky left-0 z-10 font-medium ${theme.avgRowText} ${theme.avgRow}`}>
                    Monthly Average
                  </td>
                  {periods.map((p) => {
                    const trainersWithData = trainerSessionData.filter(t => t.total > 0);
                    const monthlyAvg = trainersWithData.length > 0 ? trainerTotals[p] / trainersWithData.length : 0;
                    return (
                      <td key={p} className={`px-2 py-2 text-center ${theme.avgRowText}`}>
                        {formatNumber(monthlyAvg)}
                      </td>
                    );
                  })}
                  <td className={`px-3 py-2 text-center font-semibold ${theme.avgRowText}`}>
                    {formatNumber(trainerMonthlyAvg)}
                  </td>
                </tr>
              </tbody>
            </table>
              </div>
            </div>
          </div>
        </details>

        {/* Monthly Ticket Details per Branch */}
        {ticketDetailsPerBranch
          .filter((b) => b.packages.length > 0)
          .map((branchData, bIdx) => (
            <details
              key={branchData.branchLabel}
              className="group rounded-xl border border-slate-200 bg-white/60 shadow-sm"
            >
              <summary className="flex cursor-pointer list-none items-center justify-between gap-3 rounded-xl px-4 py-3 hover:bg-white/70 [&::-webkit-details-marker]:hidden">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2 text-sm font-semibold text-[#3a2828]">
                    <span className="truncate">
                      {getTitleEmoji("Monthly Ticket Details")} {tables.length + 2 + bIdx}. Monthly Ticket Details
                    </span>
                    <BranchBadge branchLabel={branchData.branchLabel} color={branchData.branchColor} />
                  </div>
                  <div className="mt-0.5 truncate text-xs text-[#8b6b6b] italic">
                    Ticket sales details per package for branch {branchData.branchLabel}. Data from Sales with packageId.
                  </div>
                </div>
                <svg
                  className="h-4 w-4 flex-none text-[#8b6b6b] transition-transform group-open:rotate-90"
                  fill="none"
                  viewBox="0 0 24 24"
                  stroke="currentColor"
                  strokeWidth={2}
                  aria-hidden="true"
                >
                  <path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" />
                </svg>
              </summary>

              <div className="border-t border-slate-200 px-4 pb-4 pt-3">
                <div className="overflow-x-auto">
                  <div className="rounded-lg overflow-hidden border border-slate-200">
                    <table className="w-full border-collapse text-xs">
                      <thead>
                        <tr className={theme.tableHeader}>
                          <th
                            className={`px-3 py-2 text-left font-semibold ${theme.tableHeaderText} sticky left-0 z-10 ${theme.tableHeader} min-w-[160px] border-b border-slate-200`}
                          >
                            Package
                          </th>
                          {periods.map((p) => {
                            const monthNum = parseInt(p.split("-")[1], 10);
                            const monthName = new Date(year, monthNum - 1, 1).toLocaleDateString(
                              locale,
                              { month: "short" },
                            );
                            return (
                              <th
                                key={p}
                                className={`px-2 py-2 text-center font-semibold ${theme.tableHeaderText} whitespace-nowrap min-w-[60px] tabular-nums border-b border-slate-200`}
                              >
                                {monthName.toUpperCase()}
                              </th>
                            );
                          })}
                          <th
                            className={`px-3 py-2 text-center font-bold ${theme.tableHeaderText} min-w-[70px] tabular-nums border-b border-slate-200`}
                          >
                            Total
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {branchData.packages.map((pkg, idx) => (
                          <tr
                            key={pkg.packageName}
                            className={idx % 2 === 0 ? theme.rowEven : theme.rowOdd}
                          >
                            <td
                              className={`px-3 py-2 sticky left-0 z-10 font-medium text-[#3a2828] ${idx % 2 === 0 ? theme.rowEven : theme.rowOdd} border-b border-slate-100`}
                            >
                              {pkg.packageName}
                            </td>
                            {periods.map((p) => (
                              <td
                                key={p}
                                className="px-2 py-2 text-center tabular-nums text-[#6b4f4f] border-b border-slate-100"
                              >
                                {formatNumber(pkg.monthlyValues[p] || 0)}
                              </td>
                            ))}
                            <td className="px-3 py-2 text-center tabular-nums font-semibold text-[#4a3535] border-b border-slate-100">
                              {formatNumber(pkg.total)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            </details>
          ))}
      </div>
    </div>
  );
}

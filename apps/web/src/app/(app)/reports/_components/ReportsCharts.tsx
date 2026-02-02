"use client";

import { useState, useMemo } from "react";
import { AnalysisCard } from "./AnalysisCard";

export type MonthlyRow = {
  month: string; // YYYY-MM
  branchId?: string | null;

  newSenior: number;
  newNonSenior: number;
  renewalSenior: number;
  renewalNonSenior: number;
  notRenewSenior: number;
  notRenewNonSenior: number;
};

type Branch = {
  id: string;
  name: string;
  code: string | null;
};

const ALL_BRANCHES = "__all__";

const COLORS = {
  newSenior: "#2563eb",
  newNonSenior: "#a855f7",
  newTotal: "#16a34a",
  renewalSenior: "#0891b2",
  renewalNonSenior: "#f97316",
  renewalTotal: "#f59e0b",
  notRenewSenior: "#dc2626",
  notRenewNonSenior: "#f87171",
  notRenewTotal: "#ef4444",
};

type Props = {
  rows: MonthlyRow[];
  branches: Branch[];
  rowsByBranch: Record<string, MonthlyRow[]>;
};

export function ReportsCharts({ rows, branches, rowsByBranch }: Props) {
  // Branch states for each chart
  const [newClientBranch, setNewClientBranch] = useState<string>(ALL_BRANCHES);
  const [renewalBranch, setRenewalBranch] = useState<string>(ALL_BRANCHES);
  const [notRenewBranch, setNotRenewBranch] = useState<string>(ALL_BRANCHES);
  const [overviewBranch, setOverviewBranch] = useState<string>(ALL_BRANCHES);

  // Get filtered data based on branch
  const getRowsForBranch = (branchId: string) =>
    branchId === ALL_BRANCHES ? rows : (rowsByBranch[branchId] ?? rows);

  // New Clients data
  const newClientData = useMemo(() => {
    const filteredRows = getRowsForBranch(newClientBranch);
    return filteredRows.map((r) => ({
      month: r.month,
      Senior: r.newSenior,
      "Non-Senior": r.newNonSenior,
    }));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, rowsByBranch, newClientBranch]);

  const newClientDataKeys = [
    { key: "Senior", label: "Senior", color: COLORS.newSenior },
    { key: "Non-Senior", label: "Non-Senior", color: COLORS.newNonSenior },
  ];

  // Renewal data
  const renewalData = useMemo(() => {
    const filteredRows = getRowsForBranch(renewalBranch);
    return filteredRows.map((r) => ({
      month: r.month,
      Senior: r.renewalSenior,
      "Non-Senior": r.renewalNonSenior,
    }));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, rowsByBranch, renewalBranch]);

  const renewalDataKeys = [
    { key: "Senior", label: "Senior", color: COLORS.renewalSenior },
    { key: "Non-Senior", label: "Non-Senior", color: COLORS.renewalNonSenior },
  ];

  // Not Renew data
  const notRenewData = useMemo(() => {
    const filteredRows = getRowsForBranch(notRenewBranch);
    return filteredRows.map((r) => ({
      month: r.month,
      Senior: r.notRenewSenior,
      "Non-Senior": r.notRenewNonSenior,
    }));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, rowsByBranch, notRenewBranch]);

  const notRenewDataKeys = [
    { key: "Senior", label: "Senior", color: COLORS.notRenewSenior },
    { key: "Non-Senior", label: "Non-Senior", color: COLORS.notRenewNonSenior },
  ];

  // Overview data - all metrics combined
  const overviewData = useMemo(() => {
    const filteredRows = getRowsForBranch(overviewBranch);
    return filteredRows.map((r) => ({
      month: r.month,
      "New Clients": r.newSenior + r.newNonSenior,
      Renewals: r.renewalSenior + r.renewalNonSenior,
      "Not Renewed": r.notRenewSenior + r.notRenewNonSenior,
    }));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, rowsByBranch, overviewBranch]);

  const overviewDataKeys = [
    { key: "New Clients", label: "New Clients", color: COLORS.newTotal },
    { key: "Renewals", label: "Renewals", color: COLORS.renewalTotal },
    { key: "Not Renewed", label: "Not Renewed", color: COLORS.notRenewTotal },
  ];

  return (
    <div className="space-y-6">
      <h2 className="text-lg font-semibold text-slate-900">
        Monthly Trend Analysis
      </h2>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {/* New Clients Trend */}
        <AnalysisCard
          title="New Clients Trend"
          data={newClientData}
          dataKeys={newClientDataKeys}
          xAxisKey="month"
          branches={branches}
          selectedBranch={newClientBranch}
          onBranchChange={setNewClientBranch}
          defaultChartType="line"
        />

        {/* Renewal Trend */}
        <AnalysisCard
          title="Renewal Trend"
          data={renewalData}
          dataKeys={renewalDataKeys}
          xAxisKey="month"
          branches={branches}
          selectedBranch={renewalBranch}
          onBranchChange={setRenewalBranch}
          defaultChartType="line"
        />

        {/* Not Renewed Trend */}
        <AnalysisCard
          title="Not Renewed (Churn) Trend"
          data={notRenewData}
          dataKeys={notRenewDataKeys}
          xAxisKey="month"
          branches={branches}
          selectedBranch={notRenewBranch}
          onBranchChange={setNotRenewBranch}
          defaultChartType="line"
        />

        {/* Overview Comparison */}
        <AnalysisCard
          title="Monthly Overview Comparison"
          data={overviewData}
          dataKeys={overviewDataKeys}
          xAxisKey="month"
          branches={branches}
          selectedBranch={overviewBranch}
          onBranchChange={setOverviewBranch}
          defaultChartType="bar"
          stackedBar={true}
        />
      </div>
    </div>
  );
}

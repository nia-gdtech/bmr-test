"use client";

import { useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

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

type ChartFilterProps = {
  branches: Branch[];
  selectedBranchId: string;
  onBranchChange: (branchId: string) => void;
};

function ChartBranchFilter({
  branches,
  selectedBranchId,
  onBranchChange,
}: ChartFilterProps) {
  return (
    <select
      value={selectedBranchId}
      onChange={(e) => onBranchChange(e.target.value)}
      className="rounded border border-slate-300 px-2 py-1 text-xs"
    >
      <option value={ALL_BRANCHES}>All Branches</option>
      {branches.map((b) => (
        <option key={b.id} value={b.id}>
          {b.code || b.name}
        </option>
      ))}
    </select>
  );
}

type Props = {
  rows: MonthlyRow[];
  branches: Branch[];
  rowsByBranch: Record<string, MonthlyRow[]>;
};

export function ReportsCharts({ rows, branches, rowsByBranch }: Props) {
  const [lineChartBranch, setLineChartBranch] = useState<string>(ALL_BRANCHES);
  const [barChartBranch, setBarChartBranch] = useState<string>(ALL_BRANCHES);

  // Get filtered data for line chart
  const lineRows =
    lineChartBranch === ALL_BRANCHES
      ? rows
      : (rowsByBranch[lineChartBranch] ?? rows);

  const lineData = lineRows.map((r) => ({
    month: r.month,
    newSenior: r.newSenior,
    newNonSenior: r.newNonSenior,
  }));

  // Get filtered data for bar chart
  const barRows =
    barChartBranch === ALL_BRANCHES
      ? rows
      : (rowsByBranch[barChartBranch] ?? rows);

  const stackedBar = barRows.map((r) => ({
    month: r.month,
    newTotal: r.newSenior + r.newNonSenior,
    renewalTotal: r.renewalSenior + r.renewalNonSenior,
    notRenewTotal: r.notRenewSenior + r.notRenewNonSenior,
  }));

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
      <div className="soft-panel">
        <div className="mb-3 flex items-center justify-between">
          <div className="text-sm font-medium text-slate-900">
            New Client Trend (Senior vs Non-Senior)
          </div>
          <ChartBranchFilter
            branches={branches}
            selectedBranchId={lineChartBranch}
            onBranchChange={setLineChartBranch}
          />
        </div>
        <div className="h-[280px]">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart
              data={lineData}
              margin={{ top: 8, right: 12, left: 0, bottom: 0 }}
            >
              <CartesianGrid
                stroke="rgba(148, 163, 184, 0.55)"
                strokeDasharray="3 3"
              />
              <XAxis dataKey="month" tick={{ fontSize: 12, fill: "#475569" }} />
              <YAxis
                allowDecimals={false}
                tick={{ fontSize: 12, fill: "#475569" }}
              />
              <Tooltip />
              <Legend />
              <Line
                type="monotone"
                dataKey="newSenior"
                stroke="#2563eb"
                strokeWidth={2}
              />
              <Line
                type="monotone"
                dataKey="newNonSenior"
                stroke="#a855f7"
                strokeWidth={2}
              />
            </LineChart>
          </ResponsiveContainer>
        </div>
      </div>

      <div className="soft-panel">
        <div className="mb-3 flex items-center justify-between">
          <div className="text-sm font-medium text-slate-900">
            New / Renewal / Not Renew (Totals)
          </div>
          <ChartBranchFilter
            branches={branches}
            selectedBranchId={barChartBranch}
            onBranchChange={setBarChartBranch}
          />
        </div>
        <div className="h-[280px]">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart
              data={stackedBar}
              margin={{ top: 8, right: 12, left: 0, bottom: 0 }}
            >
              <CartesianGrid
                stroke="rgba(148, 163, 184, 0.55)"
                strokeDasharray="3 3"
              />
              <XAxis dataKey="month" tick={{ fontSize: 12, fill: "#475569" }} />
              <YAxis
                allowDecimals={false}
                tick={{ fontSize: 12, fill: "#475569" }}
              />
              <Tooltip />
              <Legend />
              <Bar dataKey="newTotal" stackId="a" fill="#16a34a" />
              <Bar dataKey="renewalTotal" stackId="a" fill="#f97316" />
              <Bar dataKey="notRenewTotal" stackId="a" fill="#ef4444" />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>
    </div>
  );
}

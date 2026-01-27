"use client";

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

  newSenior: number;
  newNonSenior: number;
  renewalSenior: number;
  renewalNonSenior: number;
  notRenewSenior: number;
  notRenewNonSenior: number;
};

export function ReportsCharts({ rows }: { rows: MonthlyRow[] }) {
  const lineData = rows.map((r) => ({
    month: r.month,
    newSenior: r.newSenior,
    newNonSenior: r.newNonSenior,
    renewalSenior: r.renewalSenior,
    renewalNonSenior: r.renewalNonSenior,
  }));

  const stackedBar = rows.map((r) => ({
    month: r.month,
    newTotal: r.newSenior + r.newNonSenior,
    renewalTotal: r.renewalSenior + r.renewalNonSenior,
    notRenewTotal: r.notRenewSenior + r.notRenewNonSenior,
  }));

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
      <div className="soft-panel">
        <div className="mb-3 text-sm font-medium text-slate-900">
          New Client Trend (Senior vs Non-Senior)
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
        <div className="mb-3 text-sm font-medium text-slate-900">
          New / Renewal / Not Renew (Totals)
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

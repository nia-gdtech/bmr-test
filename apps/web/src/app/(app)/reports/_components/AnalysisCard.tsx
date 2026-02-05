"use client";

import { useState, useCallback, useMemo } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

export type ChartType = "line" | "bar" | "pie";

type Branch = {
  id: string;
  name: string;
  code: string | null;
};

type DataKey = {
  key: string;
  label: string;
  color: string;
};

type DataItem = Record<string, string | number>;

export type AnalysisCardLabels = {
  month: string;
  allBranches: string;
  exportCsv: string;
  csv: string;
  chartLine: string;
  chartBar: string;
  chartPie: string;
  show: string;
  hide: string;
};

type AnalysisCardProps = {
  title: string;
  data: DataItem[];
  monthlyData?: DataItem[]; // Data per bulan untuk line/bar charts
  dataKeys: DataKey[];
  xAxisKey: string;
  branches?: Branch[];
  selectedBranch?: string;
  onBranchChange?: (branchId: string) => void;
  defaultChartType?: ChartType;
  showItemFilter?: boolean;
  enabledItems?: string[];
  onItemToggle?: (key: string) => void;
  stackedBar?: boolean;
  labels?: AnalysisCardLabels;
};

const ALL_BRANCHES = "__all__";

const DEFAULT_LABELS: AnalysisCardLabels = {
  month: "Month",
  allBranches: "All Branches",
  exportCsv: "Export as CSV",
  csv: "CSV",
  chartLine: "Line chart",
  chartBar: "Bar chart",
  chartPie: "Pie chart",
  show: "Show",
  hide: "Hide",
};

// Clean SVG Icons as components
function LineIcon({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M3 17l6-6 4 4 8-8" />
      <circle cx="21" cy="9" r="1.5" fill="currentColor" stroke="none" />
      <circle cx="13" cy="15" r="1.5" fill="currentColor" stroke="none" />
      <circle cx="9" cy="11" r="1.5" fill="currentColor" stroke="none" />
      <circle cx="3" cy="17" r="1.5" fill="currentColor" stroke="none" />
    </svg>
  );
}

function BarIcon({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="currentColor">
      <rect x="3" y="12" width="4" height="9" rx="1" />
      <rect x="10" y="6" width="4" height="15" rx="1" />
      <rect x="17" y="3" width="4" height="18" rx="1" />
    </svg>
  );
}

function PieIcon({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <circle cx="12" cy="12" r="9" />
      <path d="M12 3v9h9" fill="currentColor" stroke="none" />
      <path d="M12 12l6.36-6.36" />
    </svg>
  );
}

function DownloadIcon({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4" />
      <polyline points="7,10 12,15 17,10" />
      <line x1="12" y1="15" x2="12" y2="3" />
    </svg>
  );
}

const CHART_ICONS = {
  line: LineIcon,
  bar: BarIcon,
  pie: PieIcon,
};

function downloadCSV(
  data: DataItem[],
  dataKeys: DataKey[],
  filename: string,
  labels: AnalysisCardLabels,
) {
  if (!data.length) return;

  const headers = [labels.month, ...dataKeys.map((dk) => dk.label)];
  const rows = data.map((item) => {
    const values = [item.month as string];
    for (const dk of dataKeys) {
      values.push(String(item[dk.key] ?? 0));
    }
    return values;
  });

  const csvContent = [
    headers.join(","),
    ...rows.map((row) => row.join(",")),
  ].join("\n");

  const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = `${filename}.csv`;
  link.click();
  URL.revokeObjectURL(link.href);
}

export function AnalysisCard({
  title,
  data,
  monthlyData,
  dataKeys,
  xAxisKey,
  branches = [],
  selectedBranch = ALL_BRANCHES,
  onBranchChange,
  defaultChartType = "line",
  showItemFilter = true,
  enabledItems,
  onItemToggle,
  stackedBar = false,
  labels = DEFAULT_LABELS,
}: AnalysisCardProps) {
  const [chartType, setChartType] = useState<ChartType>(defaultChartType);
  const [localEnabledItems, setLocalEnabledItems] = useState<Set<string>>(
    () => new Set(dataKeys.map((dk) => dk.key))
  );

  // Use monthly data for line/bar charts if available
  const effectiveData = useMemo(() => {
    if (chartType === "pie") return data;
    return monthlyData && monthlyData.length > 0 ? monthlyData : data;
  }, [chartType, data, monthlyData]);

  // xAxisKey should be "month" for monthly data
  const effectiveXAxisKey = useMemo(() => {
    if (chartType === "pie") return xAxisKey;
    if (monthlyData && monthlyData.length > 0 && monthlyData[0].month !== undefined) {
      return "month";
    }
    return xAxisKey;
  }, [chartType, xAxisKey, monthlyData]);

  const effectiveEnabledItems = useMemo(() => {
    if (enabledItems !== undefined) {
      return new Set(enabledItems);
    }
    return localEnabledItems;
  }, [enabledItems, localEnabledItems]);

  const handleItemToggle = useCallback(
    (key: string) => {
      if (onItemToggle) {
        onItemToggle(key);
      } else {
        setLocalEnabledItems((prev) => {
          const next = new Set(prev);
          if (next.has(key)) {
            // Don't allow deselecting if it's the last one
            if (next.size > 1) {
              next.delete(key);
            }
          } else {
            next.add(key);
          }
          return next;
        });
      }
    },
    [onItemToggle]
  );

  const filteredDataKeys = useMemo(
    () => dataKeys.filter((dk) => effectiveEnabledItems.has(dk.key)),
    [dataKeys, effectiveEnabledItems]
  );

  const handleExportCSV = useCallback(() => {
    const filename = title.toLowerCase().replace(/\s+/g, "_") + "_data";
    downloadCSV(effectiveData, filteredDataKeys, filename, labels);
  }, [effectiveData, filteredDataKeys, labels, title]);

  // Prepare pie chart data (aggregate all values)
  const pieData = useMemo(() => {
    if (chartType !== "pie") return [];
    const totals: Record<string, number> = {};
    for (const dk of filteredDataKeys) {
      totals[dk.key] = 0;
    }
    for (const item of data) {
      for (const dk of filteredDataKeys) {
        totals[dk.key] += Number(item[dk.key] ?? 0);
      }
    }
    return filteredDataKeys.map((dk) => ({
      name: dk.label,
      value: totals[dk.key],
      fill: dk.color,
    }));
  }, [chartType, data, filteredDataKeys]);

  const renderChart = () => {
    if (chartType === "line") {
      return (
        <ResponsiveContainer width="100%" height="100%">
          <LineChart
            data={effectiveData}
            margin={{ top: 8, right: 12, left: 0, bottom: 0 }}
          >
            <CartesianGrid
              stroke="rgba(148, 163, 184, 0.55)"
              strokeDasharray="3 3"
            />
            <XAxis dataKey={effectiveXAxisKey} tick={{ fontSize: 12, fill: "#475569" }} />
            <YAxis
              allowDecimals={false}
              tick={{ fontSize: 12, fill: "#475569" }}
            />
            <Tooltip />
            <Legend />
            {filteredDataKeys.map((dk) => (
              <Line
                key={dk.key}
                type="monotone"
                dataKey={dk.key}
                name={dk.label}
                stroke={dk.color}
                strokeWidth={2}
                dot={{ fill: dk.color, strokeWidth: 0, r: 3 }}
              />
            ))}
          </LineChart>
        </ResponsiveContainer>
      );
    }

    if (chartType === "bar") {
      return (
        <ResponsiveContainer width="100%" height="100%">
          <BarChart
            data={effectiveData}
            margin={{ top: 8, right: 12, left: 0, bottom: 0 }}
          >
            <CartesianGrid
              stroke="rgba(148, 163, 184, 0.55)"
              strokeDasharray="3 3"
            />
            <XAxis dataKey={effectiveXAxisKey} tick={{ fontSize: 12, fill: "#475569" }} />
            <YAxis
              allowDecimals={false}
              tick={{ fontSize: 12, fill: "#475569" }}
            />
            <Tooltip />
            <Legend />
            {filteredDataKeys.map((dk) => (
              <Bar
                key={dk.key}
                dataKey={dk.key}
                name={dk.label}
                fill={dk.color}
                stackId={stackedBar ? "stack" : undefined}
              />
            ))}
          </BarChart>
        </ResponsiveContainer>
      );
    }

    // Pie chart
    return (
      <ResponsiveContainer width="100%" height="100%">
        <PieChart>
          <Pie
            data={pieData}
            cx="50%"
            cy="50%"
            innerRadius={50}
            outerRadius={90}
            paddingAngle={2}
            dataKey="value"
            label={({ name, percent }) =>
              `${name} ${((percent ?? 0) * 100).toFixed(0)}%`
            }
          >
            {pieData.map((entry, index) => (
              <Cell key={`cell-${index}`} fill={entry.fill} />
            ))}
          </Pie>
          <Tooltip />
          <Legend />
        </PieChart>
      </ResponsiveContainer>
    );
  };

  return (
    <div className="soft-panel">
      {/* Header with title and controls */}
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="text-sm font-medium text-[#390002]">{title}</div>
        <div className="flex flex-wrap items-center gap-2">
          {/* Chart Type Selector */}
          <div className="flex rounded border border-[#c9bebe] bg-white">
            {(["line", "bar", "pie"] as ChartType[]).map((type) => {
              const Icon = CHART_ICONS[type];
              const chartTitle =
                type === "line"
                  ? labels.chartLine
                  : type === "bar"
                    ? labels.chartBar
                    : labels.chartPie;
              return (
                <button
                  key={type}
                  onClick={() => setChartType(type)}
                  className={`p-1.5 transition-colors ${
                    chartType === type
                      ? "bg-[#B11226] text-white"
                      : "text-[#6b4f4f] hover:bg-[#ebe4e4]"
                  } ${type === "line" ? "rounded-l" : ""} ${type === "pie" ? "rounded-r" : ""}`}
                  title={chartTitle}
                >
                  <Icon className="h-4 w-4" />
                </button>
              );
            })}
          </div>

          {/* Branch Filter */}
          {branches.length > 0 && onBranchChange && (
            <select
              value={selectedBranch}
              onChange={(e) => onBranchChange(e.target.value)}
              className="rounded border border-[#c9bebe] px-2 py-1 text-xs"
            >
              <option value={ALL_BRANCHES}>{labels.allBranches}</option>
              {branches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.code || b.name}
                </option>
              ))}
            </select>
          )}

          {/* Export CSV */}
          <button
            onClick={handleExportCSV}
            className="flex items-center gap-1 rounded border border-slate-300 bg-white px-2 py-1 text-xs text-[#6b4f4f] transition-colors hover:bg-[#f5f0f0]"
            title={labels.exportCsv}
          >
            <DownloadIcon className="h-3.5 w-3.5" />
            {labels.csv}
          </button>
        </div>
      </div>

      {/* Item Filters - Toggle buttons to show/hide data series */}
      {showItemFilter && dataKeys.length > 1 && (
        <div className="mb-3 flex flex-wrap items-center gap-1.5">
          {dataKeys.map((dk) => {
            const isEnabled = effectiveEnabledItems.has(dk.key);
            return (
              <button
                key={dk.key}
                onClick={() => handleItemToggle(dk.key)}
                className={`flex cursor-pointer items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium transition-all hover:shadow-sm ${
                  isEnabled
                    ? "border-slate-300 bg-white text-[#4a3535]"
                    : "border-[#dfd6d6] bg-[#f5f0f0] text-[#a89090]"
                }`}
                title={isEnabled ? `${labels.hide} ${dk.label}` : `${labels.show} ${dk.label}`}
              >
                <span
                  className={`h-2 w-2 rounded-full transition-opacity ${isEnabled ? "opacity-100" : "opacity-40"}`}
                  style={{ backgroundColor: dk.color }}
                />
                <span className={isEnabled ? "" : "line-through"}>
                  {dk.label}
                </span>
              </button>
            );
          })}
        </div>
      )}

      {/* Chart */}
      <div className="h-[280px]">{renderChart()}</div>
    </div>
  );
}

"use client";

import { useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

type Branch = {
  id: string;
  name: string;
  code: string | null;
};

type GenderCounts = {
  male: number;
  female: number;
};

type AgeGroups = {
  under30: number;
  "30to39": number;
  "40to49": number;
  "50plus": number;
};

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

type Props = {
  genderCounts: GenderCounts;
  ageGroups: AgeGroups;
  totalGender: number;
  totalAge: number;
  branches: Branch[];
  branchDemographicsList: BranchDemographic[];
  hasRealData: boolean;
};

const ALL_BRANCHES = "__all__";

const GENDER_COLORS = {
  male: "#3b82f6",
  female: "#ec4899",
};

const AGE_COLORS = {
  under30: "#22c55e",
  "30to39": "#eab308",
  "40to49": "#f97316",
  "50plus": "#ef4444",
};

// Generate demo data if no real data
function generateDemoGenderData(): GenderCounts {
  return { male: 145, female: 178 };
}

function generateDemoAgeGroups(): AgeGroups {
  return { under30: 67, "30to39": 89, "40to49": 112, "50plus": 67 };
}

function generateDemoBranchDemographics(branches: Branch[]): BranchDemographic[] {
  let seed = 42;
  const rand = (min: number, max: number) => {
    seed = (seed * 9301 + 49297) % 233280;
    return Math.floor(min + (seed / 233280) * (max - min + 1));
  };

  return branches.map((b) => {
    const male = rand(20, 60);
    const female = rand(25, 65);
    const under30 = rand(10, 30);
    const t30to39 = rand(15, 35);
    const t40to49 = rand(20, 45);
    const t50plus = rand(10, 25);
    return {
      branchId: b.id,
      code: b.code || "",
      name: b.name,
      male,
      female,
      under30,
      "30to39": t30to39,
      "40to49": t40to49,
      "50plus": t50plus,
      total: male + female,
    };
  });
}

function ChartBranchFilter({
  branches,
  selectedBranchId,
  onBranchChange,
}: {
  branches: Branch[];
  selectedBranchId: string;
  onBranchChange: (branchId: string) => void;
}) {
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

export function DemographicsCharts({
  genderCounts: realGenderCounts,
  ageGroups: realAgeGroups,
  branches,
  branchDemographicsList: realBranchDemographics,
  hasRealData,
}: Props) {
  const [genderChartBranch, setGenderChartBranch] = useState<string>(ALL_BRANCHES);
  const [ageChartBranch, setAgeChartBranch] = useState<string>(ALL_BRANCHES);

  // Use demo data if no real data
  const demoGender = generateDemoGenderData();
  const demoAge = generateDemoAgeGroups();
  const demoBranchDemographics = generateDemoBranchDemographics(branches);

  const branchDemographicsList = hasRealData ? realBranchDemographics : demoBranchDemographics;
  
  // Get gender data based on selected branch
  const getGenderData = (branchId: string) => {
    if (branchId === ALL_BRANCHES) {
      return hasRealData ? realGenderCounts : demoGender;
    }
    const bd = branchDemographicsList.find((b) => b.branchId === branchId);
    if (!bd) return hasRealData ? realGenderCounts : demoGender;
    return { male: bd.male, female: bd.female };
  };

  // Get age data based on selected branch
  const getAgeData = (branchId: string) => {
    if (branchId === ALL_BRANCHES) {
      return hasRealData ? realAgeGroups : demoAge;
    }
    const bd = branchDemographicsList.find((b) => b.branchId === branchId);
    if (!bd) return hasRealData ? realAgeGroups : demoAge;
    return {
      under30: bd.under30,
      "30to39": bd["30to39"],
      "40to49": bd["40to49"],
      "50plus": bd["50plus"],
    };
  };

  const genderData = getGenderData(genderChartBranch);
  const ageData = getAgeData(ageChartBranch);

  const genderTotal = genderData.male + genderData.female;
  const ageTotal = ageData.under30 + ageData["30to39"] + ageData["40to49"] + ageData["50plus"];

  // Pie chart data
  const genderPieData = [
    { name: "Male", value: genderData.male, fill: GENDER_COLORS.male },
    { name: "Female", value: genderData.female, fill: GENDER_COLORS.female },
  ];

  const agePieData = [
    { name: "<30", value: ageData.under30, fill: AGE_COLORS.under30 },
    { name: "30-39", value: ageData["30to39"], fill: AGE_COLORS["30to39"] },
    { name: "40-49", value: ageData["40to49"], fill: AGE_COLORS["40to49"] },
    { name: "50+", value: ageData["50plus"], fill: AGE_COLORS["50plus"] },
  ];

  // Bar chart data for gender by branch
  const genderByBranchData = branchDemographicsList.map((bd) => ({
    branch: bd.code || bd.name,
    male: bd.male,
    female: bd.female,
  }));

  // Bar chart data for age by branch
  const ageByBranchData = branchDemographicsList.map((bd) => ({
    branch: bd.code || bd.name,
    under30: bd.under30,
    "30-39": bd["30to39"],
    "40-49": bd["40to49"],
    "50+": bd["50plus"],
  }));

  // Stacked bar for gender distribution per branch
  const genderStackedData = branchDemographicsList.map((bd) => ({
    branch: bd.code || bd.name,
    male: bd.total > 0 ? (bd.male / bd.total) * 100 : 0,
    female: bd.total > 0 ? (bd.female / bd.total) * 100 : 0,
  }));

  // Stacked bar for age distribution per branch
  const ageStackedData = branchDemographicsList.map((bd) => {
    const ageTotal = bd.under30 + bd["30to39"] + bd["40to49"] + bd["50plus"];
    return {
      branch: bd.code || bd.name,
      under30: ageTotal > 0 ? (bd.under30 / ageTotal) * 100 : 0,
      "30-39": ageTotal > 0 ? (bd["30to39"] / ageTotal) * 100 : 0,
      "40-49": ageTotal > 0 ? (bd["40to49"] / ageTotal) * 100 : 0,
      "50+": ageTotal > 0 ? (bd["50plus"] / ageTotal) * 100 : 0,
    };
  });

  return (
    <div className="space-y-6">
      {!hasRealData && (
        <div className="rounded-md border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
          Demo data is shown because no customer demographics were found.
        </div>
      )}

      <h2 className="text-lg font-semibold text-slate-900">
        Demographics Analysis (Active Members)
      </h2>

      {/* Row 1: Gender Pie + Age Pie */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="soft-panel">
          <div className="mb-3 flex items-center justify-between">
            <div className="text-sm font-medium text-slate-900">
              Gender Distribution
            </div>
            <ChartBranchFilter
              branches={branches}
              selectedBranchId={genderChartBranch}
              onBranchChange={setGenderChartBranch}
            />
          </div>
          <div className="text-xs text-slate-600 mb-2">
            Total: {genderTotal}
          </div>
          <div className="h-[280px]">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={genderPieData}
                  cx="50%"
                  cy="50%"
                  innerRadius={60}
                  outerRadius={100}
                  paddingAngle={2}
                  dataKey="value"
                  label={({ name, percent }) =>
                    `${name} ${((percent ?? 0) * 100).toFixed(0)}%`
                  }
                >
                  {genderPieData.map((entry, index) => (
                    <Cell key={`cell-${index}`} fill={entry.fill} />
                  ))}
                </Pie>
                <Tooltip />
                <Legend />
              </PieChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="soft-panel">
          <div className="mb-3 flex items-center justify-between">
            <div className="text-sm font-medium text-slate-900">
              Age Distribution
            </div>
            <ChartBranchFilter
              branches={branches}
              selectedBranchId={ageChartBranch}
              onBranchChange={setAgeChartBranch}
            />
          </div>
          <div className="text-xs text-slate-600 mb-2">
            Total: {ageTotal}
          </div>
          <div className="h-[280px]">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={agePieData}
                  cx="50%"
                  cy="50%"
                  innerRadius={60}
                  outerRadius={100}
                  paddingAngle={2}
                  dataKey="value"
                  label={({ name, percent }) =>
                    `${name} ${((percent ?? 0) * 100).toFixed(0)}%`
                  }
                >
                  {agePieData.map((entry, index) => (
                    <Cell key={`cell-${index}`} fill={entry.fill} />
                  ))}
                </Pie>
                <Tooltip />
                <Legend />
              </PieChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Row 2: Gender by Branch Bar + Age by Branch Bar */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="soft-panel">
          <div className="mb-3 text-sm font-medium text-slate-900">
            Gender Count by Branch
          </div>
          <div className="h-[280px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={genderByBranchData}
                margin={{ top: 8, right: 12, left: 0, bottom: 0 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148, 163, 184, 0.55)" />
                <XAxis dataKey="branch" tick={{ fontSize: 11, fill: "#475569" }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 12, fill: "#475569" }} />
                <Tooltip />
                <Legend />
                <Bar dataKey="male" fill={GENDER_COLORS.male} name="Male" />
                <Bar dataKey="female" fill={GENDER_COLORS.female} name="Female" />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="soft-panel">
          <div className="mb-3 text-sm font-medium text-slate-900">
            Age Count by Branch
          </div>
          <div className="h-[280px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={ageByBranchData}
                margin={{ top: 8, right: 12, left: 0, bottom: 0 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148, 163, 184, 0.55)" />
                <XAxis dataKey="branch" tick={{ fontSize: 11, fill: "#475569" }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 12, fill: "#475569" }} />
                <Tooltip />
                <Legend />
                <Bar dataKey="under30" fill={AGE_COLORS.under30} name="<30" />
                <Bar dataKey="30-39" fill={AGE_COLORS["30to39"]} name="30-39" />
                <Bar dataKey="40-49" fill={AGE_COLORS["40to49"]} name="40-49" />
                <Bar dataKey="50+" fill={AGE_COLORS["50plus"]} name="50+" />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Row 3: Gender % Stacked + Age % Stacked */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="soft-panel">
          <div className="mb-3 text-sm font-medium text-slate-900">
            Gender Distribution % by Branch
          </div>
          <div className="h-[280px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={genderStackedData}
                margin={{ top: 8, right: 12, left: 0, bottom: 0 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148, 163, 184, 0.55)" />
                <XAxis dataKey="branch" tick={{ fontSize: 11, fill: "#475569" }} />
                <YAxis
                  tick={{ fontSize: 12, fill: "#475569" }}
                  tickFormatter={(v) => `${v}%`}
                  domain={[0, 100]}
                />
                <Tooltip formatter={(value) => `${Number(value ?? 0).toFixed(1)}%`} />
                <Legend />
                <Bar dataKey="male" stackId="a" fill={GENDER_COLORS.male} name="Male" />
                <Bar dataKey="female" stackId="a" fill={GENDER_COLORS.female} name="Female" />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="soft-panel">
          <div className="mb-3 text-sm font-medium text-slate-900">
            Age Distribution % by Branch
          </div>
          <div className="h-[280px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={ageStackedData}
                margin={{ top: 8, right: 12, left: 0, bottom: 0 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148, 163, 184, 0.55)" />
                <XAxis dataKey="branch" tick={{ fontSize: 11, fill: "#475569" }} />
                <YAxis
                  tick={{ fontSize: 12, fill: "#475569" }}
                  tickFormatter={(v) => `${v}%`}
                  domain={[0, 100]}
                />
                <Tooltip formatter={(value) => `${Number(value ?? 0).toFixed(1)}%`} />
                <Legend />
                <Bar dataKey="under30" stackId="a" fill={AGE_COLORS.under30} name="<30" />
                <Bar dataKey="30-39" stackId="a" fill={AGE_COLORS["30to39"]} name="30-39" />
                <Bar dataKey="40-49" stackId="a" fill={AGE_COLORS["40to49"]} name="40-49" />
                <Bar dataKey="50+" stackId="a" fill={AGE_COLORS["50plus"]} name="50+" />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>
    </div>
  );
}

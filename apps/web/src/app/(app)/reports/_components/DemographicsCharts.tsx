"use client";

import { useState, useMemo } from "react";
import { AnalysisCard, type AnalysisCardLabels } from "./AnalysisCard";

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

type MonthlyDemographic = {
  month: string;
  male: number;
  female: number;
  under30: number;
  "30to39": number;
  "40to49": number;
  "50plus": number;
};

type Props = {
  genderCounts: GenderCounts;
  ageGroups: AgeGroups;
  totalGender: number;
  totalAge: number;
  branches: Branch[];
  branchDemographicsList: BranchDemographic[];
  monthlyDemographics: MonthlyDemographic[];
  monthlyDemoByBranch: Record<string, MonthlyDemographic[]>;
  hasRealData: boolean;
  labels: {
    demoNoDemographics: string;
    demographicsTitle: string;
    totalMembers: string;
    maleFemale: string;
    under40: string;
    age40Plus: string;
    genderComposition: string;
    ageDistribution: string;
    newMembersByGenderMonthly: string;
    youngVsSenior: string;
    male: string;
    female: string;
    ageUnder30: string;
    age30to39: string;
    age40to49: string;
    age50plus: string;
    ageGroups: string;
    total: string;
  };
  cardLabels: AnalysisCardLabels;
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

// Generate demo data if no real data - memoized outside component to avoid recreation
const DEMO_GENDER: GenderCounts = { male: 145, female: 178 };
const DEMO_AGE: AgeGroups = { under30: 67, "30to39": 89, "40to49": 112, "50plus": 67 };

function generateDemoMonthlyDemographics(): MonthlyDemographic[] {
  let seed = 42;
  const rand = (min: number, max: number) => {
    seed = (seed * 9301 + 49297) % 233280;
    return Math.floor(min + (seed / 233280) * (max - min + 1));
  };
  const year = new Date().getFullYear();
  const months: MonthlyDemographic[] = [];
  for (let m = 1; m <= 12; m++) {
    months.push({
      month: `${year}-${String(m).padStart(2, "0")}`,
      male: rand(8, 20),
      female: rand(10, 25),
      under30: rand(4, 12),
      "30to39": rand(5, 15),
      "40to49": rand(6, 18),
      "50plus": rand(3, 10),
    });
  }
  return months;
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

export function DemographicsCharts({
  genderCounts: realGenderCounts,
  ageGroups: realAgeGroups,
  branches,
  branchDemographicsList: realBranchDemographics,
  monthlyDemographics: realMonthlyDemographics,
  monthlyDemoByBranch: realMonthlyDemoByBranch,
  hasRealData,
  labels,
  cardLabels,
}: Props) {
  // Branch filter states for each chart
  const [genderBranch, setGenderBranch] = useState<string>(ALL_BRANCHES);
  const [ageBranch, setAgeBranch] = useState<string>(ALL_BRANCHES);
  const [genderAgeBranch, setGenderAgeBranch] = useState<string>(ALL_BRANCHES);
  const [youngSeniorBranch, setYoungSeniorBranch] = useState<string>(ALL_BRANCHES);

  // Use demo data if no real data
  const demoBranchDemographics = useMemo(
    () => generateDemoBranchDemographics(branches),
    [branches]
  );
  const demoMonthlyDemographics = useMemo(() => generateDemoMonthlyDemographics(), []);
  
  const branchDemographicsList = hasRealData ? realBranchDemographics : demoBranchDemographics;
  const globalGender = hasRealData ? realGenderCounts : DEMO_GENDER;
  const globalAge = hasRealData ? realAgeGroups : DEMO_AGE;
  const monthlyDemographics = hasRealData ? realMonthlyDemographics : demoMonthlyDemographics;
  const monthlyDemoByBranch = realMonthlyDemoByBranch;

  // Get monthly data for a specific branch
  const getMonthlyForBranch = (branchId: string): MonthlyDemographic[] => {
    if (branchId === ALL_BRANCHES) return monthlyDemographics;
    return monthlyDemoByBranch[branchId] ?? monthlyDemographics;
  };

  // Helper to get data for a specific branch - pure function with explicit deps
  const getGenderForBranch = (branchId: string): GenderCounts => {
    if (branchId === ALL_BRANCHES) return globalGender;
    const bd = branchDemographicsList.find((b) => b.branchId === branchId);
    return bd ? { male: bd.male, female: bd.female } : globalGender;
  };

  const getAgeForBranch = (branchId: string): AgeGroups => {
    if (branchId === ALL_BRANCHES) return globalAge;
    const bd = branchDemographicsList.find((b) => b.branchId === branchId);
    return bd
      ? { under30: bd.under30, "30to39": bd["30to39"], "40to49": bd["40to49"], "50plus": bd["50plus"] }
      : globalAge;
  };

  // Gender data for current branch
  const genderData = getGenderForBranch(genderBranch);
  const genderTotal = genderData.male + genderData.female;

  // Age data for current branch
  const ageDataForChart = getAgeForBranch(ageBranch);
  const ageTotal = ageDataForChart.under30 + ageDataForChart["30to39"] + ageDataForChart["40to49"] + ageDataForChart["50plus"];

  // Gender x Age data for current branch
  const genderAgeGender = getGenderForBranch(genderAgeBranch);
  const genderAgeAge = getAgeForBranch(genderAgeBranch);

  // Young vs Senior data for current branch
  const youngSeniorAge = getAgeForBranch(youngSeniorBranch);

  const genderDataKeys = [
    { key: "Male", label: labels.male, color: GENDER_COLORS.male },
    { key: "Female", label: labels.female, color: GENDER_COLORS.female },
  ];

  const ageDataKeys = [
    { key: "<30", label: labels.ageUnder30, color: AGE_COLORS.under30 },
    { key: "30-39", label: labels.age30to39, color: AGE_COLORS["30to39"] },
    { key: "40-49", label: labels.age40to49, color: AGE_COLORS["40to49"] },
    { key: "50+", label: labels.age50plus, color: AGE_COLORS["50plus"] },
  ];

  // Gender composition data - MONTHLY for line/bar, aggregate for pie
  const genderMonthlyData = getMonthlyForBranch(genderBranch).map((m) => ({
    month: m.month,
    Male: m.male,
    Female: m.female,
  }));

  // Age composition data - MONTHLY for line/bar, aggregate for pie
  const ageMonthlyData = getMonthlyForBranch(ageBranch).map((m) => ({
    month: m.month,
    "<30": m.under30,
    "30-39": m["30to39"],
    "40-49": m["40to49"],
    "50+": m["50plus"],
  }));

  // Gender x Age monthly data
  const genderAgeMonthlyData = getMonthlyForBranch(genderAgeBranch).map((m) => {
    const total = m.male + m.female;
    const mRatio = total > 0 ? m.male / total : 0.5;
    const fRatio = total > 0 ? m.female / total : 0.5;
    return {
      month: m.month,
      Male: Math.round((m.under30 + m["30to39"] + m["40to49"] + m["50plus"]) * mRatio),
      Female: Math.round((m.under30 + m["30to39"] + m["40to49"] + m["50plus"]) * fRatio),
    };
  });

  // Young vs Senior monthly data
  const youngSeniorMonthlyData = getMonthlyForBranch(youngSeniorBranch).map((m) => ({
    month: m.month,
    "Under 40": m.under30 + m["30to39"],
    "40 and Above": m["40to49"] + m["50plus"],
  }));

  // Aggregate data for pie charts
  const genderCompositionData = [
    { category: "Total", Male: genderData.male, Female: genderData.female },
  ];

  // Age composition data for pie chart
  const ageCompositionData = [
    {
      category: "Total",
      "<30": ageDataForChart.under30,
      "30-39": ageDataForChart["30to39"],
      "40-49": ageDataForChart["40to49"],
      "50+": ageDataForChart["50plus"],
    },
  ];

  // Gender x Age Cross Analysis - stacked bar: age groups by gender
  const genderAgeTotal = genderAgeGender.male + genderAgeGender.female;
  const maleRatio = genderAgeTotal > 0 ? genderAgeGender.male / genderAgeTotal : 0.5;
  const femaleRatio = genderAgeTotal > 0 ? genderAgeGender.female / genderAgeTotal : 0.5;

  const genderAgeData = [
    {
      group: "<30",
      Male: Math.round(genderAgeAge.under30 * maleRatio),
      Female: Math.round(genderAgeAge.under30 * femaleRatio),
    },
    {
      group: "30-39",
      Male: Math.round(genderAgeAge["30to39"] * maleRatio),
      Female: Math.round(genderAgeAge["30to39"] * femaleRatio),
    },
    {
      group: "40-49",
      Male: Math.round(genderAgeAge["40to49"] * maleRatio),
      Female: Math.round(genderAgeAge["40to49"] * femaleRatio),
    },
    {
      group: "50+",
      Male: Math.round(genderAgeAge["50plus"] * maleRatio),
      Female: Math.round(genderAgeAge["50plus"] * femaleRatio),
    },
  ];

  // Young vs Senior Analysis - useful for marketing
  const youngSeniorData = [
    {
      category: labels.ageGroups,
      "Under 40": youngSeniorAge.under30 + youngSeniorAge["30to39"],
      "40 and Above": youngSeniorAge["40to49"] + youngSeniorAge["50plus"],
    },
  ];

  const youngSeniorDataKeys = [
    { key: "Under 40", label: labels.under40, color: "#22c55e" },
    { key: "40 and Above", label: labels.age40Plus, color: "#f97316" },
  ];

  // Overall totals for summary cards (always show all branches)
  const overallGenderTotal = globalGender.male + globalGender.female;

  return (
    <div className="space-y-6">
      {!hasRealData && (
        <div className="rounded-md border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
          {labels.demoNoDemographics}
        </div>
      )}

      <h2 className="text-lg font-semibold text-slate-900">
        {labels.demographicsTitle}
      </h2>

      {/* Summary Stats */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <div className="soft-panel text-center">
          <div className="text-xs text-slate-600">{labels.totalMembers}</div>
          <div className="mt-1 text-2xl font-semibold">{overallGenderTotal}</div>
        </div>
        <div className="soft-panel text-center">
          <div className="text-xs text-slate-600">{labels.maleFemale}</div>
          <div className="mt-1 text-lg font-semibold">
            <span style={{ color: GENDER_COLORS.male }}>{globalGender.male}</span>
            {" / "}
            <span style={{ color: GENDER_COLORS.female }}>{globalGender.female}</span>
          </div>
        </div>
        <div className="soft-panel text-center">
          <div className="text-xs text-slate-600">{labels.under40}</div>
          <div className="mt-1 text-2xl font-semibold">
            {globalAge.under30 + globalAge["30to39"]}
          </div>
        </div>
        <div className="soft-panel text-center">
          <div className="text-xs text-slate-600">{labels.age40Plus}</div>
          <div className="mt-1 text-2xl font-semibold">
            {globalAge["40to49"] + globalAge["50plus"]}
          </div>
        </div>
      </div>

      {/* Charts Row 1: Gender & Age Composition */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <AnalysisCard
          title={`${labels.genderComposition} (${labels.total}: ${genderTotal})`}
          data={genderCompositionData}
          monthlyData={genderMonthlyData}
          dataKeys={genderDataKeys}
          xAxisKey="category"
          branches={branches}
          selectedBranch={genderBranch}
          onBranchChange={setGenderBranch}
          defaultChartType="pie"
          labels={cardLabels}
        />

        <AnalysisCard
          title={`${labels.ageDistribution} (${labels.total}: ${ageTotal})`}
          data={ageCompositionData}
          monthlyData={ageMonthlyData}
          dataKeys={ageDataKeys}
          xAxisKey="category"
          branches={branches}
          selectedBranch={ageBranch}
          onBranchChange={setAgeBranch}
          defaultChartType="pie"
          labels={cardLabels}
        />
      </div>

      {/* Charts Row 2: Cross Analysis */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <AnalysisCard
          title={labels.newMembersByGenderMonthly}
          data={genderAgeData}
          monthlyData={genderAgeMonthlyData}
          dataKeys={genderDataKeys}
          xAxisKey="group"
          branches={branches}
          selectedBranch={genderAgeBranch}
          onBranchChange={setGenderAgeBranch}
          defaultChartType="bar"
          stackedBar={true}
          labels={cardLabels}
        />

        <AnalysisCard
          title={labels.youngVsSenior}
          data={youngSeniorData}
          monthlyData={youngSeniorMonthlyData}
          dataKeys={youngSeniorDataKeys}
          xAxisKey="category"
          branches={branches}
          selectedBranch={youngSeniorBranch}
          onBranchChange={setYoungSeniorBranch}
          defaultChartType="pie"
          labels={cardLabels}
        />
      </div>
    </div>
  );
}

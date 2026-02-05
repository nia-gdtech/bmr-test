"use client";

import { useRouter } from "next/navigation";

export function KpiViewSwitcher({
  value,
  canSeeCompany,
}: {
  value: "conduct" | "company";
  canSeeCompany: boolean;
}) {
  const router = useRouter();

  const options: Array<{ value: "conduct" | "company"; label: string; href: string }> = [
    { value: "conduct", label: "KPI Conduct", href: "/kpi/conduct" },
    ...(canSeeCompany
      ? [{ value: "company" as const, label: "KPI Company", href: "/kpi" }]
      : []),
  ];

  return (
    <label className="block">
      <div className="text-xs text-slate-600">KPI</div>
      <select
        className="soft-select mt-1"
        value={value}
        onChange={(e) => {
          const next = e.currentTarget.value as "conduct" | "company";
          const opt = options.find((o) => o.value === next);
          router.push(opt?.href ?? "/kpi/conduct");
        }}
      >
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </label>
  );
}

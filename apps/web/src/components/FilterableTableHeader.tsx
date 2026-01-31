"use client";

import { ColumnFilter } from "@/components/ColumnFilter";

type Option = { value: string; label: string };

export function FilterableTableHeader({
  label,
  paramName,
  options,
  allLabel = "All",
}: {
  label: string;
  paramName: string;
  options: Option[];
  allLabel?: string;
}) {
  return (
    <span className="inline-flex items-center">
      {label}
      <ColumnFilter
        paramName={paramName}
        options={options}
        allLabel={allLabel}
      />
    </span>
  );
}

"use client";

import { useState, useRef, useEffect } from "react";
import { useRouter, usePathname, useSearchParams } from "next/navigation";

type Option = { value: string; label: string };

export function ColumnFilter({
  paramName,
  options,
  allLabel = "All",
}: {
  paramName: string;
  options: Option[];
  allLabel?: string;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const currentValue = searchParams.get(paramName) ?? "";
  const hasFilter = Boolean(currentValue);

  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    if (open) {
      document.addEventListener("mousedown", handleClickOutside);
    }
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [open]);

  const applyFilter = (value: string) => {
    const params = new URLSearchParams(searchParams.toString());
    if (value) {
      params.set(paramName, value);
    } else {
      params.delete(paramName);
    }
    router.push(`${pathname}?${params.toString()}`);
    setOpen(false);
  };

  return (
    <div className="relative inline-block" ref={ref}>
      <button
        type="button"
        onClick={() => setOpen(!open)}
        className={`ml-1 inline-flex h-5 w-5 items-center justify-center rounded text-xs hover:bg-[#dfd6d6]/50 ${
          hasFilter
            ? "bg-[#fce8ea] text-[#920012]"
            : "text-[#a89090] hover:text-[#6b4f4f]"
        }`}
        title="Filter"
      >
        <svg
          xmlns="http://www.w3.org/2000/svg"
          fill="none"
          viewBox="0 0 24 24"
          strokeWidth={2}
          stroke="currentColor"
          className="h-3 w-3"
        >
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            d="M12 3c2.755 0 5.455.232 8.083.678.533.09.917.556.917 1.096v1.044a2.25 2.25 0 01-.659 1.591l-5.432 5.432a2.25 2.25 0 00-.659 1.591v2.927a2.25 2.25 0 01-1.244 2.013L9.75 21v-6.568a2.25 2.25 0 00-.659-1.591L3.659 7.409A2.25 2.25 0 013 5.818V4.774c0-.54.384-1.006.917-1.096A48.32 48.32 0 0112 3z"
          />
        </svg>
      </button>

      {open && (
        <div className="absolute top-full left-0 z-50 mt-1 min-w-[140px] rounded-md border border-[#dfd6d6] bg-white py-1 shadow-lg">
          <button
            type="button"
            onClick={() => applyFilter("")}
            className={`block w-full px-3 py-1.5 text-left text-xs hover:bg-[#ebe4e4] ${
              !currentValue ? "bg-[#fef5f6] font-medium text-[#920012]" : ""
            }`}
          >
            {allLabel}
          </button>
          {options.map((opt) => (
            <button
              key={opt.value}
              type="button"
              onClick={() => applyFilter(opt.value)}
              className={`block w-full px-3 py-1.5 text-left text-xs hover:bg-[#ebe4e4] ${
                currentValue === opt.value
                  ? "bg-[#fef5f6] font-medium text-[#920012]"
                  : ""
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

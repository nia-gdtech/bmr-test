"use client";

import { useCallback } from "react";

function FileDownIcon({ className }: { className?: string }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width="24"
      height="24"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
    >
      <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
      <polyline points="7 10 12 15 17 10" />
      <line x1="12" x2="12" y1="15" y2="3" />
    </svg>
  );
}

function csvEscape(value: string): string {
  const needsQuotes = /[",\n\r]/.test(value);
  const escaped = value.replace(/"/g, '""');
  return needsQuotes ? `"${escaped}"` : escaped;
}

export function DownloadCsvButton({
  fileName,
  headers,
  rows,
  label = "Export as CSV",
}: {
  fileName: string;
  headers: string[];
  rows: string[][];
  label?: string;
}) {
  const onDownload = useCallback(() => {
    const lines: string[] = [];
    lines.push(headers.map((h) => csvEscape(String(h ?? ""))).join(","));
    for (const row of rows) {
      lines.push(row.map((v) => csvEscape(String(v ?? ""))).join(","));
    }
    const csv = `\uFEFF${lines.join("\r\n")}`; // BOM for Excel

    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);

    const a = document.createElement("a");
    a.href = url;
    a.download = fileName || "kpi.csv";
    document.body.appendChild(a);
    a.click();
    a.remove();

    setTimeout(() => URL.revokeObjectURL(url), 250);
  }, [fileName, headers, rows]);

  return (
    <button
      type="button"
      onClick={onDownload}
      className="btn-primary flex items-center gap-2 text-sm"
    >
      <FileDownIcon className="h-4 w-4" />
      {label}
    </button>
  );
}

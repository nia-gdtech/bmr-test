"use client";

import { useMemo, useState } from "react";
import type { DataSyncImportStats } from "@/lib/dataSync/importDataBaseBemoreZip";
import type { PrismaTsvImportStats } from "@/lib/dataSync/importPrismaTsvZip";

type ImportResponse =
  | { ok: true; stats: DataSyncImportStats | PrismaTsvImportStats }
  | { ok: false; error: string };

export function DataSyncImportPanel() {
  const [file, setFile] = useState<File | null>(null);
  const [wipeExisting, setWipeExisting] = useState(true);
  const [isRunning, setIsRunning] = useState(false);
  const [result, setResult] = useState<ImportResponse | null>(null);
  const [wipeResult, setWipeResult] = useState<string | null>(null);

  const canSubmit = useMemo(() => Boolean(file) && !isRunning, [file, isRunning]);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!file) return;

    setIsRunning(true);
    setResult(null);

    try {
      const form = new FormData();
      form.set("file", file);
      form.set("wipeExisting", String(wipeExisting));

      const res = await fetch("/api/data-sync/import", {
        method: "POST",
        body: form,
      });

      const data = (await res.json()) as ImportResponse;
      setResult(data);
    } catch (err) {
      setResult({ ok: false, error: err instanceof Error ? err.message : "Unknown error" });
    } finally {
      setIsRunning(false);
    }
  }

  async function onWipeDemo() {
    setWipeResult(null);
    try {
      const res = await fetch("/api/data-sync/wipe-demo", { method: "POST" });
      const data: unknown = await res.json();
      setWipeResult(JSON.stringify(data, null, 2));
    } catch (err) {
      setWipeResult(err instanceof Error ? err.message : "Unknown error");
    }
  }

  return (
    <div className="soft-panel">
      <form className="grid gap-4" onSubmit={onSubmit}>
        <div>
          <div className="text-sm font-medium">Upload DataBaseBemore.zip</div>
          <div className="mt-1 text-xs text-slate-600">
            ZIP import (auto-detect Excel or TSV). Creates Customers, Trial Reservations, Memberships, Scheduling Sessions, and KPI snapshots.
          </div>
          <input
            className="mt-3 block w-full text-sm"
            type="file"
            accept=".zip"
            onChange={(e) => setFile(e.target.files?.[0] ?? null)}
          />
        </div>

        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={wipeExisting}
            onChange={(e) => setWipeExisting(e.target.checked)}
          />
          Wipe existing operational data before import
        </label>

        <div className="flex items-center gap-3">
          <button className="soft-button" type="submit" disabled={!canSubmit}>
            {isRunning ? "Importing…" : "Run Import"}
          </button>
          <button className="soft-button" type="button" onClick={onWipeDemo} disabled={isRunning}>
            Wipe Demo Data
          </button>
          {!file ? <div className="text-xs text-slate-600">Select a .zip file first.</div> : null}
        </div>

        {wipeResult ? (
          <pre className="overflow-auto rounded bg-slate-50 p-2 text-xs">{wipeResult}</pre>
        ) : null}

        {result ? (
          <div className="rounded-md border border-slate-200 bg-white p-3">
            {result.ok ? (
              <div className="grid gap-2 text-sm">
                <div className="font-medium text-emerald-700">Import completed</div>
                <pre className="overflow-auto rounded bg-slate-50 p-2 text-xs">
                  {JSON.stringify(result.stats, null, 2)}
                </pre>
              </div>
            ) : (
              <div className="grid gap-2 text-sm">
                <div className="font-medium text-red-700">Import failed</div>
                <div className="text-xs text-slate-700">{result.error}</div>
              </div>
            )}
          </div>
        ) : null}
      </form>
    </div>
  );
}

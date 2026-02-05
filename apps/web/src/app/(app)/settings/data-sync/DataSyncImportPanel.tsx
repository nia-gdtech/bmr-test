"use client";

import { useMemo, useState } from "react";
import type { DataSyncImportStats } from "@/lib/dataSync/importDataBaseBemoreZip";
import type { PrismaTsvImportStats } from "@/lib/dataSync/importPrismaTsvZip";

type ImportResponse =
  | { ok: true; stats: DataSyncImportStats | PrismaTsvImportStats }
  | { ok: false; error: string };

type TicketBuyImportResponse =
  | { ok: true; stats: unknown }
  | { ok: false; error: string };

type CustomerDedupeResponse =
  | { ok: true; stats: unknown }
  | { ok: false; error: string };

export function DataSyncImportPanel() {
  const [file, setFile] = useState<File | null>(null);
  const [wipeExisting, setWipeExisting] = useState(true);
  const [isRunning, setIsRunning] = useState(false);
  const [result, setResult] = useState<ImportResponse | null>(null);
  const [wipeResult, setWipeResult] = useState<string | null>(null);

  const [ticketBuyFile, setTicketBuyFile] = useState<File | null>(null);
  const [wipeExistingSales, setWipeExistingSales] = useState(false);
  const [ticketBuyResult, setTicketBuyResult] =
    useState<TicketBuyImportResponse | null>(null);

  const [dedupeResult, setDedupeResult] =
    useState<CustomerDedupeResponse | null>(null);

  const canSubmit = useMemo(
    () => Boolean(file) && !isRunning,
    [file, isRunning],
  );
  const canSubmitTicketBuy = useMemo(
    () => Boolean(ticketBuyFile) && !isRunning,
    [ticketBuyFile, isRunning],
  );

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
      setResult({
        ok: false,
        error: err instanceof Error ? err.message : "Unknown error",
      });
    } finally {
      setIsRunning(false);
    }
  }

  async function onSubmitTicketBuy(e: React.FormEvent) {
    e.preventDefault();
    if (!ticketBuyFile) return;

    setIsRunning(true);
    setTicketBuyResult(null);

    try {
      const form = new FormData();
      form.set("file", ticketBuyFile);
      form.set("wipeExistingSales", String(wipeExistingSales));

      const res = await fetch("/api/data-sync/import-ticket-buy-inactive", {
        method: "POST",
        body: form,
      });

      const data = (await res.json()) as TicketBuyImportResponse;
      setTicketBuyResult(data);
    } catch (err) {
      setTicketBuyResult({
        ok: false,
        error: err instanceof Error ? err.message : "Unknown error",
      });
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

  async function onRunCustomerDedupe() {
    setIsRunning(true);
    setDedupeResult(null);
    try {
      const res = await fetch("/api/data-sync/dedupe-customers", {
        method: "POST",
      });
      const data = (await res.json()) as CustomerDedupeResponse;
      setDedupeResult(data);
    } catch (err) {
      setDedupeResult({
        ok: false,
        error: err instanceof Error ? err.message : "Unknown error",
      });
    } finally {
      setIsRunning(false);
    }
  }

  return (
    <div className="grid gap-4">
      <div className="soft-panel">
        <form className="grid gap-4" onSubmit={onSubmit}>
          <div>
            <div className="text-sm font-medium">Upload DataBaseBemore.zip</div>
            <div className="mt-1 text-xs text-[#6b4f4f]">
              ZIP import (auto-detect Excel or TSV). Creates Customers, Trial
              Reservations, Memberships, Scheduling Sessions, and KPI snapshots.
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
            <button
              className="soft-button"
              type="button"
              onClick={onWipeDemo}
              disabled={isRunning}
            >
              Wipe Demo Data
            </button>
            {!file ? (
              <div className="text-xs text-[#6b4f4f]">
                Select a .zip file first.
              </div>
            ) : null}
          </div>

          {wipeResult ? (
            <pre className="overflow-auto rounded bg-[#f5f0f0] p-2 text-xs">
              {wipeResult}
            </pre>
          ) : null}

          {result ? (
            <div className="rounded-md border border-[#dfd6d6] bg-white p-3">
              {result.ok ? (
                <div className="grid gap-2 text-sm">
                  <div className="font-medium text-emerald-700">
                    Import completed
                  </div>
                  <pre className="overflow-auto rounded bg-[#f5f0f0] p-2 text-xs">
                    {JSON.stringify(result.stats, null, 2)}
                  </pre>
                </div>
              ) : (
                <div className="grid gap-2 text-sm">
                  <div className="font-medium text-red-700">Import failed</div>
                  <div className="text-xs text-[#4a3535]">{result.error}</div>
                </div>
              )}
            </div>
          ) : null}
        </form>
      </div>

      <div className="soft-panel">
        <form className="grid gap-4" onSubmit={onSubmitTicketBuy}>
          <div>
            <div className="text-sm font-medium">
              Upload Ticket Buy + Inactive (Recap All).xlsx
            </div>
            <div className="mt-1 text-xs text-[#6b4f4f]">
              Imports Customers + Sales (Sale/Invoice/CustomerPass) and
              optionally marks customers as inactive (memberInactive) if an
              inactive sheet is detected.
            </div>
            <input
              className="mt-3 block w-full text-sm"
              type="file"
              accept=".xlsx"
              onChange={(e) => setTicketBuyFile(e.target.files?.[0] ?? null)}
            />
          </div>

          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={wipeExistingSales}
              onChange={(e) => setWipeExistingSales(e.target.checked)}
            />
            Wipe existing sales/invoices/passes before import
          </label>

          <div className="flex items-center gap-3">
            <button
              className="soft-button"
              type="submit"
              disabled={!canSubmitTicketBuy}
            >
              {isRunning ? "Importing…" : "Run Ticket Buy Import"}
            </button>
            {!ticketBuyFile ? (
              <div className="text-xs text-[#6b4f4f]">
                Select a .xlsx file first.
              </div>
            ) : null}
          </div>

          {ticketBuyResult ? (
            <div className="rounded-md border border-[#dfd6d6] bg-white p-3">
              {ticketBuyResult.ok ? (
                <div className="grid gap-2 text-sm">
                  <div className="font-medium text-emerald-700">
                    Import completed
                  </div>
                  <pre className="overflow-auto rounded bg-[#f5f0f0] p-2 text-xs">
                    {JSON.stringify(ticketBuyResult.stats, null, 2)}
                  </pre>
                </div>
              ) : (
                <div className="grid gap-2 text-sm">
                  <div className="font-medium text-red-700">Import failed</div>
                  <div className="text-xs text-[#4a3535]">
                    {ticketBuyResult.error}
                  </div>
                </div>
              )}
            </div>
          ) : null}
        </form>

        <div className="mt-4 border-t border-[#dfd6d6] pt-4">
          <div className="text-sm font-medium">Fix duplicate customers</div>
          <div className="mt-1 text-xs text-[#6b4f4f]">
            Merges duplicate customers (e.g. Name (2), one-word vs full name)
            and keeps purchase history under the canonical customer.
          </div>
          <div className="mt-3 flex items-center gap-3">
            <button
              className="soft-button"
              type="button"
              onClick={onRunCustomerDedupe}
              disabled={isRunning}
            >
              {isRunning ? "Running…" : "Run Customer Dedupe"}
            </button>
          </div>

          {dedupeResult ? (
            <div className="mt-3 rounded-md border border-[#dfd6d6] bg-white p-3">
              {dedupeResult.ok ? (
                <div className="grid gap-2 text-sm">
                  <div className="font-medium text-emerald-700">
                    Dedupe completed
                  </div>
                  <pre className="overflow-auto rounded bg-slate-50 p-2 text-xs">
                    {JSON.stringify(dedupeResult.stats, null, 2)}
                  </pre>
                </div>
              ) : (
                <div className="grid gap-2 text-sm">
                  <div className="font-medium text-red-700">Dedupe failed</div>
                  <div className="text-xs text-[#4a3535]">
                    {dedupeResult.error}
                  </div>
                </div>
              )}
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}

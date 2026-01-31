import ExcelJS from "exceljs";

import { prisma as prismaClient } from "@/lib/db";
import { tryNormalizeBranchCode } from "@/lib/branchColors";
import { recomputeCustomerGlobalStatus } from "@/lib/customerStatus";
import { loadWorkbookWithFallbackFromBuffer } from "@/lib/dataSync/excelLoader";

type PrismaClientLike = typeof prismaClient;

type WorkbookSource = Buffer | Uint8Array | ArrayBuffer;

export type TicketBuyInactiveImportStats = {
  sheets: string[];
  sheetUsedForSales: string | null;
  sheetUsedForInactive: string | null;
  branchesUpserted: number;
  customersUpserted: number;
  packagesUpserted: number;
  salesCreated: number;
  invoicesCreated: number;
  passesCreated: number;
  customersMarkedInactive: number;
  rowsSkipped: number;
  warnings: string[];
};

function normalizeCustomerFullName(raw: string): string {
  const trimmed = raw.trim().replace(/\s+/g, " ");
  // Treat "Name (2)" / "Name (3)" as the same person.
  return trimmed.replace(/\s*\(\d+\)\s*$/i, "").trim();
}

function isSuffixVariantOfCanonical(args: {
  canonicalName: string;
  candidateName: string;
}): boolean {
  const canonical = args.canonicalName.trim().toLowerCase();
  const candidate = args.candidateName.trim().toLowerCase();
  if (candidate === canonical) return true;
  return (
    candidate.startsWith(`${canonical} (`) && /\(\d+\)\s*$/.test(candidate)
  );
}

function colOfPreferred(
  lookup: Map<string, number[]>,
  preferred: readonly string[],
  fallback: readonly string[],
): number | undefined {
  return colOfAny(lookup, preferred) ?? colOfAny(lookup, fallback);
}

function normalizeString(value: unknown): string | null {
  if (value == null) return null;
  if (typeof value === "string") return value.trim() || null;
  if (typeof value === "number") return String(value);
  if (value instanceof Date) return value.toISOString();

  if (typeof value === "object") {
    const v = value as Record<string, unknown>;
    if (typeof v.text === "string") return v.text.trim() || null;
    if (typeof v.result === "string") return v.result.trim() || null;
    if (typeof v.richText === "object") return JSON.stringify(v.richText);
  }

  try {
    return String(value).trim() || null;
  } catch {
    return null;
  }
}

function normalizeHeaderText(value: unknown): string {
  return (
    normalizeString(value)
      ?.toLowerCase()
      .replace(/\s+/g, " ")
      .replace(/[^a-z0-9 ]/g, "") ?? ""
  ).trim();
}

function findHeaderRowWithMarkers(
  sheet: ExcelJS.Worksheet,
  markers: string[],
  scanRows = 40,
): { rowNumber: number; lookup: Map<string, number[]> } | null {
  const normalizedMarkers = markers.map((m) => normalizeHeaderText(m));

  for (let r = 1; r <= Math.min(scanRows, sheet.rowCount); r += 1) {
    const row = sheet.getRow(r);
    const lookup = new Map<string, number[]>();

    for (let c = 1; c <= row.cellCount; c += 1) {
      const header = normalizeHeaderText(row.getCell(c).value);
      if (!header) continue;
      lookup.set(header, [...(lookup.get(header) ?? []), c]);
    }

    const hasAll = normalizedMarkers.every((m) => lookup.has(m));
    if (hasAll) return { rowNumber: r, lookup };
  }

  return null;
}

const SALES_HEADER_SYNONYMS = {
  name: [
    "name",
    "nama",
    "customer",
    "member",
    "customer name",
    "member name",
    "full name",
    "nama customer",
    "nama member",
  ],
  branch: ["store", "branch", "cabang", "outlet", "location"],
  package: [
    "package",
    "paket",
    "ticket",
    "product",
    "produk",
    "program",
    "kelas",
    "jenis",
    "jenis paket",
  ],
  date: [
    "date",
    "tanggal",
    "tgl",
    "buy date",
    "purchase date",
    "paid date",
    "join date",
    "expired date",
    "tanggal beli",
    "tgl beli",
    "transaction date",
    "trx date",
  ],
  phone: [
    "phone",
    "mobile",
    "whatsapp",
    "wa",
    "no hp",
    "nohp",
    "hp",
    "no telp",
    "telp",
  ],
  email: ["email", "e mail"],
  basePrice: ["base price", "price", "harga awal", "harga normal"],
  discount: ["discount", "disc", "diskon"],
  finalPrice: [
    "final price",
    "price",
    "total",
    "amount",
    "paid",
    "grand total",
    "total bayar",
    "harga",
    "harga akhir",
    "nett",
    "net",
  ],
  totalSession: [
    "total session",
    "total sessions",
    "session",
    "sessions",
    "jumlah sesi",
  ],
  minutesSession: [
    "minutes session",
    "minute session",
    "minutes",
    "minute",
    "durasi",
    "durasi sesi",
  ],
  paymentMethod: [
    "payment method",
    "payment",
    "method",
    "metode bayar",
    "metode pembayaran",
    "pembayaran",
  ],
  saleType: ["sale type", "type", "jenis", "status"],
  notes: ["notes", "remark", "remarks", "catatan", "keterangan"],
} as const;

function hasAnyHeader(
  lookup: Map<string, number[]>,
  synonyms: readonly string[],
): boolean {
  return synonyms.some((s) => lookup.has(normalizeHeaderText(s)));
}

function colOfAny(
  lookup: Map<string, number[]>,
  ...synonymLists: ReadonlyArray<readonly string[]>
): number | undefined {
  for (const list of synonymLists) {
    for (const s of list) {
      const idx = lookup.get(normalizeHeaderText(s))?.[0];
      if (idx) return idx;
    }
  }
  return undefined;
}

function findSalesHeaderRow(
  sheet: ExcelJS.Worksheet,
  scanRows = 40,
): { rowNumber: number; lookup: Map<string, number[]> } | null {
  for (let r = 1; r <= Math.min(scanRows, sheet.rowCount); r += 1) {
    const row = sheet.getRow(r);
    const lookup = new Map<string, number[]>();

    for (let c = 1; c <= row.cellCount; c += 1) {
      const header = normalizeHeaderText(row.getCell(c).value);
      if (!header) continue;
      lookup.set(header, [...(lookup.get(header) ?? []), c]);
    }

    const hasName = hasAnyHeader(lookup, SALES_HEADER_SYNONYMS.name);
    const hasPackage = hasAnyHeader(lookup, SALES_HEADER_SYNONYMS.package);
    const hasFinalPrice = hasAnyHeader(
      lookup,
      SALES_HEADER_SYNONYMS.finalPrice,
    );
    const hasDate = hasAnyHeader(lookup, SALES_HEADER_SYNONYMS.date);
    const hasTotalSession = hasAnyHeader(
      lookup,
      SALES_HEADER_SYNONYMS.totalSession,
    );

    // Require name + at least one sales-like column.
    if (
      hasName &&
      (hasPackage || hasFinalPrice || hasDate || hasTotalSession)
    ) {
      return { rowNumber: r, lookup };
    }
  }
  return null;
}

function parseFirstInt(value: unknown): number | null {
  if (value == null) return null;
  if (typeof value === "number" && Number.isFinite(value))
    return Math.trunc(value);

  const s = normalizeString(value);
  if (!s) return null;

  const m = s.replace(/,/g, "").match(/\d+/);
  if (!m) return null;
  const n = Number(m[0]);
  return Number.isFinite(n) ? Math.trunc(n) : null;
}

function buildPackageNameFromRecap(args: {
  totalSessions: number | null;
  minutesPerSession: number | null;
}): string | null {
  const { totalSessions, minutesPerSession } = args;
  if (!totalSessions || totalSessions <= 0) return null;
  if (minutesPerSession && minutesPerSession > 0) {
    return `${totalSessions} Sessions ${minutesPerSession} Minutes`;
  }
  return `${totalSessions} Sessions`;
}

function toMoneyInt(value: unknown): number | null {
  const raw = normalizeString(value);
  if (!raw) return null;

  // Handle formats like "1,250,000" or "1.250.000" or "Rp 1.250.000".
  const cleaned = raw
    .replace(/rp\.?/gi, "")
    .replace(/\s+/g, "")
    .replace(/,/g, "")
    .replace(/\.(?=\d{3}(\D|$))/g, "");

  const n = Number(cleaned);
  if (!Number.isFinite(n)) return null;
  return Math.max(0, Math.trunc(n));
}

function parseDate(value: unknown): Date | null {
  if (!value) return null;
  if (value instanceof Date && !Number.isNaN(value.getTime())) return value;

  // ExcelJS may provide formula objects like { formula, result }.
  if (typeof value === "object") {
    const v = value as Record<string, unknown>;
    if (v.result != null) return parseDate(v.result);
    if (v.text != null) return parseDate(v.text);
  }

  // ExcelJS sometimes gives { result: number } or plain number serial.
  if (typeof value === "number" && Number.isFinite(value)) {
    // Excel serial date: days since 1900-01-00 (with leap year bug). Rough conversion.
    const excelEpoch = new Date(Date.UTC(1899, 11, 30));
    const ms = excelEpoch.getTime() + value * 24 * 60 * 60 * 1000;
    const d = new Date(ms);
    return Number.isNaN(d.getTime()) ? null : d;
  }

  const s = normalizeString(value);
  if (!s) return null;

  // Handle common Indonesian formats like 31/01/2026, 31-01-26, 31.01.2026
  // (JS Date parsing is locale-dependent and often fails for dd/mm/yyyy).
  const m = s
    .trim()
    .match(
      /^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{2,4})(?:\s+(\d{1,2}):(\d{2})(?::(\d{2}))?)?$/,
    );
  if (m) {
    const a = Number(m[1]);
    const b = Number(m[2]);
    let y = Number(m[3]);
    const hh = m[4] != null ? Number(m[4]) : 0;
    const mm = m[5] != null ? Number(m[5]) : 0;
    const ss = m[6] != null ? Number(m[6]) : 0;

    if (y < 100) y += 2000;

    // Default dd/mm (Indonesia). If impossible, fall back to mm/dd.
    let day = a;
    let month = b;
    if (a <= 12 && b > 12) {
      // Likely mm/dd
      day = b;
      month = a;
    }

    const d = new Date(y, month - 1, day, hh, mm, ss);
    if (!Number.isNaN(d.getTime())) return d;
  }

  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? null : d;
}

function addMonths(date: Date, months: number): Date {
  const d = new Date(date);
  d.setMonth(d.getMonth() + months);
  return d;
}

type PassInfo = {
  totalSessions: number;
  expiresAt: Date | null;
  isTrial: boolean;
};

function parsePassInfoFromPackageName(name: string, saleDate: Date): PassInfo {
  const normalized = name.toLowerCase();
  const isTrial = normalized.includes("trial");

  const visitsMatch = name.match(/\b(\d+)\s*x\s*kunjungan\b/i);
  const totalSessions = visitsMatch ? Math.max(0, Number(visitsMatch[1])) : 1;

  const monthsMatch = name.match(/\((\d+)\s*bulan\)/i);
  const months = monthsMatch ? Math.max(0, Number(monthsMatch[1])) : 0;
  const expiresAt = months > 0 ? addMonths(saleDate, months) : null;

  return { totalSessions, expiresAt, isTrial };
}

function periodYYMM(d: Date): string {
  const yy = String(d.getFullYear()).slice(-2);
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  return `${yy}${mm}`;
}

function formatInvoiceNumber(
  branchCode: string,
  yymm: string,
  seq: number,
): string {
  return `BM${branchCode}-${yymm}/${String(seq).padStart(4, "0")}`;
}

async function allocateInvoiceNumber(
  tx: PrismaClientLike,
  args: { branchId: string; issuedAt: Date; branchCode?: string },
): Promise<string> {
  const { branchId, issuedAt } = args;
  const yymm = periodYYMM(issuedAt);

  const branchCode = (args.branchCode || "XXX").toUpperCase();

  const seqRow = await tx.invoiceSequence.upsert({
    where: { branchId_period: { branchId, period: yymm } },
    create: { branchId, period: yymm, next: 2 },
    update: { next: { increment: 1 } },
    select: { next: true },
  });

  const seq = seqRow.next - 1;
  return formatInvoiceNumber(branchCode, yymm, seq);
}

function guessPackageType(name: string): "voucher" | "package" {
  return /voucher/i.test(name) ? "voucher" : "package";
}

export async function importTicketBuyInactiveXlsx(args: {
  xlsxBuffer: WorkbookSource;
  prisma: PrismaClientLike;
  wipeExistingSales?: boolean;
}): Promise<TicketBuyInactiveImportStats> {
  const { xlsxBuffer, prisma, wipeExistingSales } = args;

  const workbook = await loadWorkbookWithFallbackFromBuffer(xlsxBuffer);

  const sheets = workbook.worksheets.map((s) => s.name);
  const warnings: string[] = [];

  const salesSheet =
    workbook.worksheets.find((s) => /ticket|buy|sales/i.test(s.name)) ?? null;
  const inactiveSheet =
    workbook.worksheets.find((s) => /inactive/i.test(s.name)) ?? null;

  let sheetUsedForSales: string | null = salesSheet?.name ?? null;
  let sheetUsedForInactive: string | null = inactiveSheet?.name ?? null;

  // Fallback detection based on headers.
  const detectSalesSheet = (): ExcelJS.Worksheet | null => {
    for (const sheet of workbook.worksheets) {
      const header =
        findSalesHeaderRow(sheet, 40) ??
        findHeaderRowWithMarkers(sheet, ["NAME"], 40);
      if (!header) continue;
      const normalizedHeaders = new Set(Array.from(header.lookup.keys()));
      const looksLikeSale =
        normalizedHeaders.has("package") ||
        normalizedHeaders.has("ticket") ||
        normalizedHeaders.has("product") ||
        normalizedHeaders.has("final price") ||
        normalizedHeaders.has("price") ||
        normalizedHeaders.has("amount");
      if (looksLikeSale) return sheet;
    }
    return null;
  };

  const detectInactiveSheet = (): ExcelJS.Worksheet | null => {
    for (const sheet of workbook.worksheets) {
      const header = findHeaderRowWithMarkers(sheet, ["NAME"], 40);
      if (!header) continue;
      const normalizedHeaders = new Set(Array.from(header.lookup.keys()));
      const looksInactive =
        normalizedHeaders.has("inactive") || /inactive/i.test(sheet.name);
      if (looksInactive) return sheet;
    }
    return null;
  };

  const resolvedSalesSheet = salesSheet ?? detectSalesSheet();
  const resolvedInactiveSheet = inactiveSheet ?? detectInactiveSheet();
  sheetUsedForSales = resolvedSalesSheet?.name ?? sheetUsedForSales;
  sheetUsedForInactive = resolvedInactiveSheet?.name ?? sheetUsedForInactive;

  // The recap XLSX can be thousands of rows. Prisma interactive transactions default to 5s,
  // which is too low for this import. Increase it to avoid "expired transaction".
  return prisma.$transaction(
    async (tx) => {
      let branchesUpserted = 0;
      let customersUpserted = 0;
      let packagesUpserted = 0;
      let salesCreated = 0;
      let invoicesCreated = 0;
      let passesCreated = 0;
      let customersMarkedInactive = 0;
      let rowsSkipped = 0;

      const branchIdByCode = new Map<string, string>();
      const branchCodeById = new Map<string, string>();
      const packageIdByName = new Map<string, string>();
      const customerIdByKey = new Map<string, string>();

      const mergeCustomerInto = async (args: {
        intoCustomerId: string;
        fromCustomerId: string;
      }) => {
        const { intoCustomerId, fromCustomerId } = args;
        if (intoCustomerId === fromCustomerId) return;

        await tx.sale.updateMany({
          where: { customerId: fromCustomerId },
          data: { customerId: intoCustomerId },
        });
        await tx.customerPass.updateMany({
          where: { customerId: fromCustomerId },
          data: { customerId: intoCustomerId },
        });
        await tx.membership.updateMany({
          where: { customerId: fromCustomerId },
          data: { customerId: intoCustomerId },
        });
        await tx.sessionBooking.updateMany({
          where: { customerId: fromCustomerId },
          data: { customerId: intoCustomerId },
        });
        await tx.trialReservation.updateMany({
          where: { customerId: fromCustomerId },
          data: { customerId: intoCustomerId },
        });
        await tx.memberReservation.updateMany({
          where: { customerId: fromCustomerId },
          data: { customerId: intoCustomerId },
        });
        await tx.assessment.updateMany({
          where: { customerId: fromCustomerId },
          data: { customerId: intoCustomerId },
        });

        const counselingTarget = await tx.counselingResponse.findUnique({
          where: { customerId: intoCustomerId },
          select: { id: true },
        });
        if (!counselingTarget) {
          await tx.counselingResponse.updateMany({
            where: { customerId: fromCustomerId },
            data: { customerId: intoCustomerId },
          });
        } else {
          await tx.counselingResponse.deleteMany({
            where: { customerId: fromCustomerId },
          });
        }

        // Hide the duplicate from lists.
        await tx.customer.update({
          where: { id: fromCustomerId },
          data: { status: "inactive" },
          select: { id: true },
        });
      };

      if (wipeExistingSales) {
        // Only wipe sales-related tables; keep customers.
        const existingSales = await tx.sale.findMany({
          select: { id: true },
          take: 50000,
        });
        const saleIds = existingSales.map((s) => s.id);
        if (saleIds.length) {
          await tx.invoice.deleteMany({ where: { saleId: { in: saleIds } } });
          await tx.customerPass.deleteMany({
            where: { saleId: { in: saleIds } },
          });
          await tx.sale.deleteMany({ where: { id: { in: saleIds } } });
        }
      }

      const ensureBranch = async (raw: unknown): Promise<string | null> => {
        const normalized = tryNormalizeBranchCode(normalizeString(raw) ?? null);
        if (!normalized) return null;

        const cached = branchIdByCode.get(normalized);
        if (cached) return cached;

        const existing = await tx.branch.findFirst({
          where: {
            OR: [
              { code: { equals: normalized, mode: "insensitive" } },
              { name: { equals: normalized, mode: "insensitive" } },
            ],
          },
          select: { id: true, code: true, name: true },
        });
        if (existing) {
          branchIdByCode.set(normalized, existing.id);
          branchCodeById.set(
            existing.id,
            (existing.code || normalized).toUpperCase(),
          );
          return existing.id;
        }

        try {
          const created = await tx.branch.create({
            data: { name: normalized, code: normalized, status: "active" },
            select: { id: true },
          });
          branchesUpserted += 1;
          branchIdByCode.set(normalized, created.id);
          branchCodeById.set(created.id, normalized.toUpperCase());
          return created.id;
        } catch {
          const fallback = await tx.branch.findFirst({
            where: {
              OR: [
                { code: { equals: normalized, mode: "insensitive" } },
                { name: { equals: normalized, mode: "insensitive" } },
              ],
            },
            select: { id: true, code: true },
          });
          if (!fallback?.id) return null;
          branchIdByCode.set(normalized, fallback.id);
          branchCodeById.set(
            fallback.id,
            (fallback.code || normalized).toUpperCase(),
          );
          return fallback.id;
        }
      };

      const ensureCustomer = async (args: {
        fullName: string;
        phone?: string | null;
        email?: string | null;
        branchId?: string | null;
      }): Promise<string> => {
        const { fullName, phone, email, branchId } = args;
        const canonicalName = normalizeCustomerFullName(fullName);

        const key = `${branchId ?? ""}::${canonicalName.trim().toLowerCase()}`;
        const cached = customerIdByKey.get(key);
        if (cached) return cached;

        const candidates = await tx.customer.findMany({
          where: {
            branchId: branchId ?? null,
            OR: [
              { fullName: { equals: canonicalName, mode: "insensitive" } },
              {
                fullName: {
                  startsWith: `${canonicalName} (`,
                  mode: "insensitive",
                },
              },
            ],
          },
          select: {
            id: true,
            fullName: true,
            createdAt: true,
            phone: true,
            email: true,
          },
          take: 20,
        });

        const matching = candidates.filter((c) =>
          isSuffixVariantOfCanonical({
            canonicalName,
            candidateName: c.fullName,
          }),
        );

        if (matching.length) {
          const exact = matching.find(
            (c) =>
              c.fullName.trim().toLowerCase() ===
              canonicalName.trim().toLowerCase(),
          );
          const canonical =
            exact ??
            [...matching].sort(
              (a, b) => a.createdAt.getTime() - b.createdAt.getTime(),
            )[0];

          const duplicateIds = matching
            .map((c) => c.id)
            .filter((cid) => cid !== canonical.id);
          for (const dupId of duplicateIds) {
            await mergeCustomerInto({
              intoCustomerId: canonical.id,
              fromCustomerId: dupId,
            });
          }

          // Ensure stored name is canonical (no suffix) and fill missing contact info.
          await tx.customer.update({
            where: { id: canonical.id },
            data: {
              fullName: canonicalName,
              phone: canonical.phone || phone || null,
              email: canonical.email || email || null,
              branchId: branchId || null,
              status: "active",
            },
            select: { id: true },
          });

          customerIdByKey.set(key, canonical.id);
          return canonical.id;
        }

        const created = await tx.customer.create({
          data: {
            fullName: canonicalName,
            phone: phone || null,
            email: email || null,
            branchId: branchId || null,
            status: "active",
            globalStatus: "trialFree",
          },
          select: { id: true },
        });
        customersUpserted += 1;
        customerIdByKey.set(key, created.id);
        return created.id;
      };

      const ensurePackage = async (args: {
        name: string;
        basePrice: number;
      }): Promise<string> => {
        const { name, basePrice } = args;

        const cached = packageIdByName.get(name);
        if (cached) return cached;

        const existing = await tx.package.findUnique({
          where: { name },
          select: { id: true },
        });
        if (existing) {
          packageIdByName.set(name, existing.id);
          return existing.id;
        }

        const created = await tx.package.create({
          data: {
            name,
            type: guessPackageType(name),
            basePrice: Math.max(0, basePrice),
            status: "active",
          },
          select: { id: true },
        });
        packagesUpserted += 1;
        packageIdByName.set(name, created.id);
        return created.id;
      };

      const importSales = async (sheet: ExcelJS.Worksheet) => {
        // Try tolerant header detection first, then fall back to strict marker sets.
        const headerInfo =
          findSalesHeaderRow(sheet, 40) ??
          findHeaderRowWithMarkers(sheet, ["STORE", "NAME"], 40) ??
          findHeaderRowWithMarkers(sheet, ["BRANCH", "NAME"], 40) ??
          findHeaderRowWithMarkers(sheet, ["NAME", "PACKAGE"], 40) ??
          findHeaderRowWithMarkers(sheet, ["NAME", "TICKET"], 40) ??
          findHeaderRowWithMarkers(sheet, ["NAMA", "PAKET"], 40);

        if (!headerInfo) {
          warnings.push(
            `Could not find a header row in sheet "${sheet.name}" for sales import.`,
          );
          return;
        }

        const { rowNumber: headerRowNumber, lookup } = headerInfo;

        const branchCol = colOfAny(lookup, SALES_HEADER_SYNONYMS.branch);
        const nameCol = colOfAny(lookup, SALES_HEADER_SYNONYMS.name) ?? 1;
        const phoneCol = colOfAny(lookup, SALES_HEADER_SYNONYMS.phone);
        const emailCol = colOfAny(lookup, SALES_HEADER_SYNONYMS.email);
        const purchaseDateCol = colOfPreferred(
          lookup,
          [
            "buy date",
            "purchase date",
            "paid date",
            "transaction date",
            "trx date",
            "tanggal beli",
            "tgl beli",
            "join date",
          ],
          ["date", "tanggal", "tgl"],
        );

        const expiredDateCol = colOfPreferred(
          lookup,
          ["expired date", "expiry date", "expire date", "expires"],
          [],
        );
        const packageCol = colOfAny(lookup, SALES_HEADER_SYNONYMS.package);
        const basePriceCol = colOfAny(lookup, SALES_HEADER_SYNONYMS.basePrice);
        const discountCol = colOfAny(lookup, SALES_HEADER_SYNONYMS.discount);
        const finalPriceCol = colOfAny(
          lookup,
          SALES_HEADER_SYNONYMS.finalPrice,
        );
        const totalSessionCol = colOfAny(
          lookup,
          SALES_HEADER_SYNONYMS.totalSession,
        );
        const minutesSessionCol = colOfAny(
          lookup,
          SALES_HEADER_SYNONYMS.minutesSession,
        );
        const paymentMethodCol = colOfAny(
          lookup,
          SALES_HEADER_SYNONYMS.paymentMethod,
        );
        const saleTypeCol = colOfAny(lookup, SALES_HEADER_SYNONYMS.saleType);
        const notesCol = colOfAny(lookup, SALES_HEADER_SYNONYMS.notes);

        // This recap file often has no PACKAGE column; derive it from TOTAL SESSION + MINUTES SESSION.
        if (!packageCol && !totalSessionCol) {
          warnings.push(
            `Sheet "${sheet.name}" looks like sales but is missing a PACKAGE/TICKET or TOTAL SESSION column; skipping sales import from this sheet.`,
          );
          return;
        }

        for (let r = headerRowNumber + 1; r <= sheet.rowCount; r += 1) {
          const row = sheet.getRow(r);

          const rawName = normalizeString(row.getCell(nameCol).value);
          if (!rawName) continue;
          const fullName = normalizeCustomerFullName(rawName);
          if (!fullName) continue;

          // Some recap files are split per-branch (e.g. "PIK - BUY") and don't have a branch column.
          const branchRaw = branchCol
            ? row.getCell(branchCol).value
            : sheet.name;
          const branchId = await ensureBranch(branchRaw);
          if (!branchId) {
            rowsSkipped += 1;
            continue;
          }

          const branchCode = branchCodeById.get(branchId) ?? "XXX";

          const phone = phoneCol
            ? normalizeString(row.getCell(phoneCol).value)
            : null;
          const email = emailCol
            ? normalizeString(row.getCell(emailCol).value)
            : null;

          const parsedPurchaseDate = purchaseDateCol
            ? parseDate(row.getCell(purchaseDateCol).value)
            : null;
          const saleDate = parsedPurchaseDate ?? new Date();

          const expiresAt = expiredDateCol
            ? parseDate(row.getCell(expiredDateCol).value)
            : null;

          const totalSessions = totalSessionCol
            ? parseFirstInt(row.getCell(totalSessionCol).value)
            : null;
          const minutesPerSession = minutesSessionCol
            ? parseFirstInt(row.getCell(minutesSessionCol).value)
            : null;

          const packageName = packageCol
            ? normalizeString(row.getCell(packageCol).value)
            : buildPackageNameFromRecap({ totalSessions, minutesPerSession });
          if (!packageName) {
            rowsSkipped += 1;
            continue;
          }

          if (!parsedPurchaseDate) {
            warnings.push(
              `Missing purchase date for "${rawName}" (${packageName}) in sheet "${sheet.name}" row ${r}; defaulting to import time.`,
            );
          }

          const basePrice = basePriceCol
            ? toMoneyInt(row.getCell(basePriceCol).value)
            : null;
          const discount = discountCol
            ? toMoneyInt(row.getCell(discountCol).value)
            : null;
          const finalPrice = finalPriceCol
            ? toMoneyInt(row.getCell(finalPriceCol).value)
            : null;

          const inferredBase = basePrice ?? finalPrice ?? 0;
          const pkgId = await ensurePackage({
            name: packageName,
            basePrice: inferredBase,
          });

          const customerId = await ensureCustomer({
            fullName,
            phone,
            email,
            branchId,
          });

          const paymentMethod = paymentMethodCol
            ? normalizeString(row.getCell(paymentMethodCol).value)
            : null;

          const notes = notesCol
            ? normalizeString(row.getCell(notesCol).value)
            : null;

          const saleTypeRaw = saleTypeCol
            ? normalizeString(row.getCell(saleTypeCol).value)
            : null;
          const saleType = saleTypeRaw?.toLowerCase().includes("renew")
            ? "renewal"
            : "new";

          const basePriceInt = Math.max(0, inferredBase);
          const discountInt = discount != null && discount > 0 ? discount : 0;
          const finalPriceInt = Math.max(
            0,
            finalPrice ?? basePriceInt - discountInt,
          );

          const issuedAt = saleDate;
          const fallbackPass = parsePassInfoFromPackageName(
            packageName,
            saleDate,
          );
          const passInfo = {
            totalSessions: Math.max(
              1,
              totalSessions ?? fallbackPass.totalSessions,
            ),
            expiresAt: expiresAt ?? fallbackPass.expiresAt,
            isTrial: false,
          };

          // Retry invoice number allocation on unique conflicts.
          for (let attempt = 0; attempt < 3; attempt += 1) {
            try {
              const number = await allocateInvoiceNumber(
                tx as unknown as PrismaClientLike,
                {
                  branchId,
                  issuedAt,
                  branchCode,
                },
              );

              const sale = await tx.sale.create({
                data: {
                  date: saleDate,
                  branchId,
                  customerId,
                  packageId: pkgId,
                  saleType: saleType as never,
                  basePrice: basePriceInt,
                  discount: discountInt || null,
                  promoId: null,
                  finalPrice: finalPriceInt,
                  paymentStatus: "paid",
                  paymentMethod: paymentMethod || null,
                  notes: notes || null,
                  invoice: {
                    create: {
                      number,
                      issuedAt,
                    },
                  },
                },
                select: { id: true },
              });

              salesCreated += 1;
              invoicesCreated += 1;

              await tx.customerPass.create({
                data: {
                  customerId,
                  saleId: sale.id,
                  totalSessions: passInfo.totalSessions,
                  remainingSessions: passInfo.totalSessions,
                  startedAt: saleDate,
                  expiresAt: passInfo.expiresAt,
                  status:
                    passInfo.expiresAt &&
                    passInfo.expiresAt.getTime() < Date.now()
                      ? "expired"
                      : "active",
                },
                select: { id: true },
              });
              passesCreated += 1;

              await tx.customer.update({
                where: { id: customerId },
                data: {
                  branchId,
                  globalStatus: passInfo.isTrial ? "trialPaid" : "memberActive",
                },
                select: { id: true },
              });

              await recomputeCustomerGlobalStatus(
                tx as unknown as PrismaClientLike,
                customerId,
              );

              break;
            } catch (err) {
              if (attempt === 2) {
                warnings.push(
                  `Failed to create sale for "${fullName}" (${packageName}) in sheet "${sheet.name}" row ${r}: ${
                    err instanceof Error ? err.message : "Unknown error"
                  }`,
                );
                rowsSkipped += 1;
              }
            }
          }
        }
      };

      const importInactive = async (sheet: ExcelJS.Worksheet) => {
        const headerInfo =
          findHeaderRowWithMarkers(sheet, ["NAME"], 40) ??
          findHeaderRowWithMarkers(sheet, ["CUSTOMER"], 40);

        if (!headerInfo) {
          warnings.push(
            `Could not find a header row in sheet "${sheet.name}" for inactive import.`,
          );
          return;
        }

        const { rowNumber: headerRowNumber, lookup } = headerInfo;
        const colOf = (...headers: string[]) => {
          for (const h of headers) {
            const idx = lookup.get(normalizeHeaderText(h))?.[0];
            if (idx) return idx;
          }
          return undefined;
        };

        const nameCol = colOf("NAME", "CUSTOMER", "FULL NAME") ?? 1;
        const phoneCol = colOf("PHONE", "WHATSAPP", "MOBILE") ?? undefined;
        const branchCol = colOf("STORE", "BRANCH", "CABANG") ?? undefined;

        for (let r = headerRowNumber + 1; r <= sheet.rowCount; r += 1) {
          const row = sheet.getRow(r);
          const fullName = normalizeString(row.getCell(nameCol).value);
          if (!fullName) continue;
          const phone = phoneCol
            ? normalizeString(row.getCell(phoneCol).value)
            : null;
          const branchId = branchCol
            ? await ensureBranch(row.getCell(branchCol).value)
            : null;

          // Find best candidate.
          const existing = await tx.customer.findFirst({
            where: {
              fullName: { equals: fullName, mode: "insensitive" },
              ...(phone ? { phone: { equals: phone } } : {}),
            },
            select: { id: true },
          });

          const customerId = existing
            ? existing.id
            : await ensureCustomer({
                fullName,
                phone,
                branchId: branchId ?? undefined,
              });

          await tx.customer.update({
            where: { id: customerId },
            data: {
              ...(branchId ? { branchId } : {}),
              globalStatus: "memberInactive",
            },
            select: { id: true },
          });

          await recomputeCustomerGlobalStatus(
            tx as unknown as PrismaClientLike,
            customerId,
          );

          customersMarkedInactive += 1;
        }
      };

      if (resolvedSalesSheet) {
        // This recap file contains multiple branch sheets; import all BUY sheets.
        const buySheets = workbook.worksheets.filter(
          (s) => /\bbuy\b/i.test(s.name) && !/inactive/i.test(s.name),
        );

        if (buySheets.length) {
          sheetUsedForSales = buySheets.map((s) => s.name).join(", ");
          for (const sheet of buySheets) {
            await importSales(sheet);
          }
        } else {
          await importSales(resolvedSalesSheet);
        }
      } else {
        warnings.push("No sales sheet detected (by name or headers).");
      }

      if (resolvedInactiveSheet) {
        const inactiveSheets = workbook.worksheets.filter((s) =>
          /inactive/i.test(s.name),
        );
        if (inactiveSheets.length) {
          sheetUsedForInactive = inactiveSheets.map((s) => s.name).join(", ");
          for (const sheet of inactiveSheets) {
            await importInactive(sheet);
          }
        } else {
          await importInactive(resolvedInactiveSheet);
        }
      } else {
        warnings.push("No inactive sheet detected (by name or headers).");
      }

      return {
        sheets,
        sheetUsedForSales,
        sheetUsedForInactive,
        branchesUpserted,
        customersUpserted,
        packagesUpserted,
        salesCreated,
        invoicesCreated,
        passesCreated,
        customersMarkedInactive,
        rowsSkipped,
        warnings,
      };
    },
    { timeout: 10 * 60 * 1000, maxWait: 60 * 1000 },
  );
}

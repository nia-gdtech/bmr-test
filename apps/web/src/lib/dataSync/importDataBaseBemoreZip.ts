import ExcelJS from "exceljs";
import JSZip from "jszip";
import { randomUUID } from "node:crypto";
import type {
  AttendanceStatus,
  CustomerGlobalStatus,
  MembershipStatus,
  Prisma,
  PrismaClient,
  RecordStatus,
  SessionKind,
  SessionStatus,
  TrialReservationStatus,
  TrialType,
} from "@prisma/client";
import { loadWorkbookWithFallbackFromBuffer } from "@/lib/dataSync/excelLoader";

export type DataSyncImportStats = {
  branchesEnsured: number;
  customersCreated: number;
  trialReservationsCreated: number;
  membershipsCreated: number;
  classSessionsCreated: number;
  sessionBookingsCreated: number;
  businessKpiSnapshotsCreated: number;
  warnings: string[];
};

type ZipEntry = {
  originalPath: string;
  baseName: string;
  baseNameLower: string;
};

type WorkbookMatchSpec = { names?: string[]; keywords?: string[] };

function collectZipEntries(zip: JSZip): ZipEntry[] {
  const entries: ZipEntry[] = [];
  zip.forEach((relativePath, file) => {
    if (file.dir) return;
    const baseName = relativePath.split("/").pop() ?? relativePath;
    entries.push({
      originalPath: relativePath,
      baseName,
      baseNameLower: baseName.toLowerCase(),
    });
  });
  return entries;
}

function findMatchingEntries(
  entries: ZipEntry[],
  spec: WorkbookMatchSpec,
): ZipEntry[] {
  const candidateNames = (spec.names ?? []).map((n) => n.toLowerCase());
  const keywords = (spec.keywords ?? []).map((k) => k.toLowerCase());

  return entries.filter((e) => {
    const name = e.baseNameLower;
    if (candidateNames.some((c) => name === c)) return true;
    if (keywords.length > 0 && keywords.every((k) => name.includes(k)))
      return true;
    return false;
  });
}

async function loadWorkbookFromArchive(
  zip: JSZip,
  entries: ZipEntry[],
  spec: WorkbookMatchSpec,
  opts: { required?: boolean } = {},
): Promise<ExcelJS.Workbook> {
  const matches = findMatchingEntries(entries, spec);
  const required = opts.required ?? true;

  if (matches.length > 0) {
    const file = zip.file(matches[0].originalPath);
    if (file) {
      const buffer = await file.async("nodebuffer");
      return loadWorkbookWithFallbackFromBuffer(buffer);
    }
  }

  if (!required) {
    return new ExcelJS.Workbook();
  }

  const available = entries.map((e) => e.baseName).join(", ");
  throw new Error(
    `Data sync archive missing required Excel file. Expected ${JSON.stringify(spec)}. Found: ${available}`,
  );
}

async function loadWorkbooksFromArchive(
  zip: JSZip,
  entries: ZipEntry[],
  spec: WorkbookMatchSpec,
): Promise<ExcelJS.Workbook[]> {
  const matches = findMatchingEntries(entries, spec);
  const workbooks: ExcelJS.Workbook[] = [];

  for (const match of matches) {
    const file = zip.file(match.originalPath);
    if (!file) continue;
    const buffer = await file.async("nodebuffer");
    workbooks.push(await loadWorkbookWithFallbackFromBuffer(buffer));
  }

  return workbooks;
}

function normalizeHeaderText(value: unknown): string {
  if (value === null || value === undefined) return "";
  if (typeof value === "string")
    return value.replace(/\s+/g, " ").trim().toUpperCase();
  if (typeof value === "number") return String(value);
  if (value instanceof Date) return value.toISOString();

  if (typeof value === "object") {
    const v = value as Record<string, unknown>;
    if (typeof v.text === "string") return normalizeHeaderText(v.text);
    if (Array.isArray(v.richText)) {
      const parts = v.richText
        .map((r) => {
          if (!r || typeof r !== "object") return "";
          const text = (r as Record<string, unknown>).text;
          return typeof text === "string" ? text : "";
        })
        .filter(Boolean);
      return parts.join(" ").replace(/\s+/g, " ").trim().toUpperCase();
    }
  }

  return String(value).replace(/\s+/g, " ").trim().toUpperCase();
}

function buildHeaderLookup(row: ExcelJS.Row): Map<string, number[]> {
  const lookup = new Map<string, number[]>();
  row.eachCell({ includeEmpty: true }, (cell, colNumber) => {
    const header = normalizeHeaderText(cell.value);
    if (!header) return;
    const current = lookup.get(header) ?? [];
    current.push(colNumber);
    lookup.set(header, current);
  });
  return lookup;
}

function findHeaderRowWithMarkers(
  sheet: ExcelJS.Worksheet,
  markers: string[],
): { rowNumber: number; lookup: Map<string, number[]> } | null {
  const normalizedMarkers = markers.map((m) => normalizeHeaderText(m));
  for (let rowNumber = 1; rowNumber <= sheet.rowCount; rowNumber += 1) {
    const row = sheet.getRow(rowNumber);
    const lookup = buildHeaderLookup(row);
    const available = new Set(lookup.keys());
    const ok = normalizedMarkers.every((m) => !m || available.has(m));
    if (ok) return { rowNumber, lookup };
  }
  return null;
}

function normalizeString(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  if (typeof value === "string") {
    const trimmed = value.trim();
    return trimmed ? trimmed : null;
  }
  if (typeof value === "number") return String(value);
  if (value instanceof Date) return value.toISOString();

  if (typeof value === "object") {
    const v = value as Record<string, unknown>;
    if (typeof v.text === "string") return normalizeString(v.text);
    if (Array.isArray(v.richText)) {
      const combined = v.richText
        .map((r) => {
          if (!r || typeof r !== "object") return "";
          const text = (r as Record<string, unknown>).text;
          return typeof text === "string" ? text : "";
        })
        .join(" ");
      return normalizeString(combined);
    }
    if ("result" in v) return normalizeString(v.result);
  }

  const s = String(value).trim();
  return s ? s : null;
}

const EXCEL_SERIAL_EPOCH = new Date(Date.UTC(1899, 11, 30));

function isSaneYear(year: number): boolean {
  // Data in BeMore exports should be in modern years.
  // Guard against Excel/date parsing glitches that produce years like 20205.
  return year >= 1900 && year <= 2100;
}

function excelSerialToDate(serial: number): Date {
  const milliseconds = Math.round(serial * 24 * 60 * 60 * 1000);
  return new Date(EXCEL_SERIAL_EPOCH.getTime() + milliseconds);
}

function normalizeDateOnly(value: unknown): string | null {
  if (value === null || value === undefined) return null;

  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) return null;
    const y = value.getFullYear();
    if (!isSaneYear(y)) return null;
    const m = String(value.getMonth() + 1).padStart(2, "0");
    const d = String(value.getDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
  }

  if (typeof value === "number") {
    const d = excelSerialToDate(value);
    if (Number.isNaN(d.getTime())) return null;
    const y = d.getUTCFullYear();
    if (!isSaneYear(y)) return null;
    const m = String(d.getUTCMonth() + 1).padStart(2, "0");
    const day = String(d.getUTCDate()).padStart(2, "0");
    return `${y}-${m}-${day}`;
  }

  const s = normalizeString(value);
  if (!s) return null;

  // Common formats: YYYY-MM-DD or DD/MM/YYYY
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;

  const d = new Date(s);
  if (!Number.isNaN(d.getTime())) {
    const y = d.getFullYear();
    if (!isSaneYear(y)) return null;
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    return `${y}-${m}-${day}`;
  }

  const dmY = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})$/);
  if (dmY) {
    const day = Number(dmY[1]);
    const month = Number(dmY[2]);
    let year = Number(dmY[3]);
    if (year < 100) year += 2000;
    if (!isSaneYear(year)) return null;
    if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
    }
  }

  return null;
}

function parseTimeOnlyHHMM(value: unknown): string | null {
  if (value === null || value === undefined) return null;

  // Excel often stores times as either Date objects or numbers (fraction of a day).
  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) return null;
    // Treat as an Excel serial (timezone-agnostic): use UTC components.
    const hh = Math.max(0, Math.min(23, value.getUTCHours()));
    const mm = Math.max(0, Math.min(59, value.getUTCMinutes()));
    return `${String(hh).padStart(2, "0")}:${String(mm).padStart(2, "0")}`;
  }

  if (typeof value === "number" && Number.isFinite(value)) {
    // If it's a pure time-of-day, Excel stores it as a fraction between 0..1.
    if (value >= 0 && value < 1) {
      const totalMinutes = Math.round(value * 24 * 60);
      const hh = Math.max(0, Math.min(23, Math.floor(totalMinutes / 60)));
      const mm = Math.max(0, Math.min(59, totalMinutes % 60));
      return `${String(hh).padStart(2, "0")}:${String(mm).padStart(2, "0")}`;
    }

    // Otherwise treat it as an Excel serial date/time.
    const d = excelSerialToDate(value);
    if (!Number.isNaN(d.getTime())) {
      const hh = Math.max(0, Math.min(23, d.getUTCHours()));
      const mm = Math.max(0, Math.min(59, d.getUTCMinutes()));
      return `${String(hh).padStart(2, "0")}:${String(mm).padStart(2, "0")}`;
    }
  }

  const s = normalizeString(value);
  if (!s) return null;
  const match = s.match(/^(\d{1,2}):(\d{2})/);
  if (!match) return null;
  const hh = Math.max(0, Math.min(23, Number(match[1])));
  const mm = Math.max(0, Math.min(59, Number(match[2])));
  return `${String(hh).padStart(2, "0")}:${String(mm).padStart(2, "0")}`;
}

function toDateOnly(dateStr: string): Date {
  const [y, m, d] = dateStr.split("-").map((p) => Number(p));
  const date = new Date(y, (m ?? 1) - 1, d ?? 1);
  date.setHours(0, 0, 0, 0);
  return date;
}

function toTimeOnly(hhmm: string): Date {
  const [hh, mm] = hhmm.split(":").map((p) => Number(p));
  return new Date(1970, 0, 1, hh || 0, mm || 0, 0, 0);
}

function addMinutesToTimeOnly(time: Date, minutesToAdd: number): Date {
  return new Date(time.getTime() + minutesToAdd * 60 * 1000);
}

function canonicalBranchName(raw: string | null): string | null {
  const s = (raw ?? "").trim();
  if (!s) return null;
  const upper = s.toUpperCase();
  if (upper === "KG" || upper.includes("KELAPA")) return "Kelapa Gading";
  if (upper === "PIK" || upper.includes("PIK")) return "PIK";
  if (upper === "PI" || upper.includes("PONDOK")) return "Pondok Indah";
  return s;
}

function coerceTrialType(raw: string | null): TrialType {
  const s = (raw ?? "").toLowerCase();
  if (s.includes("paid")) return "paid";
  return "free";
}

function coerceTrialStatus(raw: string | null): TrialReservationStatus {
  const s = (raw ?? "").toLowerCase();
  if (s.includes("done") || s.includes("completed")) return "done";
  if (s.includes("no show") || s.includes("noshow")) return "noShow";
  if (s.includes("cancel")) return "canceled";
  if (s.includes("resched")) return "rescheduled";
  return "scheduled";
}

function coerceSessionKind(raw: string | null): SessionKind {
  const s = (raw ?? "").toLowerCase();
  if (s.includes("free trial")) return "freeTrial";
  if (s.includes("paid trial")) return "paidTrial";
  if (s.includes("group")) return "groupSession";
  return "paidSession";
}

function coerceSessionStatus(raw: string | null): SessionStatus {
  const s = (raw ?? "").toLowerCase();
  if (s.includes("confirmed")) return "confirmed";
  if (s.includes("done") || s.includes("completed")) return "done";
  if (s.includes("cancel")) return "canceled";
  return "scheduled";
}

function parseBookingCellBlocks(text: string): Array<{
  kind: SessionKind;
  status: SessionStatus;
  members: string[];
  notes: string[];
}> {
  const cleaned = text.replace(/\r\n/g, "\n").trim();
  if (!cleaned) return [];

  const blocks = cleaned
    .split(/\n{2,}/g)
    .map((b) => b.trim())
    .filter(Boolean);

  return blocks.map((block) => {
    const lines = block
      .split(/\n/g)
      .map((l) => l.trim())
      .filter(Boolean);

    const header = lines[0] ?? "";
    const [typePart, statusPart] = header.split("-").map((p) => p.trim());
    const kind = coerceSessionKind(typePart || header);
    const status = coerceSessionStatus(statusPart || "");

    const members: string[] = [];
    const notes: string[] = [];

    for (const line of lines.slice(1)) {
      const memberMatch = line.match(/^member\s*:\s*(.+)$/i);
      if (memberMatch) {
        const rawName = memberMatch[1].trim();
        const name = rawName.replace(/\s*\[[^\]]+\]\s*$/, "").trim();
        if (name) members.push(name);
        continue;
      }
      const noteMatch = line.match(/^note\s*:\s*(.+)$/i);
      if (noteMatch) {
        const note = noteMatch[1].trim();
        if (note) notes.push(note);
        continue;
      }
    }

    const uniqueMembers = Array.from(
      new Set(members.map((m) => m.trim()).filter(Boolean)),
    );
    return { kind, status, members: uniqueMembers, notes };
  });
}

export async function importDataBaseBemoreZip(params: {
  zipBuffer: Buffer;
  prisma: PrismaClient;
  wipeExisting?: boolean;
}): Promise<DataSyncImportStats> {
  const wipeExisting = params.wipeExisting ?? true;

  const zip = await JSZip.loadAsync(params.zipBuffer);
  const entries = collectZipEntries(zip);

  const warnings: string[] = [];

  const trialWorkbook = await loadWorkbookFromArchive(zip, entries, {
    keywords: ["trial", "reservation"],
  });

  const bookingWorkbooks = await loadWorkbooksFromArchive(zip, entries, {
    keywords: ["booking", "list"],
  });

  const membershipWorkbook = await loadWorkbookFromArchive(zip, entries, {
    keywords: ["ticket", "inactive"],
  });

  const managementWorkbook = await loadWorkbookFromArchive(zip, entries, {
    keywords: ["management", "sheets"],
  });

  // ── Parse Excel into normalized in-memory records ──────────────────────────

  const branchNameSet = new Set<string>();

  const customers: Array<{
    id: string;
    fullName: string;
    branchName: string | null;
    phone: string | null;
    gender: string | null;
    age: number | null;
  }> = [];
  const customerKeyToId = new Map<string, string>();

  const ensureCustomer = (seed: {
    fullName: string;
    branchName: string | null;
    phone?: string | null;
    gender?: string | null;
    age?: number | null;
  }) => {
    const fullName = seed.fullName.trim();
    const branchName = seed.branchName;
    const key = `${(branchName ?? "").toLowerCase()}::${fullName.toLowerCase()}`;
    const existing = customerKeyToId.get(key);
    if (existing) return existing;

    const id = randomUUID();
    customerKeyToId.set(key, id);
    customers.push({
      id,
      fullName,
      branchName,
      phone: seed.phone ?? null,
      gender: seed.gender ?? null,
      age: seed.age ?? null,
    });
    if (branchName) branchNameSet.add(branchName);
    return id;
  };

  const trialReservations: Array<{
    branchName: string | null;
    trainerName: string | null;
    create: Prisma.TrialReservationCreateManyInput;
  }> = [];

  const trainerSeeds = new Map<string, Set<string>>();
  const noteTrainer = (
    branchName: string | null,
    trainerName: string | null,
  ) => {
    const b = branchName?.trim();
    const n = trainerName?.trim();
    if (!b || !n) return;
    const key = b.toLowerCase();
    if (!trainerSeeds.has(key)) trainerSeeds.set(key, new Set());
    trainerSeeds.get(key)?.add(n);
  };

  trialWorkbook.worksheets.forEach((sheet) => {
    if (sheet.rowCount === 0) return;

    const headerInfo = findHeaderRowWithMarkers(sheet, [
      "TRAINER",
      "DATE (IN)",
      "NAME",
    ]);
    if (!headerInfo) return;

    const { rowNumber: headerRowNumber, lookup } = headerInfo;

    const colOf = (...headers: string[]) => {
      for (const h of headers) {
        const idx = lookup.get(normalizeHeaderText(h))?.[0];
        if (idx) return idx;
      }
      return undefined;
    };

    const intakeCol = colOf("DATE (IN)");
    const nameCol = colOf("NAME");
    if (!intakeCol || !nameCol) return;

    const trainerCol = colOf("TRAINER");

    const branchGuess = (() => {
      const parts = sheet.name
        .split("-")
        .map((p) => p.trim())
        .filter(Boolean);
      const maybe = parts[parts.length - 1] ?? "";
      return (
        canonicalBranchName(maybe) ?? canonicalBranchName(sheet.name) ?? null
      );
    })();

    for (
      let rowNumber = headerRowNumber + 1;
      rowNumber <= sheet.rowCount;
      rowNumber += 1
    ) {
      const row = sheet.getRow(rowNumber);
      const intakeDate = normalizeDateOnly(row.getCell(intakeCol).value);
      const fullName = normalizeString(row.getCell(nameCol).value);
      if (!intakeDate || !fullName) continue;

      const whatsapp =
        normalizeString(
          row.getCell(colOf("WHATSAPP", "WHATSAPP NUMBER") ?? 0).value,
        ) ?? null;
      const ageValue = row.getCell(colOf("AGE") ?? 0).value;
      const ageRaw =
        typeof ageValue === "number"
          ? ageValue
          : Number(normalizeString(ageValue) ?? "");
      const age = Number.isFinite(ageRaw)
        ? Math.max(0, Math.round(ageRaw))
        : null;
      const gender =
        normalizeString(row.getCell(colOf("GENDER") ?? 0).value) ?? null;
      const statusText =
        normalizeString(row.getCell(colOf("STATUS") ?? 0).value) ?? null;
      const trialTypeText =
        normalizeString(row.getCell(colOf("TRIAL") ?? 0).value) ?? null;

      const trainerName = trainerCol
        ? (normalizeString(row.getCell(trainerCol).value) ?? null)
        : null;

      const trialDate = normalizeDateOnly(
        row.getCell(colOf("DATE") ?? 0).value,
      );
      const trialTime = parseTimeOnlyHHMM(
        row.getCell(colOf("TIME") ?? 0).value,
      );
      const trialAt = (() => {
        if (!trialDate) return null;
        const [y, m, d] = trialDate.split("-").map((p) => Number(p));
        if (!Number.isFinite(y) || !Number.isFinite(m) || !Number.isFinite(d))
          return null;
        const [hh, mm] = trialTime
          ? trialTime.split(":").map((p) => Number(p))
          : [0, 0];
        const dt = new Date(y, (m ?? 1) - 1, d ?? 1, hh || 0, mm || 0, 0, 0);
        if (Number.isNaN(dt.getTime())) return null;
        return dt;
      })();

      const branchName = branchGuess;
      const customerId = ensureCustomer({
        fullName,
        branchName,
        phone: whatsapp,
        gender,
        age,
      });

      noteTrainer(branchName, trainerName);

      trialReservations.push({
        branchName,
        trainerName,
        create: {
          id: randomUUID(),
          bookingDate: toDateOnly(intakeDate),
          whatsapp,
          fullName,
          age,
          gender,
          branchId: "", // resolved in txn
          trialAt,
          trialType: coerceTrialType(trialTypeText) satisfies TrialType,
          whyBooking: null,
          status: coerceTrialStatus(
            statusText,
          ) satisfies TrialReservationStatus,
          notes: null,
          trainerId: null, // resolved in txn
          customerId,
          createdAt: new Date(),
          updatedAt: new Date(),
        },
      });

      if (branchName) branchNameSet.add(branchName);
    }
  });

  const memberships: Array<{
    branchName: string | null;
    create: Prisma.MembershipCreateManyInput;
  }> = [];

  membershipWorkbook.worksheets.forEach((sheet) => {
    if (sheet.rowCount < 2) return;

    const branchName = (() => {
      const prefix = sheet.name.split("-")[0]?.trim() ?? sheet.name;
      return (
        canonicalBranchName(prefix) ?? canonicalBranchName(sheet.name) ?? null
      );
    })();

    const isInactiveSheet = sheet.name.toUpperCase().includes("INACTIVE");

    // Try to detect header row; fallback to row 1.
    const headerInfo = findHeaderRowWithMarkers(sheet, ["NAME", "JOIN DATE"]);
    const headerRow = headerInfo?.rowNumber ?? 1;
    const lookup = buildHeaderLookup(sheet.getRow(headerRow));

    const colOf = (...headers: string[]) => {
      for (const h of headers) {
        const idx = lookup.get(normalizeHeaderText(h))?.[0];
        if (idx) return idx;
      }
      return undefined;
    };

    const nameCol = colOf("NAME") ?? 2;
    const joinCol = colOf("JOIN DATE") ?? (isInactiveSheet ? 3 : 4);
    const endCol = colOf("EXPIRED DATE") ?? (isInactiveSheet ? 4 : 5);
    const statusCol = colOf("STATUS") ?? (isInactiveSheet ? 11 : 14);
    const notesCol =
      colOf("NOTES", "NOTES/REASON") ?? (isInactiveSheet ? 12 : 15);

    for (
      let rowNumber = headerRow + 1;
      rowNumber <= sheet.rowCount;
      rowNumber += 1
    ) {
      const row = sheet.getRow(rowNumber);
      const fullName = normalizeString(row.getCell(nameCol).value);
      if (!fullName) continue;

      const joinDateStr = normalizeDateOnly(row.getCell(joinCol).value);
      const endDateStr = normalizeDateOnly(row.getCell(endCol).value);
      const statusText = normalizeString(row.getCell(statusCol).value) ?? null;
      const notes = normalizeString(row.getCell(notesCol).value) ?? null;

      const customerId = ensureCustomer({ fullName, branchName });

      const status = (() => {
        const s = (statusText ?? "").toLowerCase();
        if (isInactiveSheet) return "inactive";
        if (s.includes("withdraw") || s.includes("non renew"))
          return "withdrawn";
        if (s.includes("not renew")) return "notRenewed";
        if (s.includes("inactive")) return "inactive";
        return "active";
      })();

      memberships.push({
        branchName,
        create: {
          id: randomUUID(),
          customerId,
          branchId: "", // resolved in txn
          status: status satisfies MembershipStatus,
          startedAt: joinDateStr ? toDateOnly(joinDateStr) : new Date(),
          endedAt: endDateStr ? toDateOnly(endDateStr) : null,
          notes,
          createdAt: new Date(),
          updatedAt: new Date(),
        },
      });

      if (branchName) branchNameSet.add(branchName);
    }
  });

  const classSessions: Array<{
    branchName: string | null;
    trainerName: string | null;
    create: Prisma.ClassSessionCreateManyInput;
  }> = [];
  const sessionBookings: Prisma.SessionBookingCreateManyInput[] = [];
  const sessionBookingKeys = new Set<string>();

  const parseBookingWorkbook = (workbook: ExcelJS.Workbook) => {
    workbook.worksheets.forEach((sheet) => {
      if (sheet.rowCount === 0) return;

      // Find the header row that contains DATE + time columns
      let headerRowNumber: number | null = null;
      for (let r = 1; r <= sheet.rowCount; r += 1) {
        const v = normalizeHeaderText(sheet.getRow(r).getCell(1).value);
        if (v === "DATE") {
          headerRowNumber = r;
          break;
        }
      }
      if (!headerRowNumber) return;

      const headerRow = sheet.getRow(headerRowNumber);
      const timeColumns: Array<{ col: number; hhmm: string }> = [];
      for (let c = 2; c <= sheet.columnCount; c += 1) {
        const hhmm = parseTimeOnlyHHMM(headerRow.getCell(c).value);
        if (hhmm) {
          timeColumns.push({ col: c, hhmm });
        }
      }
      if (timeColumns.length === 0) return;

      const branchName = canonicalBranchName(sheet.name) ?? null;
      if (branchName) branchNameSet.add(branchName);

      let currentDate: string | null = null;

      for (let r = headerRowNumber + 1; r <= sheet.rowCount; r += 1) {
        const row = sheet.getRow(r);
        const first = row.getCell(1).value;

        const asDate = normalizeDateOnly(first);
        if (asDate) {
          currentDate = asDate;
          continue;
        }

        const trainerName = normalizeString(first);
        if (!trainerName) continue;
        if (!currentDate) continue;

        noteTrainer(branchName, trainerName);

        for (const { col, hhmm } of timeColumns) {
          const cellText = normalizeString(row.getCell(col).value);
          if (!cellText) continue;

          const blocks = parseBookingCellBlocks(cellText);
          for (const block of blocks) {
            const sessionId = randomUUID();
            const date = toDateOnly(currentDate);
            const startTime = toTimeOnly(hhmm);
            const endTime = addMinutesToTimeOnly(startTime, 60);

            const notes = block.notes.length ? block.notes.join("\n") : null;
            const title = `${trainerName} (${block.kind})`;

            classSessions.push({
              branchName,
              trainerName,
              create: {
                id: sessionId,
                title,
                branchId: "", // resolved in txn
                roomId: null,
                trainerId: null, // resolved in txn
                date,
                startTime,
                endTime,
                capacity: Math.max(20, block.members.length || 0),
                kind: block.kind satisfies SessionKind,
                groupName: null,
                status: block.status satisfies SessionStatus,
                onTimeStart: null,
                notes,
                createdAt: new Date(),
                updatedAt: new Date(),
              },
            });

            for (const memberName of block.members) {
              const customerId = ensureCustomer({
                fullName: memberName,
                branchName,
              });
              const bookingKey = `${sessionId}::${customerId}`;
              if (sessionBookingKeys.has(bookingKey)) continue;
              sessionBookingKeys.add(bookingKey);

              sessionBookings.push({
                id: randomUUID(),
                sessionId,
                customerId,
                status:
                  block.status === "done"
                    ? ("attended" satisfies AttendanceStatus)
                    : block.status === "canceled"
                      ? ("canceled" satisfies AttendanceStatus)
                      : ("registered" satisfies AttendanceStatus),
                checkedInAt: null,
                notes: null,
                createdAt: new Date(),
                updatedAt: new Date(),
              });
            }
          }
        }
      }
    });
  };

  bookingWorkbooks.forEach(parseBookingWorkbook);

  // Only synthesize sessions from trials when the booking grid yields none.
  // When booking list exists, it is the source of truth for schedules.
  if (classSessions.length === 0 && sessionBookings.length === 0) {
    const mapTrialToSessionKind = (trialType: TrialType): SessionKind =>
      trialType === "paid" ? "paidTrial" : "freeTrial";

    const mapTrialToSessionStatus = (
      status: TrialReservationStatus,
    ): SessionStatus => {
      if (status === "done") return "done";
      if (status === "canceled" || status === "noShow") return "canceled";
      return "scheduled";
    };

    const mapTrialToAttendanceStatus = (
      status: TrialReservationStatus,
    ): AttendanceStatus => {
      if (status === "done") return "attended";
      if (status === "noShow") return "noShow";
      if (status === "canceled") return "canceled";
      return "registered";
    };

    for (const t of trialReservations) {
      const trialAtValue = t.create.trialAt;
      const customerId = t.create.customerId;
      if (!trialAtValue || !customerId) continue;

      const trialAt =
        typeof trialAtValue === "string"
          ? new Date(trialAtValue)
          : trialAtValue;
      if (Number.isNaN(trialAt.getTime())) continue;

      const sessionId = randomUUID();
      const date = new Date(
        trialAt.getFullYear(),
        trialAt.getMonth(),
        trialAt.getDate(),
      );
      date.setHours(0, 0, 0, 0);

      const startTime = new Date(
        1970,
        0,
        1,
        trialAt.getHours(),
        trialAt.getMinutes(),
        0,
        0,
      );
      const endTime = addMinutesToTimeOnly(startTime, 60);

      classSessions.push({
        branchName: t.branchName,
        trainerName: t.trainerName,
        create: {
          id: sessionId,
          title: `Trial: ${t.create.fullName}`,
          branchId: "", // resolved in txn
          roomId: null,
          trainerId: null, // resolved in txn
          date,
          startTime,
          endTime,
          capacity: 1,
          kind: mapTrialToSessionKind(t.create.trialType ?? "free"),
          groupName: null,
          status: mapTrialToSessionStatus(t.create.status ?? "scheduled"),
          onTimeStart: null,
          notes: null,
          createdAt: new Date(),
          updatedAt: new Date(),
        },
      });

      const bookingKey = `${sessionId}::${customerId}`;
      if (!sessionBookingKeys.has(bookingKey)) {
        sessionBookingKeys.add(bookingKey);
        sessionBookings.push({
          id: randomUUID(),
          sessionId,
          customerId,
          status: mapTrialToAttendanceStatus(t.create.status ?? "scheduled"),
          checkedInAt: null,
          notes: null,
          createdAt: new Date(),
          updatedAt: new Date(),
        });
      }
    }
  }

  const businessKpis: Array<{
    branchName: string;
    create: Prisma.BusinessKpiSnapshotCreateManyInput;
  }> = [];

  managementWorkbook.worksheets.forEach((sheet) => {
    const headerInfo = findHeaderRowWithMarkers(sheet, ["STORE", "PERIOD"]);
    if (!headerInfo) return;

    const { rowNumber: headerRowNumber, lookup } = headerInfo;
    const colOf = (...headers: string[]) => {
      for (const h of headers) {
        const idx = lookup.get(normalizeHeaderText(h))?.[0];
        if (idx) return idx;
      }
      return undefined;
    };

    const storeCol = colOf("STORE") ?? 1;
    const periodCol = colOf("PERIOD") ?? 2;
    const trialCol = colOf("TRIAL BOOKING") ?? 4;
    const ticketBuyersCol = colOf("TICKET BUYERS") ?? 5;
    const ticketBuyRateCol = colOf("TICKET BUY RATE") ?? 6;
    const membershipCol = colOf("MEMBERSHIP") ?? 7;
    const sessionsCol = colOf("SESSION") ?? 8;
    const withdrawalsCol = colOf("WITHDRAWALS") ?? 9;
    const avgVisitsCol = colOf("AVERAGE VISITS/MONTH") ?? 10;
    const customerUnitCol = colOf("CUSTOMER UNIT PRICE") ?? 11;
    const oneSessionCol = colOf("ONE-SESSION UNIT PRICE") ?? 12;

    for (
      let rowNumber = headerRowNumber + 1;
      rowNumber <= sheet.rowCount;
      rowNumber += 1
    ) {
      const row = sheet.getRow(rowNumber);
      const storeRaw = normalizeString(row.getCell(storeCol).value);
      const branchName =
        canonicalBranchName(storeRaw) ??
        canonicalBranchName(sheet.name) ??
        null;
      const periodDate = normalizeDateOnly(row.getCell(periodCol).value);
      if (!branchName || !periodDate) continue;

      const period = periodDate.slice(0, 7); // YYYY-MM
      branchNameSet.add(branchName);

      const toInt = (v: unknown) => {
        const n = typeof v === "number" ? v : Number(normalizeString(v) ?? "");
        return Number.isFinite(n) ? Math.max(0, Math.round(n)) : 0;
      };
      const toFloat = (v: unknown) => {
        const n = typeof v === "number" ? v : Number(normalizeString(v) ?? "");
        return Number.isFinite(n) ? Number(n) : null;
      };

      const trialDone = toInt(row.getCell(trialCol).value);
      const ticketBuyersNew = toInt(row.getCell(ticketBuyersCol).value);
      const activeMembers = toInt(row.getCell(membershipCol).value);
      const conductHours = toInt(row.getCell(sessionsCol).value);
      const withdrawalsNotRenewed = toInt(row.getCell(withdrawalsCol).value);

      businessKpis.push({
        branchName,
        create: {
          id: randomUUID(),
          branchId: null, // resolved in txn
          period,
          trialDone,
          ticketBuyersNew,
          ticketBuyersRenew: 0,
          activeMembers,
          conductHours,
          withdrawalsNotRenewed,
          totalSalesAmount: 0,
          ticketBuyRateNew: toFloat(row.getCell(ticketBuyRateCol).value),
          averageVisitsPerMonth: toFloat(row.getCell(avgVisitsCol).value),
          customerUnitPrice: toFloat(row.getCell(customerUnitCol).value),
          oneSessionUnitPrice: toFloat(row.getCell(oneSessionCol).value),
          createdAt: new Date(),
          updatedAt: new Date(),
        },
      });
    }
  });

  // ── Write to DB ───────────────────────────────────────────────────────────

  const stats = await params.prisma.$transaction(
    async (tx: Prisma.TransactionClient) => {
      if (wipeExisting) {
        // Order matters due to FK constraints.
        await tx.sessionBooking.deleteMany();
        await tx.classSession.deleteMany();
        await tx.trainerAvailability.deleteMany();

        await tx.trialReservation.deleteMany();
        await tx.memberReservation.deleteMany();
        await tx.membership.deleteMany();

        await tx.customerPass.deleteMany();
        await tx.invoice.deleteMany();
        await tx.sale.deleteMany();

        await tx.counselingResponse.deleteMany();
        await tx.assessmentItem.deleteMany();
        await tx.assessment.deleteMany();

        await tx.businessKpiTarget.deleteMany();
        await tx.businessKpiSnapshot.deleteMany();
        await tx.kpiSnapshot.deleteMany();

        await tx.customer.deleteMany();
      }

      const branchNameToId = new Map<string, string>();
      let branchesEnsured = 0;

      for (const branchName of Array.from(branchNameSet.values())) {
        const existing = await tx.branch.findUnique({
          where: { name: branchName },
          select: { id: true },
        });
        const row = await tx.branch.upsert({
          where: { name: branchName },
          create: { name: branchName, status: "active" },
          update: { status: "active" },
          select: { id: true },
        });
        branchNameToId.set(branchName, row.id);
        if (!existing) branchesEnsured += 1;
      }

      // Map branch placeholders
      const resolveBranchId = (branchName: string | null): string | null => {
        if (!branchName) return null;
        return branchNameToId.get(branchName) ?? null;
      };

      const trainerKeyToId = new Map<string, string>();
      const resolveTrainerId = (
        branchName: string | null,
        trainerName: string | null,
      ): string | null => {
        if (!trainerName) return null;
        const branchId = resolveBranchId(branchName);
        if (!branchId) return null;
        const key = `${branchId}::${trainerName.toLowerCase()}`;
        return trainerKeyToId.get(key) ?? null;
      };

      // Ensure trainer employees exist for any trainer names encountered.
      for (const [branchKey, names] of Array.from(trainerSeeds.entries())) {
        const branchName =
          Array.from(branchNameToId.keys()).find(
            (b) => b.toLowerCase() === branchKey,
          ) ?? null;
        const branchId = resolveBranchId(branchName);
        if (!branchId) continue;

        for (const name of Array.from(names.values())) {
          const key = `${branchId}::${name.toLowerCase()}`;
          if (trainerKeyToId.has(key)) continue;

          const existing = await tx.employee.findFirst({
            where: { branchId, name, roleLabel: "Trainer", status: "active" },
            select: { id: true },
          });

          const row =
            existing ??
            (await tx.employee.create({
              data: {
                name,
                branchId,
                roleLabel: "Trainer",
                status: "active",
                address: null,
                phone: null,
                email: null,
                ktp: null,
                npwp: null,
                birthDate: null,
                emergencyName: null,
                emergencyPhone: null,
                bankAccountNumber: null,
                bankName: null,
              },
              select: { id: true },
            }));

          trainerKeyToId.set(key, row.id);
        }
      }

      const customerRows: Prisma.CustomerCreateManyInput[] = customers.map(
        (c) => ({
          id: c.id,
          fullName: c.fullName,
          phone: c.phone,
          email: null,
          dateOfBirth: c.age
            ? new Date(new Date().getFullYear() - c.age, 0, 1)
            : null,
          gender: c.gender,
          address: null,
          branchId: resolveBranchId(c.branchName),
          status: "active" satisfies RecordStatus,
          globalStatus: "trialFree" satisfies CustomerGlobalStatus,
          createdAt: new Date(),
          updatedAt: new Date(),
        }),
      );

      await tx.customer.createMany({ data: customerRows });

      const resolvedTrials: Prisma.TrialReservationCreateManyInput[] =
        trialReservations.map((t) => ({
          ...t.create,
          branchId: resolveBranchId(t.branchName),
          trainerId: resolveTrainerId(t.branchName, t.trainerName),
        }));

      const resolvedMemberships: Prisma.MembershipCreateManyInput[] =
        memberships.map((m) => ({
          ...m.create,
          branchId: resolveBranchId(m.branchName),
        }));

      const defaultBranchId =
        resolveBranchId("PIK") ??
        resolveBranchId("Kelapa Gading") ??
        resolveBranchId("Pondok Indah") ??
        branchNameToId.values().next().value ??
        null;

      const resolvedSessions: Prisma.ClassSessionCreateManyInput[] =
        classSessions
          .map<Prisma.ClassSessionCreateManyInput | null>((s) => {
            const branchId = resolveBranchId(s.branchName) ?? defaultBranchId;
            if (!branchId) return null;
            const trainerId =
              resolveTrainerId(s.branchName, s.trainerName) ?? null;
            return {
              ...s.create,
              branchId,
              trainerId,
            };
          })
          .filter((s): s is Prisma.ClassSessionCreateManyInput => s !== null);

      const resolvedBusinessKpis: Prisma.BusinessKpiSnapshotCreateManyInput[] =
        businessKpis.map((k) => ({
          ...k.create,
          branchId: resolveBranchId(k.branchName),
        }));

      await tx.trialReservation.createMany({ data: resolvedTrials });
      await tx.membership.createMany({ data: resolvedMemberships });
      await tx.classSession.createMany({ data: resolvedSessions });
      await tx.sessionBooking.createMany({
        data: sessionBookings,
        skipDuplicates: true,
      });
      await tx.businessKpiSnapshot.createMany({
        data: resolvedBusinessKpis,
        skipDuplicates: true,
      });

      return {
        branchesEnsured,
        customersCreated: customerRows.length,
        trialReservationsCreated: resolvedTrials.length,
        membershipsCreated: resolvedMemberships.length,
        classSessionsCreated: resolvedSessions.length,
        sessionBookingsCreated: sessionBookings.length,
        businessKpiSnapshotsCreated: resolvedBusinessKpis.length,
        warnings,
      } satisfies DataSyncImportStats;
    },
  );

  return stats;
}

import JSZip from "jszip";
import { randomUUID } from "node:crypto";
import type { Prisma, RecordStatus } from "@prisma/client";

export type PrismaTsvImportStats = {
  filesProcessed: string[];
  branchesUpserted: number;
  customersInserted: number;
  trialReservationsInserted: number;
  membershipsInserted: number;
  classSessionsInserted: number;
  sessionBookingsInserted: number;
  businessKpiSnapshotsInserted: number;
  warnings: string[];
};

type TsvTable = { headers: string[]; rows: string[][] };

type TransactionalPrisma = {
  $transaction: <T>(
    fn: (tx: Prisma.TransactionClient) => Promise<T>,
  ) => Promise<T>;
};

type TxClient = Prisma.TransactionClient;

function collectZipTextFiles(
  zip: JSZip,
): Array<{ path: string; baseNameLower: string }> {
  const out: Array<{ path: string; baseNameLower: string }> = [];
  zip.forEach((relativePath, file) => {
    if (file.dir) return;
    if (!relativePath.toLowerCase().endsWith(".tsv")) return;
    const baseName = relativePath.split("/").pop() ?? relativePath;
    out.push({ path: relativePath, baseNameLower: baseName.toLowerCase() });
  });
  return out;
}

function parseTsv(text: string): TsvTable {
  const lines = text
    .replace(/\r\n/g, "\n")
    .replace(/\r/g, "\n")
    .split("\n")
    .filter((l) => l.trim().length > 0);

  if (lines.length === 0) return { headers: [], rows: [] };

  const headers = lines[0].split("\t").map((h) => h.trim());
  const rows = lines.slice(1).map((line) => line.split("\t"));
  return { headers, rows };
}

function coerceValue(raw: string, header: string): unknown {
  const trimmed = raw.trim();
  if (trimmed === "") return null;

  // Basic booleans
  if (trimmed === "true") return true;
  if (trimmed === "false") return false;

  // Dates/timestamps: allow ISO strings
  if (
    /At$/.test(header) ||
    /Date$/.test(header) ||
    header === "date" ||
    header === "startTime" ||
    header === "endTime"
  ) {
    const d = new Date(trimmed);
    if (!Number.isNaN(d.getTime())) return d;
    return trimmed;
  }

  // Numbers
  if (/^(\-?\d+)(\.\d+)?$/.test(trimmed)) {
    const n = Number(trimmed);
    if (Number.isFinite(n)) return n;
  }

  return trimmed;
}

function toCreateManyInput(
  table: TsvTable,
  opts: { addId?: boolean } = {},
): Array<Record<string, unknown>> {
  const headers = table.headers;
  if (headers.length === 0) return [];

  const addId = opts.addId ?? false;

  return table.rows.map((row) => {
    const record: Record<string, unknown> = {};
    headers.forEach((h, idx) => {
      record[h] = coerceValue(row[idx] ?? "", h);
    });

    if (
      addId &&
      (record.id === null || record.id === undefined || record.id === "")
    ) {
      record.id = randomUUID();
    }

    return record;
  });
}

async function upsertBranches(
  tx: TxClient,
  rows: Array<Record<string, unknown>>,
): Promise<number> {
  let count = 0;

  for (const r of rows) {
    const name = typeof r.name === "string" ? r.name.trim() : "";
    if (!name) continue;

    const existing = await tx.branch.findUnique({
      where: { name },
      select: { id: true },
    });

    const status =
      r.status === "active" || r.status === "inactive"
        ? (r.status satisfies RecordStatus)
        : ("active" satisfies RecordStatus);

    await tx.branch.upsert({
      where: { name },
      create: {
        name,
        code: typeof r.code === "string" ? r.code : null,
        status,
      },
      update: {
        code: typeof r.code === "string" ? r.code : undefined,
        status,
      },
    });
    if (!existing) count += 1;
  }

  return count;
}

export async function importPrismaTsvZip(params: {
  zipBuffer: Buffer;
  prisma: TransactionalPrisma;
  wipeExisting?: boolean;
}): Promise<PrismaTsvImportStats> {
  const wipeExisting = params.wipeExisting ?? true;
  const warnings: string[] = [];

  const zip = await JSZip.loadAsync(params.zipBuffer);
  const tsvFiles = collectZipTextFiles(zip);
  const filesProcessed = tsvFiles.map((f) => f.path);

  // Recognized files (by basename, case-insensitive)
  const byName = new Map(
    tsvFiles.map((f) => [f.baseNameLower, f.path] as const),
  );

  const get = (name: string) => {
    const path = byName.get(name.toLowerCase());
    return path ? zip.file(path) : null;
  };

  const readTable = async (name: string): Promise<TsvTable | null> => {
    const file = get(name);
    if (!file) return null;
    const text = await file.async("string");
    return parseTsv(text);
  };

  const branchTable = await readTable("Branch.tsv");
  const customerTable = await readTable("Customer.tsv");
  const trialTable = await readTable("TrialReservation.tsv");
  const membershipTable = await readTable("Membership.tsv");
  const sessionTable = await readTable("ClassSession.tsv");
  const bookingTable = await readTable("SessionBooking.tsv");
  const businessKpiTable = await readTable("BusinessKpiSnapshot.tsv");

  return params.prisma.$transaction(async (tx) => {
    if (wipeExisting) {
      await tx.sessionBooking.deleteMany();
      await tx.classSession.deleteMany();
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

      // Remove demo-only promos too.
      await tx.promo.deleteMany({ where: { name: { startsWith: "Demo " } } });
    }

    const branchesUpserted = branchTable
      ? await upsertBranches(tx, toCreateManyInput(branchTable))
      : 0;

    const customersInserted = customerTable
      ? (
          await tx.customer.createMany({
            data: toCreateManyInput(customerTable, {
              addId: true,
            }) as unknown as Prisma.CustomerCreateManyInput[],
            skipDuplicates: true,
          })
        ).count
      : 0;

    const trialReservationsInserted = trialTable
      ? (
          await tx.trialReservation.createMany({
            data: toCreateManyInput(trialTable, {
              addId: true,
            }) as unknown as Prisma.TrialReservationCreateManyInput[],
            skipDuplicates: true,
          })
        ).count
      : 0;

    const membershipsInserted = membershipTable
      ? (
          await tx.membership.createMany({
            data: toCreateManyInput(membershipTable, {
              addId: true,
            }) as unknown as Prisma.MembershipCreateManyInput[],
            skipDuplicates: true,
          })
        ).count
      : 0;

    const classSessionsInserted = sessionTable
      ? (
          await tx.classSession.createMany({
            data: toCreateManyInput(sessionTable, {
              addId: true,
            }) as unknown as Prisma.ClassSessionCreateManyInput[],
            skipDuplicates: true,
          })
        ).count
      : 0;

    const sessionBookingsInserted = bookingTable
      ? (
          await tx.sessionBooking.createMany({
            data: toCreateManyInput(bookingTable, {
              addId: true,
            }) as unknown as Prisma.SessionBookingCreateManyInput[],
            skipDuplicates: true,
          })
        ).count
      : 0;

    const businessKpiSnapshotsInserted = businessKpiTable
      ? (
          await tx.businessKpiSnapshot.createMany({
            data: toCreateManyInput(businessKpiTable, {
              addId: true,
            }) as unknown as Prisma.BusinessKpiSnapshotCreateManyInput[],
            skipDuplicates: true,
          })
        ).count
      : 0;

    if (filesProcessed.length === 0) {
      warnings.push("No .tsv files found in zip.");
    }

    return {
      filesProcessed,
      branchesUpserted,
      customersInserted,
      trialReservationsInserted,
      membershipsInserted,
      classSessionsInserted,
      sessionBookingsInserted,
      businessKpiSnapshotsInserted,
      warnings,
    } satisfies PrismaTsvImportStats;
  });
}

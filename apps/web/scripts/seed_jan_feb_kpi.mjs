/**
 * seed_jan_feb_kpi.mjs
 * 
 * Adds dummy data for January and February 2026 to ensure all KPI metrics
 * have values (no nulls). This script:
 * 
 * 1. Creates customers with proper flow (trial → sale → pass → membership → sessions)
 * 2. Distributes data across branches with variations
 * 3. Ensures:
 *    - Active members exist (for avg visits, customer unit price)
 *    - ClassSession with done status exist (for conduct hours, one-session unit price)
 *    - SessionBooking with attended status exist (for avg visits)
 * 
 * Run: node scripts/seed_jan_feb_kpi.mjs
 */

import "dotenv/config";
import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { Pool } from "pg";

function getMode() {
  const defaultMode = process.env.NODE_ENV === "production" ? "sync" : "dummy";
  const raw = (process.env.BEMORE_DB_MODE ?? defaultMode).toLowerCase().trim();
  return raw === "dummy" ? "dummy" : "sync";
}

function ensureSchemaParam(databaseUrl, mode) {
  try {
    const url = new URL(databaseUrl);
    url.searchParams.set("schema", mode);
    return url.toString();
  } catch {
    return databaseUrl;
  }
}

function resolveDatabaseUrl() {
  const mode = getMode();
  const syncUrl = process.env.DATABASE_URL_SYNC ?? process.env.DATABASE_URL;
  const dummyUrl = process.env.DATABASE_URL_DUMMY ?? process.env.DATABASE_URL;
  const selected = mode === "dummy" ? dummyUrl : syncUrl;
  if (!selected) throw new Error("DATABASE_URL is not set");
  return ensureSchemaParam(selected, mode);
}

function getSchemaFromUrl(url) {
  try {
    return new URL(url).searchParams.get("schema") ?? "sync";
  } catch {
    return "sync";
  }
}

function addSearchPathToUrl(url, schemaName) {
  try {
    const parsed = new URL(url);
    parsed.searchParams.set("options", `-c search_path=${schemaName},public`);
    return parsed.toString();
  } catch {
    return url;
  }
}

const databaseUrl = resolveDatabaseUrl();
const schema = getSchemaFromUrl(databaseUrl);
const connectionStringWithOptions = addSearchPathToUrl(databaseUrl, schema);
const pool = new Pool({ connectionString: connectionStringWithOptions });
const prisma = new PrismaClient({ adapter: new PrismaPg(pool, { schema }) });

function createDateUTC(year, month, day) {
  return new Date(Date.UTC(year, month - 1, day, 12, 0, 0, 0));
}

function createTimeOnly(hours, minutes) {
  return new Date(1970, 0, 1, hours, minutes, 0, 0);
}

function addMonths(date, months) {
  const d = new Date(date);
  d.setMonth(d.getMonth() + months);
  return d;
}

function periodKey(d) {
  const y = String(d.getFullYear()).slice(-2);
  const m = String(d.getMonth() + 1).padStart(2, "0");
  return `${y}${m}`;
}

function formatInvoiceNumber(branchCode, period, seq) {
  return `INV/${branchCode}/${period}/${String(seq).padStart(4, "0")}`;
}

async function allocateInvoiceNumber(tx, branchId, branchCode, issuedAt) {
  const period = periodKey(issuedAt);
  
  const existing = await tx.invoiceSequence.findUnique({
    where: { branchId_period: { branchId, period } },
  });
  
  if (existing) {
    const updated = await tx.invoiceSequence.update({
      where: { branchId_period: { branchId, period } },
      data: { next: { increment: 1 } },
    });
    return { period, seq: updated.next - 1, number: formatInvoiceNumber(branchCode, period, updated.next - 1) };
  }
  
  await tx.invoiceSequence.create({
    data: { branchId, period, next: 2 },
  });
  return { period, seq: 1, number: formatInvoiceNumber(branchCode, period, 1) };
}

// Dummy customer data for Jan-Feb
const JAN_FEB_CUSTOMERS = {
  PI: [
    // January customers
    { name: "Januar Pratama", phone: "08211100001", gender: "Male", age: 28, month: 1 },
    { name: "Januari Wijaya", phone: "08211100002", gender: "Female", age: 24, month: 1 },
    { name: "Joko Susilo", phone: "08211100003", gender: "Male", age: 32, month: 1 },
    { name: "Jasmine Putri", phone: "08211100004", gender: "Female", age: 27, month: 1 },
    // February customers
    { name: "Febri Nugroho", phone: "08211100005", gender: "Male", age: 35, month: 2 },
    { name: "Fiona Hartono", phone: "08211100006", gender: "Female", age: 22, month: 2 },
  ],
  KG: [
    // January customers
    { name: "Jaya Kusuma", phone: "08211200001", gender: "Male", age: 27, month: 1 },
    { name: "Jelita Sari", phone: "08211200002", gender: "Female", age: 23, month: 1 },
    { name: "Johan Setiawan", phone: "08211200003", gender: "Male", age: 34, month: 1 },
    { name: "Jessica Lim", phone: "08211200004", gender: "Female", age: 28, month: 1 },
    // February customers
    { name: "Fajar Budiman", phone: "08211200005", gender: "Male", age: 30, month: 2 },
    { name: "Fanny Kurniawan", phone: "08211200006", gender: "Female", age: 21, month: 2 },
  ],
  PIK: [
    // January customers
    { name: "Jefri Hakim", phone: "08211300001", gender: "Male", age: 29, month: 1 },
    { name: "Julia Santoso", phone: "08211300002", gender: "Female", age: 25, month: 1 },
    { name: "Jimmy Purnomo", phone: "08211300003", gender: "Male", age: 36, month: 1 },
    { name: "Jenny Halim", phone: "08211300004", gender: "Female", age: 22, month: 1 },
    // February customers
    { name: "Farhan Rachman", phone: "08211300005", gender: "Male", age: 28, month: 2 },
    { name: "Fitria Dewi", phone: "08211300006", gender: "Female", age: 27, month: 2 },
  ],
};

// Package assignments for variety
const PACKAGE_CODES = [
  "MEM-1M-8-60",   // 1 month, 8 sessions
  "MEM-3M-16-60",  // 3 months, 16 sessions
  "MEM-6M-32-60",  // 6 months, 32 sessions
];

async function main() {
  console.log(`Using schema: ${schema}`);
  console.log("Adding January and February 2026 KPI data...\n");

  // Get branches
  const branches = await prisma.branch.findMany({
    where: { status: "active" },
    select: { id: true, name: true, code: true },
  });
  const branchByCode = new Map(branches.map((b) => [b.code, b]));

  // Get or create trainers
  const trainerByBranchId = new Map();
  for (const branch of branches) {
    let trainer = await prisma.employee.findFirst({
      where: { branchId: branch.id, roleLabel: { equals: "Trainer", mode: "insensitive" } },
    });
    if (!trainer) {
      trainer = await prisma.employee.create({
        data: {
          name: `Trainer ${branch.code}`,
          branchId: branch.id,
          roleLabel: "Trainer",
          status: "active",
          email: `trainer.${branch.code.toLowerCase()}@bemore.local`,
        },
      });
      console.log(`Created trainer for ${branch.code}`);
    }
    trainerByBranchId.set(branch.id, trainer);
  }

  // Get packages
  const packages = await prisma.package.findMany({
    where: { status: "active" },
    select: { id: true, code: true, name: true, basePrice: true, sessions: true, validityMonths: true },
  });
  const packageByCode = new Map(packages.map((p) => [p.code, p]));

  // Get trial package
  const trialPackage = packageByCode.get("VIS-TRIAL-60");
  if (!trialPackage) {
    console.error("Trial package VIS-TRIAL-60 not found!");
    await prisma.$disconnect();
    process.exit(1);
  }

  // Ensure rooms exist for each branch
  for (const branch of branches) {
    const existingRoom = await prisma.room.findFirst({
      where: { branchId: branch.id },
    });
    if (!existingRoom) {
      await prisma.room.create({
        data: {
          name: "Main Room",
          branchId: branch.id,
          capacity: 20,
          status: "active",
        },
      });
      console.log(`Created room for ${branch.code}`);
    }
  }

  const rooms = await prisma.room.findMany({
    where: { status: "active" },
    select: { id: true, branchId: true },
  });
  const roomByBranchId = new Map(rooms.map((r) => [r.branchId, r]));

  let totalCustomers = 0;
  let totalTrials = 0;
  let totalSales = 0;
  let totalPasses = 0;
  let totalMemberships = 0;
  let totalSessions = 0;
  let totalBookings = 0;

  for (const [code, customers] of Object.entries(JAN_FEB_CUSTOMERS)) {
    const branch = branchByCode.get(code);
    if (!branch) {
      console.log(`Branch ${code} not found, skipping.`);
      continue;
    }

    const trainer = trainerByBranchId.get(branch.id);
    const room = roomByBranchId.get(branch.id);
    console.log(`\n=== Branch: ${branch.name} (${code}) ===`);

    for (let i = 0; i < customers.length; i++) {
      const custData = customers[i];
      const customerIndex = i + 1;
      const month = custData.month; // 1 = January, 2 = February

      // Determine flow: alternate between member active and member with sessions
      const packageCode = PACKAGE_CODES[i % PACKAGE_CODES.length];
      const pkg = packageByCode.get(packageCode) || packageByCode.get("MEM-3M-16-60");

      if (!pkg) {
        console.log(`  Package ${packageCode} not found, skipping ${custData.name}`);
        continue;
      }

      // Dates based on month
      const baseDate = createDateUTC(2026, month, 5 + i * 3); // Spread throughout the month
      const trialDate = createDateUTC(2026, month, 3 + i);
      const saleDate = createDateUTC(2026, month, 8 + i * 2);
      const sessionDate = createDateUTC(2026, month, 15 + i);

      // Create customer
      const customer = await prisma.customer.create({
        data: {
          fullName: custData.name,
          phone: custData.phone,
          gender: custData.gender,
          age: custData.age,
          branchId: branch.id,
          status: "active",
          globalStatus: "memberActive",
        },
      });
      totalCustomers++;
      console.log(`  Created customer: ${custData.name}`);

      // Create trial reservation (done)
      await prisma.trialReservation.create({
        data: {
          fullName: custData.name,
          whatsapp: custData.phone,
          age: custData.age,
          gender: custData.gender,
          branchId: branch.id,
          bookingDate: trialDate,
          trialAt: trialDate,
          trialType: "paid",
          status: "done",
          trainerId: trainer?.id,
          customerId: customer.id,
          whyBooking: "Want to improve posture",
        },
      });
      totalTrials++;

      // Create counseling response
      await prisma.counselingResponse.create({
        data: {
          customerId: customer.id,
          payload: {
            counselingDate: trialDate.toISOString().split("T")[0],
            mainGoal: "Improve posture and reduce back pain",
            healthConditions: "None",
            exerciseFrequency: "2-3 times per week",
          },
        },
      });

      // Create sale with invoice
      const saleData = await prisma.$transaction(async (tx) => {
        const { number: invoiceNumber } = await allocateInvoiceNumber(
          tx,
          branch.id,
          branch.code,
          saleDate
        );

        const sale = await tx.sale.create({
          data: {
            date: saleDate,
            branchId: branch.id,
            customerId: customer.id,
            packageId: pkg.id,
            saleType: "new",
            basePrice: pkg.basePrice,
            discount: i % 3 === 0 ? 500000 : 0, // Some with discount
            finalPrice: pkg.basePrice - (i % 3 === 0 ? 500000 : 0),
            paymentStatus: "paid",
            paymentMethod: i % 2 === 0 ? "cash" : "transfer",
          },
        });

        await tx.invoice.create({
          data: {
            saleId: sale.id,
            number: invoiceNumber,
            issuedAt: saleDate,
          },
        });

        return sale;
      });
      totalSales++;
      console.log(`    Created sale: ${pkg.name}`);

      // Create customer pass
      const passStartDate = saleDate;
      const passEndDate = addMonths(saleDate, pkg.validityMonths);
      const sessionsUsed = Math.min(3 + i, pkg.sessions); // Some sessions used
      const remainingSessions = pkg.sessions - sessionsUsed;

      await prisma.customerPass.create({
        data: {
          customerId: customer.id,
          saleId: saleData.id,
          totalSessions: pkg.sessions,
          remainingSessions: remainingSessions,
          startedAt: passStartDate,
          expiresAt: passEndDate,
          status: remainingSessions > 0 ? "active" : "exhausted",
        },
      });
      totalPasses++;

      // Create membership
      await prisma.membership.create({
        data: {
          customerId: customer.id,
          branchId: branch.id,
          status: "active",
          startedAt: passStartDate,
          endedAt: null,
        },
      });
      totalMemberships++;

      // Create ClassSession with bookings (for conduct hours and avg visits)
      const sessionTimeStart = createTimeOnly(9 + (i % 8), (i % 2) * 30);
      const sessionTimeEnd = createTimeOnly(10 + (i % 8), (i % 2) * 30);

      const classSession = await prisma.classSession.create({
        data: {
          title: `Personal Training - ${custData.name}`,
          branchId: branch.id,
          roomId: room?.id,
          trainerId: trainer?.id,
          date: sessionDate,
          startTime: sessionTimeStart,
          endTime: sessionTimeEnd,
          capacity: 1,
          kind: "paidSession",
          status: "done",
          onTimeStart: true,
        },
      });
      totalSessions++;
      console.log(`    Created session: ${sessionDate.toISOString().split("T")[0]}`);

      // Create session booking (for avg visits)
      await prisma.sessionBooking.create({
        data: {
          sessionId: classSession.id,
          customerId: customer.id,
          status: "attended",
          checkedInAt: sessionDate,
        },
      });
      totalBookings++;

      // Create additional sessions for some customers (to have more conduct hours)
      if (i % 2 === 0) {
        const extraSessionDate = createDateUTC(2026, month, 20 + i);
        const extraSession = await prisma.classSession.create({
          data: {
            title: `Personal Training 2 - ${custData.name}`,
            branchId: branch.id,
            roomId: room?.id,
            trainerId: trainer?.id,
            date: extraSessionDate,
            startTime: createTimeOnly(14, 0),
            endTime: createTimeOnly(15, 0),
            capacity: 1,
            kind: "paidSession",
            status: "done",
            onTimeStart: true,
          },
        });
        totalSessions++;

        await prisma.sessionBooking.create({
          data: {
            sessionId: extraSession.id,
            customerId: customer.id,
            status: "attended",
            checkedInAt: extraSessionDate,
          },
        });
        totalBookings++;
      }
    }
  }

  console.log("\n" + "=".repeat(50));
  console.log("Summary:");
  console.log(`  Customers created: ${totalCustomers}`);
  console.log(`  Trials created: ${totalTrials}`);
  console.log(`  Sales created: ${totalSales}`);
  console.log(`  Passes created: ${totalPasses}`);
  console.log(`  Memberships created: ${totalMemberships}`);
  console.log(`  Class sessions created: ${totalSessions}`);
  console.log(`  Session bookings created: ${totalBookings}`);
  console.log("=".repeat(50));

  console.log("\n✓ January and February 2026 KPI data seeded successfully!");
  console.log("\nKPI metrics should now show values for:");
  console.log("  - Active Members (from CustomerPass)");
  console.log("  - Conduct Hours (from ClassSession with status=done)");
  console.log("  - Average Visits/Month (from SessionBooking with status=attended)");
  console.log("  - Customer Unit Price (revenue / active members)");
  console.log("  - One-Session Unit Price (revenue / conduct hours)");

  await prisma.$disconnect();
}

main().catch((e) => {
  console.error("Error:", e);
  prisma.$disconnect();
  process.exit(1);
});

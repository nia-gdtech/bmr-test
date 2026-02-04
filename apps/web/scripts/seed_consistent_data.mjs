/**
 * seed_consistent_data.mjs
 * 
 * This script:
 * 1. Deletes ALL customer data (customers, sales, invoices, schedules, passes, etc.)
 * 2. Keeps branches, trainers, packages, users
 * 3. Seeds 10 customers per branch with consistent data flow:
 *    - Trial reservation → Customer → Counseling → Sale → Member Schedule
 * 
 * Rules enforced:
 * - One trainer belongs to 1 branch only
 * - One customer belongs to 1 branch only
 * - Customer can only do 1 trial
 * - Trial paid → package "Visitor - Trial (First Time) - 60 Menit"
 * - Session tracking is consistent (done sessions == total - remaining)
 * 
 * Run: node scripts/seed_consistent_data.mjs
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

// Customer data for each branch (10 per branch)
const CUSTOMER_DATA = {
  PI: [
    { name: "Andi Pratama", phone: "08111000001", gender: "Male", age: 28 },
    { name: "Bella Wijaya", phone: "08111000002", gender: "Female", age: 24 },
    { name: "Chandra Kusuma", phone: "08111000003", gender: "Male", age: 32 },
    { name: "Dina Hartono", phone: "08111000004", gender: "Female", age: 27 },
    { name: "Eko Saputra", phone: "08111000005", gender: "Male", age: 35 },
    { name: "Fitri Lestari", phone: "08111000006", gender: "Female", age: 22 },
    { name: "Galih Putra", phone: "08111000007", gender: "Male", age: 29 },
    { name: "Hana Permata", phone: "08111000008", gender: "Female", age: 26 },
    { name: "Irfan Hidayat", phone: "08111000009", gender: "Male", age: 31 },
    { name: "Julia Santoso", phone: "08111000010", gender: "Female", age: 25 },
  ],
  KG: [
    { name: "Kevin Mahendra", phone: "08122000001", gender: "Male", age: 27 },
    { name: "Lina Wulandari", phone: "08122000002", gender: "Female", age: 23 },
    { name: "Mario Gunawan", phone: "08122000003", gender: "Male", age: 34 },
    { name: "Nina Kurniawan", phone: "08122000004", gender: "Female", age: 28 },
    { name: "Oscar Firmansyah", phone: "08122000005", gender: "Male", age: 30 },
    { name: "Petra Handayani", phone: "08122000006", gender: "Female", age: 21 },
    { name: "Qori Budiman", phone: "08122000007", gender: "Male", age: 33 },
    { name: "Rini Suryadi", phone: "08122000008", gender: "Female", age: 29 },
    { name: "Surya Kristianto", phone: "08122000009", gender: "Male", age: 26 },
    { name: "Tara Sanjaya", phone: "08122000010", gender: "Female", age: 24 },
  ],
  PIK: [
    { name: "Umar Rachman", phone: "08133000001", gender: "Male", age: 29 },
    { name: "Vera Hakim", phone: "08133000002", gender: "Female", age: 25 },
    { name: "Wawan Purnomo", phone: "08133000003", gender: "Male", age: 36 },
    { name: "Xena Susanto", phone: "08133000004", gender: "Female", age: 22 },
    { name: "Yudi Setiawan", phone: "08133000005", gender: "Male", age: 28 },
    { name: "Zara Widodo", phone: "08133000006", gender: "Female", age: 27 },
    { name: "Agus Nugroho", phone: "08133000007", gender: "Male", age: 31 },
    { name: "Bunga Halim", phone: "08133000008", gender: "Female", age: 23 },
    { name: "Cahya Syahputra", phone: "08133000009", gender: "Male", age: 30 },
    { name: "Dewi Utami", phone: "08133000010", gender: "Female", age: 26 },
  ],
};

// Trainer names per branch (1 trainer per branch)
const TRAINER_NAMES = {
  PI: "Trainer Ahmad",
  KG: "Trainer Budi", 
  PIK: "Trainer Citra",
};

const GROUP_CLASS_NAMES = [
  "Posture Correction",
  "Lower Back Pain",
  "Knee Pain",
  "Pospartum Recovery",
  "Senior Group Class",
];

const GROUP_PACKAGES = [
  { code: "GRP-PC-8", name: "Posture Correction" },
  { code: "GRP-LBP-8", name: "Lower Back Pain" },
  { code: "GRP-KP-8", name: "Knee Pain" },
  { code: "GRP-PR-8", name: "Pospartum Recovery" },
  { code: "GRP-SEN-8", name: "Senior Group Class" },
];

function periodKey(d) {
  // YYMM format for InvoiceSequence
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

function addMonths(date, months) {
  const d = new Date(date);
  d.setMonth(d.getMonth() + months);
  return d;
}

function addDays(date, days) {
  const d = new Date(date);
  d.setDate(d.getDate() + days);
  return d;
}

function createTimeOnly(hours, minutes) {
  return new Date(1970, 0, 1, hours, minutes, 0, 0);
}

function createDateUTC(year, month, day) {
  // Use UTC noon to avoid timezone issues
  return new Date(Date.UTC(year, month - 1, day, 12, 0, 0, 0));
}

async function main() {
  console.log(`Using schema: ${schema}`);
  console.log("Starting data cleanup...\n");

  // Step 1: Delete all customer-related data
  console.log("Deleting session bookings...");
  await prisma.sessionBooking.deleteMany({});

  console.log("Deleting class sessions...");
  await prisma.classSession.deleteMany({});

  console.log("Deleting member reservations...");
  await prisma.memberReservation.deleteMany({});

  console.log("Deleting trial reservations...");
  await prisma.trialReservation.deleteMany({});

  console.log("Deleting customer passes...");
  await prisma.customerPass.deleteMany({});

  console.log("Deleting invoices...");
  await prisma.invoice.deleteMany({});

  console.log("Deleting sales...");
  await prisma.sale.deleteMany({});

  console.log("Deleting counseling responses...");
  await prisma.counselingResponse.deleteMany({});

  console.log("Deleting assessment items...");
  await prisma.assessmentItem.deleteMany({});

  console.log("Deleting assessments...");
  await prisma.assessment.deleteMany({});

  console.log("Deleting assessment images...");
  await prisma.assessmentImage.deleteMany({});

  console.log("Deleting memberships...");
  await prisma.membership.deleteMany({});

  console.log("Deleting customers...");
  await prisma.customer.deleteMany({});

  console.log("Deleting invoice counters...");
  await prisma.invoiceCounter.deleteMany({});

  console.log("Deleting invoice sequences...");
  await prisma.invoiceSequence.deleteMany({});

  console.log("Deleting rooms...");
  await prisma.room.deleteMany({});

  console.log("\n✓ All customer data deleted.\n");

  // Step 2: Ensure trainers exist (1 per branch)
  console.log("Setting up trainers...");
  const branches = await prisma.branch.findMany({
    where: { status: "active" },
    select: { id: true, name: true, code: true },
  });

  const branchByCode = new Map(branches.map((b) => [b.code, b]));
  const trainerByBranchId = new Map();

  for (const [code, trainerName] of Object.entries(TRAINER_NAMES)) {
    const branch = branchByCode.get(code);
    if (!branch) {
      console.log(`  Branch ${code} not found, skipping trainer.`);
      continue;
    }

    // Delete existing trainers for this branch to avoid duplicates
    await prisma.employee.deleteMany({
      where: { branchId: branch.id, roleLabel: "Trainer" },
    });

    const trainer = await prisma.employee.create({
      data: {
        name: trainerName,
        branchId: branch.id,
        roleLabel: "Trainer",
        status: "active",
        email: `${trainerName.toLowerCase().replace(/\s/g, ".")}@bemore.local`,
      },
    });
    trainerByBranchId.set(branch.id, trainer);
    console.log(`  Created trainer: ${trainerName} for ${branch.name}`);
  }

  // Step 3: Get trial package
  const trialPackage = await prisma.package.findFirst({
    where: { code: "VIS-TRIAL-60" },
    select: { id: true, name: true, basePrice: true, sessions: true, validityMonths: true },
  });

  if (!trialPackage) {
    throw new Error("Trial package VIS-TRIAL-60 not found! Run seed.mjs first.");
  }

  // Get membership package for converting members
  const memberPackage = await prisma.package.findFirst({
    where: { code: "MEM-3M-16-60" },
    select: { id: true, name: true, basePrice: true, sessions: true, validityMonths: true },
  });

  if (!memberPackage) {
    throw new Error("Member package MEM-3M-16-60 not found! Run seed.mjs first.");
  }

  // Ensure group class packages exist
  for (const pkg of GROUP_PACKAGES) {
    await prisma.package.upsert({
      where: { code: pkg.code },
      create: {
        code: pkg.code,
        name: pkg.name,
        type: "package",
        basePrice: 2000000,
        sessions: 8,
        sessionMinutes: 60,
        validityMonths: 2,
        pricePerSession: 250000,
        status: "active",
      },
      update: {
        name: pkg.name,
        type: "package",
        basePrice: 2000000,
        sessions: 8,
        sessionMinutes: 60,
        validityMonths: 2,
        pricePerSession: 250000,
        status: "active",
      },
    });
  }

  const groupPackagesByName = new Map();
  const groupPackages = await prisma.package.findMany({
    where: { code: { in: GROUP_PACKAGES.map((p) => p.code) } },
    select: { id: true, name: true, basePrice: true, sessions: true, validityMonths: true },
  });
  for (const p of groupPackages) groupPackagesByName.set(p.name, p);

  console.log("\nSeeding consistent customer data...\n");

  const now = new Date();
  const today = createDateUTC(now.getFullYear(), now.getMonth() + 1, now.getDate());
  let totalCustomers = 0;
  let totalTrials = 0;
  let totalSales = 0;
  let totalSchedules = 0;
  let totalGroupSales = 0;
  let totalGroupBookings = 0;
  let totalRenewalSales = 0;

  for (const [code, customers] of Object.entries(CUSTOMER_DATA)) {
    const branch = branchByCode.get(code);
    if (!branch) {
      console.log(`Branch ${code} not found, skipping.`);
      continue;
    }

    const trainer = trainerByBranchId.get(branch.id);
    console.log(`\n=== Branch: ${branch.name} (${code}) ===`);

    for (let i = 0; i < customers.length; i++) {
      const custData = customers[i];
      const customerIndex = i + 1;

      // Determine customer flow based on index:
      // 1-2: Trial Free (scheduled, not converted)
      // 3-4: Trial Paid (done, not converted)  
      // 5-8: Trial Paid → Member Active (has package, has schedules)
      // 9-10: Trial Paid → Member (package exhausted, need renewal)

      const isTrialFree = customerIndex <= 2;
      const isTrialPaidOnly = customerIndex >= 3 && customerIndex <= 4;
      const isMemberActive = customerIndex >= 5 && customerIndex <= 8;
      const isMemberInactive = customerIndex >= 9 && customerIndex <= 10;

      const trialType = isTrialFree ? "free" : "paid";
      const trialStatus = isTrialFree ? "scheduled" : "done";

      // Calculate dates - spread trials over past weeks
      const daysAgo = (10 - customerIndex) * 7; // Earlier customers had trials earlier
      const trialDate = addDays(today, -daysAgo);
      const bookingDate = addDays(trialDate, -2); // Booked 2 days before trial

      // Create customer
      let globalStatus = "trialFree";
      if (!isTrialFree) globalStatus = "trialPaid";
      if (isMemberActive) globalStatus = "memberActive";
      if (isMemberInactive) globalStatus = "memberInactive";

      const customer = await prisma.customer.create({
        data: {
          fullName: custData.name,
          phone: custData.phone,
          gender: custData.gender,
          age: custData.age,
          branchId: branch.id,
          status: "active",
          globalStatus: globalStatus,
        },
      });
      totalCustomers++;

      // Create trial reservation (everyone has exactly 1 trial)
      const trialTime = createTimeOnly(9 + (customerIndex % 6), customerIndex % 2 === 0 ? 0 : 30);
      
      await prisma.trialReservation.create({
        data: {
          bookingDate,
          branchId: branch.id,
          fullName: custData.name,
          whatsapp: custData.phone,
          age: custData.age,
          gender: custData.gender,
          whyBooking: customerIndex % 3 === 0 ? "Walk In" : customerIndex % 3 === 1 ? "Online" : "WhatsApp",
          trialAt: new Date(trialDate.getTime() + trialTime.getTime() - new Date(1970, 0, 1).getTime()),
          trialType: trialType,
          trainerId: trainer?.id ?? null,
          status: trialStatus,
          customerId: customer.id,
          notes: isTrialFree ? "Scheduled for trial" : "Trial completed",
        },
      });
      totalTrials++;

      // For trial paid customers who did their trial, create counseling data
      if (!isTrialFree) {
        await prisma.counselingResponse.create({
          data: {
            customerId: customer.id,
            payload: {
              healthGoals: "Improve fitness and flexibility",
              previousExperience: customerIndex % 2 === 0 ? "Gym" : "None",
              medicalConditions: "None",
              preferredSchedule: "Morning",
              notes: `Counseling completed on ${trialDate.toISOString().split("T")[0]}`,
            },
          },
        });
      }

      // For converted members, create sales and passes
      if (isMemberActive || isMemberInactive) {
        const saleDate = addDays(trialDate, 1); // Bought package day after trial
        
        const sale = await prisma.$transaction(async (tx) => {
          const invoice = await allocateInvoiceNumber(tx, branch.id, code, saleDate);
          
          const s = await tx.sale.create({
            data: {
              customerId: customer.id,
              packageId: memberPackage.id,
              branchId: branch.id,
              date: saleDate,
              saleType: "new",
              basePrice: memberPackage.basePrice,
              finalPrice: memberPackage.basePrice,
              paymentStatus: "paid",
              notes: "Converted from trial",
            },
          });

          await tx.invoice.create({
            data: {
              saleId: s.id,
              number: invoice.number,
              issuedAt: saleDate,
            },
          });

          return s;
        });
        totalSales++;

        // Create customer pass
        const expiresAt = addMonths(saleDate, memberPackage.validityMonths);
        
        // For inactive members, they've used all sessions
        // For active members, calculate sessions based on schedules
        let usedSessions = 0;
        let schedulesToCreate = 0;

        if (isMemberActive) {
          // Active members: create some schedules (2-6 done, rest available)
          usedSessions = 2 + (customerIndex - 5) * 1; // 2, 3, 4, 5 sessions used
          schedulesToCreate = usedSessions;
        } else {
          // Inactive: all sessions used - create all schedules as done
          usedSessions = memberPackage.sessions;
          schedulesToCreate = memberPackage.sessions;
        }

        const remainingSessions = memberPackage.sessions - usedSessions;

        await prisma.customerPass.create({
          data: {
            customerId: customer.id,
            saleId: sale.id,
            totalSessions: memberPackage.sessions,
            remainingSessions: remainingSessions,
            expiresAt: expiresAt,
            status: remainingSessions > 0 ? "active" : "exhausted",
          },
        });

        // Create member schedules for done sessions
        for (let s = 0; s < schedulesToCreate; s++) {
          const scheduleDate = addDays(saleDate, 7 + s * 3); // Every 3 days starting 1 week after sale
          const scheduleStartTime = createTimeOnly(10 + (s % 4), s % 2 === 0 ? 0 : 30);
          const scheduleEndTime = createTimeOnly(11 + (s % 4), s % 2 === 0 ? 0 : 30);

          await prisma.memberReservation.create({
            data: {
              branchId: branch.id,
              customerId: customer.id,
              trainerId: trainer?.id ?? null,
              date: scheduleDate,
              startTime: scheduleStartTime,
              endTime: scheduleEndTime,
              status: "done",
              notes: `Session ${s + 1}`,
            },
          });
          totalSchedules++;
        }

        // For active members, also create some upcoming scheduled sessions
        if (isMemberActive && remainingSessions > 0) {
          const upcomingCount = Math.min(2, remainingSessions);
          for (let s = 0; s < upcomingCount; s++) {
            const scheduleDate = addDays(today, 3 + s * 4); // Future dates
            const scheduleStartTime = createTimeOnly(14 + s, 0);
            const scheduleEndTime = createTimeOnly(15 + s, 0);

            await prisma.memberReservation.create({
              data: {
                branchId: branch.id,
                customerId: customer.id,
                trainerId: trainer?.id ?? null,
                date: scheduleDate,
                startTime: scheduleStartTime,
                endTime: scheduleEndTime,
                status: "scheduled",
                notes: `Upcoming session`,
              },
            });
            totalSchedules++;
          }
        }
      }

      const statusLabel = isTrialFree ? "Trial Free (scheduled)" :
                          isTrialPaidOnly ? "Trial Paid (done)" :
                          isMemberActive ? "Member Active" : "Member Inactive";
      console.log(`  ${customerIndex}. ${custData.name} - ${statusLabel}`);
    }
  }

  // Seed group class customers + sessions
  console.log("\nSeeding group class customers and sessions...\n");
  const groupSessionByBranch = new Map();
  for (const branch of branchByCode.values()) {
    const trainer = trainerByBranchId.get(branch.id);
    for (let i = 0; i < GROUP_CLASS_NAMES.length; i++) {
      const groupName = GROUP_CLASS_NAMES[i];
      const sessionDate = addDays(today, 2 + i);
      const startTime = createTimeOnly(9 + (i % 4), 0);
      const endTime = createTimeOnly(10 + (i % 4), 0);

      const session = await prisma.classSession.create({
        data: {
          title: groupName,
          kind: "groupSession",
          groupName,
          branchId: branch.id,
          trainerId: trainer?.id ?? null,
          date: sessionDate,
          startTime,
          endTime,
          capacity: 12,
          status: "scheduled",
        },
        select: { id: true },
      });

      groupSessionByBranch.set(`${branch.id}::${groupName}`, session.id);
    }
  }

  const groupCustomersPerClass = 3;
  for (const [code, branch] of branchByCode.entries()) {
    for (let i = 0; i < GROUP_CLASS_NAMES.length; i++) {
      const groupName = GROUP_CLASS_NAMES[i];
      const pkg = groupPackagesByName.get(groupName);
      if (!pkg) continue;

      for (let n = 0; n < groupCustomersPerClass; n++) {
        const customer = await prisma.customer.create({
          data: {
            fullName: `Group ${groupName} ${code} ${i + 1}-${n + 1}`,
            phone: `08999${Math.floor(100000 + Math.random() * 900000)}`,
            branchId: branch.id,
            status: "active",
            globalStatus: "memberActive",
          },
        });

        const saleDate = addDays(today, -1);
        const sale = await prisma.$transaction(async (tx) => {
          const invoice = await allocateInvoiceNumber(tx, branch.id, code, saleDate);
          const s = await tx.sale.create({
            data: {
              customerId: customer.id,
              packageId: pkg.id,
              branchId: branch.id,
              date: saleDate,
              saleType: "new",
              basePrice: pkg.basePrice,
              finalPrice: pkg.basePrice,
              paymentStatus: "paid",
              notes: "Group class package",
            },
          });
          await tx.invoice.create({
            data: {
              saleId: s.id,
              number: invoice.number,
              issuedAt: saleDate,
            },
          });
          return s;
        });
        totalGroupSales++;

        const expiresAt = addMonths(saleDate, pkg.validityMonths);
        await prisma.customerPass.create({
          data: {
            customerId: customer.id,
            saleId: sale.id,
            totalSessions: pkg.sessions,
            remainingSessions: pkg.sessions,
            expiresAt,
            status: "active",
          },
        });

        const sessionId = groupSessionByBranch.get(`${branch.id}::${groupName}`);
        if (sessionId) {
          await prisma.sessionBooking.create({
            data: {
              sessionId,
              customerId: customer.id,
              status: "registered",
            },
          });
          totalGroupBookings++;
        }
      }
    }
  }

  // Seed renewal customers
  console.log("\nSeeding renewal customers...\n");
  const renewalSeeds = [
    { branchCode: "PI", name: "Renewal Budi", phone: "08211000001" },
    { branchCode: "KG", name: "Renewal Sari", phone: "08211000002" },
  ];

  for (const seed of renewalSeeds) {
    const branch = branchByCode.get(seed.branchCode);
    if (!branch) continue;

    const customer = await prisma.customer.create({
      data: {
        fullName: seed.name,
        phone: seed.phone,
        branchId: branch.id,
        status: "active",
        globalStatus: "memberActive",
      },
    });

    // Old sale (expired)
    const oldSaleDate = addDays(today, -140);
    const oldSale = await prisma.$transaction(async (tx) => {
      const invoice = await allocateInvoiceNumber(tx, branch.id, seed.branchCode, oldSaleDate);
      const s = await tx.sale.create({
        data: {
          customerId: customer.id,
          packageId: memberPackage.id,
          branchId: branch.id,
          date: oldSaleDate,
          saleType: "new",
          basePrice: memberPackage.basePrice,
          finalPrice: memberPackage.basePrice,
          paymentStatus: "paid",
          notes: "Initial membership",
        },
      });
      await tx.invoice.create({
        data: {
          saleId: s.id,
          number: invoice.number,
          issuedAt: oldSaleDate,
        },
      });
      return s;
    });
    totalSales++;

    const oldExpiresAt = addMonths(oldSaleDate, memberPackage.validityMonths);
    await prisma.customerPass.create({
      data: {
        customerId: customer.id,
        saleId: oldSale.id,
        totalSessions: memberPackage.sessions,
        remainingSessions: 0,
        expiresAt: oldExpiresAt,
        status: "expired",
      },
    });

    // Renewal sale
    const renewalDate = addDays(today, -3);
    const renewalSale = await prisma.$transaction(async (tx) => {
      const invoice = await allocateInvoiceNumber(tx, branch.id, seed.branchCode, renewalDate);
      const s = await tx.sale.create({
        data: {
          customerId: customer.id,
          packageId: memberPackage.id,
          branchId: branch.id,
          date: renewalDate,
          saleType: "renewal",
          basePrice: memberPackage.basePrice,
          finalPrice: memberPackage.basePrice,
          paymentStatus: "paid",
          notes: "Renewal",
        },
      });
      await tx.invoice.create({
        data: {
          saleId: s.id,
          number: invoice.number,
          issuedAt: renewalDate,
        },
      });
      return s;
    });
    totalSales++;
    totalRenewalSales++;

    const renewalExpiresAt = addMonths(renewalDate, memberPackage.validityMonths);
    await prisma.customerPass.create({
      data: {
        customerId: customer.id,
        saleId: renewalSale.id,
        totalSessions: memberPackage.sessions,
        remainingSessions: memberPackage.sessions,
        expiresAt: renewalExpiresAt,
        status: "active",
      },
    });
  }

  console.log("\n" + "=".repeat(50));
  console.log("Summary:");
  console.log(`  Customers created: ${totalCustomers}`);
  console.log(`  Trial reservations: ${totalTrials}`);
  console.log(`  Sales created: ${totalSales}`);
  console.log(`  Member schedules: ${totalSchedules}`);
  console.log(`  Group sales created: ${totalGroupSales}`);
  console.log(`  Group bookings created: ${totalGroupBookings}`);
  console.log(`  Renewal sales created: ${totalRenewalSales}`);
  console.log("=".repeat(50));

  // Verify data consistency
  console.log("\nVerifying data consistency...\n");

  const customersWithPasses = await prisma.customer.findMany({
    where: { globalStatus: { in: ["memberActive", "memberInactive"] } },
    select: {
      id: true,
      fullName: true,
      globalStatus: true,
      passes: {
        select: {
          totalSessions: true,
          remainingSessions: true,
          status: true,
        },
      },
      memberReservations: {
        where: { status: "done" },
        select: { id: true },
      },
    },
  });

  let inconsistencies = 0;
  for (const c of customersWithPasses) {
    const pass = c.passes.find((p) => p.status === "active") ?? c.passes[0];
    if (!pass) {
      console.log(`  ⚠ ${c.fullName}: No pass found!`);
      inconsistencies++;
      continue;
    }

    const doneCount = c.memberReservations.length;
    const expectedRemaining = pass.totalSessions - doneCount;
    
    if (pass.remainingSessions !== expectedRemaining) {
      console.log(`  ⚠ ${c.fullName}: Inconsistent sessions!`);
      console.log(`    Done: ${doneCount}, Remaining: ${pass.remainingSessions}, Expected: ${expectedRemaining}`);
      inconsistencies++;
    }
  }

  if (inconsistencies === 0) {
    console.log("  ✓ All data is consistent!");
  } else {
    console.log(`\n  Found ${inconsistencies} inconsistencies.`);
  }

  console.log("\n✓ Seeding complete!");
  await prisma.$disconnect();
  await pool.end();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});

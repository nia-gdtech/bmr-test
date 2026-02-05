/**
 * reset_and_seed_compact.mjs
 * 
 * This script:
 * 1. Deletes ALL data (customers, sales, invoices, schedules, passes, trainers, etc.)
 * 2. Deletes Kuningan branch if exists
 * 3. Seeds compact demo data:
 *    - 3 trainers per branch
 *    - 15 customers per branch with diverse statuses
 * 
 * Customer distribution per branch (15 total):
 *   1-2: Trial Free (scheduled, future)
 *   3-4: Trial Free (done, not converted)
 *   5-6: Trial Paid (done, not converted)
 *   7-9: Member Active (new, has remaining sessions + upcoming schedules)
 *   10-11: Member Active (renewal customer)
 *   12-13: Member Inactive (exhausted sessions)
 *   14-15: Member Inactive (expired pass)
 * 
 * Run: $env:BEMORE_DB_MODE='dummy'; node scripts/reset_and_seed_compact.mjs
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

// ════════════════════════════════════════════════════════════════════════════
// CONFIGURATION
// ════════════════════════════════════════════════════════════════════════════

const BRANCHES = [
  { name: "Pondok Indah", code: "PI", color: "#9FC5E8" },
  { name: "Kelapa Gading", code: "KG", color: "#FFD966" },
  { name: "Pantai Indah Kapuk", code: "PIK", color: "#EA9999" },
];

const TRAINERS_PER_BRANCH = {
  PI: [
    { name: "Ahmad Pratama", email: "ahmad.pratama@bemore.local" },
    { name: "Budi Santoso", email: "budi.santoso@bemore.local" },
    { name: "Clara Wijaya", email: "clara.wijaya@bemore.local" },
  ],
  KG: [
    { name: "Dimas Kurniawan", email: "dimas.kurniawan@bemore.local" },
    { name: "Eka Putri", email: "eka.putri@bemore.local" },
    { name: "Fajar Hidayat", email: "fajar.hidayat@bemore.local" },
  ],
  PIK: [
    { name: "Gita Permata", email: "gita.permata@bemore.local" },
    { name: "Hadi Nugroho", email: "hadi.nugroho@bemore.local" },
    { name: "Intan Lestari", email: "intan.lestari@bemore.local" },
  ],
};

// 15 customers per branch with varied profiles
const CUSTOMERS_PER_BRANCH = {
  PI: [
    // Trial Free scheduled (future)
    { name: "Andi Setiawan", phone: "08111100001", gender: "Male", age: 28 },
    { name: "Bella Kartika", phone: "08111100002", gender: "Female", age: 24 },
    // Trial Free done (not converted)
    { name: "Candra Mahendra", phone: "08111100003", gender: "Male", age: 32 },
    { name: "Dina Wulandari", phone: "08111100004", gender: "Female", age: 27 },
    // Trial Paid done (not converted)
    { name: "Eko Firmansyah", phone: "08111100005", gender: "Male", age: 35 },
    { name: "Fitri Handayani", phone: "08111100006", gender: "Female", age: 22 },
    // Member Active (new)
    { name: "Galih Putra", phone: "08111100007", gender: "Male", age: 29 },
    { name: "Hana Permata", phone: "08111100008", gender: "Female", age: 26 },
    { name: "Irfan Budiman", phone: "08111100009", gender: "Male", age: 31 },
    // Member Active (renewal)
    { name: "Julia Santoso", phone: "08111100010", gender: "Female", age: 25 },
    { name: "Kevin Rachman", phone: "08111100011", gender: "Male", age: 33 },
    // Member Inactive (exhausted)
    { name: "Lina Suryadi", phone: "08111100012", gender: "Female", age: 28 },
    { name: "Mario Gunawan", phone: "08111100013", gender: "Male", age: 30 },
    // Member Inactive (expired)
    { name: "Nina Kristianto", phone: "08111100014", gender: "Female", age: 27 },
    { name: "Oscar Sanjaya", phone: "08111100015", gender: "Male", age: 34 },
  ],
  KG: [
    { name: "Petra Halim", phone: "08122200001", gender: "Female", age: 23 },
    { name: "Qori Susanto", phone: "08122200002", gender: "Male", age: 29 },
    { name: "Rini Purnomo", phone: "08122200003", gender: "Female", age: 31 },
    { name: "Surya Hakim", phone: "08122200004", gender: "Male", age: 26 },
    { name: "Tara Widodo", phone: "08122200005", gender: "Female", age: 24 },
    { name: "Umar Setiawan", phone: "08122200006", gender: "Male", age: 36 },
    { name: "Vera Nugroho", phone: "08122200007", gender: "Female", age: 25 },
    { name: "Wawan Utami", phone: "08122200008", gender: "Male", age: 28 },
    { name: "Xena Syahputra", phone: "08122200009", gender: "Female", age: 22 },
    { name: "Yudi Hartono", phone: "08122200010", gender: "Male", age: 30 },
    { name: "Zara Firmansyah", phone: "08122200011", gender: "Female", age: 27 },
    { name: "Agus Wulandari", phone: "08122200012", gender: "Male", age: 32 },
    { name: "Bunga Mahendra", phone: "08122200013", gender: "Female", age: 21 },
    { name: "Cahya Kusuma", phone: "08122200014", gender: "Male", age: 35 },
    { name: "Dewi Pratama", phone: "08122200015", gender: "Female", age: 29 },
  ],
  PIK: [
    { name: "Elang Wijaya", phone: "08133300001", gender: "Male", age: 27 },
    { name: "Fiona Saputra", phone: "08133300002", gender: "Female", age: 24 },
    { name: "Gilang Santoso", phone: "08133300003", gender: "Male", age: 33 },
    { name: "Hesti Kusuma", phone: "08133300004", gender: "Female", age: 28 },
    { name: "Ivan Lestari", phone: "08133300005", gender: "Male", age: 30 },
    { name: "Jessi Permata", phone: "08133300006", gender: "Female", age: 23 },
    { name: "Kiki Hidayat", phone: "08133300007", gender: "Male", age: 26 },
    { name: "Luna Budiman", phone: "08133300008", gender: "Female", age: 25 },
    { name: "Miko Rachman", phone: "08133300009", gender: "Male", age: 31 },
    { name: "Nana Suryadi", phone: "08133300010", gender: "Female", age: 29 },
    { name: "Omar Gunawan", phone: "08133300011", gender: "Male", age: 34 },
    { name: "Putri Kristianto", phone: "08133300012", gender: "Female", age: 22 },
    { name: "Raka Sanjaya", phone: "08133300013", gender: "Male", age: 28 },
    { name: "Sinta Halim", phone: "08133300014", gender: "Female", age: 26 },
    { name: "Tomi Purnomo", phone: "08133300015", gender: "Male", age: 35 },
  ],
};

const GROUP_CLASSES = [
  "Posture Correction",
  "Lower Back Pain",
  "Knee Pain",
];

const INQUIRY_SOURCES = ["WhatsApp", "Instagram", "Telphone", "Walk In", "Other"];

// ════════════════════════════════════════════════════════════════════════════
// UTILITY FUNCTIONS
// ════════════════════════════════════════════════════════════════════════════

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
  return new Date(Date.UTC(year, month - 1, day, 12, 0, 0, 0));
}

function pick(arr) {
  return arr[Math.floor(Math.random() * arr.length)];
}

// ════════════════════════════════════════════════════════════════════════════
// MAIN FUNCTION
// ════════════════════════════════════════════════════════════════════════════

async function main() {
  console.log(`Using schema: ${schema}`);
  console.log("═".repeat(60));
  console.log("STEP 1: Deleting ALL existing data...");
  console.log("═".repeat(60));

  // Delete in order to respect foreign keys
  console.log("  Deleting session bookings...");
  await prisma.sessionBooking.deleteMany({});

  console.log("  Deleting class sessions...");
  await prisma.classSession.deleteMany({});

  console.log("  Deleting member reservations...");
  await prisma.memberReservation.deleteMany({});

  console.log("  Deleting trial reservations...");
  await prisma.trialReservation.deleteMany({});

  console.log("  Deleting customer passes...");
  await prisma.customerPass.deleteMany({});

  console.log("  Deleting invoices...");
  await prisma.invoice.deleteMany({});

  console.log("  Deleting sales...");
  await prisma.sale.deleteMany({});

  console.log("  Deleting counseling responses...");
  await prisma.counselingResponse.deleteMany({});

  console.log("  Deleting assessment items...");
  await prisma.assessmentItem.deleteMany({});

  console.log("  Deleting assessments...");
  await prisma.assessment.deleteMany({});

  console.log("  Deleting assessment images...");
  await prisma.assessmentImage.deleteMany({});

  console.log("  Deleting memberships...");
  await prisma.membership.deleteMany({});

  console.log("  Deleting customers...");
  await prisma.customer.deleteMany({});

  console.log("  Deleting invoice counters...");
  await prisma.invoiceCounter.deleteMany({});

  console.log("  Deleting invoice sequences...");
  await prisma.invoiceSequence.deleteMany({});

  console.log("  Deleting rooms...");
  await prisma.room.deleteMany({});

  console.log("  Deleting employees (trainers)...");
  await prisma.employee.deleteMany({});

  console.log("\n✓ All transactional data deleted.\n");

  // ══════════════════════════════════════════════════════════════════════════
  // STEP 2: Delete Kuningan branch
  // ══════════════════════════════════════════════════════════════════════════
  console.log("═".repeat(60));
  console.log("STEP 2: Deleting Kuningan branch...");
  console.log("═".repeat(60));

  const kuningan = await prisma.branch.findFirst({
    where: { OR: [{ name: { contains: "Kuningan", mode: "insensitive" } }, { code: "KUN" }] },
  });

  if (kuningan) {
    await prisma.branch.delete({ where: { id: kuningan.id } });
    console.log(`  ✓ Deleted branch: ${kuningan.name} (${kuningan.code})\n`);
  } else {
    console.log("  (Kuningan branch not found, skipping)\n");
  }

  // ══════════════════════════════════════════════════════════════════════════
  // STEP 3: Ensure branches exist
  // ══════════════════════════════════════════════════════════════════════════
  console.log("═".repeat(60));
  console.log("STEP 3: Setting up branches...");
  console.log("═".repeat(60));

  for (const b of BRANCHES) {
    await prisma.branch.upsert({
      where: { code: b.code },
      create: { name: b.name, code: b.code, color: b.color, status: "active" },
      update: { name: b.name, color: b.color, status: "active" },
    });
    console.log(`  ✓ Branch: ${b.name} (${b.code})`);
  }

  const branches = await prisma.branch.findMany({
    where: { status: "active", code: { in: BRANCHES.map((b) => b.code) } },
    select: { id: true, name: true, code: true },
  });
  const branchByCode = new Map(branches.map((b) => [b.code, b]));

  // ══════════════════════════════════════════════════════════════════════════
  // STEP 4: Create trainers (3 per branch)
  // ══════════════════════════════════════════════════════════════════════════
  console.log("\n" + "═".repeat(60));
  console.log("STEP 4: Creating trainers (3 per branch)...");
  console.log("═".repeat(60));

  const trainersByBranch = new Map();

  for (const [code, trainers] of Object.entries(TRAINERS_PER_BRANCH)) {
    const branch = branchByCode.get(code);
    if (!branch) continue;

    const createdTrainers = [];
    for (const t of trainers) {
      const trainer = await prisma.employee.create({
        data: {
          name: t.name,
          email: t.email,
          branchId: branch.id,
          roleLabel: "Trainer",
          status: "active",
        },
      });
      createdTrainers.push(trainer);
      console.log(`  ✓ ${branch.code}: ${t.name}`);
    }
    trainersByBranch.set(branch.id, createdTrainers);
  }

  // ══════════════════════════════════════════════════════════════════════════
  // STEP 5: Get required packages
  // ══════════════════════════════════════════════════════════════════════════
  console.log("\n" + "═".repeat(60));
  console.log("STEP 5: Verifying packages...");
  console.log("═".repeat(60));

  const trialPackage = await prisma.package.findFirst({
    where: { code: "VIS-TRIAL-60" },
    select: { id: true, name: true, basePrice: true, sessions: true, validityMonths: true },
  });

  const memberPackage = await prisma.package.findFirst({
    where: { code: "MEM-3M-16-60" },
    select: { id: true, name: true, basePrice: true, sessions: true, validityMonths: true },
  });

  const memberPackage6M = await prisma.package.findFirst({
    where: { code: "MEM-6M-32-60" },
    select: { id: true, name: true, basePrice: true, sessions: true, validityMonths: true },
  });

  if (!trialPackage || !memberPackage) {
    throw new Error("Required packages not found! Run prisma seed first.");
  }

  console.log(`  ✓ Trial package: ${trialPackage.name}`);
  console.log(`  ✓ Member package (3M): ${memberPackage.name}`);
  if (memberPackage6M) console.log(`  ✓ Member package (6M): ${memberPackage6M.name}`);

  // ══════════════════════════════════════════════════════════════════════════
  // STEP 6: Create customers (15 per branch)
  // ══════════════════════════════════════════════════════════════════════════
  console.log("\n" + "═".repeat(60));
  console.log("STEP 6: Creating customers (15 per branch)...");
  console.log("═".repeat(60));

  const now = new Date();
  const today = createDateUTC(now.getFullYear(), now.getMonth() + 1, now.getDate());

  const stats = {
    customers: 0,
    trials: 0,
    salesNew: 0,
    salesRenewal: 0,
    memberSchedules: 0,
    groupSessions: 0,
    groupBookings: 0,
  };

  for (const [code, customers] of Object.entries(CUSTOMERS_PER_BRANCH)) {
    const branch = branchByCode.get(code);
    if (!branch) continue;

    const trainers = trainersByBranch.get(branch.id) ?? [];
    console.log(`\n  ── ${branch.name} (${code}) ──`);

    for (let i = 0; i < customers.length; i++) {
      const c = customers[i];
      const idx = i + 1;
      const trainer = trainers[i % trainers.length];

      // Determine customer category based on index
      const isTrialFreeScheduled = idx <= 2;
      const isTrialFreeDone = idx >= 3 && idx <= 4;
      const isTrialPaidDone = idx >= 5 && idx <= 6;
      const isMemberActiveNew = idx >= 7 && idx <= 9;
      const isMemberActiveRenewal = idx >= 10 && idx <= 11;
      const isMemberInactiveExhausted = idx >= 12 && idx <= 13;
      const isMemberInactiveExpired = idx >= 14 && idx <= 15;

      // Calculate dates
      const daysAgo = (16 - idx) * 5;
      const trialDate = isTrialFreeScheduled ? addDays(today, 3 + (idx * 2)) : addDays(today, -daysAgo);
      const bookingDate = addDays(trialDate, -2);

      // Determine global status
      let globalStatus = "trialFree";
      if (isTrialPaidDone) globalStatus = "trialPaid";
      if (isMemberActiveNew || isMemberActiveRenewal) globalStatus = "memberActive";
      if (isMemberInactiveExhausted || isMemberInactiveExpired) globalStatus = "memberInactive";

      // Create customer
      const customer = await prisma.customer.create({
        data: {
          fullName: c.name,
          phone: c.phone,
          gender: c.gender,
          age: c.age,
          branchId: branch.id,
          status: "active",
          globalStatus,
        },
      });
      stats.customers++;

      // Trial type and status
      const trialType = isTrialFreeScheduled || isTrialFreeDone ? "free" : "paid";
      const trialStatus = isTrialFreeScheduled ? "scheduled" : "done";
      const trialTime = createTimeOnly(9 + (idx % 6), idx % 2 === 0 ? 0 : 30);

      // Create trial reservation
      await prisma.trialReservation.create({
        data: {
          bookingDate,
          branchId: branch.id,
          fullName: c.name,
          whatsapp: c.phone,
          age: c.age,
          gender: c.gender,
          whyBooking: INQUIRY_SOURCES[idx % INQUIRY_SOURCES.length],
          trialAt: new Date(trialDate.getTime() + trialTime.getTime() - new Date(1970, 0, 1).getTime()),
          trialType,
          trainerId: trainer?.id ?? null,
          status: trialStatus,
          customerId: customer.id,
          notes: isTrialFreeScheduled ? "Scheduled for upcoming trial" : `Trial completed`,
        },
      });
      stats.trials++;

      // For non-scheduled trials, create counseling
      if (!isTrialFreeScheduled) {
        await prisma.counselingResponse.create({
          data: {
            customerId: customer.id,
            payload: {
              healthGoals: pick(["Posture improvement", "Pain relief", "Fitness", "Flexibility"]),
              previousExperience: pick(["None", "Gym", "Yoga", "Pilates"]),
              medicalConditions: pick(["None", "Back pain", "Knee issues"]),
            },
          },
        });
      }

      // Members: create sales and passes
      if (isMemberActiveNew || isMemberActiveRenewal || isMemberInactiveExhausted || isMemberInactiveExpired) {
        const pkg = (idx % 3 === 0 && memberPackage6M) ? memberPackage6M : memberPackage;

        // For renewal customers, create initial expired sale first
        if (isMemberActiveRenewal) {
          const oldSaleDate = addDays(today, -150);
          const oldSale = await prisma.$transaction(async (tx) => {
            const invoice = await allocateInvoiceNumber(tx, branch.id, code, oldSaleDate);
            const s = await tx.sale.create({
              data: {
                customerId: customer.id,
                packageId: pkg.id,
                branchId: branch.id,
                date: oldSaleDate,
                saleType: "new",
                basePrice: pkg.basePrice,
                finalPrice: pkg.basePrice,
                paymentStatus: "paid",
                notes: "Initial membership (expired)",
              },
            });
            await tx.invoice.create({
              data: { saleId: s.id, number: invoice.number, issuedAt: oldSaleDate },
            });
            return s;
          });
          stats.salesNew++;

          await prisma.customerPass.create({
            data: {
              customerId: customer.id,
              saleId: oldSale.id,
              totalSessions: pkg.sessions,
              remainingSessions: 0,
              expiresAt: addMonths(oldSaleDate, pkg.validityMonths),
              status: "expired",
            },
          });
        }

        // Main sale
        const saleDate = isMemberInactiveExpired
          ? addDays(today, -120)
          : addDays(trialDate, 1);
        const saleType = isMemberActiveRenewal ? "renewal" : "new";

        const sale = await prisma.$transaction(async (tx) => {
          const invoice = await allocateInvoiceNumber(tx, branch.id, code, saleDate);
          const s = await tx.sale.create({
            data: {
              customerId: customer.id,
              packageId: pkg.id,
              branchId: branch.id,
              date: saleDate,
              saleType,
              basePrice: pkg.basePrice,
              finalPrice: pkg.basePrice - (idx % 2 === 0 ? 100000 : 0), // Some with discount
              paymentStatus: "paid",
              notes: saleType === "renewal" ? "Renewal purchase" : "New member purchase",
            },
          });
          await tx.invoice.create({
            data: { saleId: s.id, number: invoice.number, issuedAt: saleDate },
          });
          return s;
        });

        if (saleType === "renewal") {
          stats.salesRenewal++;
        } else {
          stats.salesNew++;
        }

        // Calculate sessions
        let usedSessions = 0;
        let passStatus = "active";
        const expiresAt = addMonths(saleDate, pkg.validityMonths);

        if (isMemberActiveNew) {
          usedSessions = 2 + (idx - 7); // 2, 3, 4 sessions used
        } else if (isMemberActiveRenewal) {
          usedSessions = 1 + (idx - 10); // 1, 2 sessions used
        } else if (isMemberInactiveExhausted) {
          usedSessions = pkg.sessions;
          passStatus = "exhausted";
        } else if (isMemberInactiveExpired) {
          usedSessions = Math.floor(pkg.sessions * 0.6);
          passStatus = "expired";
        }

        const remainingSessions = Math.max(0, pkg.sessions - usedSessions);

        await prisma.customerPass.create({
          data: {
            customerId: customer.id,
            saleId: sale.id,
            totalSessions: pkg.sessions,
            remainingSessions,
            expiresAt,
            status: passStatus,
          },
        });

        // Create done member reservations
        for (let s = 0; s < usedSessions; s++) {
          const scheduleDate = addDays(saleDate, 5 + s * 3);
          const startHour = 9 + (s % 6);
          await prisma.memberReservation.create({
            data: {
              branchId: branch.id,
              customerId: customer.id,
              trainerId: trainers[(s + idx) % trainers.length]?.id ?? null,
              date: scheduleDate,
              startTime: createTimeOnly(startHour, 0),
              endTime: createTimeOnly(startHour + 1, 0),
              status: "done",
              notes: `Session ${s + 1}`,
            },
          });
          stats.memberSchedules++;
        }

        // Create upcoming schedules for active members
        if ((isMemberActiveNew || isMemberActiveRenewal) && remainingSessions > 0) {
          const upcomingCount = Math.min(2, remainingSessions);
          for (let s = 0; s < upcomingCount; s++) {
            const scheduleDate = addDays(today, 2 + s * 3);
            const startHour = 10 + s;
            await prisma.memberReservation.create({
              data: {
                branchId: branch.id,
                customerId: customer.id,
                trainerId: trainers[(s + idx) % trainers.length]?.id ?? null,
                date: scheduleDate,
                startTime: createTimeOnly(startHour, 0),
                endTime: createTimeOnly(startHour + 1, 0),
                status: "scheduled",
                notes: "Upcoming session",
              },
            });
            stats.memberSchedules++;
          }
        }
      }

      // Log customer
      const statusLabel =
        isTrialFreeScheduled ? "Trial Free (scheduled)" :
        isTrialFreeDone ? "Trial Free (done)" :
        isTrialPaidDone ? "Trial Paid (done)" :
        isMemberActiveNew ? "Member Active (new)" :
        isMemberActiveRenewal ? "Member Active (renewal)" :
        isMemberInactiveExhausted ? "Member Inactive (exhausted)" :
        "Member Inactive (expired)";

      console.log(`    ${idx}. ${c.name} — ${statusLabel}`);
    }
  }

  // ══════════════════════════════════════════════════════════════════════════
  // STEP 7: Create group class sessions
  // ══════════════════════════════════════════════════════════════════════════
  console.log("\n" + "═".repeat(60));
  console.log("STEP 7: Creating group class sessions...");
  console.log("═".repeat(60));

  for (const branch of branches) {
    const trainers = trainersByBranch.get(branch.id) ?? [];
    console.log(`\n  ── ${branch.name} ──`);

    for (let i = 0; i < GROUP_CLASSES.length; i++) {
      const className = GROUP_CLASSES[i];
      const sessionDate = addDays(today, 1 + i);
      const startHour = 9 + i * 2;
      const trainer = trainers[i % trainers.length];

      await prisma.classSession.create({
        data: {
          title: className,
          kind: "groupSession",
          groupName: className,
          branchId: branch.id,
          trainerId: trainer?.id ?? null,
          date: sessionDate,
          startTime: createTimeOnly(startHour, 0),
          endTime: createTimeOnly(startHour + 1, 0),
          capacity: 10,
          status: "scheduled",
        },
      });
      stats.groupSessions++;
      console.log(`    ✓ ${className} — ${sessionDate.toISOString().split("T")[0]}`);
    }
  }

  // ══════════════════════════════════════════════════════════════════════════
  // SUMMARY
  // ══════════════════════════════════════════════════════════════════════════
  console.log("\n" + "═".repeat(60));
  console.log("SUMMARY");
  console.log("═".repeat(60));
  console.log(`  Branches: ${branches.length}`);
  console.log(`  Trainers: ${branches.length * 3}`);
  console.log(`  Customers: ${stats.customers}`);
  console.log(`  Trial Reservations: ${stats.trials}`);
  console.log(`  Sales (New): ${stats.salesNew}`);
  console.log(`  Sales (Renewal): ${stats.salesRenewal}`);
  console.log(`  Member Schedules: ${stats.memberSchedules}`);
  console.log(`  Group Sessions: ${stats.groupSessions}`);
  console.log("═".repeat(60));
  console.log("\n✓ Database reset and seeding complete!\n");

  await prisma.$disconnect();
  await pool.end();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});

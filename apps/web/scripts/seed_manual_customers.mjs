/**
 * Manual Customer Seed Script
 * 
 * Creates 10 new customers per branch following the proper web flow:
 * 1. Trial Reservation (free or paid)
 * 2. Sale (trial package or membership)
 * 3. Member Reservation (sessions)
 * 
 * Business Rules:
 * - One trainer belongs to 1 branch only
 * - Customer can only do 1 trial
 * - If trial paid -> can take "Visitor - Trial (First Time) - 60 Menit"
 * - One customer belongs to 1 branch
 * - Schedules are proper for KPI/analysis
 */

import "dotenv/config";
import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { Pool } from "pg";

// ─────────────────────────────────────────────────────────────────────────────
// Configuration
// ─────────────────────────────────────────────────────────────────────────────

const CUSTOMERS_PER_BRANCH = 10;
const SEED_PREFIX = "Manual"; // Prefix for easy identification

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

function addSearchPathToUrl(url, schemaName) {
  try {
    const parsed = new URL(url);
    parsed.searchParams.set("options", `-c search_path=${schemaName},public`);
    return parsed.toString();
  } catch {
    return url;
  }
}

function getSchemaFromUrl(url) {
  try {
    return new URL(url).searchParams.get("schema") ?? "sync";
  } catch {
    return "sync";
  }
}

const databaseUrl = resolveDatabaseUrl();
const schema = getSchemaFromUrl(databaseUrl);
const connectionStringWithOptions = addSearchPathToUrl(databaseUrl, schema);
const pool = new Pool({ connectionString: connectionStringWithOptions });
const prisma = new PrismaClient({
  adapter: new PrismaPg(pool, { schema }),
});

// ─────────────────────────────────────────────────────────────────────────────
// Customer Data Templates - Realistic Indonesian names
// ─────────────────────────────────────────────────────────────────────────────

const CUSTOMER_TEMPLATES = [
  // Customers who will do FREE trial, then become inactive (didn't purchase)
  { firstName: "Anisa", lastName: "Rahmawati", gender: "F", age: 28, flowType: "trialFreeOnly" },
  { firstName: "Bagus", lastName: "Prasetyo", gender: "M", age: 32, flowType: "trialFreeOnly" },
  
  // Customers who will do PAID trial, then become inactive (didn't continue)
  { firstName: "Cantika", lastName: "Dewi", gender: "F", age: 25, flowType: "trialPaidOnly" },
  { firstName: "Dimas", lastName: "Saputra", gender: "M", age: 35, flowType: "trialPaidOnly" },
  
  // Customers who did FREE trial, then purchased membership
  { firstName: "Eka", lastName: "Permata", gender: "F", age: 30, flowType: "trialFreeThenMember" },
  { firstName: "Farhan", lastName: "Hidayat", gender: "M", age: 27, flowType: "trialFreeThenMember" },
  
  // Customers who did PAID trial, then purchased membership
  { firstName: "Gita", lastName: "Anggraeni", gender: "F", age: 24, flowType: "trialPaidThenMember" },
  { firstName: "Hendra", lastName: "Wijaya", gender: "M", age: 38, flowType: "trialPaidThenMember" },
  
  // Customers who became member directly (skipped trial)
  { firstName: "Intan", lastName: "Kusuma", gender: "F", age: 29, flowType: "directMember" },
  { firstName: "Joko", lastName: "Santoso", gender: "M", age: 40, flowType: "directMember" },
];

// ─────────────────────────────────────────────────────────────────────────────
// Helper Functions
// ─────────────────────────────────────────────────────────────────────────────

function randomDateInRange(daysBack, daysForward = 0) {
  const now = Date.now();
  const rangeMs = (daysBack + daysForward) * 24 * 60 * 60 * 1000;
  const offsetMs = Math.floor(Math.random() * rangeMs) - (daysBack * 24 * 60 * 60 * 1000);
  return new Date(now + offsetMs);
}

function dateOnly(d) {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

function timeOnly(hours, minutes) {
  return new Date(1970, 0, 1, hours, minutes, 0, 0);
}

function addDays(date, days) {
  const d = new Date(date);
  d.setDate(d.getDate() + days);
  return d;
}

function addMonths(date, months) {
  const d = new Date(date);
  d.setMonth(d.getMonth() + months);
  return d;
}

function periodYYMM(d) {
  const yy = String(d.getFullYear()).slice(-2);
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  return `${yy}${mm}`;
}

function formatInvoiceNumber(branchCode, yymm, seq) {
  return `BM${branchCode}-${yymm}/${String(seq).padStart(4, "0")}`;
}

async function allocateInvoiceNumber(tx, branchId, issuedAt) {
  const yymm = periodYYMM(issuedAt);
  const branch = await tx.branch.findUnique({
    where: { id: branchId },
    select: { code: true },
  });
  const branchCode = (branch?.code || "XXX").toUpperCase();
  
  const seqRow = await tx.invoiceSequence.upsert({
    where: { branchId_period: { branchId, period: yymm } },
    create: { branchId, period: yymm, next: 2 },
    update: { next: { increment: 1 } },
    select: { next: true },
  });
  
  const seq = seqRow.next - 1;
  return formatInvoiceNumber(branchCode, yymm, seq);
}

// ─────────────────────────────────────────────────────────────────────────────
// Main Seeding Function
// ─────────────────────────────────────────────────────────────────────────────

async function main() {
  console.log(`\n${"=".repeat(60)}`);
  console.log(`Manual Customer Seed - Schema: ${schema}`);
  console.log(`${"=".repeat(60)}\n`);

  // Fetch all branches
  const branches = await prisma.branch.findMany({
    where: { status: "active" },
    include: {
      employees: {
        where: { roleLabel: "Trainer", status: "active" },
        select: { id: true, name: true },
      },
    },
    orderBy: { name: "asc" },
  });

  if (branches.length === 0) {
    console.error("No branches found. Run the main seed first.");
    process.exit(1);
  }

  // Fetch packages
  const trialPackage = await prisma.package.findFirst({
    where: { name: { contains: "Trial" } },
    select: { id: true, name: true, basePrice: true, sessions: true, validityMonths: true },
  });

  const membershipPackages = await prisma.package.findMany({
    where: { type: "package", status: "active" },
    select: { id: true, name: true, basePrice: true, sessions: true, validityMonths: true },
    orderBy: { basePrice: "asc" },
  });

  if (!trialPackage) {
    console.error("Trial package not found.");
    process.exit(1);
  }

  console.log(`Found ${branches.length} branches:`);
  branches.forEach(b => console.log(`  - ${b.name} (${b.code}): ${b.employees.length} trainers`));
  console.log(`\nTrial Package: ${trialPackage.name}`);
  console.log(`Membership Packages: ${membershipPackages.length} available\n`);

  // Clean up previous manual seed data
  console.log("Cleaning up previous manual seed data...");
  const existingManualCustomers = await prisma.customer.findMany({
    where: { fullName: { startsWith: `${SEED_PREFIX} ` } },
    select: { id: true },
  });

  if (existingManualCustomers.length > 0) {
    const customerIds = existingManualCustomers.map(c => c.id);
    
    // Delete related records in order
    await prisma.memberReservation.deleteMany({ where: { customerId: { in: customerIds } } });
    await prisma.trialReservation.deleteMany({ where: { customerId: { in: customerIds } } });
    
    const sales = await prisma.sale.findMany({
      where: { customerId: { in: customerIds } },
      select: { id: true },
    });
    const saleIds = sales.map(s => s.id);
    
    if (saleIds.length > 0) {
      await prisma.invoice.deleteMany({ where: { saleId: { in: saleIds } } });
      await prisma.customerPass.deleteMany({ where: { saleId: { in: saleIds } } });
      await prisma.sale.deleteMany({ where: { id: { in: saleIds } } });
    }
    
    await prisma.counselingResponse.deleteMany({ where: { customerId: { in: customerIds } } });
    await prisma.membership.deleteMany({ where: { customerId: { in: customerIds } } });
    await prisma.customer.deleteMany({ where: { id: { in: customerIds } } });
    
    console.log(`  Removed ${existingManualCustomers.length} existing manual customers.\n`);
  }

  let totalCustomers = 0;
  let totalTrials = 0;
  let totalSales = 0;
  let totalReservations = 0;

  // Process each branch
  for (const branch of branches) {
    console.log(`\n${"─".repeat(50)}`);
    console.log(`Processing branch: ${branch.name} (${branch.code})`);
    console.log(`${"─".repeat(50)}`);

    const trainers = branch.employees;
    if (trainers.length === 0) {
      console.warn(`  ⚠️  No trainers in ${branch.name}, skipping.`);
      continue;
    }

    let branchCustomers = 0;
    let branchTrials = 0;
    let branchSales = 0;
    let branchReservations = 0;

    // Create 10 customers for this branch
    for (let i = 0; i < CUSTOMERS_PER_BRANCH; i++) {
      const template = CUSTOMER_TEMPLATES[i % CUSTOMER_TEMPLATES.length];
      const customerFullName = `${SEED_PREFIX} ${template.firstName} ${template.lastName}`;
      const customerPhone = `08${String(1000000000 + Math.floor(Math.random() * 9000000000)).slice(0, 10)}`;
      const customerEmail = `${template.firstName.toLowerCase()}.${template.lastName.toLowerCase()}@test.bemore.id`;
      
      // Assign a consistent trainer for this customer (round-robin)
      const assignedTrainer = trainers[i % trainers.length];

      console.log(`\n  Creating: ${customerFullName} (${template.flowType})`);
      console.log(`    Trainer: ${assignedTrainer.name}`);

      await prisma.$transaction(async (tx) => {
        // ─────────────────────────────────────────────────────────────────────
        // Step 1: Create Customer
        // ─────────────────────────────────────────────────────────────────────
        let globalStatus = "trialFree";
        
        const customer = await tx.customer.create({
          data: {
            fullName: customerFullName,
            phone: customerPhone,
            email: customerEmail,
            gender: template.gender,
            age: template.age,
            branchId: branch.id,
            status: "active",
            globalStatus: globalStatus,
          },
        });
        branchCustomers++;
        console.log(`    ✓ Customer created: ${customer.id}`);

        // ─────────────────────────────────────────────────────────────────────
        // Step 2: Create Trial Reservation (if applicable)
        // ─────────────────────────────────────────────────────────────────────
        const hasTrialStep = !template.flowType.startsWith("direct");
        const isPaidTrial = template.flowType.includes("Paid");
        
        if (hasTrialStep) {
          const trialBookingDate = randomDateInRange(30); // 30 days ago
          const trialDate = addDays(trialBookingDate, 3); // Trial scheduled 3 days after booking
          const trialTime = timeOnly(9 + Math.floor(Math.random() * 8), 0); // 09:00 - 17:00
          
          let trialStatus = "done"; // Most trials are completed
          if (template.flowType === "trialFreeOnly") {
            trialStatus = Math.random() > 0.5 ? "done" : "noShow";
          }

          await tx.trialReservation.create({
            data: {
              bookingDate: trialBookingDate,
              whatsapp: customerPhone,
              fullName: customerFullName,
              age: template.age,
              gender: template.gender,
              branchId: branch.id,
              trialAt: trialDate,
              trialType: isPaidTrial ? "paid" : "free",
              whyBooking: "Ingin meningkatkan kesehatan dan kebugaran",
              status: trialStatus,
              notes: null,
              trainerId: assignedTrainer.id,
              customerId: customer.id,
            },
          });
          branchTrials++;
          console.log(`    ✓ Trial reservation: ${isPaidTrial ? "PAID" : "FREE"} - ${trialStatus}`);

          // Update customer global status based on trial type
          if (isPaidTrial) {
            await tx.customer.update({
              where: { id: customer.id },
              data: { globalStatus: "trialPaid" },
            });
          }
        }

        // ─────────────────────────────────────────────────────────────────────
        // Step 3: Create Sale (if applicable)
        // ─────────────────────────────────────────────────────────────────────
        const hasSaleStep = template.flowType.includes("Member") || template.flowType === "trialPaidOnly";
        
        if (hasSaleStep) {
          // Determine which package to purchase
          let pkg;
          let saleDate;
          
          if (template.flowType === "trialPaidOnly") {
            // Purchased trial package only
            pkg = trialPackage;
            saleDate = randomDateInRange(25);
          } else {
            // Purchased membership package
            pkg = membershipPackages[Math.floor(Math.random() * membershipPackages.length)];
            saleDate = randomDateInRange(20);
          }

          const issuedAt = new Date();
          const invoiceNumber = await allocateInvoiceNumber(tx, branch.id, issuedAt);

          const sale = await tx.sale.create({
            data: {
              date: saleDate,
              branchId: branch.id,
              customerId: customer.id,
              packageId: pkg.id,
              saleType: "new",
              basePrice: pkg.basePrice,
              discount: 0,
              finalPrice: pkg.basePrice,
              paymentStatus: "paid",
              paymentMethod: "Transfer Bank",
              notes: null,
              invoice: {
                create: {
                  number: invoiceNumber,
                  issuedAt,
                },
              },
            },
          });
          branchSales++;
          console.log(`    ✓ Sale created: ${pkg.name} - ${invoiceNumber}`);

          // Create CustomerPass
          const totalSessions = pkg.sessions || 1;
          const expiresAt = pkg.validityMonths > 0 ? addMonths(saleDate, pkg.validityMonths) : null;
          const isTrial = pkg.name.toLowerCase().includes("trial");
          
          // For active members, some sessions should be used
          let remainingSessions = totalSessions;
          if (!isTrial && template.flowType.includes("Member")) {
            remainingSessions = Math.max(1, Math.floor(totalSessions * (0.3 + Math.random() * 0.5)));
          }

          const passStatus = remainingSessions > 0 ? "active" : "exhausted";

          await tx.customerPass.create({
            data: {
              customerId: customer.id,
              saleId: sale.id,
              totalSessions,
              remainingSessions,
              expiresAt,
              status: passStatus,
            },
          });

          // Update customer global status
          const newGlobalStatus = isTrial ? "trialPaid" : "memberActive";
          await tx.customer.update({
            where: { id: customer.id },
            data: { globalStatus: newGlobalStatus },
          });
          console.log(`    ✓ CustomerPass: ${remainingSessions}/${totalSessions} sessions - ${passStatus}`);

          // ─────────────────────────────────────────────────────────────────────
          // Step 4: Create Member Reservations (if member)
          // ─────────────────────────────────────────────────────────────────────
          if (!isTrial && template.flowType.includes("Member")) {
            const usedSessions = totalSessions - remainingSessions;
            
            for (let s = 0; s < usedSessions; s++) {
              const reservationDate = addDays(saleDate, (s + 1) * 3); // Every 3 days
              const startHour = 9 + Math.floor(Math.random() * 8); // 09:00 - 17:00
              const startTime = timeOnly(startHour, 0);
              const endTime = timeOnly(startHour + 1, 0);

              // Determine status based on date
              const now = new Date();
              let status = "done";
              if (reservationDate > now) {
                status = "scheduled";
              } else if (Math.random() > 0.9) {
                status = "noShow";
              }

              await tx.memberReservation.create({
                data: {
                  branchId: branch.id,
                  customerId: customer.id,
                  trainerId: assignedTrainer.id,
                  date: dateOnly(reservationDate),
                  startTime,
                  endTime,
                  status,
                  notes: null,
                },
              });
              branchReservations++;
            }

            if (usedSessions > 0) {
              console.log(`    ✓ Member reservations: ${usedSessions} sessions booked`);
            }
          }
        }

        // ─────────────────────────────────────────────────────────────────────
        // Step 5: Create Membership record (if applicable)
        // ─────────────────────────────────────────────────────────────────────
        if (template.flowType.includes("Member")) {
          const membershipStatus = template.flowType === "directMember" ? "active" : "active";
          await tx.membership.create({
            data: {
              customerId: customer.id,
              branchId: branch.id,
              status: membershipStatus,
              startedAt: new Date(),
            },
          });
          console.log(`    ✓ Membership: ${membershipStatus}`);
        }
      });
    }

    console.log(`\n  Branch ${branch.name} summary:`);
    console.log(`    - Customers: ${branchCustomers}`);
    console.log(`    - Trials: ${branchTrials}`);
    console.log(`    - Sales: ${branchSales}`);
    console.log(`    - Reservations: ${branchReservations}`);

    totalCustomers += branchCustomers;
    totalTrials += branchTrials;
    totalSales += branchSales;
    totalReservations += branchReservations;
  }

  console.log(`\n${"=".repeat(60)}`);
  console.log("SEED COMPLETE - Summary");
  console.log(`${"=".repeat(60)}`);
  console.log(`Total Customers: ${totalCustomers}`);
  console.log(`Total Trials: ${totalTrials}`);
  console.log(`Total Sales: ${totalSales}`);
  console.log(`Total Reservations: ${totalReservations}`);
  console.log(`${"=".repeat(60)}\n`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
    await pool.end();
  });

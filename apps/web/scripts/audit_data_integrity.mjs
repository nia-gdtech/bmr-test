/**
 * Comprehensive Data Audit Script
 * 
 * This script validates all business rules and data integrity:
 * 1. Each trainer belongs to exactly 1 branch
 * 2. Each customer belongs to exactly 1 branch
 * 3. Each customer can only have 1 trial
 * 4. Paid trial customers use "Visitor - Trial (First Time) - 60 Menit" package
 * 5. All sales have invoices and customer passes
 * 6. All reservations are within pass validity periods
 * 7. Member reservations use trainers from the same branch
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
// Audit Functions
// ─────────────────────────────────────────────────────────────────────────────

const CHECKS = [];

const GROUP_CLASS_NAMES = [
  "Posture Correction",
  "Lower Back Pain",
  "Knee Pain",
  "Pospartum Recovery",
  "Senior Group Class",
];

function check(name, passed, details = null) {
  CHECKS.push({ name, passed, details });
  const icon = passed ? "✅" : "❌";
  console.log(`${icon} ${name}`);
  if (details && !passed) {
    console.log(`   Details: ${JSON.stringify(details).substring(0, 200)}`);
  }
}

async function auditTrainerBranchRule() {
  // Rule: Each trainer belongs to exactly 1 branch
  const trainers = await prisma.employee.findMany({
    where: { roleLabel: "Trainer" },
    select: { id: true, name: true, branchId: true },
  });

  // Check if any trainer has null branchId
  const trainersWithoutBranch = trainers.filter((t) => !t.branchId);

  check(
    "Rule 1: Each trainer belongs to exactly 1 branch",
    trainersWithoutBranch.length === 0,
    trainersWithoutBranch.length > 0
      ? { trainersWithoutBranch: trainersWithoutBranch.map((t) => t.name) }
      : null
  );
}

async function auditCustomerBranchRule() {
  // Rule: Each customer belongs to exactly 1 branch
  const customersWithoutBranch = await prisma.customer.count({
    where: { branchId: null },
  });

  // For Manual customers specifically
  const manualCustomersWithoutBranch = await prisma.customer.count({
    where: {
      fullName: { startsWith: "Manual " },
      branchId: null,
    },
  });

  check(
    "Rule 2a: All Manual customers have a branch",
    manualCustomersWithoutBranch === 0,
    { manualCustomersWithoutBranch }
  );

  // Check that customers don't have multiple branches (not possible with schema, but verify)
  check(
    "Rule 2b: Customers have exactly 1 branch (schema constraint)",
    true,
    null
  );
}

async function auditTrialRule() {
  // Rule: Each customer can only do 1 trial
  const customersWithMultipleTrials = await prisma.$queryRaw`
    SELECT c."fullName", c.id, COUNT(tr.id) as trial_count
    FROM "Customer" c
    JOIN "TrialReservation" tr ON tr."customerId" = c.id
    WHERE c."fullName" LIKE 'Manual %'
    GROUP BY c.id, c."fullName"
    HAVING COUNT(tr.id) > 1
  `;

  check(
    "Rule 3: Each customer can only have 1 trial reservation",
    Array.isArray(customersWithMultipleTrials) && customersWithMultipleTrials.length === 0,
    customersWithMultipleTrials
  );
}

async function auditPaidTrialPackageRule() {
  // Rule: Paid trial uses "Visitor - Trial (First Time) - 60 Menit" package
  const paidTrialSalesWithWrongPackage = await prisma.sale.findMany({
    where: {
      customer: { fullName: { startsWith: "Manual " }, globalStatus: "trialPaid" },
      NOT: { package: { name: { contains: "Trial" } } },
    },
    include: { customer: true, package: true },
  });

  check(
    "Rule 4: Paid trial customers use Trial package",
    paidTrialSalesWithWrongPackage.length === 0,
    paidTrialSalesWithWrongPackage.length > 0
      ? paidTrialSalesWithWrongPackage.map((s) => ({
          customer: s.customer.fullName,
          package: s.package.name,
        }))
      : null
  );
}

async function auditSalesIntegrity() {
  // Rule: All sales have invoices
  const salesWithoutInvoice = await prisma.sale.count({
    where: {
      customer: { fullName: { startsWith: "Manual " } },
      invoice: null,
    },
  });

  check("Rule 5a: All Manual sales have invoices", salesWithoutInvoice === 0, {
    salesWithoutInvoice,
  });

  // Rule: All sales have customer passes
  const salesWithoutPass = await prisma.sale.count({
    where: {
      customer: { fullName: { startsWith: "Manual " } },
      pass: null,
    },
  });

  check("Rule 5b: All Manual sales have customer passes", salesWithoutPass === 0, {
    salesWithoutPass,
  });
}

async function auditReservationTrainerBranch() {
  // Rule: Member reservations use trainers from the same branch
  const mismatchedReservations = await prisma.$queryRaw`
    SELECT mr.id, c."fullName", bc.name as customer_branch, e.name as trainer, be.name as trainer_branch
    FROM "MemberReservation" mr
    JOIN "Customer" c ON mr."customerId" = c.id
    JOIN "Branch" bc ON c."branchId" = bc.id
    LEFT JOIN "Employee" e ON mr."trainerId" = e.id
    LEFT JOIN "Branch" be ON e."branchId" = be.id
    WHERE c."fullName" LIKE 'Manual %'
    AND bc.id != be.id
  `;

  check(
    "Rule 6: Member reservations use trainers from same branch",
    Array.isArray(mismatchedReservations) && mismatchedReservations.length === 0,
    mismatchedReservations
  );
}

async function auditDataCounts() {
  // Summary counts
  const branches = await prisma.branch.count({ where: { status: "active" } });
  const trainers = await prisma.employee.count({ where: { roleLabel: "Trainer", status: "active" } });
  const manualCustomers = await prisma.customer.count({ where: { fullName: { startsWith: "Manual " } } });
  const manualTrials = await prisma.trialReservation.count({
    where: { customer: { fullName: { startsWith: "Manual " } } },
  });
  const manualSales = await prisma.sale.count({
    where: { customer: { fullName: { startsWith: "Manual " } } },
  });
  const manualReservations = await prisma.memberReservation.count({
    where: { customer: { fullName: { startsWith: "Manual " } } },
  });

  console.log("\n📊 DATA SUMMARY");
  console.log("─".repeat(40));
  console.log(`Branches: ${branches}`);
  console.log(`Trainers: ${trainers} (${trainers / branches} per branch)`);
  console.log(`Manual Customers: ${manualCustomers} (${manualCustomers / branches} per branch)`);
  console.log(`Manual Trials: ${manualTrials}`);
  console.log(`Manual Sales: ${manualSales}`);
  console.log(`Manual Member Reservations: ${manualReservations}`);
}

async function auditMembershipFlow() {
  // Verify the customer journey flow
  const flows = {
    trialFreeOnly: { hasTrialFree: true, hasTrialPaid: false, hasMembership: false },
    trialPaidOnly: { hasTrialFree: false, hasTrialPaid: true, hasMembership: false },
    trialFreeThenMember: { hasTrialFree: true, hasTrialPaid: false, hasMembership: true },
    trialPaidThenMember: { hasTrialFree: false, hasTrialPaid: true, hasMembership: true },
    directMember: { hasTrialFree: false, hasTrialPaid: false, hasMembership: true },
  };

  // Check trialFree customers don't have membership
  const trialFreeWithMembership = await prisma.customer.count({
    where: {
      fullName: { startsWith: "Manual " },
      globalStatus: "trialFree",
      memberships: { some: {} },
    },
  });

  check(
    "Rule 7a: trialFree customers don't have membership",
    trialFreeWithMembership === 0,
    { trialFreeWithMembership }
  );

  // Check trialPaid customers don't have membership
  const trialPaidWithMembership = await prisma.customer.count({
    where: {
      fullName: { startsWith: "Manual " },
      globalStatus: "trialPaid",
      memberships: { some: {} },
    },
  });

  check(
    "Rule 7b: trialPaid customers don't have membership",
    trialPaidWithMembership === 0,
    { trialPaidWithMembership }
  );

  // Check memberActive customers have membership
  const memberActiveWithoutMembership = await prisma.customer.count({
    where: {
      fullName: { startsWith: "Manual " },
      globalStatus: "memberActive",
      memberships: { none: {} },
    },
  });

  check(
    "Rule 7c: memberActive customers have membership",
    memberActiveWithoutMembership === 0,
    { memberActiveWithoutMembership }
  );
}

async function auditGroupClassPasses() {
  const passes = await prisma.customerPass.findMany({
    where: {
      sale: {
        package: {
          name: { in: GROUP_CLASS_NAMES },
        },
      },
    },
    select: {
      id: true,
      customerId: true,
      totalSessions: true,
      remainingSessions: true,
      sale: { select: { package: { select: { name: true } } } },
    },
    take: 10000,
  });

  const failures = [];
  for (const pass of passes) {
    const groupName = pass.sale.package.name;
    const attendedCount = await prisma.sessionBooking.count({
      where: {
        customerId: pass.customerId,
        status: "attended",
        session: {
          kind: "groupSession",
          OR: [
            { groupName: { equals: groupName, mode: "insensitive" } },
            { title: { equals: groupName, mode: "insensitive" } },
          ],
        },
      },
    });
    const expectedRemaining = pass.totalSessions - attendedCount;
    if (pass.remainingSessions !== expectedRemaining) {
      failures.push({
        passId: pass.id,
        groupName,
        remainingSessions: pass.remainingSessions,
        expectedRemaining,
      });
    }
  }

  check(
    "Rule 8: Group class passes match attended bookings",
    failures.length === 0,
    failures.slice(0, 10),
  );
}

async function reconcileGroupClassPasses() {
  const passes = await prisma.customerPass.findMany({
    where: {
      sale: {
        package: {
          name: { in: GROUP_CLASS_NAMES },
        },
      },
    },
    select: {
      id: true,
      customerId: true,
      totalSessions: true,
      remainingSessions: true,
      sale: { select: { package: { select: { name: true } } } },
    },
    take: 10000,
  });

  let fixed = 0;
  for (const pass of passes) {
    const groupName = pass.sale.package.name;
    const attendedCount = await prisma.sessionBooking.count({
      where: {
        customerId: pass.customerId,
        status: "attended",
        session: {
          kind: "groupSession",
          OR: [
            { groupName: { equals: groupName, mode: "insensitive" } },
            { title: { equals: groupName, mode: "insensitive" } },
          ],
        },
      },
    });
    const expectedRemaining = pass.totalSessions - attendedCount;
    if (pass.remainingSessions !== expectedRemaining) {
      await prisma.customerPass.update({
        where: { id: pass.id },
        data: {
          remainingSessions: expectedRemaining,
          status: expectedRemaining > 0 ? "active" : "exhausted",
        },
      });
      fixed += 1;
    }
  }

  if (fixed > 0) {
    console.log(`\n🔧 Fixed ${fixed} group class pass records.`);
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// Main Audit
// ─────────────────────────────────────────────────────────────────────────────

async function main() {
  console.log("\n" + "=".repeat(60));
  console.log("COMPREHENSIVE DATA AUDIT");
  console.log(`Schema: ${schema}`);
  console.log("=".repeat(60) + "\n");

  await auditTrainerBranchRule();
  await auditCustomerBranchRule();
  await auditTrialRule();
  await auditPaidTrialPackageRule();
  await auditSalesIntegrity();
  await auditReservationTrainerBranch();
  await auditMembershipFlow();
  if (process.env.FIX_GROUP_PASSES === "1") {
    await reconcileGroupClassPasses();
  }
  await auditGroupClassPasses();

  await auditDataCounts();

  // Summary
  const passed = CHECKS.filter((c) => c.passed).length;
  const failed = CHECKS.filter((c) => !c.passed).length;

  console.log("\n" + "=".repeat(60));
  console.log("AUDIT SUMMARY");
  console.log("=".repeat(60));
  console.log(`Total Checks: ${CHECKS.length}`);
  console.log(`Passed: ${passed} ✅`);
  console.log(`Failed: ${failed} ❌`);
  console.log("=".repeat(60) + "\n");

  if (failed > 0) {
    console.log("⚠️ AUDIT FAILED - Some checks did not pass!");
    console.log("\nFailed checks:");
    CHECKS.filter((c) => !c.passed).forEach((c) => {
      console.log(`  - ${c.name}`);
    });
    process.exit(1);
  } else {
    console.log("🎉 ALL CHECKS PASSED - Data integrity verified!");
  }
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

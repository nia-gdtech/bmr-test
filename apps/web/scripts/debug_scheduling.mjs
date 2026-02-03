/**
 * Debug script to investigate scheduling page issues:
 * 1. Why member dropdown is empty
 * 2. Why only PIK branch is showing
 */
import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import pg from "pg";

const { Pool } = pg;

async function main() {
  const pool = new Pool({ connectionString: process.env.DATABASE_URL });
  const adapter = new PrismaPg(pool);
  const prisma = new PrismaClient({ adapter });

  try {
    console.log("=== DEBUGGING SCHEDULING PAGE ISSUES ===\n");

    // 1. Check branches
    console.log("1. BRANCHES:");
    const branches = await prisma.branch.findMany({
      where: { status: "active" },
      orderBy: { code: "asc" },
      select: { id: true, name: true, code: true, status: true },
    });
    console.table(branches);

    // 2. Check customer globalStatus distribution
    console.log("\n2. CUSTOMER GLOBAL STATUS DISTRIBUTION:");
    const customersByStatus = await prisma.customer.groupBy({
      by: ["globalStatus"],
      _count: { id: true },
      where: { status: "active" },
    });
    console.table(customersByStatus);

    // 3. Check customers with memberActive status
    console.log("\n3. CUSTOMERS WITH memberActive STATUS:");
    const memberActiveCustomers = await prisma.customer.findMany({
      where: { status: "active", globalStatus: "memberActive" },
      select: { id: true, fullName: true, branchId: true, globalStatus: true },
      take: 20,
    });
    console.log(`Count: ${memberActiveCustomers.length}`);
    if (memberActiveCustomers.length > 0) {
      console.table(memberActiveCustomers.slice(0, 10));
    }

    // 4. Check trainers by branch
    console.log("\n4. TRAINERS BY BRANCH:");
    const trainers = await prisma.employee.findMany({
      where: { status: "active", roleLabel: "Trainer" },
      select: { id: true, name: true, branchId: true },
    });
    const trainersByBranch = new Map();
    for (const t of trainers) {
      const branch = branches.find((b) => b.id === t.branchId);
      const key = branch?.code ?? branch?.name ?? t.branchId ?? "NO_BRANCH";
      trainersByBranch.set(key, (trainersByBranch.get(key) ?? 0) + 1);
    }
    console.log("Trainers per branch:");
    for (const [k, v] of trainersByBranch.entries()) {
      console.log(`  ${k}: ${v}`);
    }

    // 5. Check trial reservations by branch (this week)
    console.log("\n5. TRIAL RESERVATIONS BY BRANCH (this week):");
    const now = new Date();
    const weekStart = new Date(now);
    weekStart.setDate(weekStart.getDate() - weekStart.getDay() + 1);
    weekStart.setHours(0, 0, 0, 0);
    const weekEnd = new Date(weekStart);
    weekEnd.setDate(weekEnd.getDate() + 6);

    const trialsByBranch = await prisma.trialReservation.groupBy({
      by: ["branchId"],
      _count: { id: true },
      where: { trialAt: { gte: weekStart, lte: weekEnd } },
    });
    for (const t of trialsByBranch) {
      const branch = branches.find((b) => b.id === t.branchId);
      console.log(`  ${branch?.code ?? branch?.name ?? t.branchId}: ${t._count.id}`);
    }

    // 6. Check member reservations by branch (this week)
    console.log("\n6. MEMBER RESERVATIONS BY BRANCH (this week):");
    const memberResByBranch = await prisma.memberReservation.groupBy({
      by: ["branchId"],
      _count: { id: true },
      where: { date: { gte: weekStart, lte: weekEnd } },
    });
    for (const m of memberResByBranch) {
      const branch = branches.find((b) => b.id === m.branchId);
      console.log(`  ${branch?.code ?? branch?.name ?? m.branchId}: ${m._count.id}`);
    }

    // 7. Check if there are any customers that could be members but don't have memberActive status
    console.log("\n7. CUSTOMERS WITH ACTIVE PASSES (potential members):");
    const customersWithPasses = await prisma.customerPass.findMany({
      where: { status: "active", remainingSessions: { gt: 0 } },
      select: {
        customerId: true,
        customer: { select: { id: true, fullName: true, globalStatus: true, branchId: true } },
      },
      take: 20,
    });
    console.log(`Count: ${customersWithPasses.length}`);
    if (customersWithPasses.length > 0) {
      const uniqueCustomers = new Map();
      for (const p of customersWithPasses) {
        if (!uniqueCustomers.has(p.customerId)) {
          uniqueCustomers.set(p.customerId, p.customer);
        }
      }
      console.table(Array.from(uniqueCustomers.values()).slice(0, 10));
    }

  } finally {
    await prisma.$disconnect();
    await pool.end();
  }
}

main().catch(console.error);

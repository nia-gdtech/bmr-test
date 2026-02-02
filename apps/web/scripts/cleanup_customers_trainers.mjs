import "dotenv/config";
import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { Pool } from "pg";

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) throw new Error("DATABASE_URL is not set");

const pool = new Pool({ connectionString: databaseUrl });
const prisma = new PrismaClient({ adapter: new PrismaPg(pool) });

async function main() {
  console.log("=== Cleaning up Customer and Trainer data ===\n");

  // First, delete related records that have foreign keys to customers
  
  console.log("1. Deleting MemberReservations...");
  const memberRes = await prisma.memberReservation.deleteMany({});
  console.log(`   Deleted ${memberRes.count} member reservations`);

  console.log("2. Deleting TrialReservations...");
  const trialRes = await prisma.trialReservation.deleteMany({});
  console.log(`   Deleted ${trialRes.count} trial reservations`);

  console.log("3. Deleting SessionBookings...");
  const bookings = await prisma.sessionBooking.deleteMany({});
  console.log(`   Deleted ${bookings.count} session bookings`);

  console.log("4. Deleting ClassSessions...");
  const sessions = await prisma.classSession.deleteMany({});
  console.log(`   Deleted ${sessions.count} class sessions`);

  console.log("5. Deleting TrainerAvailabilities...");
  const availabilities = await prisma.trainerAvailability.deleteMany({});
  console.log(`   Deleted ${availabilities.count} trainer availabilities`);

  console.log("6. Deleting CustomerPasses...");
  const passes = await prisma.customerPass.deleteMany({});
  console.log(`   Deleted ${passes.count} customer passes`);

  console.log("7. Deleting Invoices...");
  const invoices = await prisma.invoice.deleteMany({});
  console.log(`   Deleted ${invoices.count} invoices`);

  console.log("8. Deleting Sales...");
  const sales = await prisma.sale.deleteMany({});
  console.log(`   Deleted ${sales.count} sales`);

  console.log("9. Deleting Customers...");
  const customers = await prisma.customer.deleteMany({});
  console.log(`   Deleted ${customers.count} customers`);

  console.log("10. Deleting Employees (Trainers)...");
  const employees = await prisma.employee.deleteMany({});
  console.log(`   Deleted ${employees.count} employees`);

  // Also delete inactive branches to clean up
  console.log("11. Deleting inactive Branches...");
  const inactiveBranches = await prisma.branch.deleteMany({
    where: { status: "inactive" },
  });
  console.log(`   Deleted ${inactiveBranches.count} inactive branches`);

  console.log("\n=== Cleanup complete! ===");
  
  // Show remaining data
  const remainingCustomers = await prisma.customer.count();
  const remainingEmployees = await prisma.employee.count();
  const remainingBranches = await prisma.branch.count();
  
  console.log(`\nRemaining records:`);
  console.log(`  Customers: ${remainingCustomers}`);
  console.log(`  Employees: ${remainingEmployees}`);
  console.log(`  Branches: ${remainingBranches}`);
}

main()
  .catch(console.error)
  .finally(() => {
    pool.end();
    prisma.$disconnect();
  });

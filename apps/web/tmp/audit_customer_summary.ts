import "dotenv/config";
import { prisma } from "../src/lib/db";

async function main() {
  const targetName = process.env.TARGET_NAME ?? "Demo Oka Halim";
  const customer = await prisma.customer.findFirst({
    where: { fullName: targetName },
    select: {
      id: true,
      fullName: true,
      phone: true,
      email: true,
      gender: true,
      age: true,
      globalStatus: true,
      status: true,
      branch: { select: { id: true, name: true, code: true } },
      sales: { select: { id: true, date: true, finalPrice: true, package: { select: { name: true, sessions: true, validityMonths: true } }, pass: { select: { id: true, totalSessions: true, remainingSessions: true, status: true, expiresAt: true } }, invoice: { select: { number: true } } } },
      trialReservations: { select: { id: true, status: true, trialType: true, trialAt: true, bookingDate: true } },
      memberReservations: { select: { id: true, status: true, date: true, startTime: true, endTime: true } },
      memberships: { select: { id: true, status: true, startedAt: true, endedAt: true } },
      bookings: { select: { id: true, status: true, sessionId: true } },
      passes: { select: { id: true, totalSessions: true, remainingSessions: true, status: true, expiresAt: true } },
    },
  });

  if (!customer) {
    console.log(JSON.stringify({ error: "CUSTOMER_NOT_FOUND", searchedName: targetName }, null, 2));
    return;
  }

  const summary = {
    id: customer.id,
    fullName: customer.fullName,
    branch: customer.branch,
    globalStatus: customer.globalStatus,
    status: customer.status,
    profile: { phone: customer.phone, email: customer.email, gender: customer.gender, age: customer.age },
    counts: {
      sales: customer.sales.length,
      trialReservations: customer.trialReservations.length,
      memberReservations: customer.memberReservations.length,
      memberships: customer.memberships.length,
      bookings: customer.bookings.length,
      passes: customer.passes.length,
    },
    sales: customer.sales,
    passes: customer.passes,
    memberships: customer.memberships,
    trialReservations: customer.trialReservations,
    memberReservations: customer.memberReservations,
  };

  console.log(JSON.stringify(summary, null, 2));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

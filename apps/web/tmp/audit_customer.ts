import "dotenv/config";
import { prisma } from "../src/lib/db";

async function main() {
  const targetName = process.env.TARGET_NAME ?? "Oka Halim";
  const customer = await prisma.customer.findFirst({
    where: { fullName: targetName },
    include: {
      branch: true,
      counseling: true,
      assessments: { include: { items: true } },
      assessmentImages: { include: { uploadedByEmployee: true } },
      sales: { include: { package: true, branch: true, pass: true, invoice: true } },
      trialReservations: { include: { branch: true, trainer: true } },
      memberReservations: { include: { branch: true, trainer: true } },
      bookings: { include: { session: true } },
      memberships: true,
      passes: true,
    },
  });

  if (!customer) {
    const candidates = await prisma.customer.findMany({
      where: { fullName: { contains: "Oka", mode: "insensitive" } },
      select: { id: true, fullName: true },
      take: 10,
    });

    console.log(
      JSON.stringify({
        error: "CUSTOMER_NOT_FOUND",
        searchedName: targetName,
        candidates,
      }, null, 2),
    );
    return;
  }

  console.log(JSON.stringify(customer, null, 2));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

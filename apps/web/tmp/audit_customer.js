const { PrismaClient } = require("@prisma/client");

const prisma = new PrismaClient();

async function main() {
  const customer = await prisma.customer.findFirst({
    where: { fullName: "Oka Halim" },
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

  console.log(JSON.stringify(customer, null, 2));
}

main()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });

import { PrismaClient } from "@prisma/client";

/**
 * Idempotent seed for BeMore pricelist packages.
 * Source: Pricelist BeMore (Jan 2026)
 * Notes in image: "harga reguler belum termasuk potongan diskon".
 */
const PACKAGES = [
  // Visitor
  {
    name: "Visitor - Trial (First Time) - 1x 60 Menit",
    type: "voucher",
    basePrice: 400_000,
    status: "active",
  },
  {
    name: "Visitor - 1x Kunjungan - Sesi 30 Menit",
    type: "voucher",
    basePrice: 500_000,
    status: "active",
  },
  {
    name: "Visitor - 1x Kunjungan - Sesi 60 Menit",
    type: "voucher",
    basePrice: 800_000,
    status: "active",
  },

  // Membership (1 month)
  {
    name: "Membership (1 Bulan) - 4x Kunjungan - Sesi 30 Menit",
    type: "package",
    basePrice: 1_600_000,
    status: "active",
  },
  {
    name: "Membership (1 Bulan) - 4x Kunjungan - Sesi 60 Menit",
    type: "package",
    basePrice: 2_600_000,
    status: "active",
  },
  {
    name: "Membership (1 Bulan) - 8x Kunjungan - Sesi 30 Menit",
    type: "package",
    basePrice: 3_200_000,
    status: "active",
  },
  {
    name: "Membership (1 Bulan) - 8x Kunjungan - Sesi 60 Menit",
    type: "package",
    basePrice: 5_200_000,
    status: "active",
  },

  // Membership (3 months)
  {
    name: "Membership (3 Bulan) - 16x Kunjungan - Sesi 30 Menit",
    type: "package",
    basePrice: 6_000_000,
    status: "active",
  },
  {
    name: "Membership (3 Bulan) - 16x Kunjungan - Sesi 60 Menit",
    type: "package",
    basePrice: 10_000_000,
    status: "active",
  },

  // Membership (6 months)
  {
    name: "Membership (6 Bulan) - 24x Kunjungan - Sesi 30 Menit",
    type: "package",
    basePrice: 8_400_000,
    status: "active",
  },
  {
    name: "Membership (6 Bulan) - 24x Kunjungan - Sesi 60 Menit",
    type: "package",
    basePrice: 14_400_000,
    status: "active",
  },

  // Membership (9 months)
  {
    name: "Membership (9 Bulan) - 36x Kunjungan - Sesi 30 Menit",
    type: "package",
    basePrice: 11_700_000,
    status: "active",
  },
  {
    name: "Membership (9 Bulan) - 36x Kunjungan - Sesi 60 Menit",
    type: "package",
    basePrice: 20_700_000,
    status: "active",
  },
];

const BRANCHES = ["PIK", "Kelapa Gading", "Pondok Indah"];

const prisma = new PrismaClient();

async function main() {
  let branchesCreated = 0;

  for (const name of BRANCHES) {
    const existing = await prisma.branch.findUnique({
      where: { name },
      select: { id: true },
    });

    await prisma.branch.upsert({
      where: { name },
      create: { name, status: "active" },
      update: {},
    });

    if (!existing) branchesCreated++;
  }

  let created = 0;
  let updated = 0;

  for (const pkg of PACKAGES) {
    const existing = await prisma.package.findUnique({
      where: { name: pkg.name },
      select: { id: true, type: true, basePrice: true, status: true },
    });

    await prisma.package.upsert({
      where: { name: pkg.name },
      create: pkg,
      update: {
        type: pkg.type,
        basePrice: pkg.basePrice,
        status: pkg.status,
      },
    });

    if (!existing) created++;
    else if (
      existing.type !== pkg.type ||
      existing.basePrice !== pkg.basePrice ||
      existing.status !== pkg.status
    ) {
      updated++;
    }
  }

  console.log(
    `Seeded packages: ${PACKAGES.length} total (${created} created, ${updated} updated).`,
  );

  console.log(
    `Seeded branches: ${BRANCHES.length} total (${branchesCreated} created).`,
  );
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });

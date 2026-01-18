import "dotenv/config";
import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { Pool } from "pg";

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
const DEMO_TAG = "Demo";
const CUSTOMER_COUNT_PER_BRANCH = 8;
const MAX_SALES_PER_CUSTOMER = 2;

const FIRST_NAMES = [
  "Alya",
  "Bima",
  "Citra",
  "Dimas",
  "Eka",
  "Fajar",
  "Gita",
  "Hadi",
  "Intan",
  "Joko",
  "Kirana",
  "Laras",
  "Maya",
  "Nadia",
  "Oka",
  "Putri",
  "Rama",
  "Sari",
  "Tio",
  "Vina",
];

const LAST_NAMES = [
  "Pratama",
  "Wijaya",
  "Saputra",
  "Santoso",
  "Kusuma",
  "Utami",
  "Mahendra",
  "Halim",
  "Syahputra",
  "Firmansyah",
  "Wulandari",
  "Handayani",
  "Kurniawan",
  "Lestari",
];

const databaseUrl = process.env.DATABASE_URL;

if (!databaseUrl) {
  throw new Error("DATABASE_URL is not set");
}

const pool = new Pool({ connectionString: databaseUrl });
const prisma = new PrismaClient({
  adapter: new PrismaPg(pool),
});

function pick(list) {
  return list[Math.floor(Math.random() * list.length)];
}

function dayKey(d) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}${m}${day}`;
}

function formatInvoiceNumber(day, seq) {
  return `INV-${day}-${String(seq).padStart(4, "0")}`;
}

async function allocateInvoiceNumber(tx, issuedAt) {
  const day = dayKey(issuedAt);
  const counter = await tx.invoiceCounter.upsert({
    where: { day },
    create: { day, next: 2 },
    update: { next: { increment: 1 } },
  });
  const seq = counter.next - 1;
  return { day, seq, number: formatInvoiceNumber(day, seq) };
}

function randomDateWithin(daysBack) {
  const now = Date.now();
  const offset = Math.floor(Math.random() * daysBack) * 24 * 60 * 60 * 1000;
  return new Date(now - offset);
}

function makeEmail(slug) {
  return `demo+${slug}@bemore.local`;
}

async function main() {
  const existingDemoCustomers = await prisma.customer.findMany({
    where: { fullName: { startsWith: `${DEMO_TAG} ` } },
    select: { id: true },
  });

  if (existingDemoCustomers.length) {
    const demoCustomerIds = existingDemoCustomers.map((c) => c.id);
    const demoSales = await prisma.sale.findMany({
      where: { customerId: { in: demoCustomerIds } },
      select: { id: true },
    });
    const demoSaleIds = demoSales.map((sale) => sale.id);

    if (demoSaleIds.length) {
      await prisma.invoice.deleteMany({ where: { saleId: { in: demoSaleIds } } });
      await prisma.sale.deleteMany({ where: { id: { in: demoSaleIds } } });
    }

    await prisma.counselingResponse.deleteMany({
      where: { customerId: { in: demoCustomerIds } },
    });

    const demoAssessments = await prisma.assessment.findMany({
      where: { customerId: { in: demoCustomerIds } },
      select: { id: true },
    });
    const demoAssessmentIds = demoAssessments.map((a) => a.id);

    if (demoAssessmentIds.length) {
      await prisma.assessmentItem.deleteMany({
        where: { assessmentId: { in: demoAssessmentIds } },
      });
      await prisma.assessment.deleteMany({
        where: { id: { in: demoAssessmentIds } },
      });
    }

    await prisma.customer.deleteMany({ where: { id: { in: demoCustomerIds } } });
  }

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

  const branchRows = await prisma.branch.findMany({
    select: { id: true, name: true },
  });
  const packageRows = await prisma.package.findMany({
    where: { status: "active" },
    select: { id: true, name: true, basePrice: true },
  });

  const seedTimestamp = Date.now();

  const userSeeds = [
    { role: "admin", name: "Demo Admin" },
    { role: "management", name: "Demo Management" },
    { role: "cs", name: "Demo CS" },
    { role: "trainer", name: "Demo Trainer" },
  ];

  for (const userSeed of userSeeds) {
    const email = makeEmail(`user-${userSeed.role}`);
    const user = await prisma.user.upsert({
      where: { email },
      create: {
        email,
        name: userSeed.name,
        status: "active",
      },
      update: { name: userSeed.name, status: "active" },
    });

    await prisma.userRole.upsert({
      where: { userId_role: { userId: user.id, role: userSeed.role } },
      create: { userId: user.id, role: userSeed.role },
      update: {},
    });
  }

  let employeesCreated = 0;
  for (const branch of branchRows) {
    const employeeSeeds = [
      { roleLabel: "Trainer", name: `${DEMO_TAG} Trainer ${branch.name}` },
      { roleLabel: "CS", name: `${DEMO_TAG} CS ${branch.name}` },
      { roleLabel: "Admin", name: `${DEMO_TAG} Admin ${branch.name}` },
    ];

    for (const [index, employeeSeed] of employeeSeeds.entries()) {
      const slug = `${branch.name.toLowerCase().replace(/\s+/g, "-")}-${index}`;
      const email = makeEmail(`staff-${slug}`);
      const employee = await prisma.employee.upsert({
        where: { email },
        create: {
          name: employeeSeed.name,
          branchId: branch.id,
          roleLabel: employeeSeed.roleLabel,
          status: "active",
          email,
          phone: `08${Math.floor(100000000 + Math.random() * 900000000)}`,
          address: `${branch.name} Area`,
        },
        update: {
          name: employeeSeed.name,
          branchId: branch.id,
          roleLabel: employeeSeed.roleLabel,
          status: "active",
          phone: `08${Math.floor(100000000 + Math.random() * 900000000)}`,
          address: `${branch.name} Area`,
        },
      });

      if (employee.createdAt) employeesCreated++;
    }
  }

  let customersCreated = 0;
  let salesCreated = 0;
  let invoicesCreated = 0;
  let counselingCreated = 0;
  let assessmentsCreated = 0;
  let assessmentItemsCreated = 0;

  for (const branch of branchRows) {
    for (let i = 0; i < CUSTOMER_COUNT_PER_BRANCH; i += 1) {
      const first = pick(FIRST_NAMES);
      const last = pick(LAST_NAMES);
      const fullName = `${DEMO_TAG} ${first} ${last} ${branch.name}`;
      const email = makeEmail(
        `member-${branch.name.toLowerCase().replace(/\s+/g, "-")}-${seedTimestamp}-${i}`,
      );

      const customer = await prisma.customer.create({
        data: {
          fullName,
          phone: `08${Math.floor(100000000 + Math.random() * 900000000)}`,
          email,
          branchId: branch.id,
          status: "active",
          dateOfBirth: new Date(1990, (i % 12), (i % 28) + 1),
          gender: i % 2 === 0 ? "female" : "male",
          address: `${branch.name} Area`,
        },
      });

      customersCreated++;

      if (i % 2 === 0) {
        await prisma.counselingResponse.upsert({
          where: { customerId: customer.id },
          create: {
            customerId: customer.id,
            payload: {
              goals: ["Flexibility", "Strength"],
              injuries: "None",
              notes: `Counseling for ${fullName}`,
            },
          },
          update: {
            payload: {
              goals: ["Flexibility", "Strength"],
              injuries: "None",
              notes: `Counseling for ${fullName}`,
            },
          },
        });
        counselingCreated++;
      }

      if (i % 3 === 0) {
        const assessment = await prisma.assessment.create({
          data: {
            customerId: customer.id,
            trainerId: null,
            notes: `Assessment for ${fullName}`,
            items: {
              create: [
                {
                  category: "mobility",
                  testName: "Shoulder Flexion",
                  side: "left",
                  gradeRef: "A",
                  score: 4,
                },
                {
                  category: "mobility",
                  testName: "Shoulder Flexion",
                  side: "right",
                  gradeRef: "A",
                  score: 4,
                },
                {
                  category: "strength",
                  testName: "Squat",
                  side: null,
                  gradeRef: "B",
                  score: 3,
                },
              ],
            },
          },
        });

        assessmentsCreated++;
        assessmentItemsCreated += 3;
      }

      const salesToCreate = 1 + Math.floor(Math.random() * MAX_SALES_PER_CUSTOMER);
      for (let s = 0; s < salesToCreate; s += 1) {
        const pkg = pick(packageRows);
        const date = randomDateWithin(60);
        const discount = s % 2 === 0 ? 0 : Math.floor(pkg.basePrice * 0.1);
        const finalPrice = pkg.basePrice - discount;

        await prisma.$transaction(async (tx) => {
          const allocation = await allocateInvoiceNumber(tx, date);

          await tx.sale.create({
            data: {
              date,
              branchId: branch.id,
              customerId: customer.id,
              packageId: pkg.id,
              basePrice: pkg.basePrice,
              discount: discount || null,
              finalPrice,
              paymentStatus: "paid",
              paymentMethod: s % 2 === 0 ? "cash" : "transfer",
              notes: `Demo sale for ${fullName}`,
              invoice: {
                create: {
                  number: allocation.number,
                  issuedAt: date,
                },
              },
            },
          });
        });

        salesCreated++;
        invoicesCreated++;
      }
    }
  }

  console.log(`Seeded employees: ${employeesCreated} created/updated.`);
  console.log(`Seeded customers: ${customersCreated} created.`);
  console.log(
    `Seeded counseling: ${counselingCreated}, assessments: ${assessmentsCreated}, assessment items: ${assessmentItemsCreated}.`,
  );
  console.log(`Seeded sales: ${salesCreated}, invoices: ${invoicesCreated}.`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
    await pool.end();
  });

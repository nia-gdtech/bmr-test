import "dotenv/config";
import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { Pool } from "pg";
import fs from "node:fs";
import path from "node:path";

/**
 * Idempotent seed for BeMore pricelist packages.
 * Source: Pricelist BeMore (Jan 2026)
 * Notes in image: "harga reguler belum termasuk potongan diskon".
 */
const PACKAGES_PATH = path.join(
  process.cwd(),
  "src",
  "lib",
  "packageCatalog.json",
);

const PACKAGES = JSON.parse(fs.readFileSync(PACKAGES_PATH, "utf-8"));

const PROMOS = [
  {
    name: "Demo Promo 10%",
    type: "percent",
    value: 10,
    status: "active",
  },
  {
    name: "Demo Promo 100rb",
    type: "amount",
    value: 100_000,
    status: "active",
  },
  {
    name: "Demo Promo Expired",
    type: "percent",
    value: 15,
    status: "inactive",
  },
];

// Standard BeMore branches with short codes.
const BRANCHES = [
  { name: "Pondok Indah", code: "PI" },
  { name: "Kelapa Gading", code: "KG" },
  { name: "Pantai Indah Kapuk", code: "PIK" },
];
const DEMO_TAG = "Demo";
const CUSTOMER_COUNT_PER_BRANCH = 8;
const MAX_SALES_PER_CUSTOMER = 2;

const shouldSeedDemo =
  process.env.BEMORE_DB_MODE === "dummy" ||
  process.env.SEED_DEMO === "1" ||
  process.env.SEED_DEMO === "true";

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

// Extract schema param from DATABASE_URL (e.g. ?schema=sync) and pass to pg via options.
function getSchemaFromUrl(url) {
  try {
    return new URL(url).searchParams.get("schema") ?? "sync";
  } catch {
    return "sync";
  }
}

const schema = getSchemaFromUrl(databaseUrl);

// Build connection string with options embedded for search_path
function addSearchPathToUrl(url, schemaName) {
  try {
    const parsed = new URL(url);
    parsed.searchParams.set("options", `-c search_path=${schemaName},public`);
    return parsed.toString();
  } catch {
    return url;
  }
}

const connectionStringWithOptions = addSearchPathToUrl(databaseUrl, schema);
const pool = new Pool({
  connectionString: connectionStringWithOptions,
});

const prisma = new PrismaClient({
  adapter: new PrismaPg(pool, { schema }),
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

function addMonths(date, months) {
  const d = new Date(date);
  d.setMonth(d.getMonth() + months);
  return d;
}

function parseTotalSessionsFromPackageName(name) {
  const match = name.match(/(\d+)\s*x\s*kunjungan/i);
  if (match) return Number(match[1]);
  if (/\b1x\b/i.test(name)) return 1;
  return null;
}

function parseMonthsFromPackageName(name) {
  const match = name.match(/\((\d+)\s*bulan\)/i);
  if (match) return Number(match[1]);
  return null;
}

async function recomputeCustomerGlobalStatus(tx, customerId) {
  const now = new Date();

  await tx.customerPass.updateMany({
    where: {
      customerId,
      status: "active",
      expiresAt: { lt: now },
    },
    data: { status: "expired" },
  });

  const activePass = await tx.customerPass.findFirst({
    where: {
      customerId,
      status: "active",
      remainingSessions: { gt: 0 },
      OR: [{ expiresAt: null }, { expiresAt: { gte: now } }],
    },
    select: { id: true },
  });

  if (activePass) {
    await tx.customer.update({
      where: { id: customerId },
      data: { globalStatus: "memberActive" },
    });
    return;
  }

  const anyNonTrialSale = await tx.sale.findFirst({
    where: {
      customerId,
      NOT: {
        package: { name: { contains: "Trial" } },
      },
    },
    select: { id: true },
  });

  if (anyNonTrialSale) {
    await tx.customer.update({
      where: { id: customerId },
      data: { globalStatus: "memberInactive" },
    });
    return;
  }

  const anyTrialPaidSale = await tx.sale.findFirst({
    where: {
      customerId,
      package: { name: { contains: "Trial" } },
    },
    select: { id: true },
  });

  await tx.customer.update({
    where: { id: customerId },
    data: { globalStatus: anyTrialPaidSale ? "trialPaid" : "trialFree" },
  });
}

function makeEmail(slug) {
  return `demo+${slug}@bemore.local`;
}

async function main() {
  // Clean up previous demo scheduling/trial data (idempotent seeding).
  await prisma.sessionBooking.deleteMany({
    where: { session: { title: { startsWith: `${DEMO_TAG} ` } } },
  });
  await prisma.classSession.deleteMany({
    where: { title: { startsWith: `${DEMO_TAG} ` } },
  });
  await prisma.room.deleteMany({
    where: { name: { startsWith: `${DEMO_TAG} ` } },
  });
  await prisma.trialReservation.deleteMany({
    where: { fullName: { startsWith: `${DEMO_TAG} ` } },
  });

  await prisma.memberReservation.deleteMany({
    where: { customer: { fullName: { startsWith: `${DEMO_TAG} ` } } },
  });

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
      await prisma.invoice.deleteMany({
        where: { saleId: { in: demoSaleIds } },
      });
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

    await prisma.customer.deleteMany({
      where: { id: { in: demoCustomerIds } },
    });
  }

  // If demo seeding is disabled, remove remaining demo-only records.
  // This keeps the sync DB clean even if demo seed ran previously.
  if (!shouldSeedDemo) {
    await prisma.employee.deleteMany({
      where: { name: { startsWith: `${DEMO_TAG} ` } },
    });
    await prisma.user.deleteMany({ where: { email: { startsWith: "demo+" } } });
    await prisma.promo.deleteMany({
      where: { name: { startsWith: `${DEMO_TAG} ` } },
    });
  }

  // ─────────────────────────────────────────────────────────────────────────
  // BRANCHES: Ensure only the 3 standard branches exist with proper codes.
  // Consolidate any duplicates (e.g. "Kelapa Gading" vs "KG") into single branch.
  // ─────────────────────────────────────────────────────────────────────────

  // First, clear the code from any branch that will conflict.
  await prisma.branch.updateMany({
    where: { code: { in: BRANCHES.map((b) => b.code) } },
    data: { code: null },
  });

  // Delete legacy short-name branches that are now replaced by full names.
  // e.g. "PIK" is now "Pantai Indah Kapuk", "KG" is now "Kelapa Gading"
  const legacyShortNames = ["PIK", "KG", "PI"];
  const validNames = BRANCHES.map((b) => b.name);
  await prisma.branch.deleteMany({
    where: {
      name: { in: legacyShortNames },
      NOT: { name: { in: validNames } },
    },
  });

  let branchesCreated = 0;

  for (const branch of BRANCHES) {
    const existing = await prisma.branch.findUnique({
      where: { name: branch.name },
      select: { id: true },
    });

    await prisma.branch.upsert({
      where: { name: branch.name },
      create: { name: branch.name, code: branch.code, status: "active" },
      update: { code: branch.code },
    });

    if (!existing) branchesCreated++;
  }

  let created = 0;
  let updated = 0;

  for (const pkg of PACKAGES) {
    const byName = await prisma.package.findUnique({
      where: { name: pkg.name },
      select: {
        id: true,
        code: true,
        name: true,
        type: true,
        basePrice: true,
        status: true,
        sessions: true,
        sessionMinutes: true,
        validityMonths: true,
        pricePerSession: true,
      },
    });

    const byCode = pkg.code
      ? await prisma.package.findUnique({
          where: { code: pkg.code },
          select: {
            id: true,
            code: true,
            name: true,
            type: true,
            basePrice: true,
            status: true,
            sessions: true,
            sessionMinutes: true,
            validityMonths: true,
            pricePerSession: true,
          },
        })
      : null;

    // Prefer updating an existing row found by name (avoids name-unique conflicts).
    // If it doesn't exist, upsert by code (stable key).
    const existing = byName ?? byCode;

    if (byName) {
      await prisma.package.update({
        where: { name: pkg.name },
        data: {
          code: pkg.code,
          type: pkg.type,
          basePrice: pkg.basePrice,
          sessions: pkg.sessions,
          sessionMinutes: pkg.sessionMinutes,
          validityMonths: pkg.validityMonths,
          pricePerSession: pkg.pricePerSession,
          status: pkg.status,
        },
        select: { id: true },
      });
    } else if (pkg.code) {
      await prisma.package.upsert({
        where: { code: pkg.code },
        create: pkg,
        update: {
          name: pkg.name,
          type: pkg.type,
          basePrice: pkg.basePrice,
          sessions: pkg.sessions,
          sessionMinutes: pkg.sessionMinutes,
          validityMonths: pkg.validityMonths,
          pricePerSession: pkg.pricePerSession,
          status: pkg.status,
        },
      });
    } else {
      // Shouldn't happen for our catalog, but keep seed resilient.
      await prisma.package.upsert({
        where: { name: pkg.name },
        create: pkg,
        update: {
          type: pkg.type,
          basePrice: pkg.basePrice,
          sessions: pkg.sessions,
          sessionMinutes: pkg.sessionMinutes,
          validityMonths: pkg.validityMonths,
          pricePerSession: pkg.pricePerSession,
          status: pkg.status,
        },
      });
    }

    if (!existing) created++;
    else if (
      existing.code !== pkg.code ||
      existing.name !== pkg.name ||
      existing.type !== pkg.type ||
      existing.basePrice !== pkg.basePrice ||
      existing.sessions !== pkg.sessions ||
      existing.sessionMinutes !== pkg.sessionMinutes ||
      existing.validityMonths !== pkg.validityMonths ||
      existing.pricePerSession !== pkg.pricePerSession ||
      existing.status !== pkg.status
    ) {
      updated++;
    }
  }

  console.log(
    `Seeded packages: ${PACKAGES.length} total (${created} created, ${updated} updated).`,
  );

  if (shouldSeedDemo) {
    let promosCreated = 0;
    let promosUpdated = 0;
    const nowForPromo = new Date();
    const promoValidFrom = addMonths(nowForPromo, -1);
    const promoValidTo = addMonths(nowForPromo, 1);

    for (const promo of PROMOS) {
      const existing = await prisma.promo.findUnique({
        where: { name: promo.name },
        select: { id: true, type: true, value: true, status: true },
      });

      await prisma.promo.upsert({
        where: { name: promo.name },
        create: {
          ...promo,
          validFrom: promo.name.includes("Expired")
            ? addMonths(nowForPromo, -6)
            : promoValidFrom,
          validTo: promo.name.includes("Expired")
            ? addMonths(nowForPromo, -3)
            : promoValidTo,
        },
        update: {
          type: promo.type,
          value: promo.value,
          status: promo.status,
        },
      });

      if (!existing) promosCreated++;
      else if (
        existing.type !== promo.type ||
        existing.value !== promo.value ||
        existing.status !== promo.status
      ) {
        promosUpdated++;
      }
    }

    console.log(
      `Seeded promos: ${PROMOS.length} total (${promosCreated} created, ${promosUpdated} updated).`,
    );
  }

  console.log(
    `Seeded branches: ${BRANCHES.length} total (${branchesCreated} created).`,
  );

  if (!shouldSeedDemo) {
    console.log(
      "Skipping demo data seed (set SEED_DEMO=1 or BEMORE_DB_MODE=dummy to enable).",
    );
    return;
  }

  const branchRows = await prisma.branch.findMany({
    select: { id: true, name: true },
  });
  const packageRows = await prisma.package.findMany({
    where: { status: "active" },
    select: { id: true, name: true, basePrice: true },
  });
  const promoRows = await prisma.promo.findMany({
    where: { status: "active" },
    select: { id: true, name: true },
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
      { roleLabel: "Trainer", name: `${DEMO_TAG} Ari` },
      { roleLabel: "Trainer", name: `${DEMO_TAG} Beni` },
      { roleLabel: "Trainer", name: `${DEMO_TAG} Caca` },
      { roleLabel: "Trainer", name: `${DEMO_TAG} Deni` },
      { roleLabel: "Trainer", name: `${DEMO_TAG} Eko` },
      { roleLabel: "Trainer", name: `${DEMO_TAG} Fina` },
      { roleLabel: "Trainer", name: `${DEMO_TAG} Gita` },
      { roleLabel: "Trainer", name: `${DEMO_TAG} Hadi` },
      { roleLabel: "Trainer", name: `${DEMO_TAG} Indra` },
      { roleLabel: "Trainer", name: `${DEMO_TAG} Jaya` },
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
  let trialReservationsCreated = 0;
  let membershipsCreated = 0;
  let roomsCreated = 0;
  let sessionsCreated = 0;
  let bookingsCreated = 0;
  let availabilityCreated = 0;
  let businessKpiTargetsUpserted = 0;
  let businessKpiSnapshotsUpserted = 0;

  // Used later for scheduling + trial reservations.
  const createdCustomersByBranch = new Map();

  for (const branch of branchRows) {
    createdCustomersByBranch.set(branch.id, []);
    for (let i = 0; i < CUSTOMER_COUNT_PER_BRANCH; i += 1) {
      const first = pick(FIRST_NAMES);
      const last = pick(LAST_NAMES);
      const fullName = `${DEMO_TAG} ${first} ${last}`;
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
          dateOfBirth: new Date(1990, i % 12, (i % 28) + 1),
          gender: i % 2 === 0 ? "female" : "male",
          address: `${branch.name} Area`,
        },
      });

      customersCreated++;
      createdCustomersByBranch.get(branch.id).push(customer);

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
        await prisma.assessment.create({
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

      // Create different customer scenarios to cover all status flows.
      // - i%4==0: trialFree (no sales)
      // - i%4==1: trialPaid (trial sale only)
      // - i%4==2: memberActive (non-trial sale + active pass)
      // - i%4==3: memberInactive (non-trial sale + exhausted pass)
      const scenario = i % 4;

      const salesToCreate =
        scenario === 0
          ? 0
          : 1 + Math.floor(Math.random() * MAX_SALES_PER_CUSTOMER);

      for (let s = 0; s < salesToCreate; s += 1) {
        const date = randomDateWithin(60);

        let pkg;
        if (scenario === 1) {
          pkg =
            packageRows.find((p) => p.name.includes("Trial")) ||
            pick(packageRows);
        } else if (scenario === 2 || scenario === 3) {
          const nonTrial = packageRows.filter((p) => !p.name.includes("Trial"));
          pkg = pick(nonTrial.length ? nonTrial : packageRows);
        } else {
          pkg = pick(packageRows);
        }

        const promo = promoRows.length && s % 2 === 1 ? pick(promoRows) : null;
        const discount = promo
          ? 0
          : s % 2 === 0
            ? 0
            : Math.floor(pkg.basePrice * 0.1);

        const finalPrice = Math.max(0, pkg.basePrice - discount);

        await prisma.$transaction(async (tx) => {
          const allocation = await allocateInvoiceNumber(tx, date);

          const sale = await tx.sale.create({
            data: {
              date,
              branchId: branch.id,
              customerId: customer.id,
              packageId: pkg.id,
              saleType: s === 0 ? "new" : "renewal",
              basePrice: pkg.basePrice,
              discount: discount || null,
              promoId: promo?.id ?? null,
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
            include: {
              package: { select: { name: true } },
            },
          });

          // Create a pass for non-trial packages to support ticket/pass features.
          if (!sale.package.name.includes("Trial")) {
            const totalSessions =
              parseTotalSessionsFromPackageName(sale.package.name) ?? 1;
            const months = parseMonthsFromPackageName(sale.package.name);
            const expiresAt = months ? addMonths(date, months) : null;

            const exhausted = scenario === 3 && s === 0;

            await tx.customerPass.create({
              data: {
                customerId: customer.id,
                saleId: sale.id,
                totalSessions,
                remainingSessions: exhausted ? 0 : totalSessions,
                expiresAt,
                status: exhausted ? "exhausted" : "active",
              },
            });
          }

          await recomputeCustomerGlobalStatus(tx, customer.id);
        });

        salesCreated++;
        invoicesCreated++;
      }

      // Membership module: create membership records for some customers.
      if (scenario === 2 || scenario === 3) {
        const startedAt = randomDateWithin(120);
        const endedAt = scenario === 3 ? addMonths(startedAt, 1) : null;
        await prisma.membership.create({
          data: {
            customerId: customer.id,
            branchId: branch.id,
            status: scenario === 3 ? "inactive" : "active",
            startedAt,
            endedAt,
            notes: `Demo membership for ${fullName}`,
          },
        });
        membershipsCreated++;
      }
    }

    // Trial/Member Reservations module: generate lots of rows per trainer (so scheduling grid looks populated).
    const branchCustomers = createdCustomersByBranch.get(branch.id) ?? [];
    const branchTrainers = await prisma.employee.findMany({
      where: {
        roleLabel: "Trainer",
        branchId: branch.id,
        name: { startsWith: `${DEMO_TAG} ` },
        status: "active",
      },
      select: { id: true, name: true },
    });

    const memberCustomers = await prisma.customer.findMany({
      where: {
        status: "active",
        globalStatus: "memberActive",
        branchId: branch.id,
        fullName: { startsWith: `${DEMO_TAG} ` },
      },
      select: { id: true, fullName: true },
      take: 500,
    });

    const today = new Date();
    today.setHours(0, 0, 0, 0);

    // Generate reservations across multiple time slots and trainers
    const trialBaseHours = [7, 8, 9, 10, 11, 13, 14, 15, 16, 17, 18, 19];
    const memberBaseHours = [7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19];

    for (let ti = 0; ti < branchTrainers.length; ti += 1) {
      const trainer = branchTrainers[ti];
      const trainerId = trainer.id;
      const minute = ti % 2 === 0 ? 0 : 30;

      // Create trial reservations at various hours
      for (let k = 0; k < trialBaseHours.length; k += 1) {
        // Skip some slots to make it more realistic
        if ((ti + k) % 3 === 1) continue;

        const hour = trialBaseHours[k];
        const trialAt = new Date(today);
        trialAt.setHours(hour, minute, 0, 0);

        const statusRandom = (ti + k) % 5;
        const status =
          statusRandom === 0
            ? "rescheduled"
            : statusRandom === 1
              ? "done"
              : statusRandom === 2
                ? "canceled"
                : "scheduled";
        const trialType = (ti + k) % 3 === 0 ? "paid" : "free";
        const customerId =
          branchCustomers.length > 0
            ? branchCustomers[(ti + k) % branchCustomers.length].id
            : null;

        await prisma.trialReservation.create({
          data: {
            bookingDate: today,
            whatsapp: `08${Math.floor(100000000 + Math.random() * 900000000)}`,
            fullName: `${pick(FIRST_NAMES)} ${pick(LAST_NAMES)}`,
            age: 20 + ((ti + k) % 10),
            gender: (ti + k) % 2 === 0 ? "female" : "male",
            branchId: branch.id,
            trialAt,
            trialType,
            whyBooking: "Ingin mencoba",
            status,
            notes: `Trial ${trialType} - ${trainer.name}`,
            trainerId,
            customerId,
          },
        });
        trialReservationsCreated++;
      }

      const pool = memberCustomers.length ? memberCustomers : branchCustomers;
      for (let k = 0; k < memberBaseHours.length; k += 1) {
        if (!pool.length) break;
        // Skip some slots to make it more realistic
        if ((ti + k) % 4 === 2) continue;

        const hour = memberBaseHours[k];
        const customer = pool[(ti + k) % pool.length];
        const start = new Date(1970, 0, 1, hour, minute, 0, 0);
        const end = new Date(1970, 0, 1, hour + 1, minute, 0, 0);

        const memberStatusRandom = (ti + k) % 4;
        const memberStatus =
          memberStatusRandom === 0
            ? "done"
            : memberStatusRandom === 1
              ? "canceled"
              : "scheduled";

        await prisma.memberReservation.create({
          data: {
            branchId: branch.id,
            customerId: customer.id,
            trainerId,
            date: today,
            startTime: start,
            endTime: end,
            status: memberStatus,
            notes: `Member session - ${trainer.name}`,
          },
        });
      }
    }
  }

  // KPI targets + snapshots (DB-backed numbers for KPI page).
  const seedYear = new Date().getFullYear();
  const defaultTargets = {
    trialDone: 60,
    ticketBuyers: 12,
    ticketBuyRatePct: 30,
    activeMembers: 60,
    conductHours: 240,
    withdrawalsNotRenewed: 3,
    avgVisitsPerMonth: 4,
    customerUnitPrice: 6_000_000,
    oneSessionUnitPrice: 500_000,
  };

  function randInt(min, max) {
    return Math.floor(Math.random() * (max - min + 1)) + min;
  }

  for (const branch of branchRows) {
    for (let month = 1; month <= 12; month += 1) {
      const period = `${seedYear}-${String(month).padStart(2, "0")}`;

      const target = await prisma.businessKpiTarget.upsert({
        where: { branchId_period: { branchId: branch.id, period } },
        create: { branchId: branch.id, period, ...defaultTargets },
        update: { ...defaultTargets },
      });
      if (target) businessKpiTargetsUpserted += 1;

      const trialDone = Math.max(0, target.trialDone + randInt(-12, 12));
      const ticketBuyersNew = Math.max(
        0,
        Math.round(
          trialDone * (target.ticketBuyRatePct / 100) + randInt(-2, 3),
        ),
      );
      const ticketBuyersRenew = Math.max(0, randInt(0, 5));
      const activeMembers = Math.max(
        0,
        target.activeMembers + randInt(-10, 10),
      );
      const conductHours = Math.max(0, target.conductHours + randInt(-40, 40));
      const withdrawalsNotRenewed = Math.max(
        0,
        target.withdrawalsNotRenewed + randInt(-2, 3),
      );

      const averageVisitsPerMonth = Math.max(
        0,
        target.avgVisitsPerMonth + randInt(-10, 10) / 10,
      );
      const customerUnitPrice = Math.max(
        0,
        target.customerUnitPrice + randInt(-800_000, 800_000),
      );
      const oneSessionUnitPrice = Math.max(
        0,
        target.oneSessionUnitPrice + randInt(-120_000, 120_000),
      );

      const totalSalesAmount = Math.max(0, activeMembers * customerUnitPrice);

      const snap = await prisma.businessKpiSnapshot.upsert({
        where: { branchId_period: { branchId: branch.id, period } },
        create: {
          branchId: branch.id,
          period,
          trialDone,
          ticketBuyersNew,
          ticketBuyersRenew,
          activeMembers,
          conductHours,
          withdrawalsNotRenewed,
          totalSalesAmount,
          ticketBuyRateNew: trialDone
            ? (ticketBuyersNew / trialDone) * 100
            : null,
          averageVisitsPerMonth,
          customerUnitPrice,
          oneSessionUnitPrice,
        },
        update: {
          trialDone,
          ticketBuyersNew,
          ticketBuyersRenew,
          activeMembers,
          conductHours,
          withdrawalsNotRenewed,
          totalSalesAmount,
          ticketBuyRateNew: trialDone
            ? (ticketBuyersNew / trialDone) * 100
            : null,
          averageVisitsPerMonth,
          customerUnitPrice,
          oneSessionUnitPrice,
        },
      });
      if (snap) businessKpiSnapshotsUpserted += 1;
    }
  }

  // Scheduling module: rooms + trainer availability + sessions + bookings
  const demoTrainers = await prisma.employee.findMany({
    where: {
      roleLabel: "Trainer",
      name: { startsWith: `${DEMO_TAG} ` },
      status: "active",
    },
    select: { id: true, branchId: true, name: true },
  });

  if (demoTrainers.length) {
    await prisma.trainerAvailability.deleteMany({
      where: { trainerId: { in: demoTrainers.map((t) => t.id) } },
    });

    for (const trainer of demoTrainers) {
      for (const dayOfWeek of [1, 2, 3, 4, 5]) {
        await prisma.trainerAvailability.create({
          data: {
            trainerId: trainer.id,
            dayOfWeek,
            startTime: new Date(1970, 0, 1, 8, 0, 0, 0),
            endTime: new Date(1970, 0, 1, 17, 0, 0, 0),
          },
        });
        availabilityCreated++;
      }
    }
  }

  for (const branch of branchRows) {
    const roomA = await prisma.room.upsert({
      where: {
        branchId_name: { branchId: branch.id, name: `${DEMO_TAG} Studio A` },
      },
      create: {
        branchId: branch.id,
        name: `${DEMO_TAG} Studio A`,
        capacity: 10,
        status: "active",
      },
      update: { capacity: 10, status: "active" },
    });
    const roomB = await prisma.room.upsert({
      where: {
        branchId_name: { branchId: branch.id, name: `${DEMO_TAG} Studio B` },
      },
      create: {
        branchId: branch.id,
        name: `${DEMO_TAG} Studio B`,
        capacity: 20,
        status: "active",
      },
      update: { capacity: 20, status: "active" },
    });
    roomsCreated += 2;

    const branchTrainers = demoTrainers.filter((t) => t.branchId === branch.id);
    const branchCustomers = createdCustomersByBranch.get(branch.id) ?? [];

    const baseDate = new Date(2026, 0, 22);
    const dates = [baseDate, new Date(2026, 0, 23)];

    for (const date of dates) {
      for (let s = 0; s < 6; s += 1) {
        const startHour = 8 + s * 2;
        const kind =
          s % 4 === 0
            ? "freeTrial"
            : s % 4 === 1
              ? "paidTrial"
              : s % 4 === 2
                ? "paidSession"
                : "groupSession";
        const roomId = s % 2 === 0 ? roomA.id : roomB.id;
        const trainerId = branchTrainers.length
          ? pick(branchTrainers).id
          : null;

        const session = await prisma.classSession.create({
          data: {
            title: `${DEMO_TAG} ${branch.name} Session ${date.toISOString().slice(0, 10)} ${startHour}:00`,
            branchId: branch.id,
            roomId,
            trainerId,
            date,
            startTime: new Date(1970, 0, 1, startHour, 0, 0, 0),
            endTime: new Date(1970, 0, 1, startHour + 1, 0, 0, 0),
            capacity: kind === "groupSession" ? 8 : 1,
            kind,
            status: "scheduled",
            notes: "Demo schedule item",
          },
        });
        sessionsCreated++;

        // Add bookings for some sessions.
        if (branchCustomers.length) {
          const bookingCount = kind === "groupSession" ? 3 : 1;
          for (let b = 0; b < bookingCount; b += 1) {
            const c = branchCustomers[(s + b) % branchCustomers.length];
            await prisma.sessionBooking.create({
              data: {
                sessionId: session.id,
                customerId: c.id,
                status: b === 0 && s % 3 === 0 ? "attended" : "registered",
                notes: "Demo booking",
              },
            });
            bookingsCreated++;
          }
        }
      }
    }
  }

  console.log(`Seeded employees: ${employeesCreated} created/updated.`);
  console.log(`Seeded customers: ${customersCreated} created.`);
  console.log(
    `Seeded counseling: ${counselingCreated}, assessments: ${assessmentsCreated}, assessment items: ${assessmentItemsCreated}.`,
  );
  console.log(`Seeded sales: ${salesCreated}, invoices: ${invoicesCreated}.`);
  console.log(
    `Seeded memberships: ${membershipsCreated}, trial reservations: ${trialReservationsCreated}.`,
  );
  console.log(
    `Seeded scheduling: rooms ${roomsCreated}, sessions ${sessionsCreated}, bookings ${bookingsCreated}, availability ${availabilityCreated}.`,
  );
  console.log(
    `Seeded KPI: businessKpiTargets ${businessKpiTargetsUpserted}, businessKpiSnapshots ${businessKpiSnapshotsUpserted}.`,
  );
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

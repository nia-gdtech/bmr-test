function loadDotEnvIfNeeded(fs, path) {
  if (process.env.DATABASE_URL) return;

  const envPath = path.resolve(__dirname, "..", ".env");
  if (!fs.existsSync(envPath)) return;

  const content = fs.readFileSync(envPath, "utf8");
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const idx = line.indexOf("=");
    if (idx < 0) continue;
    const key = line.slice(0, idx).trim();
    const value = line.slice(idx + 1).trim();
    if (!process.env[key]) process.env[key] = value;
  }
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

function redactDatabaseUrl(url) {
  try {
    const u = new URL(url);
    if (u.password) u.password = "***";
    return u.toString();
  } catch {
    return "<unparseable DATABASE_URL>";
  }
}

(async () => {
  const fs = await import("node:fs");
  const path = await import("node:path");

  loadDotEnvIfNeeded(fs, path);

  if (!process.env.DATABASE_URL) {
    throw new Error("DATABASE_URL is not set (and .env not found)");
  }

  const { PrismaClient } = await import("@prisma/client");
  const { PrismaPg } = await import("@prisma/adapter-pg");
  const { Pool } = await import("pg");

  const pool = new Pool({ connectionString: process.env.DATABASE_URL });
  const prisma = new PrismaClient({
    adapter: new PrismaPg(pool),
  });
  const issuedAt = new Date();
  const day = dayKey(issuedAt);

  console.log("DATABASE_URL:", redactDatabaseUrl(process.env.DATABASE_URL));

  let prevCounter = null;
  let created = null;

  try {
    // Connectivity sanity check.
    await prisma.$queryRawUnsafe("SELECT 1");

    prevCounter = await prisma.invoiceCounter.findUnique({ where: { day } });

    const stamp = Date.now();
    const branch = await prisma.branch.create({
      data: { name: `_smoke_branch_${stamp}` },
      select: { id: true },
    });

    const customer = await prisma.customer.create({
      data: { fullName: `_smoke_customer_${stamp}`, branchId: branch.id },
      select: { id: true },
    });

    const pkg = await prisma.package.create({
      data: {
        name: `_smoke_package_${stamp}`,
        type: "package",
        basePrice: 100000,
        status: "active",
      },
      select: { id: true, basePrice: true },
    });

    const allocation = await allocateInvoiceNumber(prisma, issuedAt);

    const sale = await prisma.sale.create({
      data: {
        date: issuedAt,
        branchId: branch.id,
        customerId: customer.id,
        packageId: pkg.id,
        basePrice: pkg.basePrice,
        discount: null,
        finalPrice: pkg.basePrice,
        paymentStatus: "paid",
        paymentMethod: null,
        notes: "smoke test (auto-cleaned)",
        invoice: {
          create: {
            number: allocation.number,
            issuedAt,
          },
        },
      },
      select: { id: true, invoice: { select: { number: true } } },
    });

    created = {
      branchId: branch.id,
      customerId: customer.id,
      packageId: pkg.id,
      saleId: sale.id,
    };

    console.log("invoice_day:", allocation.day);
    console.log("invoice_seq:", allocation.seq);
    console.log("invoice_number:", sale.invoice?.number);

    if (!sale.invoice?.number?.startsWith(`INV-${allocation.day}-`)) {
      throw new Error(`Unexpected invoice format: ${sale.invoice?.number}`);
    }
  } finally {
    // Cleanup data we created.
    if (created?.saleId) {
      await prisma.sale
        .delete({ where: { id: created.saleId } })
        .catch(() => {});
    }
    if (created?.customerId) {
      await prisma.customer
        .delete({ where: { id: created.customerId } })
        .catch(() => {});
    }
    if (created?.packageId) {
      await prisma.package
        .delete({ where: { id: created.packageId } })
        .catch(() => {});
    }
    if (created?.branchId) {
      await prisma.branch
        .delete({ where: { id: created.branchId } })
        .catch(() => {});
    }

    // Attempt to restore InvoiceCounter to avoid changing your numbering sequence.
    const counterNow = await prisma.invoiceCounter.findUnique({
      where: { day },
    });

    if (!prevCounter) {
      if (counterNow?.next === 2) {
        await prisma.invoiceCounter.delete({ where: { day } }).catch(() => {});
        console.log("invoiceCounter restored: deleted newly-created day row");
      } else {
        console.log(
          "invoiceCounter not reverted (day row did not look newly created).",
          "prev=null",
          "now_next=",
          counterNow?.next,
        );
      }
    } else {
      const expectedNext = prevCounter.next + 1;
      if (counterNow?.next === expectedNext) {
        await prisma.invoiceCounter.update({
          where: { day },
          data: { next: prevCounter.next },
        });
        console.log("invoiceCounter restored: next reset to", prevCounter.next);
      } else {
        console.log(
          "invoiceCounter not reverted (counter advanced unexpectedly).",
          "prev_next=",
          prevCounter.next,
          "now_next=",
          counterNow?.next,
        );
      }
    }

    await prisma.$disconnect();
  }
})().catch((e) => {
  console.error("SMOKE_TEST_FAILED", e);
  process.exitCode = 1;
});

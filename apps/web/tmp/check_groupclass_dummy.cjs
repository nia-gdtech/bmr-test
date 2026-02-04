const { PrismaClient } = require("@prisma/client");

async function main() {
  const prisma = new PrismaClient();
  try {
    const rows = await prisma.groupClass.findMany({
      take: 10,
      orderBy: { createdAt: "desc" },
      select: { id: true, name: true, status: true, defaultCapacity: true, createdAt: true },
    });
    console.log(rows);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});

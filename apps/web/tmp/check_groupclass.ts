import "dotenv/config";

import { prisma } from "../src/lib/db";

async function main() {
  const rows = await prisma.groupClass.findMany({
    take: 20,
    orderBy: [{ createdAt: "desc" }],
    select: {
      id: true,
      name: true,
      status: true,
      defaultCapacity: true,
      createdAt: true,
    },
  });

  console.log(
    rows.map((r) => ({
      ...r,
      createdAt: r.createdAt.toISOString(),
    })),
  );
}

main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});

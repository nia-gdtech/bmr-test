import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import pg from "pg";

const { Pool } = pg;
const pool = new Pool({ connectionString: process.env.DATABASE_URL });
const adapter = new PrismaPg(pool);
const prisma = new PrismaClient({ adapter });

async function main() {
  const branches = await prisma.branch.findMany({
    where: { status: "active" },
    orderBy: [{ code: "asc" }, { name: "asc" }],
    select: { id: true, name: true, code: true, status: true },
  });

  console.log("Active branches:");
  console.table(branches);

  // Check normalization
  for (const b of branches) {
    const codeOrName = b.code ?? b.name;
    const normalized = tryNormalizeBranchCode(codeOrName);
    console.log(`  ${b.name} (code: ${b.code}) -> normalized: ${normalized}`);
  }
}

function tryNormalizeBranchCode(value) {
  if (!value) return null;
  const v = value.toUpperCase().replace(/[^A-Z]/g, "");
  if (v === "KG" || v.includes("KG")) return "KG";
  if (v === "PIK" || v.includes("PIK")) return "PIK";
  if (v === "PI" || v.includes("PONDOK") || v === "PONDOKINDAH") return "PI";
  return null;
}

main()
  .catch(console.error)
  .finally(() => prisma.$disconnect());

import "dotenv/config";
import { PrismaPg } from "@prisma/adapter-pg";
import pg from "pg";
import { PrismaClient } from "@prisma/client";

const databaseUrl = process.env.DATABASE_URL;

function getSchemaFromUrl(url) {
  try {
    const parsed = new URL(url);
    const schemaParam = parsed.searchParams.get("schema");
    if (schemaParam) return schemaParam;
  } catch {
    // ignore
  }
  return "sync";
}

function addSearchPathToUrl(url, schemaName) {
  try {
    const parsed = new URL(url);
    parsed.searchParams.set("options", `-c search_path=${schemaName},public`);
    return parsed.toString();
  } catch {
    return url;
  }
}

if (!databaseUrl) {
  throw new Error("DATABASE_URL is not set");
}

const schema = getSchemaFromUrl(databaseUrl);
const connectionStringWithOptions = addSearchPathToUrl(databaseUrl, schema);
const pool = new pg.Pool({ connectionString: connectionStringWithOptions });
const prisma = new PrismaClient({ adapter: new PrismaPg(pool, { schema }) });

async function main() {
  const count = await prisma.employee.count();
  console.log("Employee count:", count);
  
  const packages = await prisma.package.findMany();
  console.log("\nPackages (" + packages.length + " total):");
  packages.forEach((p, i) => {
    console.log(`${i+1}. ${p.name} - Rp ${p.basePrice.toLocaleString()}`);
  });
}

main()
  .then(() => process.exit(0))
  .catch((e) => { console.error(e); process.exit(1); });

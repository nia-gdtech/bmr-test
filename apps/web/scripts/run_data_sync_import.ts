import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import JSZip from "jszip";
import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { Pool } from "pg";

import { importDataBaseBemoreZip } from "../src/lib/dataSync/importDataBaseBemoreZip";
import { importPrismaTsvZip } from "../src/lib/dataSync/importPrismaTsvZip";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

function loadDotEnvIfNeeded() {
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

function redactDatabaseUrl(url: string) {
  try {
    const u = new URL(url);
    if (u.password) u.password = "***";
    return u.toString();
  } catch {
    return "<unparseable DATABASE_URL>";
  }
}

async function main() {
  loadDotEnvIfNeeded();

  const zipPath =
    process.argv[2] ??
    path.resolve(__dirname, "..", "..", "DataBaseBemore.zip");
  const wipeExisting = (process.argv[3] ?? "true") !== "false";

  if (!process.env.DATABASE_URL) {
    throw new Error("DATABASE_URL is not set (and .env not found)");
  }

  if (!fs.existsSync(zipPath)) {
    throw new Error(`ZIP not found: ${zipPath}`);
  }

  const buf = fs.readFileSync(zipPath);
  const zip = await JSZip.loadAsync(buf);
  let hasTsv = false;
  zip.forEach((p, entry) => {
    if (entry.dir) return;
    if (p.toLowerCase().endsWith(".tsv")) hasTsv = true;
  });

  const pool = new Pool({ connectionString: process.env.DATABASE_URL });
  const prisma = new PrismaClient({ adapter: new PrismaPg(pool) });

  console.log("DATABASE_URL:", redactDatabaseUrl(process.env.DATABASE_URL));
  console.log("ZIP:", zipPath);
  console.log("wipeExisting:", wipeExisting);
  console.log("detected:", hasTsv ? "TSV" : "Excel");

  const stats = hasTsv
    ? await importPrismaTsvZip({ zipBuffer: buf, prisma, wipeExisting })
    : await importDataBaseBemoreZip({ zipBuffer: buf, prisma, wipeExisting });

  console.log("\nImport stats:");
  console.log(JSON.stringify(stats, null, 2));

  await prisma.$disconnect();
  await pool.end();
}

main().catch((err) => {
  console.error("Import failed:", err);
  process.exitCode = 1;
});

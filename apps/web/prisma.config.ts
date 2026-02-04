import dotenv from "dotenv";
import { defineConfig } from "prisma/config";

// Prisma Config disables Prisma's automatic .env loading.
// Load env files early, without overriding shell-provided variables.
// We load `.env.local` first so it wins over `.env` when both exist.
dotenv.config({ path: ".env.local" });
dotenv.config({ path: ".env" });

type DbMode = "sync" | "dummy";

function getMode(): DbMode {
  const defaultMode = process.env.NODE_ENV === "production" ? "sync" : "dummy";
  const raw = (process.env.BEMORE_DB_MODE ?? defaultMode).toLowerCase().trim();
  return raw === "dummy" ? "dummy" : "sync";
}

function ensureSchemaParam(databaseUrl: string, mode: DbMode): string {
  try {
    const url = new URL(databaseUrl);
    // Always align schema with the selected mode. This prevents accidentally
    // connecting Prisma Studio/CLI to `public` because DATABASE_URL already
    // contains a different ?schema=... value.
    url.searchParams.set("schema", mode);
    return url.toString();
  } catch {
    return databaseUrl;
  }
}

function resolveDatabaseUrl(): string {
  const mode = getMode();
  const syncUrl = process.env.DATABASE_URL_SYNC ?? process.env.DATABASE_URL;
  const dummyUrl = process.env.DATABASE_URL_DUMMY ?? process.env.DATABASE_URL;
  const selected = mode === "dummy" ? dummyUrl : syncUrl;
  return selected ? ensureSchemaParam(selected, mode) : "";
}

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
    seed: "node prisma/seed.mjs",
  },
  // Prisma ORM v7: DATABASE_URL is configured here (not in schema.prisma).
  // Prisma Config disables Prisma's automatic .env loading, so we load it via dotenv above.
  datasource: {
    // Keep Prisma CLI (Studio/migrate/seed) aligned with app runtime schema selection.
    // App uses BEMORE_DB_MODE (default: sync) and may also use DATABASE_URL_SYNC/DATABASE_URL_DUMMY.
    url: resolveDatabaseUrl(),
  },
});

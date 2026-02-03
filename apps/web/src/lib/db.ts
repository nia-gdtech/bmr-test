import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { Pool } from "pg";

const globalForPrisma = globalThis as unknown as {
  prismaByUrl?: Record<string, PrismaClient>;
  pgPoolByUrl?: Record<string, Pool>;
};

type DbMode = "sync" | "dummy";

function ensureSchemaParam(databaseUrl: string, mode: DbMode): string {
  try {
    const url = new URL(databaseUrl);
    if (!url.searchParams.get("schema")) {
      url.searchParams.set("schema", mode);
      return url.toString();
    }
    return databaseUrl;
  } catch {
    // If DATABASE_URL isn't a standard URL string, leave it unchanged.
    return databaseUrl;
  }
}

function ensureSearchPathOption(databaseUrl: string): string {
  try {
    const url = new URL(databaseUrl);
    const schema = url.searchParams.get("schema");
    if (!schema) return databaseUrl;

    // For node-postgres, `options=-c search_path=...` reliably sets the session
    // search_path on connect.
    url.searchParams.set("options", `-c search_path=${schema},public`);
    return url.toString();
  } catch {
    return databaseUrl;
  }
}

function resolveDatabaseUrl(mode: DbMode): string {
  const syncUrl = process.env.DATABASE_URL_SYNC ?? process.env.DATABASE_URL;
  const dummyUrl = process.env.DATABASE_URL_DUMMY ?? process.env.DATABASE_URL;

  const selected = mode === "dummy" ? dummyUrl : syncUrl;

  if (!selected) {
    throw new Error(
      "DATABASE_URL is not set (optionally set DATABASE_URL_SYNC / DATABASE_URL_DUMMY)",
    );
  }

  return ensureSearchPathOption(ensureSchemaParam(selected, mode));
}

function getSchemaFromDatabaseUrl(databaseUrl: string): string | null {
  try {
    const url = new URL(databaseUrl);
    return url.searchParams.get("schema");
  } catch {
    return null;
  }
}

function getMode(): DbMode {
  const raw = (process.env.BEMORE_DB_MODE ?? "sync").toLowerCase().trim();
  return raw === "dummy" ? "dummy" : "sync";
}

function getPrismaForUrl(databaseUrl: string): PrismaClient {
  globalForPrisma.pgPoolByUrl ??= {};
  globalForPrisma.prismaByUrl ??= {};

  // Prisma driver adapters rely on the underlying driver's `search_path`.
  // The `?schema=` query param in DATABASE_URL is Prisma-engine-specific and
  // does not automatically set Postgres' search_path in node-postgres.
  const schema = getSchemaFromDatabaseUrl(databaseUrl);
  // NOTE: Cache key includes a version to bust stale dev Pools/clients when
  // connection config changes OR Prisma Client schema changes (Next.js dev can preserve globals across HMR).
  const cacheKey = `${databaseUrl}#schema=${schema ?? ""}#v5`;

  const cachedPool = globalForPrisma.pgPoolByUrl[cacheKey];
  const pool =
    cachedPool ??
    new Pool({
      connectionString: databaseUrl,
      options: schema ? `-c search_path=${schema},public` : undefined,
    });

  if (!cachedPool && process.env.NODE_ENV !== "production") {
    try {
      const safeUrl = new URL(databaseUrl);
      if (safeUrl.password) safeUrl.password = "******";
      console.info(
        `[db] new pg Pool (schema=${schema ?? ""}) ${safeUrl.toString()}`,
      );
    } catch {
      console.info(`[db] new pg Pool (schema=${schema ?? ""})`);
    }

    pool.on("connect", (client) => {
      if (!schema) return;

      // Hard-set search_path on every connection.
      // This prevents accidental resolution to `public` when the same table
      // name exists in multiple schemas (e.g. `public."Package"` vs `sync."Package"`).
      if (/^[A-Za-z_][A-Za-z0-9_]*$/.test(schema)) {
        void client.query(`set search_path to ${schema},public`).catch(() => {
          // Ignore diagnostics failures.
        });
      }

      void client
        .query("show search_path")
        .then((res) => {
          const value = res.rows?.[0]?.search_path;
          console.info(`[db] pg search_path: ${value}`);
        })
        .catch(() => {
          // Ignore diagnostics failures.
        });
    });
  }
  if (!cachedPool && process.env.NODE_ENV !== "production") {
    globalForPrisma.pgPoolByUrl[cacheKey] = pool;
  }

  const cachedPrisma = globalForPrisma.prismaByUrl[cacheKey];
  if (cachedPrisma) {
    return cachedPrisma;
  }

  const adapter = schema ? new PrismaPg(pool, { schema }) : new PrismaPg(pool);
  const client = new PrismaClient({ log: ["warn", "error"], adapter });
  if (process.env.NODE_ENV !== "production") {
    globalForPrisma.prismaByUrl[cacheKey] = client;
  }
  return client;
}

export const prisma = getPrismaForUrl(resolveDatabaseUrl(getMode()));

// Optional: access the dummy DB explicitly (useful for seeding/testing).
export const prismaDummy = getPrismaForUrl(resolveDatabaseUrl("dummy"));

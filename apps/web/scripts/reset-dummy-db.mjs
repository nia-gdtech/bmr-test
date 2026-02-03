import "dotenv/config";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import path from "node:path";

import { Pool } from "pg";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const projectRoot = path.resolve(__dirname, "..");

function getMode() {
  return "dummy";
}

function ensureSchemaParam(databaseUrl, mode) {
  try {
    const url = new URL(databaseUrl);
    if (!url.searchParams.get("schema")) {
      url.searchParams.set("schema", mode);
      return url.toString();
    }
    return databaseUrl;
  } catch {
    return databaseUrl;
  }
}

function resolveDatabaseUrl(mode) {
  const syncUrl = process.env.DATABASE_URL_SYNC ?? process.env.DATABASE_URL;
  const dummyUrl = process.env.DATABASE_URL_DUMMY ?? process.env.DATABASE_URL;
  const selected = mode === "dummy" ? dummyUrl : syncUrl;
  if (!selected) {
    throw new Error(
      "DATABASE_URL is not set (optionally set DATABASE_URL_SYNC / DATABASE_URL_DUMMY)",
    );
  }
  return ensureSchemaParam(selected, mode);
}

function redactUrl(databaseUrl) {
  try {
    const url = new URL(databaseUrl);
    if (url.password) url.password = "******";
    return url.toString();
  } catch {
    return "<unparseable DATABASE_URL>";
  }
}

async function dropAndRecreateSchemas(databaseUrl) {
  // Connect without forcing a search_path to the target schemas.
  // We only need a super simple connection to run DDL.
  const pool = new Pool({ connectionString: databaseUrl });
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    // Keep public intact; wipe only the app schemas.
    await client.query('DROP SCHEMA IF EXISTS "dummy" CASCADE;');
    await client.query('DROP SCHEMA IF EXISTS "sync" CASCADE;');
    await client.query('CREATE SCHEMA "dummy";');
    await client.query('CREATE SCHEMA "sync";');
    await client.query("COMMIT");
  } catch (err) {
    try {
      await client.query("ROLLBACK");
    } catch {
      // ignore
    }
    throw err;
  } finally {
    client.release();
    await pool.end();
  }
}

function run(cmd, args, env) {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, {
      stdio: "inherit",
      shell: process.platform === "win32",
      cwd: projectRoot,
      env: { ...process.env, ...env },
    });
    child.on("exit", (code) => {
      if (code === 0) resolve();
      else reject(new Error(`${cmd} ${args.join(" ")} exited with code ${code}`));
    });
  });
}

async function main() {
  const mode = getMode();
  const url = resolveDatabaseUrl(mode);

  console.info(`[db-reset] target mode=${mode}`);
  console.info(`[db-reset] target url=${redactUrl(url)}`);

  // 1) Drop/recreate schemas so we start from a clean slate.
  await dropAndRecreateSchemas(url);

  // 2) Recreate tables in dummy schema.
  // prisma.config.ts will now also resolve url based on BEMORE_DB_MODE.
  await run("npm", ["run", "db:push"], { BEMORE_DB_MODE: mode });
  await run("npm", ["run", "prisma:generate"], { BEMORE_DB_MODE: mode });

  // 3) Seed demo data into dummy schema.
  // Seed script enables demo automatically when BEMORE_DB_MODE=dummy.
  await run("npm", ["run", "db:seed"], { BEMORE_DB_MODE: mode });

  console.info("[db-reset] done");
}

main().catch((err) => {
  console.error("[db-reset] failed", err);
  process.exit(1);
});

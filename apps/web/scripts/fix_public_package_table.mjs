import "dotenv/config";
import pg from "pg";

async function main() {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) throw new Error("DATABASE_URL is not set");

  const client = new pg.Client({ connectionString });
  await client.connect();

  const { rows: has } = await client.query(
    `select 1 as ok
     from information_schema.tables
     where table_schema = 'public' and table_name = 'Package'
     limit 1`,
  );

  if (has.length === 0) {
    console.log('No public."Package" table found. Nothing to do.');
    await client.end();
    return;
  }

  console.log('Patching public."Package" to include missing columns...');

  // Match the columns expected by Prisma's Package model.
  await client.query(
    `alter table "public"."Package"
      add column if not exists "sessions" integer not null default 1,
      add column if not exists "sessionMinutes" integer not null default 60,
      add column if not exists "validityMonths" integer not null default 1,
      add column if not exists "pricePerSession" integer,
      add column if not exists "code" text`,
  );

  // Ensure code uniqueness (nullable unique is OK in Postgres).
  await client.query(
    `create unique index if not exists "Package_code_key" on "public"."Package" ("code")`,
  );

  console.log('Done.');

  await client.end();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});

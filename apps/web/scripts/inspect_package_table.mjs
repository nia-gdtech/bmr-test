import "dotenv/config";
import pg from "pg";

async function main() {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error("DATABASE_URL is not set");
  }

  const client = new pg.Client({ connectionString });
  await client.connect();

  const { rows: tables } = await client.query(
    `SELECT table_schema, table_name
     FROM information_schema.tables
     WHERE table_schema = 'sync'
       AND table_name ILIKE '%package%'
     ORDER BY table_name`,
  );
  console.log("Tables like %package% in schema sync:");
  console.log(tables);

  const tableName = "Package";
  const { rows: cols } = await client.query(
    `SELECT ordinal_position, column_name, data_type, is_nullable
     FROM information_schema.columns
     WHERE table_schema = 'sync'
       AND table_name = $1
     ORDER BY ordinal_position`,
    [tableName],
  );

  console.log(`\nColumns for sync.${tableName}:`);
  for (const c of cols) {
    console.log(
      `${c.ordinal_position}. ${c.column_name} (${c.data_type}) nullable=${c.is_nullable}`,
    );
  }

  const { rows: sample } = await client.query(
    `SELECT * FROM "sync"."Package" ORDER BY "createdAt" DESC LIMIT 5`,
  );
  console.log("\nSample rows (up to 5):");
  console.dir(sample, { depth: null });

  await client.end();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});

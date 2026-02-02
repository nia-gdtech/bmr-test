import "dotenv/config";
import pg from "pg";

async function main() {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) throw new Error("DATABASE_URL is not set");

  const client = new pg.Client({ connectionString });
  await client.connect();

  const tables = await client.query(
    `select table_schema, table_name
     from information_schema.tables
     where table_name = 'Package'
     order by table_schema`,
  );
  console.log("tables", tables.rows);

  const cols = await client.query(
    `select table_schema, ordinal_position, column_name
     from information_schema.columns
     where table_name = 'Package'
     order by table_schema, ordinal_position`,
  );
  console.log("cols", cols.rows);

  await client.end();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});

import "dotenv/config";
import { defineConfig } from "prisma/config";

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
    seed: "node prisma/seed.mjs",
  },
  // Prisma ORM v7: DATABASE_URL is configured here (not in schema.prisma).
  // Prisma Config disables Prisma's automatic .env loading, so we load it via dotenv above.
  datasource: {
    url: process.env.DATABASE_URL ?? "",
  },
});

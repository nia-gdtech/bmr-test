import "dotenv/config";
import { defineConfig } from "prisma/config";

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
    seed: "node prisma/seed.mjs",
  },
  // Keep using DATABASE_URL from .env for Prisma ORM v6.
  // Prisma Config disables Prisma's automatic .env loading, so we load it via dotenv above.
  datasource: {
    url: process.env.DATABASE_URL ?? "",
  },
});

import { defineConfig } from "drizzle-kit";

/** Migrations live in /database/migrations (shared, reviewed by hand). */
export default defineConfig({
  dialect: "postgresql",
  schema: "./src/platform/database/schema/*.ts",
  out: "../database/migrations",
  dbCredentials: { url: process.env.DATABASE_URL ?? "" },
});

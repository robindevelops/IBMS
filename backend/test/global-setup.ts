import pg from "pg";
import { runMigrations } from "../src/platform/database/migrate.js";

/** Rebuilds the test database from the migrations before every run. Refuses to touch anything not named *_test. */
export default async function setup() {
  process.loadEnvFile?.(".env");
  const url = process.env.TEST_DATABASE_URL;
  if (!url || !new URL(url).pathname.endsWith("_test")) throw new Error("TEST_DATABASE_URL must point at a database whose name ends in _test");
  const client = new pg.Client({ connectionString: url });
  await client.connect();
  await client.query("drop schema if exists public cascade; drop schema if exists drizzle cascade; create schema public;");
  await client.end();
  await runMigrations(url);
}

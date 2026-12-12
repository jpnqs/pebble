// Applies pending Drizzle migrations using runtime dependencies only (no drizzle-kit), so it also
// works in a production image. Runs before `next start` (see package.json), so every deploy brings
// the database up to date whatever the host's pre-deploy settings are. Safe to run repeatedly.
import { readFileSync } from "node:fs";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import pg from "pg";

// Locally, `npm run start` has no env loaded yet: read .env like Next does.
if (!process.env.DATABASE_URL) {
  try {
    process.loadEnvFile(".env");
  } catch {}
}
const url = process.env.DATABASE_URL;
if (!url) {
  console.error("[migrate] DATABASE_URL is not set");
  process.exit(1);
}

const expected = JSON.parse(readFileSync("./drizzle/meta/_journal.json", "utf8")).entries.length;
// Any fixed number: instances starting at the same time take turns instead of racing.
const LOCK = 727_001;

async function appliedCount(client) {
  // Two queries: Postgres resolves table names before running, so one query fails on an empty database.
  const { rows } = await client.query("select to_regclass('drizzle.__drizzle_migrations') is not null as present");
  if (!rows[0].present) return 0;
  const count = await client.query("select count(*)::int as n from drizzle.__drizzle_migrations");
  return count.rows[0].n;
}

const pool = new pg.Pool({ connectionString: url, max: 1 });
let client;
try {
  client = await pool.connect();
  await client.query("select pg_advisory_lock($1)", [LOCK]);
  const before = await appliedCount(client);
  console.log(`[migrate] ${before} of ${expected} migrations applied; applying the rest…`);
  await migrate(drizzle(client), { migrationsFolder: "./drizzle" });
  const after = await appliedCount(client);
  console.log(`[migrate] done: ${after - before} applied now, ${after} of ${expected} in total`);
  if (after < expected) {
    console.error("[migrate] some migrations were skipped; check drizzle.__drizzle_migrations");
    process.exitCode = 1;
  }
} catch (error) {
  console.error("[migrate] failed:", error);
  process.exitCode = 1;
} finally {
  await client?.query("select pg_advisory_unlock($1)", [LOCK]).catch(() => {});
  client?.release();
  await pool.end();
}

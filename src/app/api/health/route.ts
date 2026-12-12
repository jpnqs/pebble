import { sql } from "drizzle-orm";
import { connection } from "next/server";
import { db } from "@/db";
import journal from "../../../../drizzle/meta/_journal.json";

/**
 * Railway's healthcheck: the database answers and has every migration this build ships with, so a
 * deploy whose migrations didn't run is held back instead of going live without tables.
 */
export async function GET() {
  await connection();
  try {
    // Two queries: Postgres resolves table names before running, so one query fails on an empty database.
    const { rows } = await db.execute<{ present: boolean }>(
      sql`select to_regclass('drizzle.__drizzle_migrations') is not null as present`,
    );
    const applied = rows[0]?.present
      ? Number((await db.execute<{ n: number }>(sql`select count(*)::int as n from drizzle.__drizzle_migrations`)).rows[0]?.n)
      : 0;
    const expected = journal.entries.length;
    if (applied < expected) return Response.json({ ok: false, migrations: { applied, expected } }, { status: 503 });
    return Response.json({ ok: true });
  } catch {
    return Response.json({ ok: false }, { status: 503 });
  }
}

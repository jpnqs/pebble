import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { describe, expect, it } from "vitest";
import { people } from "@/db/schema";
import { personCountColumns } from "./count-sql";

describe("personCountColumns", () => {
  it("correlates every subquery with the outer people row", () => {
    const db = drizzle.mock({ casing: "snake_case" });
    const { sql } = db
      .select({ id: people.id, ...personCountColumns() })
      .from(people)
      .where(eq(people.userId, "u"))
      .toSQL();
    // One correlation per count column, never an unqualified `= "id"`.
    expect(sql.match(/person_id = "people"\."id"/g)).toHaveLength(4);
    expect(sql).not.toMatch(/= "id"/);
  });
});

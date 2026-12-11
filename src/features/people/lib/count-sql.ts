import { sql } from "drizzle-orm";
import { meetingPeople, taskPeople, tasks } from "@/db/schema";

/**
 * Correlated count columns for a `select … from people`.
 *
 * Drizzle renders columns unqualified in a single-table select (`"id"`), so inside a subquery
 * `${people.id}` would bind to the subquery's own `id`. Every column here is qualified by hand.
 */
const outerId = sql.raw(`"people"."id"`);

function openLinks(role: "related" | "waiting_on") {
  return sql<number>`(
    select count(*)::int from ${taskPeople} tp
    inner join ${tasks} t on t.id = tp.task_id
    where tp.person_id = ${outerId} and tp.role = ${role} and t.status = 'open'
  )`;
}

export function personCountColumns() {
  return {
    related: openLinks("related"),
    waiting: openLinks("waiting_on"),
    meetings: sql<number>`(select count(*)::int from ${meetingPeople} mp where mp.person_id = ${outerId})`,
    nextFollowUp: sql<string | null>`(
      select min(tp.follow_up_date)::text from ${taskPeople} tp
      inner join ${tasks} t on t.id = tp.task_id
      where tp.person_id = ${outerId} and tp.role = 'waiting_on' and t.status = 'open'
    )`,
  };
}

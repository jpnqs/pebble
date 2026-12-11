// Creates (or resets) a demo account with realistic data, for trying the app and polishing the UI.
// Usage: npm run db:seed-demo              demo account with sample data
//        npm run db:seed-demo -- --empty   a fresh account with no data (to see empty states)
// Credentials are noted in .env.example. Only ever touches these two users; deleting one cascades to its data.
import { randomUUID } from "node:crypto";
import { hashPassword } from "better-auth/crypto";
import { generateNKeysBetween } from "fractional-indexing";
import pg from "pg";

const EMPTY = process.argv.includes("--empty");
const EMAIL = EMPTY ? "empty@taskify.test" : "demo@taskify.test";
const PASSWORD = EMPTY ? "empty-pass-2026" : "demo-pass-2026";
const TZ = "Europe/Berlin";

const url = process.env.DATABASE_URL;
if (!url) {
  console.error("DATABASE_URL is not set (run with --env-file=.env)");
  process.exit(1);
}

// ── Dates in the user's timezone ────────────────────────────────────────────
const todayISO = new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(new Date());
const day = (offset) => {
  const d = new Date(`${todayISO}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + offset);
  return d.toISOString().slice(0, 10);
};
const weekday = new Date(`${todayISO}T12:00:00Z`).getUTCDay(); // 0 = Sunday
const weekStart = day(-((weekday + 6) % 7)); // Monday
const nextWeekStart = day(7 - ((weekday + 6) % 7));

const pool = new pg.Pool({ connectionString: url, max: 1 });
const q = (text, params) => pool.query(text, params);

try {
  await q("begin");
  await q("delete from users where email = $1", [EMAIL]);

  const userId = randomUUID().replaceAll("-", "");
  await q("insert into users (id, name, email, email_verified) values ($1, $2, $3, true)", [userId, EMPTY ? "New Person" : "Demo Architect", EMAIL]);
  await q(
    "insert into accounts (id, account_id, provider_id, user_id, password) values ($1, $2, 'credential', $2, $3)",
    [randomUUID(), userId, await hashPassword(PASSWORD)],
  );
  await q("insert into user_settings (user_id, timezone) values ($1, $2) on conflict do nothing", [userId, TZ]);
  if (EMPTY) {
    await q("commit");
    console.log(`Empty account ready: ${EMAIL} (password in .env.example).`);
    process.exit(0);
  }

  // ── Projects ──────────────────────────────────────────────────────────────
  const projectDefs = [
    { name: "Payments platform", color: "sage", notes: "## Goal\nMove card payments off the monolith by Q2.\n\n- Event-driven, outbox pattern\n- PCI scope as small as possible" },
    { name: "API gateway", color: "sky", notes: "Replace the hand-rolled proxy with a managed gateway.\n\n**Open:** rate limiting per tenant." },
    { name: "Observability", color: "lavender", notes: "Tracing first, then SLOs per team." },
    { name: "Team onboarding", color: "clay", notes: "" },
    { name: "Legacy CRM sunset", color: "slate", notes: "Paused until budget is confirmed.", status: "paused" },
  ];
  const projectRanks = generateNKeysBetween(null, null, projectDefs.length);
  const projects = {};
  for (const [i, p] of projectDefs.entries()) {
    const { rows } = await q(
      "insert into projects (user_id, name, color, status, notes, rank) values ($1,$2,$3,$4,$5,$6) returning id",
      [userId, p.name, p.color, p.status ?? "active", p.notes, projectRanks[i]],
    );
    projects[p.name] = rows[0].id;
  }

  // ── People ────────────────────────────────────────────────────────────────
  const peopleDefs = [
    { name: "Anna Weber", team: "Payments" },
    { name: "Ben Okafor", team: "Platform" },
    { name: "Chiara Rossi", team: "Security" },
    { name: "David Kim", team: "Product" },
    { name: "Platform team", team: "Platform", isTeam: true },
  ];
  const people = {};
  for (const p of peopleDefs) {
    const { rows } = await q(
      "insert into people (user_id, name, team, is_team, notes) values ($1,$2,$3,$4,$5) returning id",
      [userId, p.name, p.team, p.isTeam ?? false, p.name === "Anna Weber" ? "Prefers async updates. Owns the payments roadmap." : ""],
    );
    people[p.name] = rows[0].id;
  }

  // ── Meetings ──────────────────────────────────────────────────────────────
  const meetingDefs = [
    {
      title: "Payments sync",
      date: day(-1),
      project: "Payments platform",
      attendees: ["Anna Weber", "Ben Okafor"],
      notes:
        "## Outbox rollout\n- [→] Draft ADR for idempotency keys @Anna\n- Load test results look fine up to 2k rps\n- Ben worries about replay storms after an outage\n\n## Next\n- Decide retry policy by Friday",
    },
    { title: "1:1 Anna", date: day(2), attendees: ["Anna Weber"], notes: "" },
    { title: "Gateway vendor demo", date: day(-6), project: "API gateway", attendees: ["Ben Okafor", "Chiara Rossi"], notes: "- Kong vs. managed cloud gateway\n- Chiara: mTLS between gateway and services is a must" },
  ];
  const meetings = {};
  for (const m of meetingDefs) {
    const { rows } = await q(
      "insert into meetings (user_id, title, date, project_id, notes) values ($1,$2,$3,$4,$5) returning id",
      [userId, m.title, m.date, m.project ? projects[m.project] : null, m.notes],
    );
    meetings[m.title] = rows[0].id;
    for (const a of m.attendees) await q("insert into meeting_people (meeting_id, person_id) values ($1,$2)", [rows[0].id, people[a]]);
  }

  // ── Tasks ─────────────────────────────────────────────────────────────────
  // where: today | leftover(offset) | date(offset) | week | nextWeek | anytime | inbox | someday
  const taskDefs = [
    // Today
    { title: "Review outbox pattern PR", where: "today", focus: true, priority: 3, estimate: 45, project: "Payments platform", time: "09:30" },
    { title: "Write ADR: idempotency keys", where: "today", focus: true, estimate: 60, project: "Payments platform", meeting: "Payments sync", people: [["Anna Weber", "related"]] },
    { title: "Prepare gateway rate-limit options", where: "today", estimate: 30, project: "API gateway", time: "14:00" },
    { title: "Reply to Chiara about mTLS", where: "today", estimate: 15, people: [["Chiara Rossi", "related"]] },
    { title: "Daily standup notes", where: "today", done: true, recurrence: "FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR" },
    { title: "Check overnight alerts", where: "today", done: true, estimate: 10, project: "Observability" },
    // Leftovers
    { title: "Update C4 container diagram", where: "leftover", offset: -1, estimate: 40, project: "Payments platform" },
    { title: "Sketch tracing rollout plan", where: "leftover", offset: -2, project: "Observability" },
    // Later this week
    { title: "Gateway decision memo", where: "date", offset: 1, priority: 2, estimate: 90, project: "API gateway" },
    { title: "Onboarding buddy check-in", where: "date", offset: 2, estimate: 30, project: "Team onboarding", time: "11:00" },
    { title: "Read SRE book chapter on SLOs", where: "week", project: "Observability" },
    { title: "Plan Q1 architecture review", where: "week", estimate: 60 },
    // Next week
    { title: "Threat model for card vault", where: "nextWeek", priority: 3, project: "Payments platform", people: [["Chiara Rossi", "related"]] },
    // Anytime / project backlog
    { title: "Document service ownership map", where: "anytime", project: "Observability" },
    { title: "Write onboarding reading list", where: "anytime", project: "Team onboarding" },
    // Waiting on
    { title: "Load test report", where: "week", project: "Payments platform", people: [["Ben Okafor", "waiting_on", day(-1)]] },
    { title: "Security sign-off for gateway", where: "anytime", project: "API gateway", people: [["Chiara Rossi", "waiting_on", day(2)]] },
    { title: "Budget confirmation for CRM sunset", where: "someday", people: [["David Kim", "waiting_on", day(5)]] },
    // Inbox
    { title: "Look into Postgres 17 logical replication", where: "inbox" },
    { title: "Idea: architecture office hours", where: "inbox" },
    { title: "Ask platform team about k8s upgrade window", where: "inbox", people: [["Platform team", "related"]] },
    // Someday
    { title: "Write a blog post about the outbox migration", where: "someday" },
    { title: "Try out event storming with product", where: "someday" },
    // Recurring
    { title: "Weekly tech radar update", where: "date", offset: 1, recurrence: "FREQ=WEEKLY", estimate: 20 },
  ];

  const ranks = generateNKeysBetween(null, null, taskDefs.length);
  for (const [i, t] of taskDefs.entries()) {
    let list = "active";
    let scheduledDate = null;
    let scheduledWeek = null;
    if (t.where === "today") scheduledDate = todayISO;
    else if (t.where === "leftover" || t.where === "date") scheduledDate = day(t.offset);
    else if (t.where === "week") scheduledWeek = weekStart;
    else if (t.where === "nextWeek") scheduledWeek = nextWeekStart;
    else if (t.where === "inbox") list = "inbox";
    else if (t.where === "someday") list = "someday";

    const { rows } = await q(
      `insert into tasks (user_id, title, list, status, scheduled_date, scheduled_week, scheduled_time, focus_date,
         priority, estimate_min, project_id, meeting_id, recurrence, rank, completed_at)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15) returning id`,
      [
        userId,
        t.title,
        list,
        t.done ? "done" : "open",
        scheduledDate,
        scheduledWeek,
        t.time ?? null,
        t.focus ? todayISO : null,
        t.priority ?? 0,
        t.estimate ?? null,
        t.project ? projects[t.project] : null,
        t.meeting ? meetings[t.meeting] : null,
        t.recurrence ?? null,
        ranks[i],
        t.done ? new Date() : null,
      ],
    );
    for (const [name, role, followUp] of t.people ?? []) {
      await q("insert into task_people (task_id, person_id, role, follow_up_date) values ($1,$2,$3,$4)", [
        rows[0].id,
        people[name],
        role,
        followUp ?? null,
      ]);
    }
  }

  // A couple of tasks finished earlier this week, for the weekly review's wins.
  for (const [title, offset] of [["Ship payments event schema v2", -3], ["Kick-off with new backend hire", -2]]) {
    await q(
      `insert into tasks (user_id, title, list, status, scheduled_date, rank, completed_at)
       values ($1,$2,'active','done',$3,$4, ($3::date + time '16:00') at time zone $5)`,
      [userId, title, day(offset), generateNKeysBetween(null, null, 1)[0], TZ],
    );
  }

  // ── Decisions ─────────────────────────────────────────────────────────────
  const decisionDefs = [
    { project: "Payments platform", title: "Use the outbox pattern for payment events", status: "accepted", decidedAt: day(-14), context: "Dual writes to DB and broker lost events during deploys.", decision: "Write events to an outbox table in the same transaction; a relay publishes them." },
    { project: "Payments platform", title: "Idempotency keys on all write endpoints", status: "proposed", context: "Clients retry on timeouts.", decision: "" },
    { project: "API gateway", title: "Self-hosted proxy", status: "superseded", decidedAt: day(-90), context: "Initial setup.", decision: "Run our own NGINX-based proxy." },
  ];
  for (const d of decisionDefs) {
    await q(
      "insert into decisions (user_id, project_id, title, context, decision, status, decided_at) values ($1,$2,$3,$4,$5,$6,$7)",
      [userId, projects[d.project], d.title, d.context, d.decision, d.status, d.decidedAt ?? null],
    );
  }

  await q("commit");
  console.log(`Demo account ready: ${EMAIL} (password in .env.example), ${taskDefs.length + 2} tasks.`);
} catch (error) {
  await q("rollback").catch(() => {});
  console.error("Seeding failed:", error);
  process.exitCode = 1;
} finally {
  await pool.end();
}

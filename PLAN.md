# Pebble — Plan

A calm planner for daily and weekly tasks and longer-running architecture work.
**Principle:** the overview stays crisp; details are one keypress away.

## Decisions

| Topic | Decision |
|---|---|
| Users | Open sign-up, every user's data is private (multi-tenant by `user_id`) |
| Time | Day/week buckets; a task may optionally have a start time (slim timeline on Today) |
| Calendar | No integration at first; read-only Outlook/M365 overlay in a later phase |
| Offline | Online only, optimistic UI so every action feels instant |
| Language | English UI, all strings in translation files (German can be added later) |
| Look | Soft and minimal: warm neutrals, rounded corners, whitespace, gentle motion, light/dark |
| Extras | Waiting-on list, decisions log, meeting notes → tasks, people/stakeholders |

## Places (each task lives in exactly one)

- **Inbox:** capture fast, sort later
- **Today:** "3 focus + the rest", soft overload warning, optional timeline for timed tasks
- **This Week:** one column per day plus an unplanned tray, drag between days
- **Projects:** tasks, notes, decisions, meetings, waiting-on
- **Someday:** out of sight until the weekly review

Cross-cutting views: **Waiting on** (grouped by person, follow-up dates) and **People** (everything related to a person or team: open tasks, waiting-ons, meeting notes, 1:1 agenda).

## Routines

A **routine** is a short, calm, guided session that gets one thing sorted. It runs in a focus screen
(no sidebar, one step at a time, progress dots, `Enter` = next, `Esc` = pause and resume later).
Each step is small and skippable. When a routine is done there's a quiet closing moment, then you land on the relevant view.

| Routine | When | Steps |
|---|---|---|
| **Morning plan** (about 3 min) | Start of day; gentle card on Today after your morning time | 1. Greeting + date · 2. Leftovers from earlier days → Today / Tomorrow / This week / Someday / Done / Drop · 3. Inbox quick sort (only if not empty) · 4. Review today's list + waiting-on follow-ups due · 5. Pick up to 3 focus tasks · 6. Capacity check (estimates vs. your daily capacity, gentle nudge to move things) · 7. One-line intention |
| **Evening wrap-up** (about 3 min) | End of day; card on Today after your evening time | 1. What you finished (small celebration) · 2. Still open today → Tomorrow / This week / Someday / Keep · 3. Brain dump: rapid capture into Inbox · 4. Reflection: energy 1–5, "went well", "got in the way" (all optional) · 5. Peek at tomorrow + pick the first task · 6. "Day closed" |
| **Weekly review** (about 10 min) | Your weekly review day (default Friday) | 1. Inbox to zero · 2. Last week's wins · 3. Each active project: has a next step? status ok? · 4. Waiting-on: follow up / resolve · 5. Skim Someday (promote or let go) · 6. Plan next week (assign days) · 7. Weekly intention |
| **Reset** (about 2 min) | Anytime you feel overwhelmed (palette or Today) | Shows everything on today → pick at most 3 that truly matter → the rest moves to tomorrow / this week in one step → breathe |
| **Inbox zero** (1–3 min) | Anytime the inbox grows | One item at a time: Today / Week / Someday / Project / Delete, keyboard only |
| **Breathe** (1–3 min) | Anytime (`Shift+B`, palette), or from a mindful nudge | 1. Pick a rhythm (calm 4/6, box 4-4-4-4, 4-7-8) and a length (remembered per device) · 2. Follow the pacing circle; ends on a whole breath |
| **Custom checklist routines** | Your own, optionally on weekdays + time | e.g. "Monday kickoff", "1:1 prep", "Sprint planning prep": a named list of checklist steps, run like the others |

Principles: no guilt, no streak pressure (just a quiet "rhythm" dot row of completed routines), never more than one thing on screen,
everything skippable, resumable mid-run. Later ideas: meeting prep from a person's open items, monthly review.

### Mindful moments

Gentle in-app nudges to **breathe**, **stand up** or **take a walk** (Settings → Mindful moments; all off by default).
- Each reminder runs on an interval ("every 50 min") inside a work window (hours + days, per account).
- Counting restarts after each moment and after time away (app closed, laptop asleep), so there's never an instant nudge.
- Pebble waits during focus mode, routines, Pebble Mode, open dialogs and timed blocks on Today.
- A nudge offers Start (breathe) or Done (stand / walk), "In 10 min" and Skip. Ignoring it costs nothing: no streaks.
- Optional browser notifications from a background tab, per device. Only while Pebble is open (no push yet).
- Logged stand-ups and walks count in the Breathe card's rhythm dots, like routines. Palette: log a stand-up or walk,
  pause reminders for today.

### Focus sessions

A companion screen for heads-down work (`Shift+F`, palette, "Focus on this" in the task detail): Pebble large in
the middle, one task and an optional timer below, for reading or typing next to it.
- Pick a task (today's focus tasks first, then the rest of today, then leftovers) and 25 min, 50 min or no timer
  (remembered per device). The clock also shows in the tab title.
- Space pauses; when the timer ends Pebble cheers once (and a background tab notifies, if allowed):
  **Done** (completes the task, with undo), **10 more min**, or **Break** → Breathe / take a walk / just stop. Esc ends.
- The session lives on the device (survives a reload) and is saved when it ends (≥ 1 min): the task shows
  "Focused 2× · 75 min". The corner Pebble and mindful reminders wait while it's open. No streaks, no stats page.

## Connections (sending tasks to other Pebble users)

Two Pebble users can connect and hand each other tasks. Nothing is fully automatic, and everything is on record.
- **Connect:** a single-use invite link (Settings → Connections, a person's page, or the palette; valid 7 days, only a
  hash is stored). Nobody can be searched for. Accepting links the connection to a Person on both sides (picked or
  created; each side keeps its own name and notes).
- **Send:** "Send to…" in the task detail, the palette ("Send … to Anna"), or from meeting action items: when an
  item's owner is a connected person, the AI suggestion offers "Send to Anna's Pebble", off until ticked. Notes only
  go along when asked. The sender's task becomes "waiting on" that person (follow-up on the due date or in 3 days).
- **The receiver decides, per person:** *Ask me* (default: a request at the top of the Inbox to accept or decline,
  with an optional reply line) · *Add to my inbox* (created straight away, but only in the Inbox, never on a day) ·
  *Off* (they can't send). Max 20 sends per person a day.
- **Linked status only:** the receiver gets their own task (rename, plan, private notes). The sender sees accepted /
  declined / done plus the reply; the receiver finishing closes the sender's task, reopening opens it again;
  cancelling or deleting their copy counts as declining. Deleting a task still waiting for an answer withdraws it.
- **Audit:** each connection has an append-only activity log both sides see on the person's page (who, when, what,
  and how: by hand, by the receiver's rule, from a confirmed AI suggestion, or by changing the task). A database
  trigger rejects edits; disconnecting (either side, any time) withdraws open requests and keeps the Person and log.
- Requests are checked about once a minute while Pebble is open (a quiet toast); no email or push yet.

## Interaction

**Keyboard**
- `Ctrl/⌘ K` command palette (actions, navigation, search)
- `Q` / `N` quick add anywhere: `Review gateway spec fri 14:00 #platform @anna !high ~30m`
  - `#project` `@person` `!priority` `~estimate`, natural-language date and time
- `J`/`K` move · `X` complete · `Enter`/`E` details · `Esc` close
- `T` today · `W` week · `S` someday · `P` project · `D` date · `A` assign/waiting on a person
- `G` then `I`/`T`/`W`/`P`/`S`/`O`/`E`/`M`/`R`: Inbox / Today / Week / Projects / Someday / Waiting on / People / Meetings / Routines
- `/` search · `?` cheat sheet · `Ctrl Z` undo everything · `Shift+B` breathe · `Shift+F` focus session
- In meeting notes: `Ctrl Enter` on a line → turns it into a task (keeps a link back to the meeting)

**Feel:** check-off animation, optimistic updates, undo toasts instead of confirm dialogs, a quiet "day done" moment.

**Mobile:** installable PWA, bottom tab bar, floating quick-add, swipe right to complete and left to reschedule, bottom-sheet details.

## Tech stack

- Next.js (App Router) + TypeScript, PostgreSQL
- Drizzle ORM + drizzle-kit migrations
- Better Auth: email/password with email verification and password reset, passkeys optional
- Resend (or SMTP) for auth emails
- Tailwind + shadcn/ui, `cmdk`, `motion`, `dnd-kit`
- Server Actions + `useOptimistic` (optimistic updates), Zod validation
- `chrono-node` + `date-fns` for parsing, fractional indexing for ordering
- `next-intl` for i18n
- Vitest (unit, parser) + Playwright (keyboard flows)
- Railway: Next service + Postgres plugin, migrations run on deploy, rate limiting on auth routes

## Data model (every user-owned table has `user_id`; source of truth: `src/db/schema/`)

**Task placement** (one task, one place):
- `list`: `inbox` | `active` | `someday`
- `scheduledDate` (day) or `scheduledWeek` (Monday of a week, no specific day); both null = "anytime" (e.g. a project backlog)
- Today = active, `scheduledDate = today`; leftovers = open with `scheduledDate < today` (never silently moved)
- This Week = `scheduledDate` within the week + tray of `scheduledWeek = this week`
- `focusDate` marks a task as one of that day's (max 3) focus tasks

Tables:
- `user_settings`: timezone, week start, daily capacity (min), morning/evening routine time, weekly review day, mindful (jsonb reminder settings)
- `projects`: name, color, status (active/paused/done), notes (md), rank
- `tasks`: title, notes, status (open/done/cancelled), list, scheduledDate, scheduledWeek, scheduledTime, dueDate, focusDate, priority (0–3), estimateMin, projectId, parentId, meetingId, recurrence (RRULE), recurrenceSourceId, rank, completedAt
- `people`: name, team, notes, isTeam
- `task_people`: taskId, personId, role (`related` | `waiting_on`), followUpDate
- `decisions`: projectId, title, context, decision, status (proposed/accepted/superseded), decidedAt
- `meetings`: title, date, projectId, notes (md) · `meeting_people`
- `tags` + `task_tags`
- `daily_logs`: date, intention, energy, wentWell, gotInWay, morningDoneAt, eveningDoneAt
- `week_logs`: weekStart, intention, wins
- `routines` (custom checklist routines): name, steps (jsonb), weekdays, time, active, rank
- `routine_runs`: routineKey (`morning` | `evening` | `weekly` | `reset` | `inbox` | `breathe` | custom id; `stand` / `walk` = logged mindful moments), date, currentStep, data (jsonb), startedAt, completedAt
- `focus_sessions`: taskId (kept null if the task is deleted), startedAt, endedAt, minutes, plannedMin, completedTask
- `connection_invites`: inviter, tokenHash, personId (inviter's Person), expiresAt, usedAt, usedBy
- `connections` (shared by two users): userA (inviter), userB, pairKey (one per pair, reused on reconnect), status,
  ruleA / ruleB (`ask` | `inbox` | `off`: what each accepts from the other), personA / personB (each side's Person)
- `handoffs`: connectionId, fromUser, toUser, senderTaskId, receiverTaskId, title, notes, dueDate, status
  (`pending` | `accepted` | `declined` | `done` | `withdrawn`), source (`manual` | `ai`), reply, respondedAt, doneAt
- `connection_events` (append-only): connectionId, actorId (null = the receiver's rule), type, handoffId, data, at
- Auth tables managed by Better Auth

## Phases

1. ✅ **Foundation:** scaffold, Drizzle + Postgres (local Docker), Better Auth sign-up/login, app shell, theme, i18n setup, command palette skeleton
2. ✅ **Core loop:** Inbox/Today/Someday, quick add with parser, keyboard navigation, complete/undo, detail panel, settings
3. ✅ **Planning:** Week view with drag and drop, optional times + Today timeline
4. ✅ **Projects & people:** projects, notes, decisions log, people, waiting-on view
5. ✅ **Meetings:** meeting notes, line → task, people links, 1:1 agenda on a person's page
6. ✅ **Routines:** morning plan, evening wrap-up, weekly review, reset, inbox zero, custom checklists
7. **Mobile polish & deploy:** ✅ PWA, ✅ swipe gestures, ✅ recurring tasks, ⏳ Railway deployment (config ready,
   needs an email provider in `src/lib/email.ts` before inviting others)
   - ✅ Extras: focus mode (`Z`), voice input (`V`, quick add, meeting notes, brain dump), playful micro-animations
   - ✅ Buddy chat (`B`): ask about the plan in plain words; Claude looks things up through tools and suggests
     changes that the user applies (bring your own key)
8. **Pebble Mode** (`Shift+P`): a fullscreen playground with a big Pebble. ✅
   - Play ball (catch streaks), treats (drag to Pebble), dress up (hat, face, neck; worn across the app),
     tricks taught by gestures (circle → spin, swipe up → jump, wiggle → wave, swipe down → bow; three levels each).
   - Planning pays: a finished task +10 XP and 1 treat (focus task +15, finished project +50), counted once
     (`pebble_rewards`) and only after the first visit. Play earns at most 50 XP a day; a treat gives +5 XP.
   - Levels 1–20 unlock items; 15 achievements; a gentle daily streak (finish a task or play; one missed day a
     week forgiven, no guilt). No sound; game elements stay inside Pebble Mode. Saved per account.
9. **Mindful moments:** ✅ Breathe routine, ✅ in-app reminders to breathe / stand up / walk (interval + work window),
   ✅ per-device browser notifications, ✅ moments in the rhythm dots
10. **Focus sessions** (`Shift+F`): ✅ companion screen with a big Pebble, one task, 25/50/open timer, Done / keep going /
   break, ✅ sessions saved and shown on the task
11. **Connections:** ✅ invite links, ✅ Person on both sides, ✅ send tasks (detail, palette, meeting AI suggestions),
   ✅ per-person rule (ask / inbox / off), ✅ status sync and reply line, ✅ append-only activity log on the person page
12. **Later:** Web Push for mindful reminders and incoming tasks (service worker, phones, closed tabs), email for
   connection invites and requests, focus minutes in Pebble Mode XP, read-only Outlook/M365 overlay, light stats,
   German translation (incl. German date parsing for voice input), "cancelled" status instead of deleting dropped tasks,
   `created_at` on `task_people` for an exact "waiting since"

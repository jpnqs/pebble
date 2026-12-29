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

Cross-cutting views: **Waiting on** (grouped by person, follow-up dates), **People** (everything related to a person or team: open tasks, waiting-ons, meeting notes, 1:1 agenda) and **All tasks** (below).

## All tasks (`/tasks`, `G` then `A`)

One list of every task you have: open, done and cancelled, subtasks included. For finding things, not for planning.
- **Search** over titles and notes (every word must match, from two characters; `/` jumps to the field, `↓`/`Enter`
  moves on to the results; debounced, server-side ILIKE). Hits are marked in titles; a task found by its notes shows
  the matching bit of the notes under its title.
- **Filters**, combinable (values of one filter are OR, filters are AND): status · place (inbox / planned / someday) ·
  scheduled (overdue, today, tomorrow, this week, next week, later, no date; a week-only plan counts for its week) ·
  due (same ranges) · focus (today / ever / never) · priority · estimate (none, ≤ 15 min, 16–60, over an hour) ·
  project (or none) · people (+ role: related / waiting on) · tags · recurring · completed (presets or a custom range).
  "Overdue" only counts open tasks. A set filter turns into a pill that says its value ("Status: Open, Done") with
  its own ×; "Clear all" keeps the sort. On phones the filters are one row that scrolls sideways. Empty results offer
  to clear the search or filters; ids deleted since a view was bookmarked are dropped.
- **Sort:** recently changed (default), newest, due, scheduled, priority, recently completed, title.
- **Shareable:** everything lives in the URL (`/tasks?status=open&when=overdue,today&prio=3&sort=due`), so a view can be
  bookmarked. Pages of 50 load as you scroll. Rows work like every list (`J`/`K`, `Enter`, `X`, …); done rows show
  when they were finished, cancelled ones say so.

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
- **Send:** adding a connected person to a task (People field, `A`, `@anna` in quick add; `!@anna` keeps it private; removing them withdraws an unanswered request), "Send to…" in the task detail, the palette ("Send … to Anna"), or from meeting action items: when an
  item's owner is a connected person, the AI suggestion offers "Send to Anna's Pebble", off until ticked. Notes only
  go along when asked. The sender's task becomes "waiting on" that person (follow-up on the due date or in 3 days).
- **Always a request in the Inbox:** every sent task waits at the top of the receiver's Inbox ("Sent to you") until
  they accept (it becomes their own Inbox task) or decline, with an optional reply line. Nothing lands unasked.
  Per person the receiver can only switch sending *Off*. Max 20 sends per person a day. (Decided 14 Dec 2026: the
  former "Add to my inbox" rule is retired; stored ones were moved to *Ask me*.)
- **Linked status only:** the receiver gets their own task (rename, plan, private notes). The sender sees accepted /
  declined / done plus the reply; the receiver finishing closes the sender's task, reopening opens it again;
  cancelling or deleting their copy counts as declining. Deleting a task still waiting for an answer withdraws it.
- **Audit:** each connection has an append-only activity log both sides see on the person's page (who, when, what,
  and how: by hand, from a confirmed AI suggestion, or by changing the task; older entries may say "by the
  receiver's rule" from the retired Inbox rule). A database
  trigger rejects edits; disconnecting (either side, any time) withdraws open requests and keeps the Person and log.
- Requests are checked about once a minute while Pebble is open (a quiet toast); no email or push yet.

## Mood check-in & recaps (check-in built, recaps not yet)

Stakeholder ask: a weekly / monthly / yearly look back in the spirit of a "year wrapped" story (what got done, what
moved, how it felt), plus a daily "How are you today?" check-in for well-being, health and movement. **Goal:** an honest
overall picture, so a few rough days don't make it feel like the whole week was bad ("5 of 7 days were good").

### Mood check-in ("How are you today?")

- **One tap, once a day:** five Pebble faces (rough · low · okay · good · great → `mood` 1–5). Optional, after the tap:
  tags (slept well, moved, outdoors, with people, stressed, tired, unwell; a fixed list for now) and a one-line note. No separate sport
  tracking: "moved" is just a tag. Changing it later the same day overwrites it; there is no second entry per day.
- **Where:** a small card on Today (after your morning time, gone once answered or dismissed for the day), the evening
  wrap-up's reflection step (mood next to energy, prefilled if already answered), palette "How are you today?", key
  `Shift+M`. On phones it is one tap on the card. Off switch in Settings → Well-being (hides the card and the step).
- **Pebble reacts, it doesn't judge:** a quiet hug for rough/low, a small hop for good/great; never cheering a bad day,
  never a streak, no reminder beyond the card. A skipped day is "not logged", never counted as a bad day.
- **Care line:** when most check-ins over two weeks are rough or low, the card gently says so once and offers Reset,
  Breathe and "talking to someone you trust helps". No diagnosis, no scores, no more nudges than that.
- **Private by default:** mood is health data. It never goes to connections, never to AI unless ticked per request
  (see "Pebble's take"), and Settings → Well-being can export or delete all check-ins.

### Recaps (week · month · year)

A fullscreen story like the routines screen: one card at a time, `→`/`Space`/tap next, `←` back, `Esc` closes, Pebble
in the corner. Every card is skippable and is left out when it has nothing to show (no empty "0 meetings" cards).

| Card | Shows (from data we already keep) |
|---|---|
| Hello | "Your week · 7–13 Dec", Pebble in its outfit |
| Done | tasks finished, busiest day, focus tasks done (`tasks.completedAt`, `focusDate`) |
| Moved forward | top 3 projects by finished tasks, projects finished, decisions made |
| Focus | focused minutes, sessions, longest one (`focus_sessions`) |
| People | meetings held, waiting-ons resolved, tasks sent/received (`meetings`, `task_people`, `handoffs`) |
| Rhythm | routines finished, breathe / stand / walk moments (`routine_runs`), as dots, not a score |
| **How it felt** | the mood strip (one dot per day, coloured by mood, grey = not logged) and the headline share of logged days that were good or great, with okay and rough shown next to it: "5 of 7 days felt good. Tue and Wed were tougher." Year: a 365-dot calendar and the brightest month |
| What helped | only with enough data (≥ 10 check-ins): "On days you tagged *moved*, you felt better more often", told as an observation, never as advice |
| In your words | a few of your own "went well" lines and weekly wins (`daily_logs`, `week_logs`) |
| Next | optional intention for the next week/month/year, then back to Today |

- **Mood maths (pure, tested in `features/review/lib/`):** good = 4–5, okay = 3, rough = 1–2, shares counted over
  *logged* days only. Under 3 logged days in a week (8 in a month, 30 in a year) the card shows the dots without a
  percentage. Energy from the evening wrap-up fills in as a fallback for days without a mood.
- **When:** the week recap becomes step 2 of the weekly review (replaces "last week's wins") and a Today card on the
  review day; month recap: a Today card on the first three days of a month; year recap: from 15 Dec to 7 Jan. All past
  recaps stay on a Recaps page (`G` then `L`, palette "Show my week / month / year").
- **Pebble's take (optional AI, bring your own key):** a click writes a two-sentence summary from the aggregates only
  (counts, project names, no task titles); mood numbers only when "include how I felt" is ticked. Saved with a
  `notesFingerprint`, so it is not asked twice.
- **No game inside:** XP, levels and streaks stay in Pebble Mode; a recap never compares you with others.
- **Later:** a share image (without mood unless chosen), stats from a phone's health app.

### Data

- `daily_logs` gets `mood` (1–5), `moodTags` (text[]), `moodNote`, `moodAt`; one row per day is
  already enforced.
- `user_settings.wellbeing` (jsonb): check-in on/off, card time, tags.
- `recaps`: kind (`week` | `month` | `year`), periodStart, seenAt, intention, aiTake, fingerprint. The numbers are
  computed on request with the user's timezone (`dayBoundsIn`), never stored.
- Code: `features/mood/` (check-in card, `Shift+M`, settings) and `features/review/` (queries, story, lib); routes
  `/recaps`, `/recaps/week/2026-12-07`, `/recaps/month/2026-12`, `/recaps/year/2026`.

### Decided (14 Dec 2026)

1. Five faces (rough · low · okay · good · great); recaps group them into good / okay / rough.
2. No sport tracking in the check-in: "moved" stays a tag.
3. The headline counts only good and great days ("5 of 7 days felt good"); okay and rough are shown next to it.
4. The share image comes later, not in the first version.

## Interaction

**Keyboard**
- `Ctrl/⌘ K` command palette (actions, navigation, search)
- `Q` / `N` quick add anywhere: `Review gateway spec fri 14:00 #platform @anna !high ~30m`
  - `#project` `@person` `!priority` `~estimate`, natural-language date and time
  - `@anna` sends the task to Anna's Inbox when she's a connected Pebble user (the first one only); `!@anna` links her privately
- `J`/`K` move · `X` complete · `Enter`/`E` details · `Esc` close
- `T` today · `W` week · `S` someday · `P` project · `D` date · `A` assign/waiting on a person
- `G` then `I`/`T`/`W`/`P`/`S`/`O`/`E`/`M`/`R`/`A`: Inbox / Today / Week / Projects / Someday / Waiting on / People / Meetings / Routines / All tasks
- `/` search (on All tasks: its search field) · `?` cheat sheet · `Ctrl Z` undo everything · `Shift+B` breathe · `Shift+F` focus session · `Shift+M` mood check-in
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
- `user_settings`: timezone, week start, daily capacity (min), morning/evening routine time, weekly review day, mindful (jsonb reminder settings), wellbeing (jsonb: check-in on/off, "not today", care line shown)
- `projects`: name, color, status (active/paused/done), notes (md), rank
- `tasks`: title, notes, status (open/done/cancelled), list, scheduledDate, scheduledWeek, scheduledTime, dueDate, focusDate, priority (0–3), estimateMin, projectId, parentId, meetingId, recurrence (RRULE), recurrenceSourceId, rank, completedAt
- `people`: name, team, notes, isTeam
- `task_people`: taskId, personId, role (`related` | `waiting_on`), followUpDate
- `decisions`: projectId, title, context, decision, status (proposed/accepted/superseded), decidedAt
- `meetings`: title, date, projectId, notes (md) · `meeting_people` · `task_meetings` (taskId, meetingId: tasks attached to several meetings; `tasks.meetingId` stays the origin)
- `tags` + `task_tags`
- `daily_logs`: date, intention, energy, wentWell, gotInWay, morningDoneAt, eveningDoneAt, mood (1–5), moodTags, moodNote, moodAt
- `week_logs`: weekStart, intention, wins
- `routines` (custom checklist routines): name, steps (jsonb), weekdays, time, active, rank
- `routine_runs`: routineKey (`morning` | `evening` | `weekly` | `reset` | `inbox` | `breathe` | custom id; `stand` / `walk` = logged mindful moments), date, currentStep, data (jsonb), startedAt, completedAt
- `focus_sessions`: taskId (kept null if the task is deleted), startedAt, endedAt, minutes, plannedMin, completedTask
- `connection_invites`: inviter, tokenHash, personId (inviter's Person), expiresAt, usedAt, usedBy
- `connections` (shared by two users): userA (inviter), userB, pairKey (one per pair, reused on reconnect), status,
  ruleA / ruleB (`ask` | `off`: what each accepts from the other; a leftover `inbox` reads as `ask`), personA / personB (each side's Person)
- `handoffs`: connectionId, fromUser, toUser, senderTaskId, receiverTaskId, title, notes, dueDate, status
  (`pending` | `accepted` | `declined` | `done` | `withdrawn`), source (`manual` | `ai`), reply, respondedAt, doneAt
- `connection_events` (append-only): connectionId, actorId (null = the system, e.g. the retired Inbox rule), type, handoffId, data, at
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
   - ✅ Chat × projects: Pebble reads timelines, decisions and notes (`details`, `read`) and proposes phases, milestones,
     task phases and decisions on the change card (notes stay read-only)
   - ✅ Chat widgets: task lists, week load, done over time, focus, projects, waiting and slipping as cards in the chat;
     Pebble shows them with a `show` tool, or the user opens them free with `/commands` and chips (mood only per message)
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
12. **Mood & recaps** (concept above): ✅ mood check-in (Today card, evening step, `Shift+M`, care line, Settings → Well-being),
   ⏳ week recap (in the weekly review; ✅ its "how it felt" strip), ⏳ month and year recaps + Recaps page, ⏳ "What helped" and Pebble's take
13. **All tasks** (`/tasks`): ✅ search over titles and notes, ✅ filters for every task property, ✅ URL-backed views and
   sorting, ✅ paging, ✅ `G A` + palette
14. **Project board:** ✅ kanban view on every project (List / Board toggle, remembered per device, `L`), ✅ columns per
   project (add, rename, reorder, choose the done column, delete with undo), ✅ drag and drop + `Shift+←/→` + "Move to…",
   ✅ done column completes a task, ⏳ reordering cards within a column, ⏳ WIP limits / swimlanes
15. **Project timeline** (Gantt, "Timeline" tab on every project): ✅ phases (name, days, project colour) as bars with
   done/all task progress, ✅ milestones as diamonds, ✅ finish-to-start dependencies as arrows (no loops; moving a phase
   later pushes the phases after it, one undo), ✅ today line, ✅ zoom levels (days to years, or "Fit" for the whole plan; per device, `+`/`-`/`0`, Ctrl + scroll),
   ✅ reorder phases by drag and drop (`Alt+↑/↓`), ✅ full-window view (`F`), ✅ export as PDF, PowerPoint or image with a live
   preview (`Shift+E`: twelve styles, days, zoom, phases on/off), ✅ drag to move/resize,
   `J`/`K` + `←/→` (`Shift` a week, `Alt` the end) + `Enter`, ✅ palette "Add phase / Add milestone / Show project
   timeline", ✅ "Phase" field in the task detail, ✅ context menu (right-click, `Shift+F10`, long press),
   ⏳ baselines, ⏳ phase templates
16. **Context menus** ✅ on tasks (every list, week, board, Today timeline), board columns, projects, decisions, people, waiting items,
   meetings, routines, saved views, subtasks and navigation: right-click, hold on touch, `Shift+F10`; one shared menu (`components/item-menu/`)
17. **Later:** Web Push for mindful reminders and incoming tasks (service worker, phones, closed tabs), email for
   connection invites and requests, focus minutes in Pebble Mode XP, read-only Outlook/M365 overlay, light stats,
   German translation (incl. German date parsing for voice input), "cancelled" status instead of deleting dropped tasks
   (Someday's "Let go" already cancels)

## Ideas pass (built 16 Dec 2026)

Everything gathered in the polish pass was built; each item reuses data Pebble already keeps.
- **Towards Recaps:** "how it felt" 7-dot strip in the weekly review (`features/review/lib/felt.ts`), "Focused 2× ·
  75 min" in the evening wrap-up, a Last week card on This Week (carry leftovers into the tray, one undo), the morning
  greeting quotes last night's "went well".
- **Planning:** day load and "lightest day" while dragging in the week, `D` then `1`–`7`, "Make it smaller?" for a
  leftover carried twice (`tasks.carryCount`), "Still want this?" on Someday after 60 days (Let go cancels), saved
  All tasks views, quick add recents (`↑`/`↓`) and a hint when only tokens were typed, editable subtask titles.
- **People, projects, meetings:** 1:1 panel of attendees' waiting-ons and agendas, `!decision` lines, batch nudge,
  "last touched" on projects (from 7 days), "Turn into a routine" from action items or open project tasks, undo for
  line → task, exact "waiting since" (`task_people.created_at`), ✅ attach a task to several meetings (task detail field,
  palette, "Attached tasks" on the meeting page, All tasks `meeting` filter).
- **Connections:** "already connected" on the invite page, an invite can carry a first task, "Still waiting on
  {name}" after 3 days (withdraw or one note), "This week with {name}", undo for accept/decline within 2 minutes
  (logged as `accept_undone` / `decline_undone`).
- **Well-being, Pebble, chat:** Breathe offered after a rough or low check-in, rough days pause the Pebble Mode streak,
  "Use today's timed tasks" as the mindful window, a "since last time" chat starter (no tokens until sent),
  `Ctrl+Enter` / `Esc` on chat suggestions.
- **Rough edges fixed:** stable error codes instead of raw text, Esc and a bigger close on the mindful nudge, no second
  "Time's up" after a reload, CSV formula escaping, a confirm before removing the AI key, translated page titles.

Known limits: undoing a completion doesn't restore a task's carry count; the chat starter counts every finished
waiting-on (not only Pebble requests); a second locale needs `pageTitle()` to read the request's locale.

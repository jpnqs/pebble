# Taskify — Plan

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

## Rituals

- **Daily plan (about 2 min):** inbox + yesterday's leftovers → pick today's focus. Nothing is carried over silently.
- **Weekly review (about 10 min):** guided flow: inbox → projects → waiting-on (overdue follow-ups) → plan the week.

## Interaction

**Keyboard**
- `Ctrl/⌘ K` command palette (actions, navigation, search)
- `Q` / `N` quick add anywhere: `Review gateway spec fri 14:00 #platform @anna !high ~30m`
  - `#project` `@person` `!priority` `~estimate`, natural-language date and time
- `J`/`K` move · `X` complete · `Enter`/`E` details · `Esc` close
- `T` today · `W` week · `S` someday · `P` project · `D` date · `A` assign/waiting on a person
- `G` then `I`/`T`/`W`/`P`/`O`/`M`: Inbox / Today / Week / Projects / Waiting on / Meetings
- `/` search · `?` cheat sheet · `Ctrl Z` undo everything
- In meeting notes: `Ctrl Enter` on a line → turns it into a task (keeps a link back to the meeting)

**Feel:** check-off animation, optimistic updates, undo toasts instead of confirm dialogs, a quiet "day done" moment.

**Mobile:** installable PWA, bottom tab bar, floating quick-add, swipe right to complete and left to reschedule, bottom-sheet details.

## Tech stack

- Next.js (App Router) + TypeScript, PostgreSQL
- Drizzle ORM + drizzle-kit migrations
- Better Auth: email/password with email verification and password reset, passkeys optional
- Resend (or SMTP) for auth emails
- Tailwind + shadcn/ui, `cmdk`, `motion`, `dnd-kit`
- Server Actions + TanStack Query (optimistic updates), Zod validation
- `chrono-node` + `date-fns` for parsing, fractional indexing for ordering
- `next-intl` for i18n
- Vitest (unit, parser) + Playwright (keyboard flows)
- Railway: Next service + Postgres plugin, migrations run on deploy, rate limiting on auth routes

## Data model (first cut; every table has `user_id`)

- `projects`: name, color, status (active/paused/done), notes (md), rank
- `tasks`: title, notes, status (open/done/cancelled), list (inbox/today/week/someday), scheduled_date, scheduled_time?, due_date?, priority, estimate_min, project_id?, parent_id? (subtasks), meeting_id?, rank, completed_at
- `people`: name, team?, notes, is_team
- `task_people`: task_id, person_id, role (`related` | `waiting_on`), follow_up_date?
- `decisions`: project_id, title, context, decision, decided_at, status (proposed/accepted/superseded)
- `meetings`: title, date, project_id?, notes (md)
- `meeting_people`: meeting_id, person_id
- `tags` + `task_tags`
- `daily_logs`: date, focus task ids, reflection?
- Auth tables managed by Better Auth

## Phases

1. ✅ **Foundation:** scaffold, Drizzle + Postgres (local Docker), Better Auth sign-up/login, app shell, theme, i18n setup, command palette skeleton
2. **Core loop:** Inbox/Today, quick add with parser, keyboard navigation, complete/undo, detail panel
3. **Planning:** Week view with drag and drop, optional times + Today timeline, daily plan ritual
4. **Projects & people:** projects, notes, decisions log, people, waiting-on view
5. **Meetings:** meeting notes, line → task, people links, 1:1 agenda on a person's page
6. **Mobile polish:** PWA, gestures, bottom sheet
7. **Review & deploy:** weekly review flow, recurring tasks, Railway deployment
8. **Later:** read-only Outlook/M365 overlay, light stats, German translation

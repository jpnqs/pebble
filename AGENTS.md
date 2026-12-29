# AGENTS.md

Guidance for AI coding agents (and humans) working on Pebble (the repository and local database are still called `taskify`).
Product scope, decisions and phases live in [PLAN.md](PLAN.md). Read it first.

## Commits

We follow [Conventional Commits 1.0.0](https://www.conventionalcommits.org/en/v1.0.0/).

```
<type>(<optional scope>): <description>

[optional body]

[optional footer(s)]
```

- **Types:** `feat`, `fix`, `docs`, `style`, `refactor`, `perf`, `test`, `build`, `ci`, `chore`, `revert`
- **Scopes (use when helpful):** `auth`, `db`, `ui`, `shell`, `palette`, `tasks`, `projects`, `people`, `meetings`, `routines`, `mindful`, `focus`, `connections`, `i18n`, `deploy`
- Description: imperative, lowercase, no trailing period, max ~72 chars (`feat(tasks): add quick add parser`)
- Breaking changes: `feat(db)!: ...` and/or a `BREAKING CHANGE:` footer
- **Commit small and often:** one logical change per commit (a dependency setup, a component, a feature slice). Never mix refactors with features.
- Each commit should build (`npm run build`) and pass lint.
- Never commit secrets (`.env*` except `.env.example`).

## Workflow

- Work phase by phase as listed in PLAN.md; tick off what's done there.
- Before committing: `npm run lint` and `npm run typecheck`.
- Update this file when you add a convention, script or important folder.
- **Parallel agents in git worktrees:** Turbopack refuses a `node_modules` junction that points outside the worktree
  ("Could not find the Next.js package"). Copy `node_modules` into the worktree instead (e.g. `robocopy /E`), never run
  dev servers on port 3000, and stop them when done.

## Setup & commands

```bash
cp .env.example .env        # then set BETTER_AUTH_SECRET
npm install
npm run db:up               # Postgres 17 in Docker on localhost:54329
npm run db:migrate          # apply migrations
npm run dev                 # http://localhost:3000
```

| Script | Purpose |
|---|---|
| `dev` / `build` / `start` | Next.js |
| `lint` / `typecheck` | ESLint / `next typegen && tsc --noEmit` |
| `test` / `test:watch` | Vitest (`src/**/*.test.ts`) |
| `db:up` | Start local Postgres (docker compose) |
| `db:generate` | Create a migration from schema changes (`-- --name <what>`) |
| `db:migrate` / `db:studio` | Apply migrations / browse data |
| `db:migrate:deploy` | Apply migrations without drizzle-kit (production / Railway) |

- Emails (verification, password reset) are **printed to the dev server console** until a provider is added (`src/lib/email.ts`).
- Email verification on sign-up is **off** for now (`REQUIRE_EMAIL_VERIFICATION`, default `false`): new accounts are
  signed in right away. Set it to `true` once an email provider is configured.
- A local test account is noted in `.env.example`.

## Deploy (Railway)

- Create a project with a **Postgres** service and this repo as a service. `railway.json` builds with `npm run build`
  and starts with `npm run start`, which first applies migrations (`scripts/migrate.mjs`, runtime deps only, with an
  advisory lock so parallel instances don't race) and then runs `next start` (Next reads `PORT`). Running them on start
  works whatever the service's pre-deploy settings are. Healthcheck: `/api/health` fails until every migration of the
  build is applied, so a deploy without tables never goes live.
- Service variables: `DATABASE_URL=${{Postgres.DATABASE_URL}}`, `BETTER_AUTH_SECRET` (long random), `BETTER_AUTH_URL`
  (the public https URL of the service).
- Before inviting others: configure an email provider in `src/lib/email.ts` (reset links are only logged today), then
  set `REQUIRE_EMAIL_VERIFICATION=true` to turn sign-up verification back on.
- Users' Anthropic keys are encrypted with a key derived from `BETTER_AUTH_SECRET`: rotating it makes saved keys
  unreadable (users then re-enter them in Settings → AI assistant).

## Stack

Next.js 16 (App Router, `cacheComponents` on, `proxy.ts` instead of middleware) · TypeScript · Tailwind v4 + shadcn/ui (radix) · Drizzle ORM + `pg` · Better Auth · next-intl · next-themes · motion · cmdk.

## Structure

```
messages/en/<namespace>.json UI strings, one file per namespace (typed via messages/en/index.ts)
drizzle/                    generated SQL migrations (commit them, never edit applied ones)
src/
  app/(auth)/               sign-in, sign-up, forgot/reset password (public)
  app/(app)/                signed-in views; layout calls requireUser()
  app/api/auth/[...all]/    Better Auth handler
  components/ui/            shadcn components (generated; edit sparingly)
  components/shell/         sidebar, mobile nav, palette, hotkeys, shortcuts
  components/auth/          auth forms
  features/<feature>/       feature modules (components, actions, queries, commands.ts)
  server/context.ts         getUserContext(): user, settings, today, weekStart (tz-aware)
  server/tasks/             task queries (listTasks, getTodayTasks, …) and actions (the only writer of tasks)
  server/ai/                per-user AI config (config.ts) and the only Claude caller (claude.ts)
  server/connections/       the only reader/writer of tables shared by two users (core.ts, queries.ts, sync.ts)
  server/tasks/system.ts    task writes made on a user's behalf (a task someone sent them, closing a waiting-on)
  server/tasks/browse.ts    All tasks query: filters, search, sort, paging (browseTasks, getTaskFilterOptions)
  lib/dates.ts              ISO-day helpers (todayIn, weekStartOf, dayBoundsIn, formatDay)
  lib/tasks/placement.ts    placement rules shared by server + optimistic client updates
  lib/tasks/filters.ts      All tasks filters: URL parse/serialise, date ranges (pure, tested)
  lib/tasks/errors.ts       stable error codes for actions (taskErrorCode, TaskActionError)
  lib/tasks/carry.ts        carry-over count rules for leftovers ("Make it smaller?")
  lib/tasks/links.ts        when a task ↔ person link started (linkStartedAt, "waiting since")
  lib/tasks/saved-views.ts  All tasks saved views (normalizeSavedViews; stored in user_settings.savedViews)
  lib/page-title.ts         page <title>s from messages/en/titles.json (`export const metadata = pageTitle("today")`)
  features/projects/lib/board.ts  kanban rules (default columns, which column a task shows in, reorder, delete fallback; pure, tested)
  features/projects/lib/timeline.ts  Gantt rules (day maths, date <-> x for every zoom level, fit range, row order, push-along of dependents, cycles, progress; pure, tested)
  features/projects/lib/timeline-export.ts  timeline export layout: pages of plain shapes for every format (pure, tested)
  features/review/lib/      recap maths, starting with "how it felt" (felt.ts, pure, tested)
  db/schema/                Drizzle tables (auth.ts, planner.ts), re-exported from index.ts
  i18n/                     next-intl request config + types
  lib/                      auth, session, email, keyboard, utils
  proxy.ts                  optimistic auth redirect (cookie presence only)
  env.ts                    zod-validated server env
```

## Feature modules

Code for a feature lives in `src/features/<feature>/` (+ its routes under `src/app/(app)/`) and its strings in
`messages/en/<namespace>.json`. Features: `tasks`, `quick-add`, `week`, `projects`, `people`, `meetings`, `routines`, `settings`, `buddy`, `search`, `pebble`, `mindful`, `focus`, `connections`, `mood`.

- **Palette:** each feature exports `use<Feature>Commands()` from `features/<feature>/commands.ts`; the palette already renders them.
  Typing also searches tasks, projects and people on the server (`features/search/actions.ts`, debounced in
  `use-palette-search.ts`); a project or person that already has an "Open …" command isn't listed twice.
- **Integration slots:** components one feature renders and another owns are pre-created with fixed props, e.g.
  `features/routines/today-card.tsx` (rendered on Today), `features/week/today-timeline.tsx`,
  `features/projects/project-field.tsx` and `features/people/task-people-field.tsx` (task detail panel),
  `features/meetings/person-meetings.tsx` / `project-meetings.tsx`, `features/people/project-waiting.tsx`, `features/projects/task-phase-field.tsx` (task detail panel, next to the Project field),
  `features/focus/task-focus-field.tsx`, `features/meetings/task-meetings-field.tsx` (takes only `taskId`, loads its own data)
  and `features/connections/task-handoff-field.tsx` (task detail panel),
  `features/connections/person-connection.tsx` (person page), `features/connections/incoming-requests.tsx` (Inbox).
  Keep their export names and props stable.
- **Shared files** (schema, `server/tasks/*`, `lib/*`, shell, `messages/en/index.ts`, `package.json`): change only when
  necessary and in a dedicated commit; parallel work should stay inside its own feature folder.
- **Data:** read with `getUserContext()` + `listTasks()`/view queries; write tasks only through `server/tasks/actions.ts`.
  Other entities (projects, people, …) get their own `features/<feature>/actions.ts` ("use server", always scoped by `userId`).
  Never export helpers that take a `userId` from a `"use server"` file: every export becomes a public endpoint.
- **Errors:** actions never return raw error text. Failures carry a stable code (`taskErrorCode()` in
  `lib/tasks/errors.ts`; throw `TaskActionError` or `new Error("not_found")`), shown with `useTaskErrorMessage()`.
- **Links to people:** `task_people.created_at` is when the link started. Never delete and re-insert links that stay;
  apply `linkStartedAt()` (related → waiting on restarts the clock) and pass the old time back on undo.
- **Carry-overs:** moving an open leftover on counts `tasks.carryCount` (`lib/tasks/carry.ts`); undoing a move passes
  `{ carryCount }` to `moveTask`.

## Conventions

- **Auth:** protect data in server code with `requireUser()` (`src/lib/session.ts`); `proxy.ts` is only an optimistic redirect. Every user-owned table gets a `user_id` and every query filters by it.
- **Cache Components:** anything reading cookies/headers/session goes inside `<Suspense>`. Read `node_modules/next/dist/docs/` before using unfamiliar Next APIs.
  Instant navigation checks run only on segments that export `instant` (`validationLevel: "manual-warning"` in
  `next.config.ts`): the dev check renders without cookies, so every signed-in page would redirect to sign-in.
- **DB:** columns are camelCase in TS, snake_case in SQL (`casing: "snake_case"`). Table names are plural.
- **i18n:** no hardcoded UI strings; add keys to `messages/en/<namespace>.json` and use `useTranslations` / `getTranslations`.
- **Dates:** days are ISO strings in the user's timezone (`ctx.today`); never use `new Date()` to decide what "today" is on the server.
- **Optimistic UI:** apply the change locally (`useOptimistic` / local state, using `placementPatch` for moves), call the action, show an undo toast; on error, toast and roll back.
- **Keyboard first:** every new action gets a command in `components/shell/command-palette.tsx`; global keys are defined in `components/shell/shortcuts.ts` (the help dialog renders from it) and bound in `global-hotkeys.tsx` via `useHotkeys`.
  Single-letter list keys must skip the second key of a `G …` sequence: wrap handlers with `followsGoKey(e)`
  (`features/tasks/lib/go-keys.ts`, after `trackKeys()`), or `G R` also resolves the selected item.
  Links that start a routine use `runHref(key, pathname)` (`features/routines/lib/href.ts`) so the runner returns
  to the page it was started from. Relative days inside a sentence use `useDayLabel(today, { inline: true })`
  ("Done today", not "Done Today").
- **Quick add:** all entry points call `useQuickAdd()`; phase 2 replaces its body with the real dialog.
  `@name` of a connected Pebble user sends the task (as a request) after it's created; `!@name` only links the
  person. Who gets it is decided by the pure `pickRecipient()` (`quick-add/recipient.ts`, tested): the first
  connected, non-private `@` person; waiting phrases and view defaults never send.
  `#project-phase` puts the task into a phase: hyphens in `#…` already mean spaces, so `resolveProjectToken()`
  (`quick-add/build-input.ts`, tested) takes the longest leading run that is a project name, then the phase inside it
  (a whole-name project match wins); suggestions come from `phaseSuggestions()`. The phase is set with `setTaskPhase`
  after the task is created.
- **Navigation layout:** places are defined in `components/shell/nav.ts`; each user's order, hidden places, divider and
  phone tabs (up to 4) live in `user_settings.nav`, read through `normalizeNavLayout()` (`nav-layout.ts`, pure, tested)
  and shared via `useNavLayout()`. Edited in Settings → Navigation (`features/settings/nav-settings.tsx`; drag by the grip, arrows or Alt+↑/↓). A new place
  needs a `NavKey`, an entry in `PRIMARY_NAV` or `SECONDARY_NAV` and a `nav.json` string; existing layouts pick it up.
- **Focus mode:** `components/shell/focus-mode.ts` sets `<html data-focus-mode>`; hide anything secondary with the
  `focus-mode:hidden` Tailwind variant (or `useFocusMode()` for logic). Toggle: `Z`, palette, Esc to leave.
- **AI (bring your own key):** each user saves their own Anthropic key and a model per feature (Settings → AI assistant,
  table `ai_settings`). Call Claude only through `askClaude()` in `server/ai/claude.ts` (structured output from a Zod
  schema, typed error codes shown via messages `ai.errors`). Read the key with `getAiConfig(userId)`; it never goes to the
  client or into a `"use server"` export's return value. AI suggests, the user confirms: nothing is created unreviewed.
  Keep prompt/schema/mapping code pure next to the feature (`quick-add/ai-draft.ts`, `meetings/lib/ai.ts`,
  `tasks/lib/ai.ts`, `projects/lib/ai.ts`) and test it.
  - Models per feature: quick add, meetings, tasks (inbox triage, steps, nudges), projects, buddy chat. Never hardcode model ids:
    the list comes from Anthropic's Models API with the user's key (`listModels()` in `server/ai/claude.ts`, cached),
    and a choice is an exact id or `newest:<line>` (`DEFAULT_MODELS` in `lib/ai/models.ts`), resolved per request.
  - Show AI buttons only when a key exists: `hasAiKey(userId)` on the server (no decryption), or
    `useAiAvailable()` (`components/ai/use-ai-available.ts`) in client components. Show errors with `useAiErrorToast()`.
  - Tokens cost the user money: only on a click, send the minimum (titles and names, not whole records), effort `low`,
    a tight `maxTokens`, one request per action. Save results that are worth keeping (meeting/project summaries with a
    `notesFingerprint` from `lib/ai/fingerprint.ts`, so a stale summary is flagged instead of re-asked).
- **Context menus** (`components/item-menu/`): every item people act on has one: right-click, a hold on touch screens, `Shift+F10` /
  the menu key. One list of actions (`MenuContent`), two looks: a menu at the pointer, or a bottom sheet on touch. Give an item its
  menu with `useItemMenu(() => content)`: spread `props` on its outermost element and `trigger` on its "⋯" button, so both open the
  same list (no separate dropdown). `ItemMenuHost` in the shell renders the one open menu and handles the key. Pass `selected` in
  lists with a J/K selection (the key then acts on the highlight) and `draggable` where a hold picks the item up (the menu opens
  when it's let go in place). Links get `useLinkItems()` (Open, Open in new tab), because our menu replaces the browser's.
  Tasks always use `useTaskMenu(ctx)`; a list adds its own entries with `menuExtra`. A new task action goes there. Menus are never
  the only way to do something, and text fields keep the browser's menu.
- **Voice input:** use `<MicButton onFinal={…} />` (`components/mic-button.tsx`, Web Speech API, renders nothing where
  unsupported). Quick add opened with `openQuickAdd("", undefined, { voice: true })` listens and adds on silence (`V`).
- **Naming:** in the UI the assistant and the mascot are both **Pebble**. Never show "Claude" or "Buddy" to users
  (code may keep `buddy`/`claude` names); Anthropic is named only where the user's own key is concerned. Show model
  names with `modelLabel()` (`lib/ai/models.ts`): "Haiku 5.5", not "Claude Haiku 5.5" or `claude-haiku-5-5`.
- **Touch screens:** fields get at least 16px text under `(pointer: coarse)` (`globals.css`) so iOS doesn't zoom in;
  there's no right-click, so anything on a context menu needs a tap path too (Pebble's help opens on tap).
- **Buddy:** the 3D mascot (`features/buddy/`, shown as Pebble) mirrors what the user does. Report activity, don't render it:
  wrap Claude calls in `buddy.think(promise)`, call `buddy.listen()` while recording (MicButton does) and
  `buddy.celebrate(big?)` when something gets finished (`buddy.feel(reaction)` after a mood check-in). Moods are decided in `mood.ts` (pure, tested); the
  scene (`buddy-scene.tsx`, three.js) is lazy-loaded and hidden per device from the palette.
  Right-click opens a help bubble (`buddy-help.tsx`); what it suggests first is decided in `help.ts` (pure, tested).
  Phones get their own Pebble card in Settings (`pebble-settings.tsx`, per device): size (`BUDDY_SCALE` in `store.ts`;
  a bigger Pebble leaves the top bar for the right edge) and shake to make it dizzy (`motion.ts`; detection is pure in
  `shake.ts`; iOS needs motion access asked from a tap, so it starts off there).
- **Buddy chat** (`features/buddy/chat/`, key `B`): one message = one streamed POST to `/api/buddy/chat`
  (`app/api/buddy/chat/route.ts` → `runBuddyTurn()` in `chat/turn.ts`, newline-delimited JSON events read by
  `chat/stream.ts`; aborting stops the request at Anthropic), where
  `chatWithTools()` (`server/ai/claude.ts`) lets Claude call six tools: `tasks`, `find`, `details`, `read` (read, in
  `chat/server.ts`, scoped by `userId`), `show` (a widget) and `propose` (suggested changes, applied on the client via
  `chat/apply.ts` with undo; nothing changes unconfirmed). Timelines, decisions and notes (`chat/project.ts`, pure,
  tested): `details` on a project adds `phases:` (8-char id · name · dates · n/m done · after ids; phases are named,
  never `[[linked]]`), `milestones:`, the latest 5 `decisions:` and the first 600 chars of `notes:`; `read {id, part:
  notes|decisions, offset}` pages the rest (4000 chars / 40 rows); `find` takes `kind: decision`. `propose` also has
  `add_phase`, `move_phase` (the real `setPhaseDates`, so dependents are pushed; undo is `restoreTimeline`),
  `add_milestone`, `set_task_phase` (same project only) and `add_decision` (a project, or a meeting's project via
  `lineToDecision`). **Notes are read-only for the AI**: there is no op that writes them. Keep it cheap: tools answer in short lines with
  8-character ids (`taskLine()` in `chat/lib.ts`), tool results never leave their turn (history is the last
  few plain-text turns), `propose` ends the turn without another request, the system prompt only changes daily
  (the time goes on the message) so caching works. Claude writes `[[id]]` for things it mentions; the reply
  resolves them to links. A new tool needs a terse schema, compact output and a test.
  - **Chat widgets** (`chat/widgets/`): charts and lists inside a message (Recharts). Claude calls `show` (max 2 per
    reply, `widgets/tool.ts`), `loadWidget()` (`widgets/server.ts`) builds a frozen snapshot (`Widget`), the client
    renders it (`widgets/view.tsx`) and Claude only gets a one-line `summarize()` back. Snapshots are never
    refreshed and never sent back in history. The user opens the same widgets without AI: `/commands`
    (`chat/commands.ts`, `parseSlash()`), empty-state chips and palette commands go through `showWidgetInChat()`
    (`chat/local.ts`, `openWidget()` action); those messages are `local` and never reach Claude, and work without
    a key. Mood is health data: `shareMood` is a per-message toggle (off, resets after each send) sent in the POST
    body; without it `summarize()` gives Claude no mood values. A new widget needs a kind in `widgets/types.ts`,
    a builder + test in `widgets/build.ts`, a branch in `loadWidget`, a renderer in `view.tsx`, a summary line
    and (optionally) a slash command.
- **Project board** (`features/projects/views/board/`, `L` on a project page): a List / Board toggle (kept per project on
  the device, `lib/board-view.ts`). Columns live in `project_columns` (created lazily with "To do", "Doing", "Done" by
  `ensureBoardColumns()` in `board-actions.ts`, which owns all column CRUD; exactly one `isDone` column, at least one open
  one). A task's column is `tasks.boardColumnId`; which column it shows in is decided by `columnFor()` in
  `lib/board.ts` (no/foreign column -> first open column, done tasks -> the done column). Moving a card is
  `setBoardColumn()` in `server/tasks/actions.ts` (the done column completes the task through `setTaskStatus`, dragging out
  reopens it; undo passes the previous column and status). Deleting a column moves its tasks to the first open column
  (undo: `restoreBoardColumn`). The board reuses `useResolvedTasks` / `optimistic.patch`, so the detail panel and other
  lists stay in step, and takes part in the list selection store (`select(boardId, …)`). Keys: `J/K`, arrows,
  `Shift+←/→` moves a card, `X` done, `Enter`/`E` opens, `Alt+←/→` on a column header reorders. Palette: "Show project as
  board/list", "Add board column" (page-bound via `useBoardOffer()`).
  Decisions: only top-level open tasks are cards (subtasks show as a count; cancelled ones are hidden); changing the done
  column never changes task statuses (finished tasks follow the done column, open ones sit in their own or the first open
  column); undo remembers only columns of this board (`restorableColumn()`), and `setBoardColumn` takes the old
  `completedAt` back; moves of one card are queued so the last one wins. A plain arrow key also matches with Shift held in
  `useHotkeys`, so list Shift variants before the plain ones.
- **Pebble Mode** (`features/pebble/`, `Shift+P`): fullscreen play with a big Pebble. Rules are pure and tested in
  `pebble/lib/` (levels, rewards, streak, items, tricks, gestures, achievements, ball physics); the server
  (`server/pebble/progress.ts`) pays out finished tasks once (`pebble_rewards`) and applies every change in one locked
  transaction; `pebble/actions.ts` exposes them. Game elements (XP, levels, streak) stay inside Pebble Mode; only the
  outfit shows elsewhere (`useOutfit()`). Ball play runs in a rAF loop on refs, not React state.
  While open it swallows all keys (capture phase): Space throws, `T` treat, `W` wardrobe, `K` tricks, `A` achievements, Esc.
- **Mindful moments** (`features/mindful/`): reminders to breathe, stand up or walk. Rules are pure and tested in
  `mindful/lib/` (`schedule.ts`: when a nudge is due; `breath.ts`: patterns and session timing). Settings live in
  `user_settings.mindful` (jsonb, always read through `normalizeMindful()`); timers, snooze, "paused today" and
  browser notifications are per device (`store.ts`). `MindfulHost` (app shell) checks every 30 s and waits while the
  user is busy. The Breathe session is the built-in `breathe` routine (`Shift+B`) and shares `BreathCircle` with
  Reset. Stand-ups and walks are logged as completed `routine_runs` (`stand` / `walk`) for the rhythm dots.
- **Focus sessions** (`features/focus/`, `Shift+F`): a fullscreen companion screen (like Pebble Mode: lazy host in
  the shell, owns the keys while open) with a big Pebble, one task and an optional timer. Timing is pure and tested
  in `focus/lib/session.ts`; the running session lives on the device (`store.ts`, survives reloads) and is saved to
  `focus_sessions` when it ends (≥ 1 min). Open it with `focusScreen.open(task?)`. The corner Pebble and
  `MindfulHost` stay quiet while it's open.
- **Mood check-in** (`features/mood/`, `Shift+M`): "How are you today?" as five faces (1–5) plus optional tags and a
  note, one per day on `daily_logs` (`mood`, `moodTags`, `moodNote`, `moodAt`). Rules are pure and tested in
  `mood/lib/mood.ts` (bands, Pebble's reaction, when the Today card and the care line show); settings live in
  `user_settings.wellbeing` (always read through `normalizeWellbeing()`). The tap is the check-in: it saves at once
  and calls `buddy.feel(reactionFor(level))` (a hug for rough/low, a happy squish for good/great). Check-ins don't
  revalidate, so the Today card keeps its state while tags are added. Mood is health data: never send it through
  connections or to AI unless the user ticks it for that request.
- **Connections** (`features/connections/`): Pebble users connected by invite link hand each other tasks. These are
  the only tables two accounts share, so every read and write goes through `server/connections/*`, which checks
  membership with the pure rules in `connections/lib/rules.ts` (tested) and writes an event to the append-only
  `connection_events` log in the same transaction (a trigger rejects edits). A sent task is always a request in the
  receiver's Inbox until they accept or decline it (their rule is only `ask` or `off`; read it with `ruleOf()`, which
  treats the retired `inbox` value as `ask`), and nothing lands on a day without them. Their copy is created with `server/tasks/system.ts`; `setTaskStatus` and
  `deleteTask` call `syncHandoffs()` so both sides stay in step. Linking a connected person to a task sends it:
  `setTaskPeople` calls `syncLinkedPeople()` (`server/connections/send.ts`; the first newly linked connected person
  gets it, unlinking withdraws a pending request) and the client shows the result with `useLinkSyncToast()`. Show the other side only by name (their own Person's
  name or account name), never by email. New event types need a line in `messages/en/connections.json` `events`.
- **All tasks** (`/tasks`, `features/tasks/views/all-tasks-*.tsx`, `G A`): filters live in the URL query string and are
  parsed/serialised only through `lib/tasks/filters.ts` (pure, tested; invalid values are dropped, never an error).
  The query is `browseTasks()` in `server/tasks/browse.ts`; further pages come from `loadTaskPage()`
  (`features/tasks/browse-actions.ts`, re-parses the query string). A new task property needs a filter key there,
  a condition in `browse.ts`, a menu in `all-tasks-filters.tsx` and strings under `tasks.all`. Search hits are marked
  with the pure helpers in `features/tasks/lib/highlight.ts` (rows take `highlight` words and a `detail` line).
  Filters can be saved as named views (`features/tasks/saved-views-actions.ts`, palette "Open view: …").
- **Project timeline** (`features/projects/views/timeline/`, the project page's "Timeline" tab): phases
  (`project_phases`: inclusive ISO days, project colour), milestones, finish-to-start `phase_dependencies` and
  `tasks.phaseId` (cleared by `updateTask` when the project changes; set only via `setTaskPhase`). All rules are pure and
  tested in `projects/lib/timeline.ts`: moving or stretching a phase later pushes its dependents along (transitively, the
  minimum needed, their milestones follow; earlier never pulls). `timeline-actions.ts` plans the same change in one
  advisory-locked transaction and returns `{ change, undo }`, so one undo (`restoreTimeline`) reverts a move and every
  push; deleting a phase returns a snapshot for `restorePhase` + `restoreTaskPhases`. The chart is plain divs + one SVG
  for arrows (no chart dependency); drags use pointer events and plan against the committed model (live push preview).
  Keys (only while the tab is open): `J`/`K` or `↑`/`↓` select, `←/→` a day, `Shift` a week, `Alt` the end, `Enter`/`E`
  edit, `Delete` remove. Palette "Add phase / Add milestone / Show project timeline" use `timelineOffer`
  (`lib/timeline-view.ts`, registered by the tabs).
  - **Zoom:** a `Zoom` is a `Detail` (`days` … `years`) or `fit`; `scaleFor()` makes the scale (fit squeezes the plan into the
    measured width, short plans are filled up to it). Change it only through `zoomTo()` / `zoomBy()`, which keep the point under
    the pointer (or the selected phase / today) in place. Keys `+`, `-`, `0` (fit); Ctrl + wheel.
  - **Row order:** `usePhaseSort()` drags a row (grip on touch, grip or name with a mouse; Esc cancels, edges scroll);
    `dropIndex()` / `movePhaseTo()` are the pure rules and `setPhaseOrder()` saves. Rows keep their DOM order while they slide.
  - **Context menu** (the shared `ItemMenu` and `useMenuGesture()`, see **Context menus**, with its own state and keys): one
    action list (`useMenuContent()`). What was hit comes from
    `data-timeline-menu="<kind>:<id>"`; anything else is the chart, with the day under the pointer. A new timeline action gets an
    entry in `use-menu-content.ts`, so both looks have it.
  - **Drag to scroll** (`useDragScroll()`): empty space and the date header scroll the chart with the mouse. Anything new on the chart
    with a press of its own must match its `TAKEN` selector.
  - **Full window** (`F`): the same component gets `fixed inset-0 z-[45]` (nothing remounts), `useFullWindow()` makes the page
    behind it inert. It is no `role="dialog"`, so the timeline keys keep working.
  - **Export** (`views/timeline/export/`, `Shift+E`): `drawTimeline()` returns pages of plain shapes; `render.ts` paints them on a
    canvas (preview, PNG) or writes PDF (`pdf-lib`) and editable PowerPoint shapes (`pptxgenjs`), both loaded on demand, all in
    the browser. A new style is a theme in `THEMES` plus a string (fonts: only
    the three in `ExportFont`, which PDF and Office both have); a new kind of shape needs a branch in all three writers. A project with phases widens the page on every tab (`ProjectPageWidth`)
  so switching tabs never moves the header.
- **Meeting notes:** `Ctrl Enter` turns a line into a task, or records a decision when it starts with `!decision`
  (`lineToDecision`, marked `[!]`, `decisions.meetingId`); undo restores lines exactly (`restoreLines()`).
  A task and its meetings: `tasks.meetingId` is the meeting it was *made from* (the origin; the meeting page lists these as
  action items); `task_meetings` holds any number of *attached* meetings (task detail field, palette "Attach to meeting…",
  `setTaskMeetings()` in `server/tasks/actions.ts`; the meeting page lists them under "Attached tasks"). Read both through
  `getTaskMeetings()` (`meetings/queries.ts`, origin wins when a task is both). The All tasks `meeting` filter matches either.
  Meetings never travel through connections (a received task copy has none).- **Page-bound palette offers:** a command that acts on a card or list (carry last week, turn into a routine, batch
  nudge) registers only while it is on screen (`useCarryOffer()`, `useRoutineOffer()`, `requestBatchNudge()`).
- **Scrollbars:** styled once in `globals.css` (thin theme-coloured pill, no arrows); don't restyle them per component.
  Hide one with `[scrollbar-width:none]`; inset a track with `[&::-webkit-scrollbar-track]:mx-…`.
- **Motion:** shared hover/press micro-animations live in `src/app/motion.css` (per-icon via lucide class names);
  add `lift` to clickable cards. Everything respects `prefers-reduced-motion`.
- **UI tone:** soft and minimal. Use theme tokens (`bg-accent`, `text-muted-foreground`, `text-primary`) rather than raw colours; prefer undo toasts over confirm dialogs.
  Confirm only what can't be undone: deleting mood data, removing the AI key (it never reaches the client).

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->

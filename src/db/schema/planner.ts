/**
 * Planner domain tables. See PLAN.md "Data model" for the placement rules.
 * Dates (`date` columns) are calendar days in the user's timezone, stored as "YYYY-MM-DD" strings.
 */
import { relations } from "drizzle-orm";
import {
  boolean,
  date,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
  smallint,
  text,
  time,
  timestamp,
  uniqueIndex,
  uuid,
  type AnyPgColumn,
} from "drizzle-orm/pg-core";
import { users } from "./auth";
import { id, ownerId, timestamps } from "./_shared";

// ── Enums ────────────────────────────────────────────────────────────────────

export const taskStatus = pgEnum("task_status", ["open", "done", "cancelled"]);
export const taskList = pgEnum("task_list", ["inbox", "active", "someday"]);
export const projectStatus = pgEnum("project_status", ["active", "paused", "done"]);
export const taskPersonRole = pgEnum("task_person_role", ["related", "waiting_on"]);
export const decisionStatus = pgEnum("decision_status", ["proposed", "accepted", "superseded"]);

// ── Settings ─────────────────────────────────────────────────────────────────

export const userSettings = pgTable("user_settings", {
  userId: text()
    .primaryKey()
    .references(() => users.id, { onDelete: "cascade" }),
  timezone: text().notNull().default("Europe/Berlin"),
  /** 0 = Sunday … 6 = Saturday (date-fns convention). */
  weekStartsOn: smallint().notNull().default(1),
  /** Planned focus work per day, used by the capacity check. */
  dailyCapacityMin: integer().notNull().default(360),
  morningRoutineTime: time().notNull().default("08:30"),
  eveningRoutineTime: time().notNull().default("17:30"),
  /** 0 = Sunday … 6 = Saturday. */
  weeklyReviewDay: smallint().notNull().default(5),
  /** Mindful moment reminders; read through `normalizeMindful()` (features/mindful/lib/schedule.ts). */
  mindful: jsonb().$type<Record<string, unknown>>().notNull().default({}),
  /** Mood check-in settings; read through `normalizeWellbeing()` (features/mood/lib/mood.ts). */
  wellbeing: jsonb().$type<Record<string, unknown>>().notNull().default({}),
  /** Sidebar and phone tab bar layout; read through `normalizeNavLayout()` (components/shell/nav-layout.ts). */
  nav: jsonb().$type<Record<string, unknown>>().notNull().default({}),
  /** Saved All tasks views ({ id, name, query }[]); read through `normalizeSavedViews()`. */
  savedViews: jsonb().$type<unknown[]>().notNull().default([]),
  ...timestamps,
});

// ── Projects ─────────────────────────────────────────────────────────────────

export const projects = pgTable(
  "projects",
  {
    id: id(),
    userId: ownerId(),
    name: text().notNull(),
    color: text().notNull().default("sage"),
    status: projectStatus().notNull().default("active"),
    notes: text().notNull().default(""),
    /** AI summary of the notes (Markdown), if one was made, and a fingerprint of the notes it read. */
    summary: text(),
    summaryNotesHash: text(),
    rank: text().notNull(),
    ...timestamps,
  },
  (t) => [index().on(t.userId, t.status)],
);

/** Kanban board columns of a project (created lazily with defaults when the board is first opened). */
export const projectColumns = pgTable(
  "project_columns",
  {
    id: id(),
    userId: ownerId(),
    projectId: uuid()
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    name: text().notNull(),
    position: integer().notNull().default(0),
    /** Tasks in this column are finished (one per project). */
    isDone: boolean().notNull().default(false),
    ...timestamps,
  },
  (t) => [index().on(t.userId, t.projectId)],
);

/** A phase of a project's timeline (Gantt bar): inclusive ISO days, colour from the project palette. */
export const projectPhases = pgTable(
  "project_phases",
  {
    id: id(),
    userId: ownerId(),
    projectId: uuid()
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    name: text().notNull(),
    startDate: date().notNull(),
    /** Last day of the phase (inclusive, never before startDate). */
    endDate: date().notNull(),
    color: text().notNull().default("sage"),
    position: integer().notNull().default(0),
    ...timestamps,
  },
  (t) => [index().on(t.userId, t.projectId)],
);

/** A single-day marker on a project's timeline, optionally belonging to a phase. */
export const projectMilestones = pgTable(
  "project_milestones",
  {
    id: id(),
    userId: ownerId(),
    projectId: uuid()
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    phaseId: uuid().references(() => projectPhases.id, { onDelete: "set null" }),
    name: text().notNull(),
    date: date().notNull(),
    ...timestamps,
  },
  (t) => [index().on(t.userId, t.projectId)],
);

/** Finish-to-start: `phaseId` starts after `dependsOnId` ends. */
export const phaseDependencies = pgTable(
  "phase_dependencies",
  {
    userId: ownerId(),
    phaseId: uuid()
      .notNull()
      .references(() => projectPhases.id, { onDelete: "cascade" }),
    dependsOnId: uuid()
      .notNull()
      .references(() => projectPhases.id, { onDelete: "cascade" }),
  },
  (t) => [primaryKey({ columns: [t.phaseId, t.dependsOnId] }), index().on(t.dependsOnId)],
);

// ── People ───────────────────────────────────────────────────────────────────

export const people = pgTable(
  "people",
  {
    id: id(),
    userId: ownerId(),
    name: text().notNull(),
    team: text(),
    isTeam: boolean().notNull().default(false),
    notes: text().notNull().default(""),
    ...timestamps,
  },
  (t) => [index().on(t.userId)],
);

// ── Meetings ─────────────────────────────────────────────────────────────────

export const meetings = pgTable(
  "meetings",
  {
    id: id(),
    userId: ownerId(),
    title: text().notNull(),
    date: date().notNull(),
    projectId: uuid().references(() => projects.id, { onDelete: "set null" }),
    notes: text().notNull().default(""),
    /** AI summary of the notes (Markdown), if one was made. */
    summary: text(),
    /** Fingerprint of the notes the summary was made from, to tell when it's out of date. */
    summaryNotesHash: text(),
    ...timestamps,
  },
  (t) => [index().on(t.userId, t.date)],
);

export const meetingPeople = pgTable(
  "meeting_people",
  {
    meetingId: uuid()
      .notNull()
      .references(() => meetings.id, { onDelete: "cascade" }),
    personId: uuid()
      .notNull()
      .references(() => people.id, { onDelete: "cascade" }),
  },
  (t) => [primaryKey({ columns: [t.meetingId, t.personId] })],
);

// ── Tasks ────────────────────────────────────────────────────────────────────

export const tasks = pgTable(
  "tasks",
  {
    id: id(),
    userId: ownerId(),
    title: text().notNull(),
    notes: text().notNull().default(""),
    status: taskStatus().notNull().default("open"),
    list: taskList().notNull().default("inbox"),
    /** Planned for this day. */
    scheduledDate: date(),
    /** Planned for the week starting on this date (no specific day). */
    scheduledWeek: date(),
    /** Optional start time on scheduledDate, "HH:MM". */
    scheduledTime: time(),
    dueDate: date(),
    /** One of the (max 3) focus tasks of this day. */
    focusDate: date(),
    /** 0 none · 1 low · 2 medium · 3 high */
    priority: smallint().notNull().default(0),
    estimateMin: integer(),
    projectId: uuid().references(() => projects.id, { onDelete: "set null" }),
    /** Column on the project's kanban board; null = first open column. */
    boardColumnId: uuid().references((): AnyPgColumn => projectColumns.id, { onDelete: "set null" }),
    /** Phase of the project's timeline this task belongs to (same project; cleared when the project changes). */
    phaseId: uuid().references((): AnyPgColumn => projectPhases.id, { onDelete: "set null" }),
    parentId: uuid().references((): AnyPgColumn => tasks.id, { onDelete: "cascade" }),
    meetingId: uuid().references(() => meetings.id, { onDelete: "set null" }),
    /** RRULE string (RFC 5545) for recurring tasks. */
    recurrence: text(),
    recurrenceSourceId: uuid().references((): AnyPgColumn => tasks.id, { onDelete: "set null" }),
    /** Fractional index for manual ordering. */
    rank: text().notNull(),
    completedAt: timestamp({ withTimezone: true }),
    /** How often this task was moved on after being left over from an earlier day. */
    carryCount: smallint().notNull().default(0),
    ...timestamps,
  },
  (t) => [
    index().on(t.userId, t.status, t.list),
    index().on(t.userId, t.scheduledDate),
    index().on(t.userId, t.scheduledWeek),
    index().on(t.projectId),
    index().on(t.parentId),
    index().on(t.meetingId),
    index().on(t.phaseId),
  ],
);

export const taskPeople = pgTable(
  "task_people",
  {
    taskId: uuid()
      .notNull()
      .references(() => tasks.id, { onDelete: "cascade" }),
    personId: uuid()
      .notNull()
      .references(() => people.id, { onDelete: "cascade" }),
    role: taskPersonRole().notNull().default("related"),
    followUpDate: date(),
    /** When the person was linked (for "waiting since"); keep it when a link is re-set. */
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.taskId, t.personId] }), index().on(t.personId)],
);

/**
 * Meetings a task is attached to (several). Separate from `tasks.meetingId`, which means
 * "this task was made from that meeting's notes".
 */
export const taskMeetings = pgTable(
  "task_meetings",
  {
    taskId: uuid()
      .notNull()
      .references(() => tasks.id, { onDelete: "cascade" }),
    meetingId: uuid()
      .notNull()
      .references(() => meetings.id, { onDelete: "cascade" }),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.taskId, t.meetingId] }), index().on(t.meetingId)],
);

export const tags = pgTable(
  "tags",
  {
    id: id(),
    userId: ownerId(),
    name: text().notNull(),
    ...timestamps,
  },
  (t) => [uniqueIndex().on(t.userId, t.name)],
);

export const taskTags = pgTable(
  "task_tags",
  {
    taskId: uuid()
      .notNull()
      .references(() => tasks.id, { onDelete: "cascade" }),
    tagId: uuid()
      .notNull()
      .references(() => tags.id, { onDelete: "cascade" }),
  },
  (t) => [primaryKey({ columns: [t.taskId, t.tagId] })],
);

// ── Decisions ────────────────────────────────────────────────────────────────

export const decisions = pgTable(
  "decisions",
  {
    id: id(),
    userId: ownerId(),
    projectId: uuid()
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    title: text().notNull(),
    context: text().notNull().default(""),
    decision: text().notNull().default(""),
    status: decisionStatus().notNull().default("proposed"),
    decidedAt: date(),
    /** The meeting whose notes recorded this decision, if any. */
    meetingId: uuid().references(() => meetings.id, { onDelete: "set null" }),
    ...timestamps,
  },
  (t) => [index().on(t.projectId)],
);

// ── Journals & routines ──────────────────────────────────────────────────────

export const dailyLogs = pgTable(
  "daily_logs",
  {
    id: id(),
    userId: ownerId(),
    date: date().notNull(),
    intention: text(),
    /** 1–5 */
    energy: smallint(),
    wentWell: text(),
    gotInWay: text(),
    /** "How are you today?": 1 rough · 2 low · 3 okay · 4 good · 5 great. Health data: never shared, never sent to AI unasked. */
    mood: smallint(),
    /** Tag keys from MOOD_TAGS (features/mood/lib/mood.ts). */
    moodTags: text().array(),
    moodNote: text(),
    moodAt: timestamp({ withTimezone: true }),
    morningDoneAt: timestamp({ withTimezone: true }),
    eveningDoneAt: timestamp({ withTimezone: true }),
    ...timestamps,
  },
  (t) => [uniqueIndex().on(t.userId, t.date)],
);

export const weekLogs = pgTable(
  "week_logs",
  {
    id: id(),
    userId: ownerId(),
    weekStart: date().notNull(),
    intention: text(),
    wins: text(),
    reviewedAt: timestamp({ withTimezone: true }),
    ...timestamps,
  },
  (t) => [uniqueIndex().on(t.userId, t.weekStart)],
);

export type RoutineStep = { id: string; title: string; note?: string };

/** User-defined checklist routines. Built-in routines (morning, evening, …) live in code. */
export const routines = pgTable(
  "routines",
  {
    id: id(),
    userId: ownerId(),
    name: text().notNull(),
    steps: jsonb().$type<RoutineStep[]>().notNull().default([]),
    /** 0 = Sunday … 6 = Saturday; empty = on demand only. */
    weekdays: smallint().array().notNull().default([]),
    time: time(),
    active: boolean().notNull().default(true),
    rank: text().notNull(),
    ...timestamps,
  },
  (t) => [index().on(t.userId)],
);

export const routineRuns = pgTable(
  "routine_runs",
  {
    id: id(),
    userId: ownerId(),
    /** "morning" | "evening" | "weekly" | "reset" | "inbox" | "breathe" | a custom routine id; "stand" / "walk" are logged mindful moments (always completed) */
    routineKey: text().notNull(),
    date: date().notNull(),
    currentStep: integer().notNull().default(0),
    data: jsonb().$type<Record<string, unknown>>().notNull().default({}),
    startedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    completedAt: timestamp({ withTimezone: true }),
  },
  (t) => [index().on(t.userId, t.date), index().on(t.userId, t.routineKey)],
);

// ── Relations (for db.query.* with `with`) ───────────────────────────────────

export const tasksRelations = relations(tasks, ({ one, many }) => ({
  project: one(projects, { fields: [tasks.projectId], references: [projects.id] }),
  meeting: one(meetings, { fields: [tasks.meetingId], references: [meetings.id] }),
  parent: one(tasks, { fields: [tasks.parentId], references: [tasks.id], relationName: "subtasks" }),
  subtasks: many(tasks, { relationName: "subtasks" }),
  people: many(taskPeople),
  tags: many(taskTags),
}));

export const projectsRelations = relations(projects, ({ many }) => ({
  tasks: many(tasks),
  decisions: many(decisions),
  meetings: many(meetings),
}));

export const peopleRelations = relations(people, ({ many }) => ({
  tasks: many(taskPeople),
  meetings: many(meetingPeople),
}));

export const meetingsRelations = relations(meetings, ({ one, many }) => ({
  project: one(projects, { fields: [meetings.projectId], references: [projects.id] }),
  people: many(meetingPeople),
  tasks: many(tasks),
}));

export const meetingPeopleRelations = relations(meetingPeople, ({ one }) => ({
  meeting: one(meetings, { fields: [meetingPeople.meetingId], references: [meetings.id] }),
  person: one(people, { fields: [meetingPeople.personId], references: [people.id] }),
}));

export const taskPeopleRelations = relations(taskPeople, ({ one }) => ({
  task: one(tasks, { fields: [taskPeople.taskId], references: [tasks.id] }),
  person: one(people, { fields: [taskPeople.personId], references: [people.id] }),
}));

export const taskMeetingsRelations = relations(taskMeetings, ({ one }) => ({
  task: one(tasks, { fields: [taskMeetings.taskId], references: [tasks.id] }),
  meeting: one(meetings, { fields: [taskMeetings.meetingId], references: [meetings.id] }),
}));

export const taskTagsRelations = relations(taskTags, ({ one }) => ({
  task: one(tasks, { fields: [taskTags.taskId], references: [tasks.id] }),
  tag: one(tags, { fields: [taskTags.tagId], references: [tags.id] }),
}));

export const decisionsRelations = relations(decisions, ({ one }) => ({
  project: one(projects, { fields: [decisions.projectId], references: [projects.id] }),
}));

// ── Types ────────────────────────────────────────────────────────────────────

export type Task = typeof tasks.$inferSelect;
export type NewTask = typeof tasks.$inferInsert;
export type Project = typeof projects.$inferSelect;
export type Person = typeof people.$inferSelect;
export type Meeting = typeof meetings.$inferSelect;
export type Decision = typeof decisions.$inferSelect;
export type UserSettings = typeof userSettings.$inferSelect;
export type DailyLog = typeof dailyLogs.$inferSelect;
export type WeekLog = typeof weekLogs.$inferSelect;
export type Routine = typeof routines.$inferSelect;
export type RoutineRun = typeof routineRuns.$inferSelect;

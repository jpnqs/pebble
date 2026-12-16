/**
 * Stable error codes for task actions (`server/tasks/actions.ts`). The server never sends raw error
 * text to the client; callers show friendly copy for the code (messages `tasks.errors`).
 * Pure, tested in errors.test.ts.
 */
import { z } from "zod";

export const TASK_ERROR_CODES = ["not_found", "invalid", "too_long", "conflict", "focus_limit", "unknown"] as const;
export type TaskErrorCode = (typeof TASK_ERROR_CODES)[number];

/** Throw inside a task action to fail with a specific code. */
export class TaskActionError extends Error {
  constructor(
    readonly code: TaskErrorCode,
    message: string = code,
  ) {
    super(message);
    this.name = "TaskActionError";
  }
}

/** Postgres SQLSTATEs worth telling apart (drizzle wraps the driver error in `cause`). */
const PG_CODES: Record<string, TaskErrorCode> = {
  "23505": "conflict", // unique violation
  "40001": "conflict", // serialization failure
  "40P01": "conflict", // deadlock
  "23503": "not_found", // foreign key: the referenced row is gone
  "22P02": "invalid", // invalid text representation (e.g. a malformed uuid)
  "22001": "too_long", // string too long for the column
};

function pgCode(error: unknown, depth = 0): string | null {
  if (!error || typeof error !== "object" || depth > 3) return null;
  const code = (error as { code?: unknown }).code;
  if (typeof code === "string" && /^[0-9A-Z]{5}$/.test(code)) return code;
  return pgCode((error as { cause?: unknown }).cause, depth + 1);
}

/** The stable code for anything a task action caught. */
export function taskErrorCode(error: unknown): TaskErrorCode {
  if (error instanceof TaskActionError) return error.code;
  // A plain `throw new Error("not_found")` names its code too.
  if (error instanceof Error && TASK_ERROR_CODES.includes(error.message as TaskErrorCode)) return error.message as TaskErrorCode;
  if (error instanceof z.ZodError) return error.issues.some((i) => i.code === "too_big") ? "too_long" : "invalid";
  const pg = pgCode(error);
  return (pg && PG_CODES[pg]) || "unknown";
}

/** Narrows anything to a known code (e.g. an `error` string from an older caller). */
export function asTaskErrorCode(value: unknown): TaskErrorCode {
  return TASK_ERROR_CODES.includes(value as TaskErrorCode) ? (value as TaskErrorCode) : "unknown";
}

/**
 * Who a quick-added task is sent to. `@name` sends the task to that person's Pebble when they are a
 * connected Pebble user; `!@name` (private), `wait @name` and the view's default people never send.
 * A task can wait on one answer at a time, so only the first connected `@` person gets it. Pure; tested.
 */
import type { ParsedQuickAdd } from "./parse";

export type ConnectedOption = {
  name: string;
  /** Set when this Person is a connected Pebble user. */
  connection?: { id: string; canSend: boolean };
};

export type Recipient = {
  /** Gets the task as a request in their Inbox. */
  sendTo?: { connectionId: string; name: string };
  /** Connected, but not taking tasks from you right now: only linked. */
  blocked: string[];
  /** Connected too, but someone earlier in the line gets it: only linked. */
  extra: string[];
};

const key = (name: string) => name.trim().toLowerCase();

export function pickRecipient(parsed: Pick<ParsedQuickAdd, "people" | "privatePeople">, options: readonly ConnectedOption[]): Recipient {
  const byName = new Map(options.map((o) => [key(o.name), o]));
  const isPrivate = new Set((parsed.privatePeople ?? []).map(key));
  const out: Recipient = { blocked: [], extra: [] };
  for (const name of parsed.people) {
    if (isPrivate.has(key(name))) continue;
    const option = byName.get(key(name));
    const connection = option?.connection;
    if (!connection) continue;
    const display = option.name;
    if (!connection.canSend) out.blocked.push(display);
    else if (out.sendTo) out.extra.push(display);
    else out.sendTo = { connectionId: connection.id, name: display };
  }
  return out;
}

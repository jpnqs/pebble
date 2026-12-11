/** Turns a parse result + context defaults into `createTask` input. Pure. */
import type { Placement } from "@/lib/tasks/placement";
import type { CreateTaskInput } from "@/server/tasks/actions";
import type { ParsedQuickAdd } from "./parse";
import type { QuickAddDefaults } from "./store";

export type BuiltTask = {
  input: CreateTaskInput;
  placement: Placement;
  /** Project shown to the user (parsed name, or the default's name). */
  projectName?: string;
  /** True when the parsed project matches none of the user's projects and will be created. */
  newProject?: boolean;
  focus: boolean;
};

export function buildCreateInput(
  parsed: ParsedQuickAdd,
  defaults: QuickAddDefaults,
  projects: { id: string; name: string }[] = [],
): BuiltTask {
  // Parsed tokens win over the view's defaults.
  const placement = parsed.placement ?? defaults.placement ?? { kind: "inbox" };

  let projectId: string | undefined;
  let projectName: string | undefined;
  if (parsed.projectName) {
    const match = findProject(projects, parsed.projectName);
    projectId = match?.id;
    projectName = match?.name ?? parsed.projectName;
  } else if (defaults.projectId) {
    projectId = defaults.projectId;
    projectName = defaults.projectName ?? projects.find((p) => p.id === defaults.projectId)?.name;
  }

  const seen = new Set<string>();
  const people: NonNullable<CreateTaskInput["people"]> = [];
  const addPerson = (name: string, role: "related" | "waiting_on") => {
    const key = name.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    people.push({ name, role });
  };
  for (const name of parsed.waitingOn ?? []) addPerson(name, "waiting_on");
  for (const name of parsed.people) addPerson(name, "related");
  for (const name of defaults.people ?? []) addPerson(name, "related");

  const input: CreateTaskInput = {
    title: parsed.title,
    placement,
    ...(parsed.scheduledTime && { scheduledTime: parsed.scheduledTime }),
    ...(parsed.dueDate && { dueDate: parsed.dueDate }),
    ...(parsed.priority && { priority: parsed.priority }),
    ...(parsed.estimateMin && { estimateMin: parsed.estimateMin }),
    ...(parsed.recurrence && { recurrence: parsed.recurrence }),
    ...(projectId ? { projectId } : projectName ? { projectName } : {}),
    ...(people.length > 0 && { people }),
  };
  return { input, placement, projectName, newProject: Boolean(parsed.projectName && !projectId), focus: !!parsed.focus };
}

const squash = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");

/**
 * Finds the project a `#token` means: exact name first, then a name that starts with it,
 * then one with a word that starts with it (`#gateway` → "API gateway"). Separators are ignored,
 * so `#payments-platform` matches "Payments platform".
 */
export function findProject<P extends { name: string }>(projects: P[], token: string): P | undefined {
  const q = squash(token);
  if (!q) return undefined;
  return (
    projects.find((p) => squash(p.name) === q) ??
    projects.find((p) => squash(p.name).startsWith(q)) ??
    projects.find((p) => p.name.split(/[\s\-_/]+/).some((word) => squash(word).startsWith(q)))
  );
}

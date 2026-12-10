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
    const match = projects.find((p) => p.name.toLowerCase() === parsed.projectName!.toLowerCase());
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
  return { input, placement, projectName, focus: !!parsed.focus };
}

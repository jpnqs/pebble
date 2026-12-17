/** Turns a parse result + context defaults into `createTask` input. Pure. */
import type { Placement } from "@/lib/tasks/placement";
import type { CreateTaskInput } from "@/server/tasks/actions";
import type { ParsedQuickAdd } from "./parse";
import type { QuickAddDefaults } from "./store";

export type QuickAddPhaseRef = { id: string; projectId: string; name: string };

export type BuiltTask = {
  input: CreateTaskInput;
  placement: Placement;
  /** Project shown to the user (parsed name, or the default's name). */
  projectName?: string;
  /** Phase of that project from `#project-phase` (set on the task right after it's created). */
  phaseId?: string;
  phaseName?: string;
  /** True when the parsed project matches none of the user's projects and will be created. */
  newProject?: boolean;
  focus: boolean;
};

export function buildCreateInput(
  parsed: ParsedQuickAdd,
  defaults: QuickAddDefaults,
  projects: { id: string; name: string }[] = [],
  phases: QuickAddPhaseRef[] = [],
): BuiltTask {
  // Parsed tokens win over the view's defaults.
  const placement = parsed.placement ?? defaults.placement ?? { kind: "inbox" };

  let projectId: string | undefined;
  let projectName: string | undefined;
  let phase: QuickAddPhaseRef | undefined;
  if (parsed.projectName) {
    const match = resolveProjectToken(projects, phases, parsed.projectName);
    projectId = match.project?.id;
    projectName = match.project?.name ?? parsed.projectName;
    phase = match.phase;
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
  return {
    input,
    placement,
    projectName,
    ...(phase && { phaseId: phase.id, phaseName: phase.name }),
    newProject: Boolean(parsed.projectName && !projectId),
    focus: !!parsed.focus,
  };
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

const words = (s: string) => s.split(/[\s\-_]+/).filter(Boolean);

/**
 * `#token` → project and, optionally, one of its phases: `#website-design` is project "Website", phase
 * "Design". A token that is exactly a project name stays a project (`#api-gateway` is "API gateway");
 * otherwise the longest leading run of words that is exactly a project name, followed by a phase of that
 * project (matched like projects: exact, prefix, word prefix). No such split: plain `findProject`.
 */
export function resolveProjectToken<P extends { id: string; name: string }, Ph extends QuickAddPhaseRef>(
  projects: P[],
  phases: Ph[],
  token: string,
): { project?: P; phase?: Ph } {
  const whole = squash(token);
  const exact = projects.find((p) => squash(p.name) === whole);
  if (exact) return { project: exact };
  const w = words(token);
  for (let k = w.length - 1; k >= 1; k--) {
    const head = squash(w.slice(0, k).join(" "));
    const project = projects.find((p) => squash(p.name) === head);
    if (!project) continue;
    const phase = findProject(
      phases.filter((ph) => ph.projectId === project.id),
      w.slice(k).join(" "),
    );
    if (phase) return { project, phase };
  }
  return { project: findProject(projects, token) };
}

/**
 * While typing `#project-…`: the phases of the project the typed words start with, filtered by the rest
 * (`#website` and `#website-` list all of Website's phases, `#website-de` those starting with "de");
 * before a whole name is typed, the phases of the projects whose name starts with it.
 */
export function phaseSuggestions<P extends { id: string; name: string }, Ph extends QuickAddPhaseRef>(
  projects: P[],
  phases: Ph[],
  query: string,
  limit = 6,
): { project: P; phase: Ph }[] {
  const w = words(query.replace(/^"/, ""));
  for (let k = w.length; k >= 1; k--) {
    const head = squash(w.slice(0, k).join(" "));
    const project = projects.find((p) => squash(p.name) === head);
    if (!project) continue;
    const rest = squash(w.slice(k).join(" "));
    const own = phases.filter((ph) => ph.projectId === project.id);
    const starts = own.filter((ph) => squash(ph.name).startsWith(rest));
    const contains = own.filter((ph) => !starts.includes(ph) && squash(ph.name).includes(rest));
    return [...starts, ...contains].slice(0, limit).map((phase) => ({ project, phase }));
  }
  // Not a whole name yet (`#board` for "Board QA — busy"): the phases of the (at most 2) projects it starts.
  const q = squash(query);
  if (!q) return [];
  return projects
    .filter((p) => squash(p.name).startsWith(q))
    .slice(0, 2)
    .flatMap((project) => phases.filter((ph) => ph.projectId === project.id).map((phase) => ({ project, phase })))
    .slice(0, limit);
}

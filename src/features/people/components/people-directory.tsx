"use client";

import { BellRing, Hourglass, ListPlus, ListTodo, NotebookPen, Plus, Search, Trash2, Users } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { startTransition, useEffect, useMemo, useOptimistic, useRef, useState } from "react";
import { toast } from "sonner";
import type { MenuContent } from "@/components/item-menu/menu";
import { useItemMenu } from "@/components/item-menu/use-item-menu";
import { useLinkItems } from "@/components/item-menu/use-link-items";
import { EmptyState } from "@/components/page-header";
import { Switch } from "@/components/ui/switch";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { useCreateMeetingFor } from "@/features/meetings/use-create-meeting";
import { openQuickAdd } from "@/features/quick-add/store";
import type { ISODate } from "@/lib/dates";
import { cn } from "@/lib/utils";
import { createPerson, deletePerson, restorePerson, updatePerson } from "../actions";
import { searchPeople } from "../lib/people";
import type { PersonWithCounts } from "../queries";
import { refreshPeople, useNewPersonRequest } from "../store";
import { PersonAvatar } from "./person-avatar";

type Filter = "all" | "people" | "teams";

type Change =
  | { type: "add"; person: PersonWithCounts }
  | { type: "team"; id: string; isTeam: boolean }
  | { type: "remove"; id: string };

function applyChange(state: PersonWithCounts[], change: Change): PersonWithCounts[] {
  if (change.type === "add") return [...state, change.person];
  if (change.type === "remove") return state.filter((p) => p.id !== change.id);
  return state.map((p) => (p.id === change.id ? { ...p, isTeam: change.isTeam } : p));
}

/** Request nonce already handled (module-level so it survives remounts). */
let consumedRequest = 0;

export function PeopleDirectory({ people, today }: { people: PersonWithCounts[]; today: ISODate }) {
  const t = useTranslations("people.directory");
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [list, apply] = useOptimistic(people, applyChange);
  const tp = useTranslations("people");
  const link = useLinkItems();
  const createMeeting = useCreateMeetingFor();

  function setTeam(person: PersonWithCounts, isTeam: boolean) {
    startTransition(async () => {
      apply({ type: "team", id: person.id, isTeam });
      const res = await updatePerson(person.id, { isTeam });
      if (!res.ok) return void toast.error(tp("waiting.error"));
      void refreshPeople();
    });
  }

  function remove(person: PersonWithCounts) {
    startTransition(async () => {
      apply({ type: "remove", id: person.id });
      const res = await deletePerson(person.id);
      if (!res.ok) return void toast.error(tp("waiting.error"));
      void refreshPeople();
      const deleted = res.data;
      toast(tp("person.deleted", { name: person.name }), {
        action: {
          label: tp("waiting.undo"),
          onClick: async () => {
            const back = await restorePerson(deleted);
            if (!back.ok) return void toast.error(tp("waiting.error"));
            void refreshPeople();
          },
        },
      });
    });
  }

  const menuFor = (p: PersonWithCounts): MenuContent => ({
    title: p.name,
    about: p.team ?? undefined,
    groups: [
      link(`/people/${p.id}`),
      [
        { id: "task", label: tp("menu.addTask"), icon: ListPlus, onSelect: () => openQuickAdd("", { people: [p.name] }) },
        { id: "meeting", label: tp("menu.newMeeting"), icon: NotebookPen, onSelect: () => void createMeeting({ personId: p.id }) },
        { id: "team", label: tp("person.isTeam"), icon: Users, checked: p.isTeam, onSelect: () => setTeam(p, !p.isTeam) },
      ],
      [{ id: "delete", label: tp("person.delete"), icon: Trash2, destructive: true, onSelect: () => remove(p) }],
    ],
  });

  const memberCount = useMemo(() => {
    const counts = new Map<string, number>();
    for (const p of list) {
      if (p.isTeam || !p.team) continue;
      const key = p.team.toLowerCase();
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    return counts;
  }, [list]);

  const visible = searchPeople(
    list.filter((p) => (filter === "all" ? true : filter === "teams" ? p.isTeam : !p.isTeam)),
    query,
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <label className="flex h-10 shrink-0 items-center gap-2 rounded-xl border sm:flex-1 border-input bg-transparent px-3 transition-colors focus-within:border-ring focus-within:ring-3 focus-within:ring-ring/30">
          <Search className="size-4 text-muted-foreground" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Escape" && query) {
                e.stopPropagation();
                setQuery("");
              } else if (e.key === "ArrowDown") {
                e.preventDefault();
                document.querySelector<HTMLElement>("[data-person-row]")?.focus();
              }
            }}
            placeholder={t("search")}
            aria-label={t("search")}
            className="min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground/70"
          />
        </label>
        <ToggleGroup
          type="single"
          value={filter}
          onValueChange={(v) => v && setFilter(v as Filter)}
          variant="outline"
          size="sm"
          className="self-start sm:self-auto"
        >
          <ToggleGroupItem value="all">{t("filterAll")}</ToggleGroupItem>
          <ToggleGroupItem value="people">{t("filterPeople")}</ToggleGroupItem>
          <ToggleGroupItem value="teams">{t("filterTeams")}</ToggleGroupItem>
        </ToggleGroup>
      </div>

      {/* Like Projects: the empty card first, the add row right under it. */}
      {list.length === 0 && <EmptyState icon={Users}>{t("empty")}</EmptyState>}

      <div className="space-y-0.5" role="list">
        {visible.map((person) => (
          <PersonRow
            key={person.id}
            person={person}
            today={today}
            menu={() => menuFor(person)}
            members={person.isTeam ? (memberCount.get(person.name.toLowerCase()) ?? 0) : 0}
          />
        ))}
        <CreatePersonRow
          defaultTeam={filter === "teams"}
          onCreate={(person) => apply({ type: "add", person })}
          initialName={visible.length === 0 ? query : ""}
        />
      </div>

      {list.length > 0 && visible.length === 0 && query && (
        <p className="px-1 text-sm text-muted-foreground">{t("noMatch", { query })}</p>
      )}
    </div>
  );
}

function PersonRow({
  person,
  today,
  members,
  menu,
}: {
  person: PersonWithCounts;
  today: ISODate;
  members: number;
  menu: () => MenuContent;
}) {
  const t = useTranslations("people.directory");
  const due = person.nextFollowUp !== null && person.nextFollowUp <= today;
  const draft = person.id.startsWith("draft-");
  const nothing = person.related === 0 && person.waiting === 0 && person.meetings === 0;
  const itemMenu = useItemMenu(draft ? undefined : menu);

  return (
    <Link
      href={draft ? "#" : `/people/${person.id}`}
      role="listitem"
      data-person-row=""
      {...itemMenu.props}
      onKeyDown={(e) => {
        const rows = [...document.querySelectorAll<HTMLElement>("[data-person-row]")];
        const i = rows.indexOf(e.currentTarget);
        if (e.key === "ArrowDown" || e.key === "j") {
          e.preventDefault();
          rows[i + 1]?.focus();
        } else if (e.key === "ArrowUp" || e.key === "k") {
          e.preventDefault();
          rows[i - 1]?.focus();
        }
      }}
      className={cn(
        "flex min-h-14 items-center gap-3 rounded-xl px-2 py-2 transition-colors outline-none hover:bg-muted/60 focus-visible:bg-accent/70",
        draft && "pointer-events-none opacity-60",
      )}
    >
      <PersonAvatar name={person.name} isTeam={person.isTeam} size="md" />
      <div className="min-w-0 flex-1">
        <div className="truncate text-[15px] font-medium md:text-sm">{person.name}</div>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-muted-foreground">
          {person.isTeam
            ? members > 0 && <span>{t("members", { count: members })}</span>
            : person.team && <span className="truncate">{person.team}</span>}
          <span className="flex items-center gap-3 sm:hidden">
            <Counts person={person} due={due} nothing={nothing} />
          </span>
        </div>
      </div>
      <div className="hidden shrink-0 items-center gap-3 text-xs text-muted-foreground sm:flex">
        <Counts person={person} due={due} nothing={nothing} />
      </div>
    </Link>
  );
}

function Counts({ person, due, nothing }: { person: PersonWithCounts; due: boolean; nothing: boolean }) {
  const t = useTranslations("people.directory");
  if (nothing) return <span className="text-muted-foreground/70">{t("nothingOpen")}</span>;
  return (
    <>
      {person.related > 0 && (
        <span className="inline-flex items-center gap-1 tabular-nums">
          <ListTodo className="size-3" /> {t("related", { count: person.related })}
        </span>
      )}
      {person.waiting > 0 && (
        <span className={cn("inline-flex items-center gap-1 tabular-nums", due && "text-chart-2")}>
          {due ? <BellRing className="size-3" /> : <Hourglass className="size-3" />}
          {due ? t("followUpDue") : t("waiting", { count: person.waiting })}
        </span>
      )}
      {person.meetings > 0 && (
        <span className="inline-flex items-center gap-1 tabular-nums">
          <NotebookPen className="size-3" /> {t("meetings", { count: person.meetings })}
        </span>
      )}
    </>
  );
}

function CreatePersonRow({
  defaultTeam,
  initialName,
  onCreate,
}: {
  defaultTeam: boolean;
  initialName: string;
  onCreate: (draft: PersonWithCounts) => void;
}) {
  const t = useTranslations("people.create");
  const router = useRouter();
  const request = useNewPersonRequest();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [isTeam, setIsTeam] = useState(defaultTeam);
  const inputRef = useRef<HTMLInputElement>(null);

  // "New person" from the palette opens the row (the input autofocuses).
  const [seenRequest, setSeenRequest] = useState(consumedRequest);
  if (request !== seenRequest) {
    setSeenRequest(request);
    if (request > consumedRequest) setOpen(true);
  }
  useEffect(() => {
    consumedRequest = Math.max(consumedRequest, request);
  }, [request]);

  function begin() {
    setName(initialName);
    setIsTeam(defaultTeam);
    setOpen(true);
  }

  function submit() {
    const value = name.trim();
    if (!value) return;
    setName("");
    const team = isTeam;
    startTransition(async () => {
      onCreate({
        id: `draft-${Date.now()}`,
        name: value,
        team: null,
        isTeam: team,
        related: 0,
        waiting: 0,
        meetings: 0,
        nextFollowUp: null,
      });
      const res = await createPerson({ name: value, isTeam: team });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      void refreshPeople();
      const id = res.data.id;
      toast(t("created", { name: value }), {
        action: { label: t("open"), onClick: () => router.push(`/people/${id}`) },
      });
    });
  }

  if (!open) {
    return (
      <button
        type="button"
        onClick={begin}
        className="flex min-h-12 w-full items-center gap-3 rounded-xl px-2 text-left text-sm text-muted-foreground transition-colors hover:bg-muted/60 hover:text-foreground"
      >
        <span className="grid size-9 place-items-center rounded-full border border-dashed border-muted-foreground/40">
          <Plus className="size-4" />
        </span>
        {t("label")}
      </button>
    );
  }

  return (
    <div className="flex min-h-12 items-center gap-3 rounded-xl bg-muted/40 px-2">
      <span className="grid size-9 shrink-0 place-items-center rounded-full border border-dashed border-muted-foreground/40">
        <Plus className="size-4 text-muted-foreground" />
      </span>
      <input
        ref={inputRef}
        autoFocus
        value={name}
        onChange={(e) => setName(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            submit();
          } else if (e.key === "Escape") {
            e.preventDefault();
            e.stopPropagation();
            setName("");
            setOpen(false);
          }
        }}
        onBlur={(e) => {
          // Keep the row open while toggling "Team".
          if (e.relatedTarget?.closest("[data-create-person]")) return;
          submit();
          setOpen(false);
        }}
        placeholder={t("placeholder")}
        aria-label={t("label")}
        className="h-10 min-w-0 flex-1 bg-transparent text-[15px] outline-none placeholder:text-muted-foreground/70 md:text-sm"
      />
      <label data-create-person="" className="flex shrink-0 items-center gap-2 text-xs text-muted-foreground">
        <Switch
          checked={isTeam}
          onCheckedChange={(v) => {
            setIsTeam(v);
            inputRef.current?.focus();
          }}
          size="sm"
        />
        {t("asTeam")}
      </label>
    </div>
  );
}

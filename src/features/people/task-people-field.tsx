"use client";

import { Check, ExternalLink, Hourglass, Plus, User, X } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useLinkSyncToast } from "@/features/connections/use-link-sync-toast";
import { useDayLabel } from "@/features/tasks";
import { cn } from "@/lib/utils";
import { setTaskPeople } from "@/server/tasks/actions";
import type { TaskView } from "@/server/tasks/queries";
import { FollowUpPicker } from "./components/follow-up-picker";
import { PersonAvatar } from "./components/person-avatar";
import {
  addLink,
  hasExactName,
  removeLink,
  searchPeople,
  setLinkFollowUp,
  setRole,
  sortLinks,
  toLinkInput,
} from "./lib/people";
import { isFollowUpDue, type PersonLink } from "./lib/waiting";
import { peopleToday, refreshPeople, usePeopleOptions } from "./store";

const TEMP = "new-person:";
const isTemp = (id: string) => id.startsWith(TEMP);
const sameLinks = (a: PersonLink[], b: PersonLink[]) => JSON.stringify(sortLinks(a)) === JSON.stringify(sortLinks(b));

/**
 * People / "waiting on" picker inside the task detail panel. Owned by the people feature;
 * rendered by the tasks feature. Persists via `setTaskPeople(taskId, links)`.
 */
export function TaskPeopleField({ taskId, people }: { taskId: string; people: TaskView["people"] }) {
  const t = useTranslations("people.field");
  const tw = useTranslations("people.waiting");
  const options = usePeopleOptions();
  const today = options.today ?? peopleToday();
  const dayLabel = useDayLabel(today);
  const [links, setLinks] = useState<PersonLink[]>(people);
  const [synced, setSynced] = useState(people);
  const [adding, setAdding] = useState(false);
  const [query, setQuery] = useState("");
  const [saving, setSaving] = useState(0);
  const linkSyncToast = useLinkSyncToast();

  // Adopt fresh server data (after revalidation) unless a save is still in flight.
  if (people !== synced) {
    setSynced(people);
    if (saving === 0 && !sameLinks(people, links)) setLinks(people);
  }

  async function commit(next: PersonLink[]) {
    const prev = links;
    setLinks(next);
    if (taskId.startsWith("temp-")) return; // draft not saved yet; nothing to link to
    setSaving((n) => n + 1);
    const res = await setTaskPeople(taskId, toLinkInput(next, isTemp));
    setSaving((n) => n - 1);
    if (!res.ok) {
      setLinks(prev);
      toast.error(tw("error"));
      return;
    }
    // A connected person just added gets the task in their Inbox; removing them takes it back.
    linkSyncToast(res.data);
    if (next.some((l) => isTemp(l.id))) void refreshPeople();
  }

  function addPerson(person: { id: string; name: string }) {
    setAdding(false);
    setQuery("");
    void commit(addLink(links, person));
  }

  const linked = new Set(links.map((l) => l.id));
  const candidates = searchPeople(
    options.people.filter((p) => !linked.has(p.id)),
    query,
  ).slice(0, 30);
  const trimmed = query.trim();
  const canCreate = trimmed !== "" && !hasExactName(options.people, trimmed) && !hasExactName(links, trimmed);

  return (
    <section className="space-y-1.5">
      <h3 className="text-xs font-medium tracking-wide text-muted-foreground uppercase">{t("label")}</h3>
      <div className="flex flex-wrap items-center gap-1.5">
        {sortLinks(links).map((link) => (
          <PersonChip
            key={link.id}
            link={link}
            today={today}
            dayLabel={dayLabel}
            onRole={(role) => void commit(setRole(links, link.id, role, today))}
            onFollowUp={(date) => void commit(setLinkFollowUp(links, link.id, date))}
            onRemove={() => void commit(removeLink(links, link.id))}
          />
        ))}
        <Popover
          open={adding}
          onOpenChange={(open) => {
            setAdding(open);
            if (!open) setQuery("");
          }}
        >
          <PopoverTrigger asChild>
            <Button variant="ghost" size="sm" className="font-normal text-muted-foreground">
              <Plus /> {t("add")}
            </Button>
          </PopoverTrigger>
          <PopoverContent align="start" className="w-64 p-0">
            <Command shouldFilter={false} loop>
              <CommandInput value={query} onValueChange={setQuery} placeholder={t("search")} />
              <CommandList>
                {options.loaded && candidates.length === 0 && !canCreate && <CommandEmpty>{t("empty")}</CommandEmpty>}
                {candidates.length > 0 && (
                  <CommandGroup>
                    {candidates.map((p) => (
                      <CommandItem key={p.id} value={p.id} onSelect={() => addPerson(p)}>
                        <PersonAvatar name={p.name} isTeam={p.isTeam} size="xs" />
                        <span className="truncate">{p.name}</span>
                        {p.team && <span className="ml-auto truncate text-xs text-muted-foreground">{p.team}</span>}
                      </CommandItem>
                    ))}
                  </CommandGroup>
                )}
                {canCreate && (
                  <CommandGroup>
                    <CommandItem value={`${TEMP}create`} onSelect={() => addPerson({ id: `${TEMP}${trimmed}`, name: trimmed })}>
                      <Plus /> {t("create", { name: trimmed })}
                    </CommandItem>
                  </CommandGroup>
                )}
              </CommandList>
            </Command>
          </PopoverContent>
        </Popover>
      </div>
    </section>
  );
}

function PersonChip({
  link,
  today,
  dayLabel,
  onRole,
  onFollowUp,
  onRemove,
}: {
  link: PersonLink;
  today: string;
  dayLabel: (day: string) => string;
  onRole: (role: PersonLink["role"]) => void;
  onFollowUp: (date: string | null) => void;
  onRemove: () => void;
}) {
  const t = useTranslations("people.field");
  const [open, setOpen] = useState(false);
  const waiting = link.role === "waiting_on";
  const due = waiting && isFollowUpDue(link, today);
  const roleLabel = waiting ? t("waitingOn") : t("related");

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label={t("chipLabel", { name: link.name, role: roleLabel })}
          className={cn(
            "inline-flex h-7 max-w-full items-center gap-1.5 rounded-full border pr-2.5 pl-0.5 text-[0.8rem] transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/30",
            waiting
              ? "border-chart-2/40 bg-chart-2/10 hover:bg-chart-2/15"
              : "border-border bg-transparent hover:bg-muted/60",
          )}
        >
          <PersonAvatar name={link.name} size="xs" className="size-6" />
          <span className="truncate">{link.name}</span>
          {waiting && (
            <span className={cn("inline-flex items-center gap-1 text-xs text-muted-foreground", due && "text-chart-2")}>
              <Hourglass className="size-3" />
              {link.followUpDate ? dayLabel(link.followUpDate) : null}
            </span>
          )}
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-auto min-w-64 space-y-3">
        <div className="grid grid-cols-2 gap-1 rounded-lg bg-muted/60 p-0.5" role="radiogroup">
          {(["related", "waiting_on"] as const).map((role) => (
            <button
              key={role}
              type="button"
              role="radio"
              aria-checked={link.role === role}
              onClick={() => onRole(role)}
              className={cn(
                "inline-flex h-7 items-center justify-center gap-1.5 rounded-md text-sm transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/30",
                link.role === role ? "bg-background shadow-sm" : "text-muted-foreground hover:text-foreground",
              )}
            >
              {role === "related" ? <User className="size-3.5" /> : <Hourglass className="size-3.5" />}
              {role === "related" ? t("related") : t("waitingOn")}
              {link.role === role && <Check className="size-3" />}
            </button>
          ))}
        </div>
        {waiting && (
          <FollowUpPicker
            today={today}
            value={link.followUpDate}
            heading={link.followUpDate ? t("followUpOn", { day: dayLabel(link.followUpDate) }) : t("noFollowUp")}
            onPick={onFollowUp}
          />
        )}
        <div className="flex items-center justify-between gap-2 border-t border-border/60 pt-2">
          {!isTemp(link.id) ? (
            <Button variant="ghost" size="sm" className="font-normal" asChild>
              <Link href={`/people/${link.id}`} onClick={() => setOpen(false)}>
                <ExternalLink /> {t("openPerson")}
              </Link>
            </Button>
          ) : (
            <span />
          )}
          <Button
            variant="ghost"
            size="sm"
            className="font-normal text-muted-foreground hover:text-destructive"
            onClick={() => {
              setOpen(false);
              onRemove();
            }}
          >
            <X /> {t("remove")}
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  );
}
